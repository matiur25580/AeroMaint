import {Router} from 'express';
import mongoose from 'mongoose';
import {z} from 'zod';
import {authenticate} from '../middleware/authenticate.js';
import {requirePermission} from '../middleware/authorize.js';
import {MaintenanceRecord} from '../models/maintenance-record.model.js';
export const maintenanceHistoryRouter=Router();
maintenanceHistoryRouter.use(authenticate);
const idSchema=z.string().regex(/^[a-f\d]{24}$/i);
const querySchema=z.object({page:z.coerce.number().int().min(1).default(1),limit:z.coerce.number().int().min(1).max(100).default(20),assetType:z.enum(['aircraft','component']).optional(),assetId:idSchema.optional(),search:z.string().trim().max(100).optional()});
maintenanceHistoryRouter.get('/history',requirePermission('maintenance:read'),async(request,response)=>{
 const auth=request.auth;if(!auth)return;
 const parsed=querySchema.safeParse(request.query);if(!parsed.success)return response.status(400).json({error:{code:'VALIDATION_ERROR',message:'Invalid maintenance history filters.',details:parsed.error.flatten().fieldErrors}});
 const {page,limit,assetType,assetId,search}=parsed.data;const filter:Record<string,unknown>={organizationId:auth.organizationId};
 if(assetType)filter.assetType=assetType;if(assetId)filter.assetId=new mongoose.Types.ObjectId(assetId);
 if(auth.role==='technician')filter.assignedTo=auth.userId;
 if(search){const safe=search.replace(/[.*+?^${}()|[\\]\\\\]/g,'\\\\$&');filter.$or=[{workOrderNumber:{$regex:safe,$options:'i'}},{title:{$regex:safe,$options:'i'}},{assetLabel:{$regex:safe,$options:'i'}},{assetSerial:{$regex:safe,$options:'i'}}];}
 const [items,total]=await Promise.all([MaintenanceRecord.find(filter).sort({closedAt:-1,_id:1}).skip((page-1)*limit).limit(limit).populate('reviewedBy','name email').populate('closedBy','name email').lean(),MaintenanceRecord.countDocuments(filter)]);
 response.status(200).json({data:items.map(item=>({...item,id:String(item._id),organizationId:undefined,assetId:String(item.assetId)})),meta:{page,limit,total,pages:Math.ceil(total/limit)}});
});
maintenanceHistoryRouter.get('/reliability/summary',requirePermission('maintenance:read'),async(request,response)=>{
 const auth=request.auth;if(!auth)return;const windowDays=90;const from=new Date(Date.now()-windowDays*86400000);const filter:Record<string,unknown>={organizationId:auth.organizationId};const aggregateFilter:Record<string,unknown>={organizationId:new mongoose.Types.ObjectId(auth.organizationId)};if(auth.role==='technician'){filter.assignedTo=auth.userId;aggregateFilter.assignedTo=new mongoose.Types.ObjectId(auth.userId);}
 const [overall,byAssetType,byPriority,repeats]=await Promise.all([
  MaintenanceRecord.aggregate([{$match:aggregateFilter},{$group:{_id:null,closedWorkOrders:{$sum:1},totalActualHours:{$sum:'$totalActualHours'},averageActualHours:{$avg:'$totalActualHours'}}}]),
  MaintenanceRecord.aggregate([{$match:aggregateFilter},{$group:{_id:'$assetType',closedWorkOrders:{$sum:1},actualHours:{$sum:'$totalActualHours'}}},{$sort:{_id:1}}]),
  MaintenanceRecord.aggregate([{$match:aggregateFilter},{$group:{_id:'$priority',closedWorkOrders:{$sum:1}}},{$sort:{_id:1}}]),
  MaintenanceRecord.aggregate([{$match:{...aggregateFilter,closedAt:{$gte:from}}},{$group:{_id:{assetType:'$assetType',assetId:'$assetId',assetLabel:'$assetLabel',assetSerial:'$assetSerial'},workOrders:{$sum:1},actualHours:{$sum:'$totalActualHours'},lastClosedAt:{$max:'$closedAt'}}},{$match:{workOrders:{$gte:2}}},{$sort:{workOrders:-1,lastClosedAt:-1}},{$limit:20}]),
 ]);
 const row=overall[0]||{closedWorkOrders:0,totalActualHours:0,averageActualHours:0};
 response.status(200).json({data:{closedWorkOrders:row.closedWorkOrders,totalActualHours:Number((row.totalActualHours||0).toFixed(2)),averageActualHours:Number((row.averageActualHours||0).toFixed(2)),byAssetType,byPriority,repeatWorkAssets:repeats.map(item=>({...item,_id:undefined,assetType:item._id.assetType,assetId:String(item._id.assetId),assetLabel:item._id.assetLabel,assetSerial:item._id.assetSerial})),repeatWorkWindowDays:windowDays,calculatedAt:new Date()}});
});
