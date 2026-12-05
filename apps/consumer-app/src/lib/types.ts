import type {
  AddonOrderStatus,
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  PaginationMeta,
  UserRole,
} from '@milkmania/shared';

export interface DeliveryBoyProfile {
  id: string;
  employeeCode: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  isActive: boolean;
}

export interface CustomerProfile {
  id: string;
  addressLine: string;
  landmark: string | null;
  pincode?: string | null;
  latitude: number | null;
  longitude: number | null;
  approvalStatus: CustomerApprovalStatus;
  zoneId: string | null;
  assignedDeliveryBoyId: string | null;
  balanceMinor: number;
}

export interface AuthUser {
  id: string;
  role: UserRole;
  fullName: string;
  email: string | null;
  phone: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  deliveryBoyProfile: DeliveryBoyProfile | null;
  customerProfile: CustomerProfile | null;
}

export interface MobileAuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface RegisterConsumerInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  addressLine: string;
  landmark?: string;
  pincode?: string;
  latitude?: number | null;
  longitude?: number | null;
}

export interface MilkPouch {
  id: string;
  name: string;
  volumeMl: number;
  priceMinor: number;
  priceFormatted: string;
  description: string | null;
  imageUrl?: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface MilkPlanItem {
  id: string;
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  priceMinor: number;
  priceFormatted: string;
  quantity: number;
  totalVolumeMl: number;
}

export interface MyMilkPlanResponse {
  customerId: string;
  approvalStatus: CustomerApprovalStatus;
  items: MilkPlanItem[];
  totalPouches: number;
  totalLitresMl: number;
}

export interface EffectiveCalendarDayItem {
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  priceMinor: number;
  quantity: number;
  totalVolumeMl: number;
  lineAmountMinor: number;
}

export interface EffectiveCalendarDay {
  date: string;
  isDeliverable: boolean;
  onLeave: boolean;
  leaveRangeId: string | null;
  leaveReason: string | null;
  source: 'NOT_APPROVED' | 'LEAVE' | 'OVERRIDE' | 'DEFAULT_PLAN';
  items: EffectiveCalendarDayItem[];
  totalPouches: number;
  totalLitresMl: number;
  estimatedAmountMinor: number;
}

export interface LeaveRange {
  id: string;
  customerId: string;
  startDate: string;
  endDate: string;
  reason: string | null;
  isCancelled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CalendarMonthResponse {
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
  leaves: LeaveRange[];
  days: EffectiveCalendarDay[];
  summary: {
    totalLitresMl: number;
    totalEstimatedAmountMinor: number;
    activeDeliveryDays: number;
    leaveDaysCount: number;
    overrideDaysCount: number;
  };
}

export interface AddonProduct {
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
}

export interface PromoBanner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  targetProductId: string | null;
  targetProduct: AddonProduct | null;
  isActive: boolean;
  displayOrder: number;
}

export interface OrderItem {
  id: string;
  addonProductId: string;
  productNameSnapshot: string;
  unitLabelSnapshot: string;
  quantity: number;
  unitPriceMinor: number;
  unitPriceFormatted: string;
  lineTotalMinor: number;
  lineTotalFormatted: string;
}

export interface AddonOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  deliveryAddress: string;
  deliveryNote: string | null;
  status: AddonOrderStatus;
  statusLabel: string;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface BalanceSummary {
  balanceMinor: number;
  balanceFormatted: string;
  amountDueMinor: number;
  amountDueFormatted: string;
  advanceCreditMinor: number;
  advanceCreditFormatted: string;
}

export interface OnlinePaymentSubmission {
  id: string;
  customerId: string;
  amountMinor: number;
  amountFormatted: string;
  referenceNote: string | null;
  screenshotUrl: string;
  screenshotMimeType: string | null;
  status: P2pPaymentStatus;
  statusLabel: string;
  reviewedByUserId: string | null;
  reviewedByUser: { id: string; fullName: string } | null;
  reviewedAt: string | null;
  reviewReason: string | null;
  isOverridden: boolean;
  originalStatus: P2pPaymentStatus | null;
  originalStatusLabel: string | null;
  overriddenByUserId: string | null;
  overriddenByUser: { id: string; fullName: string } | null;
  overriddenAt: string | null;
  overrideReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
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
  description: string | null;
  referenceDate: string | null;
  p2pPaymentId: string | null;
  addonOrderId: string | null;
  dailyDeliveryRecordId: string | null;
  createdAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}
