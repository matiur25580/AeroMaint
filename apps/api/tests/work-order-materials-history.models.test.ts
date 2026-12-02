import {describe,expect,it} from 'vitest';
import {WorkOrderMaterial} from '../src/models/work-order-material.model.js';
import {MaintenanceRecord} from '../src/models/maintenance-record.model.js';
import {StockMovement} from '../src/models/stock-movement.model.js';
describe('work-order materials and maintenance history models',()=>{
 it('indexes tenant-scoped work-order material reservations by work order and lot',()=>{
  expect(WorkOrderMaterial.schema.indexes().some(([keys])=>keys.organizationId===1&&keys.workOrderId===1&&keys.status===1)).toBe(true);
  expect(WorkOrderMaterial.schema.indexes().some(([keys])=>keys.organizationId===1&&keys.lotId===1&&keys.status===1)).toBe(true);
 });
 it('makes maintenance close-out snapshots unique per tenant work order',()=>{
  expect(MaintenanceRecord.schema.indexes().some(([keys,options])=>keys.organizationId===1&&keys.workOrderId===1&&options.unique===true)).toBe(true);
 });
 it('marks maintenance history identity and close-out fields immutable',()=>{
  expect(MaintenanceRecord.schema.path('workOrderId').options.immutable).toBe(true);
  expect(MaintenanceRecord.schema.path('assetId').options.immutable).toBe(true);
  expect(MaintenanceRecord.schema.path('closedAt').options.immutable).toBe(true);
  expect(MaintenanceRecord.schema.path('tasks').options.immutable).toBe(true);
 });
 it('retains an immutable issue movement linked to a work order',()=>{
  expect(StockMovement.schema.path('organizationId').options.immutable).toBe(true);
  expect(StockMovement.schema.path('type').options.immutable).toBe(true);
  expect(StockMovement.schema.path('referenceId').options.immutable).toBe(true);
 });
});
