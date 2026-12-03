import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { requirePermission } from '../middleware/authorize.js';
import { MaintenanceRecord } from '../models/maintenance-record.model.js';
import { MaintenanceEvidence } from '../models/maintenance-evidence.model.js';
import { canReviewMaintenanceEvidence, canWithdrawMaintenanceEvidence, EVIDENCE_CATEGORIES, validateMaintenanceEvidence } from '../services/maintenance-evidence.service.js';
export const maintenanceEvidenceRouter = Router();
maintenanceEvidenceRouter.use(authenticate);
const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const createSchema = z.object({ maintenanceRecordId: objectId, category: z.enum(EVIDENCE_CATEGORIES), label: z.string().trim().min(3).max(160), description: z.string().trim().max(1000).default(''), reference: z.string().trim().min(8).max(500), mediaType: z.string().trim().min(3).max(120).default('application/octet-stream'), byteSize: z.number().int().min(0).max(1073741824), sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(), capturedAt: z.coerce.date() }).strict();
const listSchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(25), category: z.enum(EVIDENCE_CATEGORIES).optional(), status: z.enum(['active','withdrawn']).optional(), reviewStatus: z.enum(['pending','accepted','rejected']).optional(), assetType: z.enum(['aircraft','component']).optional(), maintenanceRecordId: objectId.optional() });
maintenanceEvidenceRouter.get('/', requirePermission('maintenance:read'), async (req,res) => {
 const auth=req.auth; if(!auth)return;
 const parsed=listSchema.safeParse(req.query); if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const {page,limit,category,status,reviewStatus,assetType,maintenanceRecordId}=parsed.data;
 const filter:Record<string,unknown>={organizationId:auth.organizationId};
 if(category)filter.category=category;if(status)filter.status=status;if(reviewStatus)filter.reviewStatus=reviewStatus;if(assetType)filter.assetType=assetType;if(maintenanceRecordId)filter.maintenanceRecordId=maintenanceRecordId;
 const [items,total]=await Promise.all([MaintenanceEvidence.find(filter).sort({createdAt:-1,_id:1}).skip((page-1)*limit).limit(limit).populate('registeredBy','name email').populate('withdrawnBy','name email').lean(),MaintenanceEvidence.countDocuments(filter)]);
 res.json({data:items.map(item=>({...item,id:String(item._id),organizationId:undefined,maintenanceRecordId:String(item.maintenanceRecordId),workOrderId:String(item.workOrderId),assetId:String(item.assetId)})),meta:{page,limit,total,pages:Math.ceil(total/limit)}});
});
maintenanceEvidenceRouter.post('/', requirePermission('maintenance:write'), async (req,res) => {
 const auth=req.auth;if(!auth)return;
 const parsed=createSchema.safeParse(req.body);if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const check=validateMaintenanceEvidence(parsed.data,new Date());if(!check.valid)return res.status(400).json({error:{code:'INVALID_EVIDENCE_METADATA',messages:check.errors}});
 const record=await MaintenanceRecord.findOne({_id:parsed.data.maintenanceRecordId,organizationId:auth.organizationId}).lean();
 if(!record)return res.status(404).json({error:{code:'MAINTENANCE_RECORD_NOT_FOUND',message:'A closed maintenance record in this organization is required.'}});
 const item=await MaintenanceEvidence.create({...parsed.data,organizationId:auth.organizationId,maintenanceRecordId:record._id,workOrderId:record.workOrderId,assetType:record.assetType,assetId:record.assetId,registeredBy:auth.userId,status:'active',events:[{type:'registered',note:'Evidence metadata registered against an immutable maintenance record.',actorId:auth.userId}]});
 res.status(201).json({data:{...item.toObject(),id:String(item._id),organizationId:undefined}});
});

maintenanceEvidenceRouter.patch('/:id/review', requirePermission('maintenance:planning:manage'), async (req,res) => {
 const auth=req.auth;if(!auth)return;
 if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:{code:'INVALID_ID',message:'Evidence id is invalid.'}});
 const parsed=z.object({decision:z.enum(['accepted','rejected']),note:z.string().trim().min(12).max(1000)}).strict().safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const item=await MaintenanceEvidence.findOne({_id:req.params.id,organizationId:auth.organizationId});
 if(!item)return res.status(404).json({error:{code:'EVIDENCE_NOT_FOUND',message:'Evidence record not found.'}});
 if(String(item.registeredBy)===auth.userId)return res.status(403).json({error:{code:'SEGREGATION_OF_DUTIES',message:'The registrant cannot review their own evidence record.'}});
 if(!canReviewMaintenanceEvidence({status:item.status,reviewStatus:item.reviewStatus,registeredBy:String(item.registeredBy),reviewerId:auth.userId,note:parsed.data.note}))return res.status(409).json({error:{code:'INVALID_REVIEW_TRANSITION',message:'Only active, pending evidence can receive one independent review.'}});
 const now=new Date();
 const updated=await MaintenanceEvidence.findOneAndUpdate({_id:item._id,organizationId:auth.organizationId,status:'active',reviewStatus:'pending',registeredBy:{$ne:auth.userId}},{$set:{reviewStatus:parsed.data.decision,reviewedBy:auth.userId,reviewedAt:now,reviewNote:parsed.data.note},$push:{events:{type:'reviewed',decision:parsed.data.decision,note:parsed.data.note,actorId:auth.userId,at:now}}},{new:true,runValidators:true});
 if(!updated)return res.status(409).json({error:{code:'CONCURRENT_UPDATE',message:'Evidence changed; reload and retry.'}});
 res.json({data:updated});
});

maintenanceEvidenceRouter.patch('/:id/withdraw', requirePermission('maintenance:planning:manage'), async (req,res) => {
 const auth=req.auth;if(!auth)return;
 if(!mongoose.isValidObjectId(req.params.id))return res.status(400).json({error:{code:'INVALID_ID',message:'Evidence id is invalid.'}});
 const parsed=z.object({note:z.string().trim().min(12).max(1000)}).strict().safeParse(req.body);if(!parsed.success)return res.status(400).json({error:{code:'VALIDATION_ERROR',details:parsed.error.flatten().fieldErrors}});
 const item=await MaintenanceEvidence.findOne({_id:req.params.id,organizationId:auth.organizationId});
 if(!item)return res.status(404).json({error:{code:'EVIDENCE_NOT_FOUND',message:'Evidence record not found.'}});
 if(String(item.registeredBy)===auth.userId)return res.status(403).json({error:{code:'SEGREGATION_OF_DUTIES',message:'The registrant cannot withdraw their own evidence record.'}});
 if(!canWithdrawMaintenanceEvidence(item.status))return res.status(409).json({error:{code:'INVALID_TRANSITION',message:'Only active evidence can be withdrawn.'}});
 const updated=await MaintenanceEvidence.findOneAndUpdate({_id:item._id,organizationId:auth.organizationId,status:'active',registeredBy:{$ne:auth.userId}},{$set:{status:'withdrawn',withdrawnBy:auth.userId,withdrawnAt:new Date(),withdrawalNote:parsed.data.note},$push:{events:{type:'withdrawn',note:parsed.data.note,actorId:auth.userId,at:new Date()}}},{new:true,runValidators:true});
 if(!updated)return res.status(409).json({error:{code:'CONCURRENT_UPDATE',message:'Evidence changed; reload and retry.'}});
 res.json({data:updated});
});
