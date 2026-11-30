import { z } from 'zod';

export const USER_ROLES = [
  'SUPER_ADMIN',
  'FINANCE',
  'DELIVERY_BOY',
  'CONSUMER',
] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const UserRole = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  FINANCE: 'FINANCE',
  DELIVERY_BOY: 'DELIVERY_BOY',
  CONSUMER: 'CONSUMER',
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
] as const;
export type LedgerEntryType = (typeof LEDGER_ENTRY_TYPES)[number];
export const LedgerEntryType = {
  MILK_CHARGE: 'MILK_CHARGE',
  ADDON_ORDER_CHARGE: 'ADDON_ORDER_CHARGE',
  P2P_PAYMENT_CREDIT: 'P2P_PAYMENT_CREDIT',
  PAYMENT_REVERSAL_DEBIT: 'PAYMENT_REVERSAL_DEBIT',
  MANUAL_ADJUSTMENT_CREDIT: 'MANUAL_ADJUSTMENT_CREDIT',
  MANUAL_ADJUSTMENT_DEBIT: 'MANUAL_ADJUSTMENT_DEBIT',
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
