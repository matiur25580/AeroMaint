export const EVIDENCE_CATEGORIES = ['task_completion','inspection','part_traceability','calibration','damage','other'] as const;
export function isSafeMaintenanceEvidenceReference(value: string): boolean {
 return /^(vault|s3|gs):\/\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value) && !value.includes('..') && !/[?#\s]/.test(value);
}
export function validateMaintenanceEvidence(input: { label: string; reference: string; byteSize: number; capturedAt: Date; sha256?: string | undefined }, now: Date) {
 const errors: string[] = [];
 if (input.label.trim().length < 3) errors.push('A descriptive evidence label is required');
 if (!isSafeMaintenanceEvidenceReference(input.reference)) errors.push('Evidence reference must use an approved storage scheme without traversal');
 if (!Number.isSafeInteger(input.byteSize) || input.byteSize < 0 || input.byteSize > 1073741824) errors.push('byteSize must be an integer between 0 and 1 GiB');
 if (!Number.isFinite(input.capturedAt.getTime()) || input.capturedAt.getTime() > now.getTime() + 300000) errors.push('capturedAt must be valid and not in the future');
 if (input.sha256 && !/^[a-f0-9]{64}$/i.test(input.sha256)) errors.push('sha256 must be a 64-character hexadecimal digest');
 return { valid: errors.length === 0, errors };
}
export function canWithdrawMaintenanceEvidence(status: 'active' | 'withdrawn') { return status === 'active'; }

export type MaintenanceEvidenceReviewDecision = 'accepted' | 'rejected';
export type MaintenanceEvidenceReviewInput = {
 status: 'active' | 'withdrawn';
 reviewStatus?: 'pending' | 'accepted' | 'rejected' | undefined;
 registeredBy: string;
 reviewerId: string;
 note: string;
};
export function canReviewMaintenanceEvidence(input: MaintenanceEvidenceReviewInput): boolean {
 return input.status === 'active'
  && (input.reviewStatus ?? 'pending') === 'pending'
  && input.registeredBy !== input.reviewerId
  && input.note.trim().length >= 12
  && input.note.trim().length <= 1000;
}
