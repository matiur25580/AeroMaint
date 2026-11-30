import type { Types } from 'mongoose';
import type { MaintenanceProgramDocument } from '../models/maintenance-program.model.js';

export interface DueCalculationInput {
  program: Pick<
    MaintenanceProgramDocument,
    'intervalDays' | 'intervalHours' | 'intervalCycles' | 'dueSoonDays' | 'dueSoonHours' | 'dueSoonCycles'
  >;
  baselineAt: Date;
  baselineHours: number | null;
  baselineCycles: number | null;
  currentHours: number | null;
  currentCycles: number | null;
  sourceUpdatedAt: Date | null;
  now?: Date;
}

export interface DueCalculationResult {
  dueAt: Date | null;
  dueHours: number | null;
  dueCycles: number | null;
  status: 'scheduled' | 'due_soon' | 'overdue';
  calculationSnapshot: {
    currentHours: number | null;
    currentCycles: number | null;
    sourceUpdatedAt: Date | null;
    calculatedAt: Date;
  };
}

export function calculateMaintenanceDue(input: DueCalculationInput): DueCalculationResult {
  const now = input.now ?? new Date();
  const { program } = input;
  const intervalDays = program.intervalDays ?? null;
  const intervalHours = program.intervalHours ?? null;
  const intervalCycles = program.intervalCycles ?? null;
  const dueAt = intervalDays === null ? null : new Date(input.baselineAt.getTime() + intervalDays * 86_400_000);
  const dueHours = intervalHours === null || input.baselineHours === null ? null : input.baselineHours + intervalHours;
  const dueCycles = intervalCycles === null || input.baselineCycles === null ? null : input.baselineCycles + intervalCycles;

  const overdueByDate = dueAt !== null && now.getTime() >= dueAt.getTime();
  const overdueByHours = dueHours !== null && input.currentHours !== null && input.currentHours >= dueHours;
  const overdueByCycles = dueCycles !== null && input.currentCycles !== null && input.currentCycles >= dueCycles;
  const overdue = overdueByDate || overdueByHours || overdueByCycles;

  const dueSoonByDate =
    dueAt !== null && dueAt.getTime() - now.getTime() <= program.dueSoonDays * 86_400_000;
  const dueSoonByHours =
    dueHours !== null &&
    input.currentHours !== null &&
    dueHours - input.currentHours <= program.dueSoonHours;
  const dueSoonByCycles =
    dueCycles !== null &&
    input.currentCycles !== null &&
    dueCycles - input.currentCycles <= program.dueSoonCycles;

  return {
    dueAt,
    dueHours,
    dueCycles,
    status: overdue ? 'overdue' : dueSoonByDate || dueSoonByHours || dueSoonByCycles ? 'due_soon' : 'scheduled',
    calculationSnapshot: {
      currentHours: input.currentHours,
      currentCycles: input.currentCycles,
      sourceUpdatedAt: input.sourceUpdatedAt,
      calculatedAt: now,
    },
  };
}

export function toObjectIdString(value: Types.ObjectId | string): string {
  return String(value);
}
