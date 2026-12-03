import {describe,it,expect} from 'vitest';
import {evaluateReleaseEligibility,canDecideRelease} from '../src/services/maintenance-release.service.js';
describe('M13 release-to-service internal review policy',()=>{
 const base={workOrderStatus:'closed',tasks:[{status:'completed'}],evidence:[{status:'active',reviewStatus:'accepted',category:'task_completion'}],materials:[{status:'issued',quantity:1}]};
 it('allows a complete closed work package',()=>expect(evaluateReleaseEligibility(base).eligible).toBe(true));
 it('blocks open work orders, incomplete tasks, unreviewed evidence and active reservations',()=>{
  expect(evaluateReleaseEligibility({...base,workOrderStatus:'approved'}).eligible).toBe(false);
  expect(evaluateReleaseEligibility({...base,tasks:[{status:'pending'}]}).eligible).toBe(false);
  expect(evaluateReleaseEligibility({...base,evidence:[{status:'active',reviewStatus:'pending',category:'inspection'}]}).eligible).toBe(false);
  expect(evaluateReleaseEligibility({...base,materials:[{status:'reserved',quantity:1}]}).eligible).toBe(false);
 });
 it('requires assigned independent certifier, rationale and current version',()=>{
  const input={status:'proposed',assignedCertifierId:'certifier',reviewerId:'certifier',proposerId:'manager',workOrderReviewerId:'reviewer',workOrderCloserId:'technician',decision:'accepted',rationale:'Reviewed the full closed maintenance package and source evidence.',expectedVersion:1,version:1};
  expect(canDecideRelease(input)).toBe(true);
  expect(canDecideRelease({...input,reviewerId:'manager'})).toBe(false);
  expect(canDecideRelease({...input,reviewerId:'reviewer'})).toBe(false);
  expect(canDecideRelease({...input,expectedVersion:2})).toBe(false);
  expect(canDecideRelease({...input,rationale:'short'})).toBe(false);
 });
});
