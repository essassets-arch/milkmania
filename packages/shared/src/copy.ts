import type {
  AddonOrderStatus,
  CustomerApprovalStatus,
  DeliveryStatus,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
} from './enums';

export const BANNED_UI_TERMS = [
  'PENDING_APPROVAL',
  'PENDING_REVIEW',
  'OUT_FOR_DELIVERY',
  'GeoJSON',
  'Point-in-Polygon',
  'RBAC',
  'UUID',
  'Idempotency',
  'Webhook',
  '401',
  '403',
  '500',
  'ERR_BAD_REQUEST',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Admin',
  FINANCE: 'Finance Team',
  DELIVERY_BOY: 'Delivery Partner',
  CONSUMER: 'Customer',
};

export const APPROVAL_STATUS_LABELS: Record<CustomerApprovalStatus, string> = {
  PENDING_APPROVAL: 'Waiting for approval',
  APPROVED: 'Active',
  REJECTED: 'Not approved',
};
export const CUSTOMER_APPROVAL_LABELS = APPROVAL_STATUS_LABELS;

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  SCHEDULED: 'Planned',
  DELIVERED: 'Delivered',
  SKIPPED_LEAVE: 'On leave (skipped)',
  MISSED: 'Missed',
};

export const P2P_STATUS_LABELS: Record<P2pPaymentStatus, string> = {
  PENDING_REVIEW: 'Waiting for check',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
};
export const P2P_PAYMENT_LABELS = P2P_STATUS_LABELS;

export const ORDER_STATUS_LABELS: Record<AddonOrderStatus, string> = {
  PLACED: 'Order placed',
  CONFIRMED: 'Confirmed',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};
export const ADDON_ORDER_LABELS = ORDER_STATUS_LABELS;

export const LEDGER_TYPE_LABELS: Record<LedgerEntryType, string> = {
  MILK_CHARGE: 'Daily milk bill',
  ADDON_ORDER_CHARGE: 'Extra product order',
  P2P_PAYMENT_CREDIT: 'Payment received',
  PAYMENT_REVERSAL_DEBIT: 'Payment updated',
  MANUAL_ADJUSTMENT_CREDIT: 'Account credit',
  MANUAL_ADJUSTMENT_DEBIT: 'Account adjustment',
};
export const LEDGER_ENTRY_LABELS = LEDGER_TYPE_LABELS;

export const PLAIN_ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: 'Please check the highlighted details and try again.',
  UNAUTHORIZED: 'Please sign in to continue.',
  AUTH_REQUIRED: 'Please sign in to continue.',
  INVALID_CREDENTIALS:
    'The phone, email, or password does not match. Please try again.',
  AUTH_INVALID_CREDENTIALS:
    'The phone, email, or password does not match. Please try again.',
  ACCOUNT_INACTIVE: 'Your account is currently inactive. Please contact support.',
  AUTH_INVALID_REFRESH: 'Your sign-in expired. Please sign in again.',
  TOKEN_REUSED: 'Your session ended for your safety. Please sign in again.',
  FORBIDDEN: 'You do not have access to do this.',
  CSRF_INVALID:
    'Your session check expired. Please refresh the page and try again.',
  RATE_LIMITED: 'Too many tries right now. Please wait a bit and try again.',
  NOT_FOUND: 'We could not find what you were looking for.',
  CONFLICT: 'This information is already in use. Please check and try again.',
  RESOURCE_CONFLICT:
    'This information is already in use. Please check and try again.',
  INVALID_REFERENCE: 'Please check the selected details and try again.',
  PAYMENT_ALREADY_REVIEWED: 'This payment has already been reviewed.',
  INVALID_STATE_TRANSITION: 'This action cannot be done right now.',
  INVALID_DATE_RANGE: 'The end date cannot be earlier than the start date.',
  OVERLAPPING_LEAVE:
    'These away dates overlap with an existing leave range.',
  POUCH_INACTIVE: 'One of the selected milk sizes is currently unavailable.',
  CUSTOMER_NOT_APPROVED:
    'Your account is waiting for approval before scheduling deliveries.',
  OUTSIDE_DELIVERY_ZONE:
    'Your selected location is outside our current delivery areas.',
  UPLOAD_INVALID_IMAGE: 'Please upload a valid JPG, PNG, or WebP photo.',
  UPLOAD_REQUIRED: 'Please attach a payment screenshot photo.',
  UPLOAD_TOO_LARGE: 'This photo is too large. Please pick one under 5 MB.',
  DUPLICATE_REQUEST_CONFLICT:
    'This request was already submitted with different details.',
  INSUFFICIENT_STOCK:
    'Some items do not have enough stock left. Please lower the quantity.',
  OUT_OF_STOCK:
    'Some items do not have enough stock left. Please lower the quantity.',
  PRODUCT_UNAVAILABLE: 'One of the selected products is currently unavailable.',
  ORDER_NOT_CANCELLABLE: 'This order can no longer be cancelled.',
  PAYLOAD_TOO_LARGE:
    'The submitted request is too large. Please shorten it and try again.',
  SERVICE_UNAVAILABLE:
    'Our service is getting ready. Please try again in a moment.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
};
export const ERROR_MESSAGES = PLAIN_ERROR_MESSAGES;

export function getPlainErrorMessage(code?: string, fallback?: string): string {
  if (!code) {
    return fallback ?? PLAIN_ERROR_MESSAGES.INTERNAL_ERROR!;
  }
  return PLAIN_ERROR_MESSAGES[code] ?? fallback ?? PLAIN_ERROR_MESSAGES.INTERNAL_ERROR!;
}
