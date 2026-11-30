import type {
  CustomerApprovalStatus,
  CustomerSubmissionSource,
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

export interface DeliveryStop {
  customerId: string;
  userId: string;
  fullName: string;
  phone: string;
  addressLine: string;
  landmark: string | null;
  latitude: number | null;
  longitude: number | null;
  zone: RouteZoneSummary | null;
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

export interface DeliveryRouteResponse {
  date: string;
  deliveryBoyId: string;
  deliveries: DeliveryStop[];
  customers: DeliveryStop[];
  totalsByPouch: PouchTotal[];
  totalPouches: number;
  totalLitresMl: number;
  activeCustomerCount: number;
  skippedOnLeaveCount: number;
}

export interface SubmittedCustomer {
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
