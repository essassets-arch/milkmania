import { z } from 'zod';

export const USER_ROLES = [
  'SUPER_ADMIN',
  'FINANCE',
  'DELIVERY_BOY',
  'CONSUMER',
  'VENDOR',
  'STAFF',
] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const UserRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  FINANCE: 'FINANCE',
  DELIVERY_BOY: 'DELIVERY_BOY',
  CONSUMER: 'CONSUMER',
  VENDOR: 'VENDOR',
  STAFF: 'STAFF',
} as const satisfies Record<UserRole, UserRole>;
export const userRoleSchema = z.enum(USER_ROLES);

export const CUSTOMER_APPROVAL_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
] as const;
export type CustomerApprovalStatus = (typeof CUSTOMER_APPROVAL_STATUSES)[number];
export type ApprovalStatus = CustomerApprovalStatus;
export const ApprovalStatus = {
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const satisfies Record<ApprovalStatus, ApprovalStatus>;
export const CustomerApprovalStatus = ApprovalStatus;
export const customerApprovalStatusSchema = z.enum(CUSTOMER_APPROVAL_STATUSES);

export const CUSTOMER_SUBMISSION_SOURCES = [
  'SELF_REGISTERED',
  'DELIVERY_BOY',
  'SUPER_ADMIN',
] as const;
export type CustomerSubmissionSource = (typeof CUSTOMER_SUBMISSION_SOURCES)[number];
export const CustomerSubmissionSource = {
  SELF_REGISTERED: 'SELF_REGISTERED',
  DELIVERY_BOY: 'DELIVERY_BOY',
  SUPER_ADMIN: 'SUPER_ADMIN',
} as const satisfies Record<CustomerSubmissionSource, CustomerSubmissionSource>;
export const customerSubmissionSourceSchema = z.enum(CUSTOMER_SUBMISSION_SOURCES);

export const DELIVERY_STATUSES = [
  'SCHEDULED',
  'DELIVERED',
  'SKIPPED_LEAVE',
  'MISSED',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DeliveryStatus = {
  SCHEDULED: 'SCHEDULED',
  DELIVERED: 'DELIVERED',
  SKIPPED_LEAVE: 'SKIPPED_LEAVE',
  MISSED: 'MISSED',
} as const satisfies Record<DeliveryStatus, DeliveryStatus>;
export const deliveryStatusSchema = z.enum(DELIVERY_STATUSES);

export const P2P_PAYMENT_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
] as const;
export type P2pPaymentStatus = (typeof P2P_PAYMENT_STATUSES)[number];
export const P2pPaymentStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const satisfies Record<P2pPaymentStatus, P2pPaymentStatus>;
export const p2pPaymentStatusSchema = z.enum(P2P_PAYMENT_STATUSES);

export const LEDGER_ENTRY_TYPES = [
  'MILK_CHARGE',
  'ADDON_ORDER_CHARGE',
  'P2P_PAYMENT_CREDIT',
  'PAYMENT_REVERSAL_DEBIT',
  'MANUAL_ADJUSTMENT_CREDIT',
  'MANUAL_ADJUSTMENT_DEBIT',
  'PREPAID_PACK_PURCHASE',
  'PREPAID_PACK_BONUS',
  'REFUND_CREDIT',
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];
export const LedgerEntryType = {
  MILK_CHARGE: 'MILK_CHARGE',
  ADDON_ORDER_CHARGE: 'ADDON_ORDER_CHARGE',
  P2P_PAYMENT_CREDIT: 'P2P_PAYMENT_CREDIT',
  PAYMENT_REVERSAL_DEBIT: 'PAYMENT_REVERSAL_DEBIT',
  MANUAL_ADJUSTMENT_CREDIT: 'MANUAL_ADJUSTMENT_CREDIT',
  MANUAL_ADJUSTMENT_DEBIT: 'MANUAL_ADJUSTMENT_DEBIT',
  PREPAID_PACK_PURCHASE: 'PREPAID_PACK_PURCHASE',
  PREPAID_PACK_BONUS: 'PREPAID_PACK_BONUS',
  REFUND_CREDIT: 'REFUND_CREDIT',
} as const satisfies Record<LedgerEntryType, LedgerEntryType>;
export const ledgerEntryTypeSchema = z.enum(LEDGER_ENTRY_TYPES);

export const LEDGER_DIRECTIONS = ['DEBIT', 'CREDIT'] as const;
export type LedgerDirection = (typeof LEDGER_DIRECTIONS)[number];
export const LedgerDirection = {
  DEBIT: 'DEBIT',
  CREDIT: 'CREDIT',
} as const satisfies Record<LedgerDirection, LedgerDirection>;
export const ledgerDirectionSchema = z.enum(LEDGER_DIRECTIONS);

export const ADDON_ORDER_STATUSES = [
  'PLACED',
  'CONFIRMED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type AddonOrderStatus = (typeof ADDON_ORDER_STATUSES)[number];
export const AddonOrderStatus = {
  PLACED: 'PLACED',
  CONFIRMED: 'CONFIRMED',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const satisfies Record<AddonOrderStatus, AddonOrderStatus>;
export const addonOrderStatusSchema = z.enum(ADDON_ORDER_STATUSES);

export const CLIENT_TYPES = ['web', 'mobile'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];
export const ClientType = {
  WEB: 'web',
  MOBILE: 'mobile',
} as const satisfies Record<'WEB' | 'MOBILE', ClientType>;

export const SALARY_MODES = ['PER_LITRE', 'PERCENTAGE'] as const;
export type SalaryMode = (typeof SALARY_MODES)[number];
export const SalaryMode = {
  PER_LITRE: 'PER_LITRE',
  PERCENTAGE: 'PERCENTAGE',
} as const satisfies Record<SalaryMode, SalaryMode>;
export const salaryModeSchema = z.enum(SALARY_MODES);

export const LEAKAGE_CLAIM_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
] as const;
export type LeakageClaimStatus = (typeof LEAKAGE_CLAIM_STATUSES)[number];
export const LeakageClaimStatus = {
  PENDING_REVIEW: 'PENDING_REVIEW',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const satisfies Record<LeakageClaimStatus, LeakageClaimStatus>;
export const leakageClaimStatusSchema = z.enum(LEAKAGE_CLAIM_STATUSES);

export const COD_SOURCE_TYPES = ['MILK_BILL', 'PRODUCT_ORDER'] as const;
export type CodSourceType = (typeof COD_SOURCE_TYPES)[number];
export const CodSourceType = {
  MILK_BILL: 'MILK_BILL',
  PRODUCT_ORDER: 'PRODUCT_ORDER',
} as const satisfies Record<CodSourceType, CodSourceType>;
export const codSourceTypeSchema = z.enum(COD_SOURCE_TYPES);

export const SALARY_STATEMENT_STATUSES = ['DRAFT', 'APPROVED', 'PAID'] as const;
export type SalaryStatementStatus = (typeof SALARY_STATEMENT_STATUSES)[number];
export const SalaryStatementStatus = {
  DRAFT: 'DRAFT',
  APPROVED: 'APPROVED',
  PAID: 'PAID',
} as const satisfies Record<SalaryStatementStatus, SalaryStatementStatus>;
export const salaryStatementStatusSchema = z.enum(SALARY_STATEMENT_STATUSES);

export const PRODUCT_CATEGORIES = [
  'MILK',
  'DAIRY',
  'VEGETABLES',
  'FRUITS',
  'SEASONAL',
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];
export const ProductCategory = {
  MILK: 'MILK',
  DAIRY: 'DAIRY',
  VEGETABLES: 'VEGETABLES',
  FRUITS: 'FRUITS',
  SEASONAL: 'SEASONAL',
} as const satisfies Record<ProductCategory, ProductCategory>;
export const productCategorySchema = z.enum(PRODUCT_CATEGORIES);

export const PAYMENT_METHODS = [
  'CASHFREE_ONLINE',
  'COD',
  'PARTIAL_COD',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PaymentMethod = {
  CASHFREE_ONLINE: 'CASHFREE_ONLINE',
  COD: 'COD',
  PARTIAL_COD: 'PARTIAL_COD',
} as const satisfies Record<PaymentMethod, PaymentMethod>;
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);

export const PAYMENT_GATEWAY_STATUSES = [
  'PENDING',
  'PAID',
  'PARTIALLY_PAID',
  'FAILED',
  'REFUNDED',
] as const;
export type PaymentGatewayStatus = (typeof PAYMENT_GATEWAY_STATUSES)[number];
export const PaymentGatewayStatus = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const satisfies Record<PaymentGatewayStatus, PaymentGatewayStatus>;
export const paymentGatewayStatusSchema = z.enum(PAYMENT_GATEWAY_STATUSES);

export const COUPON_TYPES = ['PERCENTAGE', 'FLAT_MINOR'] as const;
export type CouponType = (typeof COUPON_TYPES)[number];
export const CouponType = {
  PERCENTAGE: 'PERCENTAGE',
  FLAT_MINOR: 'FLAT_MINOR',
} as const satisfies Record<CouponType, CouponType>;
export const couponTypeSchema = z.enum(COUPON_TYPES);

export const STAFF_PERMISSIONS = [
  'MANAGE_CUSTOMERS',
  'MANAGE_DELIVERY_BOYS',
  'MANAGE_ZONES',
  'MANAGE_CATALOG',
  'MANAGE_ORDERS',
  'MANAGE_COUPONS',
  'MANAGE_VENDOR_OPS',
  'MANAGE_COD_CASH',
  'MANAGE_SALARIES',
  'MANAGE_TICKETS',
  'MANAGE_REVIEWS',
  'MANAGE_POLICY_CMS',
  'VIEW_FINANCE',
  'MANAGE_TEAM_ROLES',
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];
export const staffPermissionSchema = z.enum(STAFF_PERMISSIONS);

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TicketStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  RESOLVED: 'RESOLVED',
  CLOSED: 'CLOSED',
} as const satisfies Record<TicketStatus, TicketStatus>;
export const ticketStatusSchema = z.enum(TICKET_STATUSES);

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export const TicketPriority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
} as const satisfies Record<TicketPriority, TicketPriority>;
export const ticketPrioritySchema = z.enum(TICKET_PRIORITIES);

export const POLICY_KEYS = [
  'TERMS_AND_CONDITIONS',
  'DELIVERY_RULES',
  'REFUND_POLICY',
] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];
export const policyKeySchema = z.enum(POLICY_KEYS);

export const PARTNER_CASH_ENTRY_TYPES = [
  'ADVANCE',
  'CHANGE_FLOAT',
  'EXPENSE_ALLOWANCE',
  'BONUS_HANDOUT',
  'REPAYMENT',
  'SALARY_DEDUCTION',
] as const;
export type PartnerCashEntryType = (typeof PARTNER_CASH_ENTRY_TYPES)[number];
export const PartnerCashEntryType = {
  ADVANCE: 'ADVANCE',
  CHANGE_FLOAT: 'CHANGE_FLOAT',
  EXPENSE_ALLOWANCE: 'EXPENSE_ALLOWANCE',
  BONUS_HANDOUT: 'BONUS_HANDOUT',
  REPAYMENT: 'REPAYMENT',
  SALARY_DEDUCTION: 'SALARY_DEDUCTION',
} as const satisfies Record<PartnerCashEntryType, PartnerCashEntryType>;
export const partnerCashEntryTypeSchema = z.enum(PARTNER_CASH_ENTRY_TYPES);

export const PARTNER_CASH_PAYMENT_MODES = [
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'SALARY_DEDUCTION',
] as const;
export type PartnerCashPaymentMode = (typeof PARTNER_CASH_PAYMENT_MODES)[number];
export const PartnerCashPaymentMode = {
  CASH: 'CASH',
  UPI: 'UPI',
  BANK_TRANSFER: 'BANK_TRANSFER',
  SALARY_DEDUCTION: 'SALARY_DEDUCTION',
} as const satisfies Record<PartnerCashPaymentMode, PartnerCashPaymentMode>;
export const partnerCashPaymentModeSchema = z.enum(PARTNER_CASH_PAYMENT_MODES);

export const VENDOR_PRODUCT_CATEGORIES = [
  'MILK',
  'GHEE',
  'VEGETABLES',
  'FRUITS',
  'SEASONAL_FRUITS',
  'DAIRY',
  'OTHER',
] as const;
export type VendorProductCategory = (typeof VENDOR_PRODUCT_CATEGORIES)[number];
export const VendorProductCategory = {
  MILK: 'MILK',
  GHEE: 'GHEE',
  VEGETABLES: 'VEGETABLES',
  FRUITS: 'FRUITS',
  SEASONAL_FRUITS: 'SEASONAL_FRUITS',
  DAIRY: 'DAIRY',
  OTHER: 'OTHER',
} as const satisfies Record<VendorProductCategory, VendorProductCategory>;
export const vendorProductCategorySchema = z.enum(VENDOR_PRODUCT_CATEGORIES);
