import type {
  AddonOrderStatus,
  AuthorityGrant,
  AuthorityPanel,
  AuthoritySectionKey,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  EffectiveAuthorityMap,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
  GeoJsonPolygon,
  VendorProductCategory,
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
  totpEnabled?: boolean;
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
  staffRole?: {
    id: string;
    name: string;
    isActive: boolean;
    permissions: string[];
  } | null;
  authorityPanel?: AuthorityPanel | null;
  effectiveAuthority?: EffectiveAuthorityMap | null;
}

export interface AuthorityOverviewPanelDto {
  panel: AuthorityPanel;
  label: string;
  shortLabel: string;
  description: string;
  portalPath: string;
  managePeopleHref: string | null;
  managePeopleLabel: string | null;
  sectionCount: number;
  peopleCount: number;
  customPeopleCount: number;
  restrictedDefaultCount: number;
}

export interface AuthorityOverviewDto {
  summary: {
    panelsCount: number;
    activePeopleCount: number;
    customOverrideUsersCount: number;
    restrictedSectionsCount: number;
  };
  panels: AuthorityOverviewPanelDto[];
}

export interface AuthoritySectionRowDto {
  key: AuthoritySectionKey;
  label: string;
  description: string;
  group: string;
  routes: string[];
  supported: AuthorityGrant;
  actionHints: Partial<Record<'read' | 'write' | 'edit' | 'delete', string>>;
  grant: AuthorityGrant;
  baselineGrant?: AuthorityGrant;
  hasOverride?: boolean;
  isRestricted: boolean;
  summary: {
    label: string;
    tone: 'green' | 'amber' | 'neutral' | 'red';
  };
}

export interface AuthorityPersonRowDto {
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  subtitle: string;
  isActive: boolean;
  lastLoginAt: string | null;
  staffRoleName: string | null;
  hasCustomOverrides: boolean;
  overrideCount: number;
  restrictedCount: number;
  hiddenCount: number;
}

export interface AuthorityPanelMatrixDto {
  panel: {
    key: AuthorityPanel;
    label: string;
    shortLabel: string;
    description: string;
    portalPath: string;
    managePeopleHref: string | null;
    managePeopleLabel: string | null;
  };
  sections: AuthoritySectionRowDto[];
  people: AuthorityPersonRowDto[];
  peopleCounts: {
    all: number;
    custom: number;
    default: number;
    restricted: number;
  };
  meta: PaginationMeta;
}

export interface AuthorityPersonDetailDto {
  user: {
    userId: string;
    role: UserRole;
    panel: AuthorityPanel;
    fullName: string;
    phone: string;
    email: string | null;
    isActive: boolean;
    lastLoginAt: string | null;
    companyName: string | null;
    employeeCode: string | null;
    staffRoleName: string | null;
    hasCustomOverrides: boolean;
    overrideCount: number;
  };
  sections: AuthoritySectionRowDto[];
}

export interface AuthorityUpdateItemInput {
  sectionKey: AuthoritySectionKey;
  read?: boolean;
  write?: boolean;
  edit?: boolean;
  delete?: boolean;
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
  bloodGroup: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  address: string | null;
  aadhaarNumber: string | null;
  panNumber: string | null;
  hasAadhaarImage: boolean;
  aadhaarImageMime: string | null;
  hasPanImage: boolean;
  panImageMime: string | null;
  nonCriminalCertNumber?: string | null;
  hasNonCriminalCertImage?: boolean;
  nonCriminalCertImageMime?: string | null;
  salaryMode?: 'PER_LITRE' | 'PERCENTAGE';
  ratePerLitreMinor?: number;
  commissionBps?: number;
  payPlanType?: 'PER_DELIVERY' | 'SALARIED';
  baseSalaryMinor?: number;
  cashLimitMinor?: number;
  accountStatus?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED';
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

export interface ZonePincodeDto {
  id: string;
  pincode: string;
  city: string | null;
  areaName: string | null;
  isActive: boolean;
}

export interface DetectedPincodeDto {
  pincode: string;
  city: string | null;
  areaName: string | null;
}

export interface PlaceSearchResultDto {
  label: string;
  lat: number;
  lng: number;
  boundingBox?: [number, number, number, number];
}

export interface PincodeCheckResultDto {
  pincode: string;
  serviceable: boolean;
  city: string | null;
  areaName: string | null;
  deliveryFeeMinor: number | null;
  zoneId: string | null;
  zoneName: string | null;
  assignedDeliveryBoyId: string | null;
  assignedDeliveryBoyName: string | null;
  deliveryPartnerAssigned: boolean;
}

export interface DeliveryZoneDto {
  id: string;
  city: string | null;
  name: string;
  color: string;
  geoJsonPolygon: GeoJsonPolygon;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  assignedVendorId: string | null;
  assignedDeliveryBoyId: string | null;
  isActive: boolean;
  priority: number;
  createdAt: string;
  updatedAt: string;
  assignedVendor?: {
    id: string;
    fullName: string;
    companyName: string;
    phone: string;
    locationAddress: string | null;
    isActive: boolean;
  } | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  pincodes?: ZonePincodeDto[];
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
  pincode: string | null;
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
  priceHistory?: Array<{
    effectiveFromDate: string;
    priceMinor: number;
    priceFormatted: string;
  }>;
  description: string | null;
  imageUrl: string | null;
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
  deliveredCustomerCount?: number;
  deliveredPouchesCount?: number;
  totalScheduledPouches?: number;
  baselineDemandMl?: number;
  deltaDemandMl?: number;
  extraDemandCount?: number;
  extraDemandVolumeMl?: number;
  unassignedCustomerCount?: number;
  unassignedDemandMl?: number;
  demandByPouch: Array<{
    milkPouchId: string;
    name: string;
    volumeMl: number;
    totalQuantity: number;
    totalVolumeMl: number;
  }>;
  customDemandChanges?: CustomMilkDemandChangeDto[];
  supplies: SupplyRecordDto[];
}

export interface AddonProductDto {
  id: string;
  name: string;
  category?: 'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL';
  unitLabel: string;
  description: string | null;
  priceMinor: number;
  priceFormatted: string;
  mrpMinor?: number;
  costPriceMinor?: number;
  sku?: string | null;
  barcode?: string | null;
  nutritionInfo?: string | null;
  shelfLifeDays?: number | null;
  isSubscriptionEligible?: boolean;
  homeSection?: string;
  stockQty: number;
  allowCod?: boolean;
  allowPartialCod?: boolean;
  partialCodBps?: number;
  minOrderQty?: number;
  minOrderAmountMinor?: number;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface CouponDto {
  id: string;
  code: string;
  description: string | null;
  isVoucher: boolean;
  assignedCustomerId: string | null;
  assignedCustomer: {
    id: string;
    fullName: string;
    phone: string;
  } | null;
  sharedAt: string | null;
  type: 'PERCENTAGE' | 'FLAT_MINOR';
  value: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  usageLimit: number | null;
  usedCount: number;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  createdAt: string;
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
  subtotalMinor?: number;
  discountMinor?: number;
  gstMinor?: number;
  gstFormatted?: string;
  deliveryFeeMinor?: number;
  deliveryFeeFormatted?: string;
  couponCode?: string | null;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  paymentMethod?: 'CASHFREE_ONLINE' | 'COD' | 'PARTIAL_COD';
  paymentMethodLabel?: string;
  paymentGatewayStatus?: 'PENDING' | 'PAID' | 'PARTIALLY_PAID' | 'FAILED' | 'REFUNDED';
  paymentGatewayStatusLabel?: string;
  onlinePayableMinor?: number;
  codPayableMinor?: number;
  gatewayOrderId?: string | null;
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

export interface ProductDemandRowDto {
  addonProductId: string;
  productName: string;
  unitLabel: string;
  category: 'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL' | null;
  categoryLabel: string;
  currentStockQty: number;
  unitPriceMinor: number;
  unitPriceFormatted: string;
  isActive: boolean;
  totalDemandQty: number;
  pendingToDeliverQty: number;
  placedQty: number;
  confirmedQty: number;
  outForDeliveryQty: number;
  deliveredQty: number;
  cancelledQty: number;
  orderCount: number;
  cancelledOrderCount: number;
  totalValueMinor: number;
  totalValueFormatted: string;
  stockShortfallQty: number;
}

export interface ProductDemandResponseDto {
  statusFilter: AddonOrderStatus | null;
  fromDate: string | null;
  toDate: string | null;
  selectedProductId: string | null;
  selectedProduct: ProductDemandRowDto | null;
  summary: {
    productsWithDemandCount: number;
    totalCatalogProducts: number;
    totalOrdersCount: number;
    totalUnitsDemanded: number;
    pendingUnitsToDeliver: number;
    deliveredUnits: number;
    cancelledUnits: number;
    totalValueMinor: number;
    totalValueFormatted: string;
  };
  products: ProductDemandRowDto[];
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
  adjustmentCreditsMinor?: number;
  adjustmentDebitsMinor?: number;
  adjustmentsNetMinor?: number;
  adjustmentsNetFormatted?: string;
  totalBilledMinor: number;
  totalBilledFormatted: string;
  netBilledMinor?: number;
  netBilledFormatted?: string;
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
    totalAdjustmentsNetMinor?: number;
    totalAdjustmentsNetFormatted?: string;
    grandTotalMinor: number;
    grandTotalFormatted: string;
    grandNetTotalMinor?: number;
    grandNetTotalFormatted?: string;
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

export interface RefundRecordDto {
  id: string;
  customerId: string;
  customerName?: string;
  customerPhone?: string;
  orderId: string | null;
  ticketId: string | null;
  amountMinor: number;
  amountFormatted: string;
  destination: 'WALLET' | 'ORIGINAL_SOURCE';
  reason: string;
  approvedByUserId: string;
  approvedByName?: string;
  ledgerEntryId: string | null;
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

export interface OperationalRulesDto {
  cutoffHourIst: number;
  cutoffMinuteIst: number;
  cutoffEnabled: boolean;
  cutoffLabel: string;
  currentIstDate: string;
  currentIstTime: string;
  tomorrowDate: string;
  tomorrowLocked: boolean;
  businessName?: string;
  gstNumber?: string | null;
  fssaiNumber?: string | null;
  maintenanceMode?: boolean;
  defaultGstBps?: number;
  defaultDeliveryFeeMinor?: number;
  freeDeliveryThresholdMinor?: number;
  globalCodCashLimitMinor?: number;
  updatedAt: string | null;
}

export interface VendorSuppliedProductDto {
  id: string;
  category: VendorProductCategory;
  categoryLabel: string;
  productName: string;
  weightLabel: string;
  priceMinor: number;
  priceFormatted: string;
  sortOrder: number;
}

export interface VendorSuppliedProductInput {
  category: VendorProductCategory;
  productName: string;
  weightLabel: string;
  priceMinor: number;
}

export interface VendorProfileDto {
  id: string;
  userId: string;
  companyName: string;
  contactPhone: string;
  ratePerLitreMinor: number;
  locationAddress: string | null;
  latitude: number | null;
  longitude: number | null;
  notes: string | null;
  isActive: boolean;
  fullName: string;
  email: string | null;
  phone: string;
  suppliedProducts?: VendorSuppliedProductDto[];
  createdAt: string;
}

export interface DemandPouchBreakdownDto {
  milkPouchId?: string;
  pouchName: string;
  volumeMl: number;
  quantity: number;
  totalVolumeMl?: number;
}

export interface CustomMilkDemandChangeDto {
  customerId: string;
  fullName: string;
  phone: string;
  addressLine: string;
  pincode: string | null;
  zoneName: string | null;
  deliveryBoyId: string | null;
  deliveryBoyName: string | null;
  changeType: 'EXTRA' | 'REDUCED' | 'SKIPPED';
  baselinePouches: number;
  baselineVolumeMl: number;
  requestedPouches: number;
  requestedVolumeMl: number;
  deltaPouches: number;
  deltaVolumeMl: number;
  estimatedAmountMinor: number;
  estimatedAmountFormatted: string;
  pouchBreakdown: DemandPouchBreakdownDto[];
}

export interface UnassignedDemandCustomerDto {
  customerId: string;
  fullName: string;
  phone: string;
  addressLine: string;
  pincode: string | null;
  zoneName: string | null;
  requiredPouches: number;
  requiredVolumeMl: number;
  baselinePouches: number;
  baselineVolumeMl: number;
  deltaPouches: number;
  deltaVolumeMl: number;
  source: string;
  pouchBreakdown: DemandPouchBreakdownDto[];
}

export interface VendorDemandBoyRowDto {
  deliveryBoyId: string;
  fullName: string;
  phone: string;
  employeeCode: string | null;
  activeCustomerCount: number;
  requiredPouches: number;
  requiredVolumeMl: number;
  requiredLitres: number;
  baselinePouches?: number;
  baselineVolumeMl?: number;
  deltaPouches?: number;
  deltaVolumeMl?: number;
  extraRequestCount?: number;
  extraVolumeMl?: number;
  pouchBreakdown: DemandPouchBreakdownDto[];
  coveringForAbsentBoy: boolean;
}

export interface VendorDemandDto {
  date: string;
  cutoff?: {
    cutoffHourIst: number;
    cutoffMinuteIst: number;
    cutoffEnabled: boolean;
    cutoffLabel: string;
    isLockedForDate: boolean;
  };
  activeCustomerCount?: number;
  pausedCount?: number;
  totalPouches: number;
  totalVolumeMl: number;
  totalLitres: number;
  baselinePouches?: number;
  baselineVolumeMl?: number;
  baselineLitres?: number;
  deltaPouches?: number;
  deltaVolumeMl?: number;
  deltaLitres?: number;
  extraRequestCount?: number;
  extraVolumeMl?: number;
  extraLitres?: number;
  pouchBreakdown?: DemandPouchBreakdownDto[];
  unassignedDemand?: {
    customerCount: number;
    requiredPouches: number;
    requiredVolumeMl: number;
    requiredLitres: number;
    pouchBreakdown: DemandPouchBreakdownDto[];
    customers: UnassignedDemandCustomerDto[];
  };
  customDemandChanges?: CustomMilkDemandChangeDto[];
  deliveryBoys: VendorDemandBoyRowDto[];
}

export interface VendorReconciliationDto {
  date: string;
  batches: Array<{
    id: string;
    vendorId: string;
    vendorName: string;
    supplyDate: string;
    totalImportedPouches: number;
    totalImportedVolumeMl: number;
    notes: string | null;
  }>;
  totals: {
    totalImportedPouches: number;
    unallocatedPouches: number;
    allocatedPouches: number;
    deliveredPouches: number;
    approvedLeakagePouches: number;
    pendingLeakagePouches: number;
    returnedPouches: number;
    accountedPouches: number;
    variancePouches: number;
    isBalanced: boolean;
  };
  boySheets: Array<{
    allocationId: string;
    batchId: string;
    vendorName: string;
    deliveryBoyId: string;
    deliveryBoyName: string;
    employeeCode: string | null;
    allocatedPouches: number;
    deliveredPouches: number;
    approvedLeakagePouches: number;
    pendingLeakagePouches: number;
    returnedPouches: number;
    accountedPouches: number;
    variancePouches: number;
    isBalanced: boolean;
  }>;
  pendingClaims: Array<{
    id: string;
    allocationId: string;
    deliveryBoyId: string;
    deliveryBoyName: string;
    supplyDate: string;
    wastedPouches: number;
    capturedAt: string;
    notes: string | null;
    status: string;
    photoUrl: string;
  }>;
}

export interface LeaveSubstitutionDto {
  id: string;
  absentDeliveryBoyId: string;
  absentDeliveryBoyName: string;
  substituteDeliveryBoyId: string;
  substituteDeliveryBoyName: string;
  zoneId: string | null;
  zoneName: string | null;
  startDate: string;
  endDate: string;
  reason: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface SalarySummaryRowDto {
  deliveryBoyId: string;
  fullName: string;
  phone: string;
  employeeCode: string | null;
  salaryMode: 'PER_LITRE' | 'PERCENTAGE';
  payPlanType?: 'PER_DELIVERY' | 'SALARIED';
  baseSalaryMinor?: number;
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
  globalCodCashLimitMinor?: number;
  boyBalances: Array<{
    deliveryBoyId: string;
    fullName: string;
    phone: string;
    employeeCode: string | null;
    totalCollectedMinor: number;
    totalHandedOverMinor: number;
    cashInHandMinor: number;
    cashLimitMinor?: number;
    isOverLimit?: boolean;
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
    declaredMinor?: number | null;
    verifiedMinor?: number | null;
    varianceMinor?: number | null;
    confirmedByName: string;
    confirmedAt: string;
    notes: string | null;
  }>;
}
