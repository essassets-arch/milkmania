import type { SalaryMode } from './enums';

export interface ZeroZeroReconciliationInput {
  allocatedPouches: number;
  deliveredPouches: number;
  approvedLeakagePouches: number;
  pendingLeakagePouches?: number;
  returnedPouches: number;
}

export interface ZeroZeroReconciliationResult {
  allocatedPouches: number;
  deliveredPouches: number;
  approvedLeakagePouches: number;
  pendingLeakagePouches: number;
  returnedPouches: number;
  accountedPouches: number;
  variancePouches: number;
  isBalanced: boolean;
}

/**
 * Computes exact 0-0 pouch accountability:
 * Dispatched = Delivered + Approved Leakage + Returned Unopened.
 */
export function computeZeroZeroReconciliation(
  input: ZeroZeroReconciliationInput,
): ZeroZeroReconciliationResult {
  const allocated = Math.max(0, Math.trunc(input.allocatedPouches));
  const delivered = Math.max(0, Math.trunc(input.deliveredPouches));
  const approvedLeakage = Math.max(0, Math.trunc(input.approvedLeakagePouches));
  const pendingLeakage = Math.max(0, Math.trunc(input.pendingLeakagePouches ?? 0));
  const returned = Math.max(0, Math.trunc(input.returnedPouches));

  const accountedPouches = delivered + approvedLeakage + returned;
  const variancePouches = allocated - accountedPouches;

  return {
    allocatedPouches: allocated,
    deliveredPouches: delivered,
    approvedLeakagePouches: approvedLeakage,
    pendingLeakagePouches: pendingLeakage,
    returnedPouches: returned,
    accountedPouches,
    variancePouches,
    isBalanced: variancePouches === 0,
  };
}

export interface DeliverySalaryInput {
  salaryMode: SalaryMode;
  deliveredVolumeMl: number;
  deliveredValueMinor: number;
  ratePerLitreMinor: number;
  commissionBps: number;
}

/**
 * Computes delivery boy earnings strictly in integer paise (minor units).
 * - PER_LITRE: round((deliveredVolumeMl * ratePerLitreMinor) / 1000)
 * - PERCENTAGE: round((deliveredValueMinor * commissionBps) / 10000)
 */
export function computeDeliverySalaryMinor(input: DeliverySalaryInput): number {
  const volumeMl = Math.max(0, Math.trunc(input.deliveredVolumeMl));
  const valueMinor = Math.max(0, Math.trunc(input.deliveredValueMinor));
  const rateMinor = Math.max(0, Math.trunc(input.ratePerLitreMinor));
  const bps = Math.max(0, Math.trunc(input.commissionBps));

  if (input.salaryMode === 'PERCENTAGE') {
    return Math.round((valueMinor * bps) / 10000);
  }
  return Math.round((volumeMl * rateMinor) / 1000);
}
