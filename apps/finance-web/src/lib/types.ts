import type {
  AuthorityPanel,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  EffectiveAuthorityMap,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
} from '@milkmania/shared';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface AuthUser {
  id: string;
  role: UserRole;
  fullName: string;
  phone: string;
  email: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  authorityPanel?: AuthorityPanel | null;
  effectiveAuthority?: EffectiveAuthorityMap | null;
}

export interface CustomerDto {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  addressLine: string;
  landmark: string | null;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  submissionSource: CustomerSubmissionSource;
  balanceMinor: number;
  isActive: boolean;
  zone: { id: string; name: string; color: string; isActive: boolean } | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCalendarDay {
  date: string;
  isDeliverable: boolean;
  onLeave: boolean;
  leaveRangeId: string | null;
  leaveReason: string | null;
  source: 'DEFAULT_PLAN' | 'OVERRIDE' | 'LEAVE' | 'NOT_APPROVED';
  totalPouches: number;
  totalLitresMl: number;
  estimatedAmountMinor: number;
}

export interface CustomerCalendarMonthDto {
  customerId: string;
  customerName: string;
  approvalStatus: CustomerApprovalStatus;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  daysInMonth: number;
  leaves: Array<{
    id: string;
    startDate: string;
    endDate: string;
    reason: string | null;
    isCancelled: boolean;
  }>;
  days: CustomerCalendarDay[];
  summary: {
    totalLitresMl: number;
    totalEstimatedAmountMinor: number;
    activeDeliveryDays: number;
    leaveDaysCount: number;
    overrideDaysCount: number;
  };
}

export interface P2pPaymentDto {
  id: string;
  customerId: string;
  customer: {
    id: string;
    fullName: string;
    phone: string;
    balanceMinor: number;
    balanceFormatted: string;
  };
  amountMinor: number;
  amountFormatted: string;
  referenceNote: string | null;
  screenshotUrl: string;
  screenshotMimeType: string;
  status: P2pPaymentStatus;
  statusLabel: string;
  reviewedByUserId: string | null;
  reviewedByUser: { id: string; fullName: string; role: UserRole } | null;
  reviewedAt: string | null;
  reviewReason: string | null;
  isOverridden: boolean;
  originalStatus: P2pPaymentStatus | null;
  originalStatusLabel: string | null;
  overriddenByUserId: string | null;
  overriddenByUser: { id: string; fullName: string; role: UserRole } | null;
  overriddenAt: string | null;
  overrideReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceSummaryDto {
  fromDate: string;
  toDate: string;
  milkBillingMinor: number;
  milkBillingFormatted: string;
  milkDeliverableLitresMl: number;
  leaveDaysSkippedCount: number;
  addonOrdersRevenueMinor: number;
  addonOrdersRevenueFormatted: string;
  addonOrdersCount: number;
  totalRevenueMinor: number;
  totalRevenueFormatted: string;
  supplyCostMinor: number;
  supplyCostFormatted: string;
  supplyVolumeMl: number;
  netMarginMinor: number;
  netMarginFormatted: string;
  p2pApprovedTotalMinor: number;
  p2pApprovedTotalFormatted: string;
  p2pApprovedCount: number;
  p2pPendingTotalMinor: number;
  p2pPendingTotalFormatted: string;
  p2pPendingCount: number;
  p2pRejectedTotalMinor: number;
  p2pRejectedTotalFormatted: string;
  p2pRejectedCount: number;
  totalReceivablesMinor: number;
  totalReceivablesFormatted: string;
  totalAdvanceCreditMinor: number;
  totalAdvanceCreditFormatted: string;
}

export interface FinanceBillingRowDto {
  customerId: string;
  fullName: string;
  phone: string;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  activeDeliveryDays: number;
  leaveDaysExcluded: number;
  totalMilkLitresMl: number;
  milkAmountMinor: number;
  milkAmountFormatted: string;
  addonOrdersCount: number;
  addonAmountMinor: number;
  addonAmountFormatted: string;
  totalBilledMinor: number;
  totalBilledFormatted: string;
  currentBalanceMinor: number;
  currentBalanceFormatted: string;
}

export interface FinanceBillingResponseDto {
  fromDate: string;
  toDate: string;
  totals: {
    totalCustomers: number;
    activeDeliveryDays: number;
    leaveDaysExcluded: number;
    totalMilkLitresMl: number;
    totalMilkAmountMinor: number;
    totalMilkAmountFormatted: string;
    totalAddonOrdersCount: number;
    totalAddonAmountMinor: number;
    totalAddonAmountFormatted: string;
    grandTotalMinor: number;
    grandTotalFormatted: string;
  };
  items: FinanceBillingRowDto[];
  meta: PaginationMeta;
}

export interface FinanceAccountDto {
  customerId: string;
  userId: string;
  fullName: string;
  phone: string;
  isActive: boolean;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  balanceMinor: number;
  balanceFormatted: string;
  amountDueMinor: number;
  amountDueFormatted: string;
  advanceCreditMinor: number;
  advanceCreditFormatted: string;
  totalCreditsMinor: number;
  totalCreditsFormatted: string;
  totalDebitsMinor: number;
  totalDebitsFormatted: string;
  lastLedgerEntryAt: string | null;
}

export interface LedgerEntryDto {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  entryType: LedgerEntryType;
  entryTypeLabel: string;
  direction: LedgerDirection;
  amountMinor: number;
  amountFormatted: string;
  balanceAfterMinor: number;
  balanceAfterFormatted: string;
  description: string;
  referenceDate: string | null;
  p2pPaymentId: string | null;
  addonOrderId: string | null;
  dailyDeliveryRecordId: string | null;
  createdByUserId: string;
  createdByUser: { id: string; fullName: string; role: UserRole };
  createdAt: string;
}

export interface SupplyRecordDto {
  id: string;
  supplyDate: string;
  supplierName: string;
  volumeMl: number;
  fatPercent: number | null;
  costMinor: number;
  costFormatted: string;
  notes: string | null;
  recordedByUserId: string;
  recordedByUser: { id: string; fullName: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplyReconciliationDto {
  date: string;
  totalSupplyVolumeMl: number;
  scheduledDemandMl: number;
  varianceMl: number;
  costFormatted: string;
  estimatedRevenueFormatted: string;
  supplyEntryCount: number;
  activeCustomerCount: number;
  onLeaveCustomerCount: number;
  demandByPouch: Array<{
    milkPouchId: string;
    name: string;
    volumeMl: number;
    totalQuantity: number;
    totalVolumeMl: number;
  }>;
}

export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
  actorUser: {
    id: string;
    fullName: string;
    role: UserRole;
    phone: string;
    email: string | null;
  } | null;
}

export interface SalarySummaryRowDto {
  deliveryBoyId: string;
  fullName: string;
  phone: string;
  employeeCode: string | null;
  salaryMode: 'PER_LITRE' | 'PERCENTAGE';
  ratePerLitreMinor: number;
  commissionBps: number;
  ownVolumeMl: number;
  substituteVolumeMl: number;
  totalVolumeMl: number;
  totalLitres: number;
  deliveredPouches: number;
  deliveredValueMinor: number;
  payableDays?: number;
  workingDays?: number;
  bonusMinor?: number;
  advanceRecoveryMinor?: number;
  shortageDeductionMinor?: number;
  outstandingAdvanceMinor?: number;
  monthCashGivenMinor?: number;
  grossSalaryMinor: number;
  statementId: string | null;
  statementStatus: 'DRAFT' | 'APPROVED' | 'PAID' | null;
  paidAt: string | null;
}

export interface SalarySummaryResponseDto {
  periodMonth: string;
  startDate: string;
  endDate: string;
  totalLitres: number;
  totalSalaryMinor: number;
  totalOutstandingAdvanceMinor?: number;
  items: SalarySummaryRowDto[];
}

export type PartnerCashEntryType =
  | 'ADVANCE'
  | 'CHANGE_FLOAT'
  | 'EXPENSE_ALLOWANCE'
  | 'BONUS_HANDOUT'
  | 'REPAYMENT'
  | 'SALARY_DEDUCTION';

export type PartnerCashPaymentMode =
  | 'CASH'
  | 'UPI'
  | 'BANK_TRANSFER'
  | 'SALARY_DEDUCTION';

export interface PartnerCashEntryDto {
  id: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  deliveryBoyPhone: string;
  employeeCode: string | null;
  entryType: PartnerCashEntryType;
  entryTypeLabel: string;
  paymentMode: PartnerCashPaymentMode;
  paymentModeLabel: string;
  amountMinor: number;
  amountFormatted: string;
  isRecoverable: boolean;
  entryDate: string;
  referenceNo: string | null;
  notes: string;
  recordedByUserId: string;
  recordedByName: string;
  salaryStatementId: string | null;
  salaryStatementMonth: string | null;
  isVoided: boolean;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerCashBalanceRowDto {
  deliveryBoyId: string;
  fullName: string;
  phone: string;
  employeeCode: string | null;
  isActive: boolean;
  totalGivenMinor: number;
  totalGivenFormatted: string;
  recoverableGivenMinor: number;
  repaidMinor: number;
  salaryRecoveredMinor: number;
  outstandingAdvanceMinor: number;
  outstandingAdvanceFormatted: string;
  expenseMinor: number;
  bonusMinor: number;
  entryCount: number;
  lastEntryDate: string | null;
}

export interface PartnerCashEntriesResponseDto {
  summary: {
    totalGivenMinor: number;
    totalGivenFormatted: string;
    totalRecoverableGivenMinor: number;
    totalRecoverableGivenFormatted: string;
    totalRepaidMinor: number;
    totalRepaidFormatted: string;
    totalSalaryRecoveredMinor: number;
    totalSalaryRecoveredFormatted: string;
    totalExpenseMinor: number;
    totalExpenseFormatted: string;
    totalBonusMinor: number;
    totalBonusFormatted: string;
    totalOutstandingAdvanceMinor: number;
    totalOutstandingAdvanceFormatted: string;
    activeEntryCount: number;
  };
  partnerBalances: PartnerCashBalanceRowDto[];
  items: PartnerCashEntryDto[];
  meta: PaginationMeta;
}

export interface CodCashBalancesResponseDto {
  totalCashInHandMinor: number;
  boyBalances: Array<{
    deliveryBoyId: string;
    fullName: string;
    phone: string;
    employeeCode: string | null;
    totalCollectedMinor: number;
    totalHandedOverMinor: number;
    cashInHandMinor: number;
  }>;
  recentCollections: Array<{
    id: string;
    deliveryBoyId: string;
    customerId: string;
    customerName: string;
    sourceType: 'MILK_BILL' | 'PRODUCT_ORDER';
    collectionDate: string;
    amountMinor: number;
    notes: string | null;
    collectedAt: string;
    handoverId: string | null;
  }>;
  recentHandovers: Array<{
    id: string;
    deliveryBoyId: string;
    deliveryBoyName: string;
    amountMinor: number;
    confirmedByName: string;
    confirmedAt: string;
    notes: string | null;
  }>;
}
