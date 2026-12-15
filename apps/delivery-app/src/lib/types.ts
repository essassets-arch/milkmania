import type {
  AuthorityPanel,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  EffectiveAuthorityMap,
  PaginationMeta,
  UserRole,
} from '@milkmania/shared';

export interface DeliveryBoyProfile {
  id: string;
  employeeCode: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  licenseNumber?: string | null;
  notes?: string | null;
  isActive: boolean;
}

export interface CustomerProfile {
  id: string;
  addressLine: string;
  landmark: string | null;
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
  authorityPanel?: AuthorityPanel | null;
  effectiveAuthority?: EffectiveAuthorityMap | null;
}

export interface MobileAuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface RouteZoneSummary {
  id: string;
  name: string;
  color: string;
}

export interface RouteItem {
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  priceMinor: number;
  quantity: number;
  totalVolumeMl: number;
  lineAmountMinor: number;
}

export interface SocietyGroupSummary {
  id: string;
  name: string;
  sortOrder: number;
  zoneId?: string | null;
}

export interface DeliveryStop {
  customerId: string;
  userId: string;
  fullName: string;
  phone?: string;
  addressLine: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  zone: RouteZoneSummary | null;
  societyGroup?: SocietyGroupSummary | null;
  routeSequenceOrder?: number;
  isSubstituteStop?: boolean;
  originalDeliveryBoyName?: string | null;
  deliveryStatus?: 'SCHEDULED' | 'DELIVERED' | 'SKIPPED_LEAVE' | 'MISSED';
  deliveredAt?: string | null;
  source: 'DEFAULT_PLAN' | 'OVERRIDE';
  items: RouteItem[];
  totalPouches: number;
  totalLitresMl: number;
}

export interface PouchTotal {
  milkPouchId: string;
  name: string;
  volumeMl: number;
  totalQuantity: number;
  totalVolumeMl: number;
}

export interface DeliveryAllocationSummary {
  id: string;
  allocatedPouches: number;
  returnedPouches: number;
  leakageClaims: Array<{
    id: string;
    wastedPouches: number;
    status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
    capturedAt: string;
    notes: string | null;
  }>;
}

export interface DeliveryRouteResponse {
  date: string;
  deliveryBoyId: string;
  substitutedOut?: boolean;
  coveringBoyCount?: number;
  deliveredCustomersCount?: number;
  societyGroups?: SocietyGroupSummary[];
  allocation?: DeliveryAllocationSummary | null;
  deliveries: DeliveryStop[];
  customers: DeliveryStop[];
  totalsByPouch: PouchTotal[];
  totalPouches: number;
  totalLitresMl: number;
  activeCustomerCount: number;
  skippedOnLeaveCount: number;
}

export interface MyEarningsResponse {
  periodMonth: string;
  startDate: string;
  endDate: string;
  earnings: {
    salaryMode: 'PER_LITRE' | 'PERCENTAGE';
    payPlanType?: 'PER_DELIVERY' | 'SALARIED';
    baseSalaryMinor?: number;
    payableDays?: number;
    workingDays?: number;
    bonusMinor?: number;
    advanceRecoveryMinor?: number;
    shortageDeductionMinor?: number;
    ratePerLitreMinor: number;
    commissionBps: number;
    ownVolumeMl: number;
    substituteVolumeMl: number;
    totalVolumeMl: number;
    totalLitres: number;
    deliveredPouches: number;
    grossSalaryMinor: number;
    statementStatus: 'DRAFT' | 'APPROVED' | 'PAID' | null;
  } | null;
}

export interface MyCodCashResponse {
  summary: {
    deliveryBoyId: string;
    totalCollectedMinor: number;
    totalHandedOverMinor: number;
    cashInHandMinor: number;
  };
}

export interface SubmittedCustomer {
  id: string;
  userId: string;
  fullName: string;
  phone?: string;
  email?: string | null;
  addressLine: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  submissionSource: CustomerSubmissionSource;
  rejectionReason: string | null;
  zoneId: string | null;
  zone: {
    id: string;
    name: string;
    color?: string;
  } | null;
  assignedDeliveryBoyId: string | null;
  assignedDeliveryBoy: {
    id: string;
    fullName: string;
    employeeCode?: string | null;
  } | null;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitCustomerInput {
  fullName: string;
  phone: string;
  email?: string | null;
  addressLine: string;
  landmark?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}
