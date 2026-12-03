import {Schema,model,models,type InferSchemaType,type Model} from 'mongoose';
const eventSchema=new Schema({status:{type:String,required:true},note:{type:String,required:true,trim:true,maxlength:1000},actorId:{type:Schema.Types.ObjectId,ref:'User',required:true},at:{type:Date,required:true,default:Date.now}},{_id:false});
const schema=new Schema({
 organizationId:{type:Schema.Types.ObjectId,ref:'Organization',required:true,immutable:true},
 findingId:{type:Schema.Types.ObjectId,ref:'Finding',required:true,immutable:true},
 inspectionId:{type:Schema.Types.ObjectId,ref:'Inspection',required:true,immutable:true},
 assetType:{type:String,enum:['aircraft','component'],required:true,immutable:true},
 assetId:{type:Schema.Types.ObjectId,required:true,immutable:true},
 findingReference:{type:String,default:'',immutable:true},
 findingTitle:{type:String,required:true,immutable:true},
 findingSeverity:{type:String,enum:['low','medium','high','critical'],required:true,immutable:true},
 dispositionType:{type:String,enum:['corrective_action','defer_for_review'],required:true,immutable:true},
 actionPlan:{type:String,trim:true,maxlength:2000,default:''},
 deferralReason:{type:String,trim:true,maxlength:2000,default:''},
 reviewDueAt:{type:Date,required:true},
 evidenceReferences:{type:[{type:String,trim:true,maxlength:500}],default:[]},
 status:{type:String,enum:['submitted','approved','rejected','revision_required'],default:'submitted'},
 requestedBy:{type:Schema.Types.ObjectId,ref:'User',required:true,immutable:true},
 reviewedBy:{type:Schema.Types.ObjectId,ref:'User',default:null},
 reviewedAt:{type:Date,default:null},
 reviewNote:{type:String,trim:true,maxlength:1000,default:''},
 events:{type:[eventSchema],default:[]}
},{timestamps:true,versionKey:false});
schema.index({organizationId:1,findingId:1},{unique:true});
schema.index({organizationId:1,status:1,reviewDueAt:1});
schema.index({organizationId:1,assetType:1,assetId:1,createdAt:-1});
export type FindingDispositionDocument=InferSchemaType<typeof schema>;
export const FindingDisposition=(models.FindingDisposition as Model<FindingDispositionDocument>|undefined)??model<FindingDispositionDocument>('FindingDisposition',schema);
