import { describe, expect, it } from 'vitest';
import { canReviewMaintenanceEvidence, canWithdrawMaintenanceEvidence, isSafeMaintenanceEvidenceReference, validateMaintenanceEvidence } from '../src/services/maintenance-evidence.service.js';
const now = new Date('2026-12-03T00:00:00.000Z');
const base = { label: 'Signed task completion sheet', reference: 'vault://mro/records/record-123/evidence.pdf', byteSize: 2048, capturedAt: new Date('2026-12-02T10:00:00.000Z'), sha256: 'a'.repeat(64) };
describe('AeroMaint M11 maintenance evidence register', () => {
 it('accepts approved references and rejects arbitrary URLs and traversal', () => {
  expect(isSafeMaintenanceEvidenceReference('vault://mro/records/123/evidence.pdf')).toBe(true);
  expect(isSafeMaintenanceEvidenceReference('s3://bucket/mro/evidence.pdf')).toBe(true);
  expect(isSafeMaintenanceEvidenceReference('https://example.com/evidence.pdf')).toBe(false);
  expect(isSafeMaintenanceEvidenceReference('s3://bucket/../secret')).toBe(false);
 });
 it('validates size, digest and capture time', () => {
  expect(validateMaintenanceEvidence(base,now).valid).toBe(true);
  expect(validateMaintenanceEvidence({...base,byteSize:1.5},now).valid).toBe(false);
  expect(validateMaintenanceEvidence({...base,sha256:'bad'},now).valid).toBe(false);
  expect(validateMaintenanceEvidence({...base,capturedAt:new Date('2026-12-04T00:00:00Z')},now).valid).toBe(false);
 });
 it('allows only active records to be withdrawn', () => {
  expect(canWithdrawMaintenanceEvidence('active')).toBe(true);
  expect(canWithdrawMaintenanceEvidence('withdrawn')).toBe(false);
 });
});

describe('AeroMaint M12 independent evidence review', () => {
 const review = { status: 'active' as const, reviewStatus: 'pending' as const, registeredBy: 'user-registrant', reviewerId: 'user-reviewer', note: 'Reference and metadata checked against the maintenance record.' };
 it('allows an independent reviewer to accept or reject pending active evidence', () => {
  expect(canReviewMaintenanceEvidence(review)).toBe(true);
 });
 it('prevents registrants from reviewing their own evidence', () => {
  expect(canReviewMaintenanceEvidence({...review,reviewerId:review.registeredBy})).toBe(false);
 });
 it('prevents repeated reviews and reviews after withdrawal', () => {
  expect(canReviewMaintenanceEvidence({...review,reviewStatus:'accepted'})).toBe(false);
  expect(canReviewMaintenanceEvidence({...review,status:'withdrawn'})).toBe(false);
 });
 it('requires a reasoned review note', () => {
  expect(canReviewMaintenanceEvidence({...review,note:'too short'})).toBe(false);
 });
});
