import type {
  AddonOrderStatus,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
  GeoJsonPolygon,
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
  deliveryBoyProfile: {
    id: string;
    employeeCode: string | null;
    vehicleType: string | null;
    vehicleNumber: string | null;
    isActive: boolean;
  } | null;
  customerProfile: {
    id: string;
    approvalStatus: CustomerApprovalStatus;
    zoneId: string | null;
    assignedDeliveryBoyId: string | null;
    balanceMinor: number;
  } | null;
}

export interface DeliveryBoyDto {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  employeeCode: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  licenseNumber: string | null;
  notes: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    assignedZones: number;
    assignedCustomers: number;
  };
}

export interface DeliveryZoneDto {
  id: string;
  name: string;
  color: string;
  geoJsonPolygon: GeoJsonPolygon;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  assignedDeliveryBoyId: string | null;
  isActive: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  _count: {
    customers: number;
  };
}

export interface TestPointResultDto {
  matched: boolean;
  zone: {
    zoneId: string;
    zoneName: string;
    color: string;
    priority: number;
    assignedDeliveryBoyId: string | null;
    assignedDeliveryBoy: {
      id: string;
      employeeCode: string | null;
      fullName: string;
      phone: string;
    } | null;
  } | null;
}

export interface CustomerDto {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  addressLine: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  submissionSource: CustomerSubmissionSource;
  submittedByUserId: string | null;
  approvedByUserId: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  zoneId: string | null;
  assignedDeliveryBoyId: string | null;
  balanceMinor: number;
  notes: string | null;
  isActive: boolean;
  zone: {
    id: string;
    name: string;
    color: string;
    isActive: boolean;
  } | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  submittedByUser: {
    id: string;
    fullName: string;
    role: UserRole;
  } | null;
  approvedByUser: {
    id: string;
    fullName: string;
    role: UserRole;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerCalendarDayItem {
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  unitPriceMinor: number;
  quantity: number;
  totalVolumeMl: number;
  lineTotalMinor: number;
}

export interface CustomerCalendarDay {
  date: string;
  isDeliverable: boolean;
  onLeave: boolean;
  leaveRangeId: string | null;
  leaveReason: string | null;
  source: 'DEFAULT_PLAN' | 'OVERRIDE' | 'LEAVE' | 'NOT_APPROVED';
  items: CustomerCalendarDayItem[];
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
  defaultPlan: Array<{
    milkPouchId: string;
    pouchName: string;
    volumeMl: number;
    priceMinor: number;
    quantity: number;
  }>;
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

export interface MilkPouchDto {
  id: string;
  name: string;
  volumeMl: number;
  priceMinor: number;
  priceFormatted: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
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
  totalLitresMl: number;
  scheduledDemandMl: number;
  totalDemandLitresMl: number;
  varianceMl: number;
  costMinor: number;
  totalSupplyCostMinor: number;
  costFormatted: string;
  estimatedRevenueMinor: number;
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
  supplies: SupplyRecordDto[];
}

export interface AddonProductDto {
  id: string;
  name: string;
  unitLabel: string;
  description: string | null;
  priceMinor: number;
  priceFormatted: string;
  stockQty: number;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PromoBannerDto {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  targetProductId: string | null;
  targetProduct: {
    id: string;
    name: string;
    unitLabel: string;
    priceMinor: number;
    priceFormatted: string;
    stockQty: number;
    imageUrl: string | null;
    isActive: boolean;
  } | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AddonOrderDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customer: {
    id: string;
    fullName: string;
    phone: string;
    balanceMinor: number;
    balanceFormatted: string;
  };
  totalAmountMinor: number;
  totalAmountFormatted: string;
  deliveryAddress: string;
  deliveryNote: string | null;
  status: AddonOrderStatus;
  statusLabel: string;
  items: Array<{
    id: string;
    addonProductId: string;
    productNameSnapshot: string;
    unitLabelSnapshot: string;
    quantity: number;
    unitPriceMinor: number;
    unitPriceFormatted: string;
    lineTotalMinor: number;
    lineTotalFormatted: string;
  }>;
  createdAt: string;
  updatedAt: string;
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

export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actorRole: UserRole | null;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  metadataJson: Record<string, unknown> | null;
  reason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
  actorUser: {
    id: string;
    fullName: string;
    role: UserRole;
    phone: string;
    email: string | null;
  } | null;
}
