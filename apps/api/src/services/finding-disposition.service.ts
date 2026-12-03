export type DispositionType='corrective_action'|'defer_for_review';
export type DispositionStatus='submitted'|'approved'|'rejected'|'revision_required';
export function isSafeFindingEvidenceReference(value:string){return /^(vault|s3|gs):\/\/[A-Za-z0-9._\/-]+$/.test(value)&&!value.includes('..');}
export function validateFindingDisposition(input:{dispositionType:DispositionType;actionPlan:string;deferralReason:string;reviewDueAt:Date;evidenceReferences:string[]},now:Date){
 const errors:string[]=[];
 if(!Number.isFinite(input.reviewDueAt.getTime())||input.reviewDueAt<=now)errors.push('reviewDueAt must be in the future');
 if(input.dispositionType==='corrective_action'&&input.actionPlan.trim().length<20)errors.push('A meaningful corrective action plan is required');
 if(input.dispositionType==='defer_for_review'&&input.deferralReason.trim().length<30)errors.push('A detailed deferral rationale is required');
 if(input.dispositionType==='defer_for_review'&&input.reviewDueAt.getTime()>now.getTime()+90*86400000)errors.push('Deferral review date cannot exceed 90 days');
 if(input.evidenceReferences.length>20||!input.evidenceReferences.every(isSafeFindingEvidenceReference))errors.push('Evidence references must use approved storage schemes');
 return {valid:errors.length===0,errors};
}
export function canReviewFindingDisposition(status:DispositionStatus,decision:'approved'|'rejected'|'revision_required'){return status==='submitted'&&['approved','rejected','revision_required'].includes(decision);}
