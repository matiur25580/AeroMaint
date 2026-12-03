import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { MaintenanceRecord } from '../models/maintenance-record.model.js';
import { WorkOrder } from '../models/work-order.model.js';
import { MaintenanceEvidence } from '../models/maintenance-evidence.model.js';
import { WorkOrderMaterial } from '../models/work-order-material.model.js';
import { MaintenanceReleaseReview } from '../models/maintenance-release-review.model.js';
import { FindingDisposition } from '../models/finding-disposition.model.js';
import { Membership } from '../models/membership.model.js';
import { evaluateReleaseEligibility, canDecideRelease } from '../services/maintenance-release.service.js';

export const maintenanceReleaseRouter=Router();
maintenanceReleaseRouter.use(authenticate);
const oid=z.string().regex(/^[a-f\d]{24}$/i);
const listSchema=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(50).default(20),status:z.enum(['proposed','accepted','rejected','rework_required']).optional()});
async function sourcePackage(recordId:string,organizationId:string){
 const record=await MaintenanceRecord.findOne({_id:recordId,organizationId}).lean();
 if(!record)return null;
 const workOrder=await WorkOrder.findOne({_id:record.workOrderId,organizationId}).lean();
 if(!workOrder)return null;
 const [evidence,materials,deferredItems,openDispositions]=await Promise.all([
  MaintenanceEvidence.find({organizationId,maintenanceRecordId:record._id}).select('category label reference status reviewStatus registeredBy reviewedBy reviewedAt sha256 byteSize').sort({createdAt:1}).lean(),
  WorkOrderMaterial.find({organizationId,workOrderId:workOrder._id}).select('partId lotId quantity status issuedAt releasedAt').sort({createdAt:1}).lean(),
  FindingDisposition.find({organizationId,assetType:record.assetType,assetId:record.assetId,status:'approved',dispositionType:'defer_for_review'}).select('findingId findingReference findingTitle findingSeverity deferralReason reviewDueAt status').sort({reviewDueAt:1}).lean(),
  FindingDisposition.find({organizationId,assetType:record.assetType,assetId:record.assetId,status:{$in:['submitted','rejected','revision_required']}}).select('findingId findingTitle status').limit(100).lean()
 ]);
 return {record,workOrder,evidence,materials,deferredItems,openDispositions};
}
function eligibilityInput(source:NonNullable<Awaited<ReturnType<typeof sourcePackage>>>) {
 return {
  workOrderStatus:source.workOrder.status,
  tasks:source.record.tasks.map(task=>({title:task.title,status:'completed'})),
  evidence:source.evidence.map(item=>({status:item.status,reviewStatus:item.reviewStatus,category:item.category,registeredBy:String(item.registeredBy)})),
  materials:source.materials.map(item=>({status:item.status,quantity:item.quantity})),
  openDispositions:source.openDispositions.map(item=>({status:item.status}))
 };
}
function snapshotOf(source:NonNullable<Awaited<ReturnType<typeof sourcePackage>>>){
 return {workOrderNumber:source.record.workOrderNumber,title:source.record.title,assetType:source.record.assetType,assetId:source.record.assetId,tasks:source.record.tasks.map(t=>({title:t.title,actualHours:t.actualHours,completedBy:t.completedBy,completedAt:t.completedAt})),evidence:source.evidence.map(e=>({id:e._id,category:e.category,label:e.label,reference:e.reference,status:e.status,reviewStatus:e.reviewStatus,registeredBy:e.registeredBy,reviewedBy:e.reviewedBy,sha256:e.sha256,byteSize:e.byteSize})),materials:source.materials.map(m=>({partId:m.partId,lotId:m.lotId,quantity:m.quantity,status:m.status,issuedAt:m.issuedAt,releasedAt:m.releasedAt})),deferredItems:source.deferredItems.map(d=>({findingId:d.findingId,reference:d.findingReference,title:d.findingTitle,severity:d.findingSeverity,reason:d.deferralReason,reviewDueAt:d.reviewDueAt,status:d.status})),capturedAt:new Date()};
}
maintenanceReleaseRouter.get('/',requirePermission('maintenance:read'),async(req,res)=>{
 const auth=req.auth;if(!auth)return;
 const parsed=listSchema.safeParse(req.query);if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const filter:Record<string,unknown>={organizationId:auth.organizationId};if(parsed.data.status)filter.status=parsed.data.status;
 const [items,total]=await Promise.all([MaintenanceReleaseReview.find(filter).sort({createdAt:-1,_id:1}).skip((parsed.data.page-1)*parsed.data.limit).limit(parsed.data.limit).lean(),MaintenanceReleaseReview.countDocuments(filter)]);
 res.json({data:items,meta:{page:parsed.data.page,limit:parsed.data.limit,total,pages:Math.ceil(total/parsed.data.limit)}});
});
maintenanceReleaseRouter.get('/:id',requirePermission('maintenance:read'),async(req,res)=>{
 const auth=req.auth;if(!auth)return;if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:{code:'INVALID_ID',message:'Release review id is invalid.'}});
 const item=await MaintenanceReleaseReview.findOne({_id:req.params.id,organizationId:auth.organizationId}).populate('proposerId','name email').populate('assignedCertifierId','name email').populate('decidedBy','name email').lean();
 if(!item)return res.status(404).json({error:{code:'NOT_FOUND',message:'Release review not found.'}});
 res.json({data:item});
});
maintenanceReleaseRouter.post('/',requirePermission('maintenance:planning:manage'),async(req,res)=>{
 const auth=req.auth;if(!auth)return;
 const parsed=z.object({maintenanceRecordId:oid,assignedCertifierId:oid,rationale:z.string().trim().min(20).max(2000)}).strict().safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const source=await sourcePackage(parsed.data.maintenanceRecordId,auth.organizationId);
 if(!source)return res.status(404).json({error:{code:'MAINTENANCE_RECORD_NOT_FOUND',message:'A closed maintenance record in this organization is required.'}});
 const eligibility=evaluateReleaseEligibility(eligibilityInput(source));
 if(!eligibility.eligible)return res.status(409).json({error:{code:'RELEASE_NOT_ELIGIBLE',blockers:eligibility.blockers}});
 const certifier=await Membership.findOne({organizationId:auth.organizationId,userId:parsed.data.assignedCertifierId,status:'active'}).lean();
 if(!certifier||!['owner','admin','maintenance_manager'].includes(certifier.role))return res.status(400).json({error:{code:'INVALID_CERTIFIER',message:'Assigned certifier must be an active organization owner, admin or maintenance manager.'}});
 if(parsed.data.assignedCertifierId===auth.userId||String(source.record.reviewedBy)===parsed.data.assignedCertifierId||String(source.record.closedBy)===parsed.data.assignedCertifierId)return res.status(400).json({error:{code:'INDEPENDENCE_REQUIRED',message:'Certifier must differ from proposer and source work-order reviewer/closer.'}});
 try{
  const [item]=await MaintenanceReleaseReview.create([{organizationId:auth.organizationId,maintenanceRecordId:source.record._id,workOrderId:source.workOrder._id,proposerId:auth.userId,assignedCertifierId:parsed.data.assignedCertifierId,status:'proposed',rationale:parsed.data.rationale,version:1,snapshot:snapshotOf(source),events:[{action:'proposed',actorId:auth.userId,rationale:parsed.data.rationale,version:1}]}]);
  res.status(201).json({data:item});
 }catch(error){if(error instanceof mongoose.mongo.MongoServerError&&error.code===11000)return res.status(409).json({error:{code:'ALREADY_EXISTS',message:'A release review already exists for this maintenance record.'}});throw error;}
});
maintenanceReleaseRouter.patch('/:id/decision',requirePermission('maintenance:planning:manage'),async(req,res)=>{
 const auth=req.auth;if(!auth)return;if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:{code:'INVALID_ID',message:'Release review id is invalid.'}});
 const parsed=z.object({decision:z.enum(['accepted','rejected','rework_required']),rationale:z.string().trim().min(20).max(2000),expectedVersion:z.number().int().min(1)}).strict().safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const existing=await MaintenanceReleaseReview.findOne({_id:req.params.id,organizationId:auth.organizationId}).lean();
 if(!existing)return res.status(404).json({error:{code:'NOT_FOUND',message:'Release review not found.'}});
 const source=await sourcePackage(String(existing.maintenanceRecordId),String(auth.organizationId));
 if(!source)return res.status(409).json({error:{code:'SOURCE_MISSING',message:'Source maintenance package is no longer available.'}});
 const allowed=canDecideRelease({status:existing.status,assignedCertifierId:String(existing.assignedCertifierId),reviewerId:auth.userId,proposerId:String(existing.proposerId),workOrderReviewerId:String(source.record.reviewedBy),workOrderCloserId:String(source.record.closedBy),decision:parsed.data.decision,rationale:parsed.data.rationale,expectedVersion:parsed.data.expectedVersion,version:existing.version});
 if(!allowed)return res.status(403).json({error:{code:'REVIEW_NOT_ALLOWED',message:'Only the assigned independent certifier may make one reasoned decision on the current proposal.'}});
 if(parsed.data.decision==='accepted'){
  const eligibility=evaluateReleaseEligibility(eligibilityInput(source));
  if(!eligibility.eligible)return res.status(409).json({error:{code:'RELEASE_NOT_ELIGIBLE',blockers:eligibility.blockers}});
  const original=JSON.stringify(existing.snapshot);const latest=JSON.stringify(snapshotOf(source));
  if(original!==latest)return res.status(409).json({error:{code:'SOURCE_CHANGED',message:'Source records changed since proposal; create a fresh release review.'}});
 }
 const now=new Date();
 const updated=await MaintenanceReleaseReview.findOneAndUpdate({_id:existing._id,organizationId:auth.organizationId,status:'proposed',version:parsed.data.expectedVersion,assignedCertifierId:auth.userId,proposerId:{$ne:auth.userId}},{$set:{status:parsed.data.decision,decisionNote:parsed.data.rationale,decidedBy:auth.userId,decidedAt:now},$inc:{version:1},$push:{events:{action:parsed.data.decision,actorId:auth.userId,rationale:parsed.data.rationale,version:parsed.data.expectedVersion+1,occurredAt:now}}},{new:true,runValidators:true});
 if(!updated)return res.status(409).json({error:{code:'CONCURRENT_UPDATE',message:'Release review changed; refresh and retry.'}});
 res.json({data:updated});
});
