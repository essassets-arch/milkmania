import type {
  AddonOrderStatus,
  CodSourceType,
  CustomerApprovalStatus,
  DeliveryStatus,
  LeakageClaimStatus,
  LedgerEntryType,
  P2pPaymentStatus,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  SalaryMode,
  SalaryStatementStatus,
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
  VENDOR: 'Milk Vendor',
  STAFF: 'Operations Staff',
};

export const LEAKAGE_STATUS_LABELS: Record<LeakageClaimStatus, string> = {
  PENDING_REVIEW: 'Waiting for check',
  APPROVED: 'Approved',
  REJECTED: 'Not approved',
};

export const SALARY_MODE_LABELS: Record<SalaryMode, string> = {
  PER_LITRE: 'Per litre delivered',
  PERCENTAGE: 'Percentage of delivered value',
};

export const SALARY_STATUS_LABELS: Record<SalaryStatementStatus, string> = {
  DRAFT: 'Calculated',
  APPROVED: 'Ready to pay',
  PAID: 'Paid',
};

export const COD_SOURCE_LABELS: Record<CodSourceType, string> = {
  MILK_BILL: 'Milk cash collection',
  PRODUCT_ORDER: 'Order cash collection',
};

export const PARTNER_CASH_ENTRY_TYPE_LABELS: Record<PartnerCashEntryType, string> = {
  ADVANCE: 'Salary Advance',
  CHANGE_FLOAT: 'Change Float',
  EXPENSE_ALLOWANCE: 'Fuel / Expense Cash',
  BONUS_HANDOUT: 'Bonus Handout',
  REPAYMENT: 'Advance Repaid',
  SALARY_DEDUCTION: 'Salary Deduction',
};

export const PARTNER_CASH_PAYMENT_MODE_LABELS: Record<PartnerCashPaymentMode, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  BANK_TRANSFER: 'Bank Transfer',
  SALARY_DEDUCTION: 'Salary Deduction',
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
  PREPAID_PACK_PURCHASE: 'Prepaid saver pack',
  PREPAID_PACK_BONUS: 'Saver pack bonus',
  REFUND_CREDIT: 'Order refund',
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
  AUTHORITY_DENIED:
    'Your Super Admin has restricted this action for your account.',
  AUTHORITY_READ_DENIED:
    'Your Super Admin has turned off viewing for this section.',
  AUTHORITY_WRITE_DENIED:
    'Your account is in view-only mode here. Adding new entries is turned off by Super Admin.',
  AUTHORITY_EDIT_DENIED:
    'Editing or approving in this section is currently turned off by Super Admin.',
  AUTHORITY_DELETE_DENIED:
    'Removing entries in this section is currently turned off by Super Admin.',
  CANNOT_RESTRICT_SUPER_ADMIN:
    'Super Admin accounts always retain full authority and cannot be restricted.',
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
  CUTOFF_PASSED:
    'Changes for tomorrow must be saved before 7:00 PM today.',
  ALLOCATION_EXCEEDS_BATCH:
    'Total assigned pouches cannot be more than the imported milk batch.',
  LEAKAGE_EXCEEDS_ALLOCATION:
    'Reported leakage cannot be more than your assigned pouches for the day.',
  LEAKAGE_ALREADY_REVIEWED: 'This leakage report has already been reviewed.',
  COD_HANDOVER_EXCEEDS_BALANCE:
    'Cash handover amount cannot be more than the cash held by this delivery partner.',
  REPAYMENT_EXCEEDS_ADVANCE:
    'Repayment amount cannot be more than the partner’s current outstanding advance balance.',
  CASH_ENTRY_ALREADY_VOIDED: 'This cash note entry has already been cancelled.',
  CASH_ENTRY_LOCKED_BY_PAYROLL:
    'This entry is linked to a paid salary statement and cannot be cancelled.',
  SUBSTITUTE_SAME_AS_ABSENT:
    'Please choose a different delivery partner as the leave substitute.',
  OVERLAPPING_SUBSTITUTION:
    'A substitute delivery partner is already assigned for those dates.',
  COUPON_INVALID: 'This coupon code is not valid or has been disabled.',
  COUPON_EXPIRED: 'This coupon code is no longer active.',
  COUPON_MIN_NOT_MET:
    'Add a little more to your cart to reach the minimum amount for this coupon.',
  COUPON_LIMIT_REACHED: 'This coupon has reached its maximum usage limit.',
  MIN_ORDER_QTY_NOT_MET:
    'One of the items in your cart requires a higher minimum quantity.',
  MIN_ORDER_AMOUNT_NOT_MET:
    'Your cart total is below the minimum order amount for one of the selected items.',
  COD_NOT_ALLOWED:
    'Cash on Delivery is not available for one or more items in your cart. Please pay online.',
  PARTIAL_COD_NOT_ALLOWED:
    'Partial Cash on Delivery is not enabled for one or more items in your cart.',
  OTP_INVALID: 'That verification code did not match. Please try again.',
  OTP_EXPIRED: 'This verification code has expired. Please request a new one.',
  OTP_ATTEMPTS_EXCEEDED:
    'Too many wrong codes entered. Please request a fresh verification code.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
};

export const PRODUCT_CATEGORY_LABELS: Record<string, string> = {
  MILK: 'Daily Milk',
  DAIRY: 'Dairy & Ghee',
  VEGETABLES: 'Fresh Vegetables',
  FRUITS: 'Farm Fruits',
  SEASONAL: 'Seasonal Specials',
};

export const VENDOR_PRODUCT_CATEGORY_LABELS: Record<string, string> = {
  MILK: 'Milk',
  GHEE: 'Desi Ghee',
  VEGETABLES: 'Vegetables',
  FRUITS: 'Fruits',
  SEASONAL_FRUITS: 'Seasonal Fruits',
  DAIRY: 'Dairy & Paneer',
  OTHER: 'Other Organic Produce',
};

export const VENDOR_CATEGORY_DEFAULT_PRODUCT_NAMES: Record<string, string> = {
  MILK: 'Fresh Farm Milk',
  GHEE: 'A2 Desi Ghee',
  VEGETABLES: 'Fresh Organic Vegetables',
  FRUITS: 'Fresh Farm Fruits',
  SEASONAL_FRUITS: 'Seasonal Fruit',
  DAIRY: 'Fresh Paneer / Curd',
  OTHER: 'Organic Produce',
};

export const VENDOR_WEIGHT_PRESETS: Record<string, readonly string[]> = {
  MILK: ['500 ml', '1 Litre', '2 Litre', '5 Litre Can'],
  GHEE: ['250 ml', '500 ml', '1 Litre', '2 Litre'],
  VEGETABLES: ['250 g', '500 g', '1 kg', '2 kg', '5 kg', '1 Bunch'],
  FRUITS: ['250 g', '500 g', '1 kg', '2 kg', '5 kg', '1 Dozen'],
  SEASONAL_FRUITS: ['500 g', '1 kg', '2 kg', '5 kg', '1 Dozen', '1 Box'],
  DAIRY: ['200 g', '250 g', '500 g', '1 kg', '1 Pack'],
  OTHER: ['250 g', '500 g', '1 kg', '500 ml', '1 Litre', '1 Pack'],
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASHFREE_ONLINE: 'Online Payment',
  COD: 'Cash on Delivery',
  PARTIAL_COD: 'Partial COD (Advance + Cash)',
};

export const PAYMENT_GATEWAY_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Waiting for Payment',
  PAID: 'Paid Online',
  PARTIALLY_PAID: 'Advance Paid (Cash Due)',
  FAILED: 'Payment Failed',
  REFUNDED: 'Refunded',
};

export const TICKET_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In Progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};

export const STAFF_PERMISSION_LABELS: Record<string, string> = {
  MANAGE_CUSTOMERS: 'Manage Customers',
  MANAGE_DELIVERY_BOYS: 'Manage Delivery Partners',
  MANAGE_ZONES: 'Manage Delivery Areas',
  MANAGE_CATALOG: 'Manage Products & Banners',
  MANAGE_ORDERS: 'Manage Extra Orders',
  MANAGE_COUPONS: 'Manage Coupons & Offers',
  MANAGE_VENDOR_OPS: 'Vendor & 0-0 Reconciliation',
  MANAGE_COD_CASH: 'COD Cash Tracker',
  MANAGE_SALARIES: 'Salaries & Leave Cover',
  MANAGE_TICKETS: 'Support Tickets',
  MANAGE_REVIEWS: 'Customer Reviews',
  MANAGE_POLICY_CMS: 'Terms & Rules CMS',
  VIEW_FINANCE: 'View Billing & Finance',
  MANAGE_TEAM_ROLES: 'Manage Team Roles',
};
export const ERROR_MESSAGES = PLAIN_ERROR_MESSAGES;

export function getPlainErrorMessage(code?: string, fallback?: string): string {
  if (!code) {
    return fallback ?? PLAIN_ERROR_MESSAGES.INTERNAL_ERROR!;
  }
  return PLAIN_ERROR_MESSAGES[code] ?? fallback ?? PLAIN_ERROR_MESSAGES.INTERNAL_ERROR!;
}
