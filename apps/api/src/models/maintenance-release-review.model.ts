import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

const snapshotSchema = new Schema({ workOrderNumber:{type:String,required:true}, title:{type:String,required:true}, assetType:{type:String,enum:['aircraft','component'],required:true}, assetId:{type:Schema.Types.ObjectId,required:true}, tasks:{type:[Schema.Types.Mixed],default:[]}, evidence:{type:[Schema.Types.Mixed],default:[]}, materials:{type:[Schema.Types.Mixed],default:[]}, deferredItems:{type:[Schema.Types.Mixed],default:[]}, capturedAt:{type:Date,required:true} },{_id:false});
const eventSchema = new Schema({ action:{type:String,enum:['proposed','accepted','rejected','rework_required','superseded'],required:true}, actorId:{type:Schema.Types.ObjectId,ref:'User',required:true}, rationale:{type:String,trim:true,required:true,maxlength:2000}, version:{type:Number,required:true}, occurredAt:{type:Date,required:true,default:Date.now} },{_id:false});
const schema = new Schema({
 organizationId:{type:Schema.Types.ObjectId,ref:'Organization',required:true,immutable:true,index:true},
 maintenanceRecordId:{type:Schema.Types.ObjectId,ref:'MaintenanceRecord',required:true,immutable:true},
 workOrderId:{type:Schema.Types.ObjectId,ref:'WorkOrder',required:true,immutable:true},
 proposerId:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 assignedCertifierId:{type:Schema.Types.ObjectId,ref:'User',required:true},
 status:{type:String,enum:['proposed','accepted','rejected','rework_required'],default:'proposed',required:true},
 rationale:{type:String,trim:true,required:true,maxlength:2000},
 version:{type:Number,min:1,default:1,required:true},
 snapshot:{type:snapshotSchema,required:true},
 decisionNote:{type:String,trim:true,default:'',maxlength:2000},
 decidedBy:{type:Schema.Types.ObjectId,ref:'User',default:null},
 decidedAt:{type:Date,default:null},
 events:{type:[eventSchema],default:[]}
},{timestamps:true,versionKey:false});
schema.index({organizationId:1,maintenanceRecordId:1},{unique:true});
schema.index({organizationId:1,status:1,createdAt:-1});
schema.index({organizationId:1,assignedCertifierId:1,status:1,createdAt:-1});
export type MaintenanceReleaseReviewDocument=InferSchemaType<typeof schema>;
export const MaintenanceReleaseReview=(models.MaintenanceReleaseReview as Model<MaintenanceReleaseReviewDocument>|undefined)??model<MaintenanceReleaseReviewDocument>('MaintenanceReleaseReview',schema);
