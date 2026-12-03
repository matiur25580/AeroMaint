export type ReleaseEvidence = { status:string; reviewStatus:string; category:string; registeredBy?:string };
export type ReleaseMaterial = { status:string; quantity:number };
export type ReleaseEligibilityInput = { workOrderStatus:string; tasks:Array<{status:string;title?:string}>; evidence:ReleaseEvidence[]; materials:ReleaseMaterial[]; openDispositions?:Array<{status:string}> };
export function evaluateReleaseEligibility(input:ReleaseEligibilityInput){
 const blockers:string[]=[];
 if(input.workOrderStatus!=='closed')blockers.push('The source work order must be closed after independent work-order review.');
 if(input.tasks.length===0)blockers.push('At least one completed maintenance task is required.');
 if(input.tasks.some(task=>task.status!=='completed'))blockers.push('Every maintenance task must be completed.');
 if(input.evidence.some(item=>item.status!=='active'||item.reviewStatus!=='accepted'))blockers.push('Every registered evidence item must remain active and independently accepted.');
 if(input.materials.some(item=>item.status!=='issued'&&item.status!=='released'))blockers.push('All work-order material reservations must be issued or released.');
 if(input.openDispositions?.length)blockers.push('Unresolved inspection finding dispositions must be reviewed before release review.');
 return {eligible:blockers.length===0,blockers};
}
export function canDecideRelease(input:{status:string;assignedCertifierId:string;reviewerId:string;proposerId:string;workOrderReviewerId?:string|null;workOrderCloserId?:string|null;decision:string;rationale:string;expectedVersion:number;version:number}){
 return input.status==='proposed'&&input.assignedCertifierId===input.reviewerId&&input.proposerId!==input.reviewerId&&input.workOrderReviewerId!==input.reviewerId&&input.workOrderCloserId!==input.reviewerId&&['accepted','rejected','rework_required'].includes(input.decision)&&input.rationale.trim().length>=20&&input.rationale.trim().length<=2000&&input.expectedVersion===input.version;
}
