import { z } from 'zod';
import type { StaffPermission, UserRole } from './enums';

export const AUTHORITY_SYNC_CHANNEL = 'oh-authority-sync-v1' as const;
export const AUTHORITY_SYNC_STORAGE_KEY = 'oh_authority_sync_v1' as const;

export const AUTHORITY_PANELS = [
  'FINANCE',
  'VENDOR',
  'DELIVERY',
  'ADMIN_STAFF',
] as const;

export type AuthorityPanel = (typeof AUTHORITY_PANELS)[number];

export const AuthorityPanel = {
  FINANCE: 'FINANCE',
  VENDOR: 'VENDOR',
  DELIVERY: 'DELIVERY',
  ADMIN_STAFF: 'ADMIN_STAFF',
} as const satisfies Record<AuthorityPanel, AuthorityPanel>;

export const authorityPanelSchema = z.enum(AUTHORITY_PANELS);

export const AUTHORITY_ACTIONS = ['READ', 'WRITE', 'EDIT', 'DELETE'] as const;
export type AuthorityAction = (typeof AUTHORITY_ACTIONS)[number];

export const AuthorityAction = {
  READ: 'READ',
  WRITE: 'WRITE',
  EDIT: 'EDIT',
  DELETE: 'DELETE',
} as const satisfies Record<AuthorityAction, AuthorityAction>;

export const authorityActionSchema = z.enum(AUTHORITY_ACTIONS);

export interface AuthorityGrant {
  read: boolean;
  write: boolean;
  edit: boolean;
  delete: boolean;
}

export type EffectiveAuthorityMap = Record<string, AuthorityGrant>;

export interface AuthorityPanelMeta {
  key: AuthorityPanel;
  label: string;
  shortLabel: string;
  description: string;
  role: UserRole;
  portalPath: string;
  managePeopleHref?: string;
  managePeopleLabel?: string;
}

export const AUTHORITY_PANEL_META: Record<AuthorityPanel, AuthorityPanelMeta> = {
  FINANCE: {
    key: 'FINANCE',
    label: 'Finance Portal',
    shortLabel: 'Finance',
    description:
      'Control payment checks, partner salaries, cash handovers, refunds, billing, and ledger access for finance team members.',
    role: 'FINANCE',
    portalPath: '/finance-panel',
  },
  VENDOR: {
    key: 'VENDOR',
    label: 'Vendor Portal',
    shortLabel: 'Vendor',
    description:
      'Control daily milk dispatch, leakage checks, delivery areas, customers, and delivery partners for milk vendors.',
    role: 'VENDOR',
    portalPath: '/vendor',
    managePeopleHref: '/vendor-ops',
    managePeopleLabel: 'Manage Vendors',
  },
  DELIVERY: {
    key: 'DELIVERY',
    label: 'Delivery Partner Portal & App',
    shortLabel: 'Delivery Partners',
    description:
      'Control daily delivery routes, extra product orders, new customer onboarding, and earnings visibility for delivery partners.',
    role: 'DELIVERY_BOY',
    portalPath: '/delivery',
    managePeopleHref: '/delivery-boys',
    managePeopleLabel: 'Manage Delivery Partners',
  },
  ADMIN_STAFF: {
    key: 'ADMIN_STAFF',
    label: 'Operations Staff (Admin Panel)',
    shortLabel: 'Operations Staff',
    description:
      'Control exact read, add, edit, and delete permissions across every Admin workspace screen for operations staff accounts.',
    role: 'STAFF',
    portalPath: '/admin',
    managePeopleHref: '/team',
    managePeopleLabel: 'Manage Staff & Roles',
  },
};

export interface AuthoritySectionDefinition {
  key: AuthoritySectionKey;
  panel: AuthorityPanel;
  label: string;
  description: string;
  group: string;
  routes: readonly string[];
  supported: AuthorityGrant;
  defaultGrant: AuthorityGrant;
  legacyStaffPermission?: StaffPermission;
  actionHints?: Partial<Record<'read' | 'write' | 'edit' | 'delete', string>>;
}

export const AUTHORITY_SECTION_KEYS = [
  // Finance Portal
  'finance_overview',
  'finance_payments',
  'finance_accounts',
  'finance_salaries',
  'finance_cod_cash',
  'finance_billing',
  'finance_supply',
  'finance_refunds',
  'finance_ledger',
  'finance_activity',
  // Vendor Portal
  'vendor_dispatch',
  'vendor_alerts',
  'vendor_reconciliation',
  'vendor_zones',
  'vendor_customers',
  'vendor_delivery_boys',
  'vendor_owner',
  'vendor_history',
  // Delivery Partner Portal & App
  'delivery_route',
  'delivery_other_orders',
  'delivery_add_customer',
  'delivery_submissions',
  'delivery_account',
  // Operations Staff (Admin Panel)
  'admin_vendor_ops',
  'admin_supply',
  'admin_orders',
  'admin_tickets',
  'admin_reviews',
  'admin_payments',
  'admin_customers',
  'admin_delivery_boys',
  'admin_salaries',
  'admin_cod_cash',
  'admin_zones',
  'admin_catalog',
  'admin_prepaid_pincodes',
  'admin_coupons',
  'admin_finance',
  'admin_team',
  'admin_policies',
  'admin_activity',
] as const;

export type AuthoritySectionKey = (typeof AUTHORITY_SECTION_KEYS)[number];
export const authoritySectionKeySchema = z.enum(AUTHORITY_SECTION_KEYS);

const READ_ONLY: AuthorityGrant = {
  read: true,
  write: false,
  edit: false,
  delete: false,
};
const READ_WRITE: AuthorityGrant = {
  read: true,
  write: true,
  edit: false,
  delete: false,
};
const READ_EDIT: AuthorityGrant = {
  read: true,
  write: false,
  edit: true,
  delete: false,
};
const READ_WRITE_EDIT: AuthorityGrant = {
  read: true,
  write: true,
  edit: true,
  delete: false,
};
const FULL_GRANT: AuthorityGrant = {
  read: true,
  write: true,
  edit: true,
  delete: true,
};

export const AUTHORITY_SECTIONS: readonly AuthoritySectionDefinition[] = [
  // ======================== FINANCE PORTAL ========================
  {
    key: 'finance_overview',
    panel: 'FINANCE',
    label: 'Overview Dashboard',
    description: 'Daily revenue summary, pending payment count, and receivables snapshot.',
    group: 'Core',
    routes: ['/'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View finance overview metrics' },
  },
  {
    key: 'finance_payments',
    panel: 'FINANCE',
    label: 'Payment Checks',
    description: 'Inspect customer online payment screenshots and approve or reject entries.',
    group: 'Core',
    routes: ['/payments'],
    supported: READ_EDIT,
    defaultGrant: READ_EDIT,
    actionHints: {
      read: 'View payment submissions and screenshots',
      edit: 'Approve or reject submitted payments',
    },
  },
  {
    key: 'finance_accounts',
    panel: 'FINANCE',
    label: 'Customer Accounts',
    description: 'Browse customer balances, monthly milk calendars, and account statements.',
    group: 'Core',
    routes: ['/accounts'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View customer balances and calendars' },
  },
  {
    key: 'finance_salaries',
    panel: 'FINANCE',
    label: 'Partner Salaries',
    description: 'Generate monthly partner salaries, add cash notes, adjust pay, and mark paid.',
    group: 'Management',
    routes: ['/salaries'],
    supported: READ_WRITE_EDIT,
    defaultGrant: READ_WRITE_EDIT,
    actionHints: {
      read: 'View partner salaries and cash notes',
      write: 'Generate salary statements and record cash notes',
      edit: 'Adjust salaries, edit notes, and mark statements paid',
    },
  },
  {
    key: 'finance_cod_cash',
    panel: 'FINANCE',
    label: 'COD Cash Handovers',
    description: 'Track cash held by delivery partners and confirm office cash handovers.',
    group: 'Management',
    routes: ['/cod-cash'],
    supported: READ_WRITE,
    defaultGrant: READ_WRITE,
    actionHints: {
      read: 'View delivery partner cash-in-hand balances',
      write: 'Record confirmed cash handovers',
    },
  },
  {
    key: 'finance_billing',
    panel: 'FINANCE',
    label: 'Billing Calculator',
    description: 'Inspect date-range milk and extra order bills plus monthly statements.',
    group: 'Management',
    routes: ['/billing'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View billing calculations and PDF statements' },
  },
  {
    key: 'finance_supply',
    panel: 'FINANCE',
    label: 'Supply Costs',
    description: 'View incoming farm milk supply entries, volume totals, and daily reconciliation.',
    group: 'Management',
    routes: ['/supply'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View supply costs and reconciliation' },
  },
  {
    key: 'finance_refunds',
    panel: 'FINANCE',
    label: 'Wallet, Refunds & Reports',
    description: 'Review financial analytics, issue customer refunds, and adjust wallet balances.',
    group: 'Insights',
    routes: ['/refunds'],
    supported: READ_WRITE,
    defaultGrant: READ_WRITE,
    actionHints: {
      read: 'View refunds list and financial analytics',
      write: 'Issue customer refunds and wallet adjustments',
    },
  },
  {
    key: 'finance_ledger',
    panel: 'FINANCE',
    label: 'Full Ledger',
    description: 'Inspect complete debit and credit entries across all customer accounts.',
    group: 'Insights',
    routes: ['/ledger'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View full transaction ledger' },
  },
  {
    key: 'finance_activity',
    panel: 'FINANCE',
    label: 'Activity Log',
    description: 'Review system activity history for finance and payment events.',
    group: 'System',
    routes: ['/activity'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View activity log history' },
  },

  // ======================== VENDOR PORTAL ========================
  {
    key: 'vendor_dispatch',
    panel: 'VENDOR',
    label: 'Daily Dispatch & Demand',
    description: 'Check daily milk demand, create import batches, and assign pouches to partners.',
    group: 'Operations',
    routes: ['/'],
    supported: READ_WRITE_EDIT,
    defaultGrant: READ_WRITE_EDIT,
    actionHints: {
      read: 'View daily demand and pouch breakdowns',
      write: 'Record daily milk batches and allocate pouches',
      edit: 'Update batch and partner allocation quantities',
    },
  },
  {
    key: 'vendor_alerts',
    panel: 'VENDOR',
    label: 'Live Alerts',
    description: 'Monitor urgent operational alerts and auto-assign unassigned households.',
    group: 'Operations',
    routes: ['/alerts'],
    supported: READ_EDIT,
    defaultGrant: READ_EDIT,
    actionHints: {
      read: 'View live operational alerts',
      edit: 'Auto-assign delivery partners from alerts',
    },
  },
  {
    key: 'vendor_reconciliation',
    panel: 'VENDOR',
    label: '0-0 Sheet & Leakage',
    description: 'Track exact daily dispatch balance, record returns, and review leakage proofs.',
    group: 'Operations',
    routes: ['/reconciliation'],
    supported: READ_EDIT,
    defaultGrant: READ_EDIT,
    actionHints: {
      read: 'View 0-0 reconciliation sheet and leakage photos',
      edit: 'Record returned pouches and approve or reject leakage claims',
    },
  },
  {
    key: 'vendor_zones',
    panel: 'VENDOR',
    label: 'Delivery Areas (Map)',
    description: 'View, draw, edit, and remove delivery areas and serviceable pincodes on the map.',
    group: 'Directory',
    routes: ['/zones'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    actionHints: {
      read: 'View map areas and test location pins',
      write: 'Draw and add new delivery areas',
      edit: 'Edit map shapes, pincodes, and assigned partners',
      delete: 'Remove delivery areas',
    },
  },
  {
    key: 'vendor_customers',
    panel: 'VENDOR',
    label: 'Customers',
    description: 'Manage customer profiles, approvals, status toggles, and daily milk plans.',
    group: 'Directory',
    routes: ['/customers'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    actionHints: {
      read: 'View customer directory and milk calendars',
      write: 'Add new customers',
      edit: 'Edit details, approve or reject, and update milk plans',
      delete: 'Deactivate or remove customers',
    },
  },
  {
    key: 'vendor_delivery_boys',
    panel: 'VENDOR',
    label: 'Delivery Partners',
    description: 'Manage delivery partner accounts, vehicle details, and verification documents.',
    group: 'Directory',
    routes: ['/delivery-boys'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    actionHints: {
      read: 'View delivery partners and uploaded documents',
      write: 'Add new delivery partners and upload documents',
      edit: 'Edit partner profiles and active status',
      delete: 'Remove delivery partners and uploaded documents',
    },
  },
  {
    key: 'vendor_owner',
    panel: 'VENDOR',
    label: 'Owner Command Center',
    description: 'View business totals, extra milk demand, and product margin summaries.',
    group: 'Insights',
    routes: ['/owner'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View owner dashboard metrics and margins' },
  },
  {
    key: 'vendor_history',
    panel: 'VENDOR',
    label: 'Previous Data & History',
    description: 'Review past dispatch batches, daily summaries, and historical demand.',
    group: 'Insights',
    routes: ['/history'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View historical dispatch and demand data' },
  },

  // ======================== DELIVERY PARTNER PORTAL & APP ========================
  {
    key: 'delivery_route',
    panel: 'DELIVERY',
    label: "Today's Route & Deliveries",
    description: 'View doorstep stops, mark delivered, collect cash, report leakage, and order societies.',
    group: 'Field Ops',
    routes: ['/'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    actionHints: {
      read: 'View assigned route stops and pouch totals',
      write: 'Submit leakage proofs, collect cash, and add society groups',
      edit: 'Mark stops delivered, reorder route, and edit society groups',
      delete: 'Delete society groups',
    },
  },
  {
    key: 'delivery_other_orders',
    panel: 'DELIVERY',
    label: 'Other Products Orders',
    description: 'View extra farm product orders on the route and update delivery status.',
    group: 'Field Ops',
    routes: ['/other-orders'],
    supported: READ_EDIT,
    defaultGrant: READ_EDIT,
    actionHints: {
      read: 'View assigned extra product orders',
      edit: 'Mark orders On the Way or Delivered',
    },
  },
  {
    key: 'delivery_add_customer',
    panel: 'DELIVERY',
    label: 'Add Customer',
    description: 'Submit new customer onboarding requests with GPS location from the field.',
    group: 'Onboarding',
    routes: ['/add-customer'],
    supported: READ_WRITE,
    defaultGrant: READ_WRITE,
    actionHints: {
      read: 'Open the Add Customer screen',
      write: 'Submit new customer onboarding requests',
    },
  },
  {
    key: 'delivery_submissions',
    panel: 'DELIVERY',
    label: 'My Requests',
    description: 'Track approval status of customer requests submitted by this partner.',
    group: 'Onboarding',
    routes: ['/submissions'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View submitted customer requests' },
  },
  {
    key: 'delivery_account',
    panel: 'DELIVERY',
    label: 'Earnings & Profile',
    description: 'View monthly salary statements, cash notes, cash-in-hand, and assigned areas.',
    group: 'Account',
    routes: ['/account'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    actionHints: { read: 'View earnings, cash balance, and profile' },
  },

  // ======================== OPERATIONS STAFF (ADMIN PANEL) ========================
  {
    key: 'admin_vendor_ops',
    panel: 'ADMIN_STAFF',
    label: 'Vendor & 0-0 Sheet',
    description: 'Manage milk vendors, daily batches, allocations, returns, and leakage reviews.',
    group: 'Core',
    routes: ['/vendor-ops'],
    supported: READ_WRITE_EDIT,
    defaultGrant: READ_WRITE_EDIT,
    legacyStaffPermission: 'MANAGE_VENDOR_OPS',
    actionHints: {
      read: 'View vendors, demand, alerts, and 0-0 sheets',
      write: 'Add new vendors, batches, and allocations',
      edit: 'Edit vendor profiles, returns, and leakage claims',
    },
  },
  {
    key: 'admin_supply',
    panel: 'ADMIN_STAFF',
    label: 'Incoming Supply',
    description: 'Record and reconcile incoming farm milk supply entries and costs.',
    group: 'Core',
    routes: ['/supply'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_VENDOR_OPS',
    actionHints: {
      read: 'View incoming milk supply logs and reconciliation',
      write: 'Add incoming milk supply entries',
      edit: 'Update supply records',
      delete: 'Remove supply records',
    },
  },
  {
    key: 'admin_orders',
    panel: 'ADMIN_STAFF',
    label: 'Extra Orders',
    description: 'View farm store orders, check product demand, place admin orders, and update statuses.',
    group: 'Core',
    routes: ['/orders'],
    supported: READ_WRITE_EDIT,
    defaultGrant: READ_WRITE_EDIT,
    legacyStaffPermission: 'MANAGE_ORDERS',
    actionHints: {
      read: 'View orders, demand breakdown, and invoices',
      write: 'Create orders on behalf of customers',
      edit: 'Confirm, dispatch, deliver, or cancel orders',
    },
  },
  {
    key: 'admin_tickets',
    panel: 'ADMIN_STAFF',
    label: 'Support Tickets',
    description: 'Read customer support tickets, send replies, and update resolution statuses.',
    group: 'Core',
    routes: ['/tickets'],
    supported: READ_WRITE_EDIT,
    defaultGrant: READ_WRITE_EDIT,
    legacyStaffPermission: 'MANAGE_TICKETS',
    actionHints: {
      read: 'View customer support tickets and threads',
      write: 'Post replies and internal notes on tickets',
      edit: 'Update ticket status and assignment',
    },
  },
  {
    key: 'admin_reviews',
    panel: 'ADMIN_STAFF',
    label: 'Customer Reviews',
    description: 'Inspect customer ratings and photos, approve reviews, and post official replies.',
    group: 'Core',
    routes: ['/reviews'],
    supported: READ_EDIT,
    defaultGrant: READ_EDIT,
    legacyStaffPermission: 'MANAGE_REVIEWS',
    actionHints: {
      read: 'View submitted customer reviews and media',
      edit: 'Approve, hide, or reply to reviews',
    },
  },
  {
    key: 'admin_payments',
    panel: 'ADMIN_STAFF',
    label: 'Payment Checks',
    description: 'Inspect customer online payment screenshots and verification history.',
    group: 'Core',
    routes: ['/payments'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    legacyStaffPermission: 'VIEW_FINANCE',
    actionHints: { read: 'View payment submissions and screenshots' },
  },
  {
    key: 'admin_customers',
    panel: 'ADMIN_STAFF',
    label: 'Customers',
    description: 'Manage households, approvals, delivery partner assignments, and daily milk plans.',
    group: 'Management',
    routes: ['/customers'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_CUSTOMERS',
    actionHints: {
      read: 'View customer directory and monthly calendars',
      write: 'Create new customers',
      edit: 'Edit details, approve/reject, auto-assign, and edit milk plans',
      delete: 'Remove or deactivate customers',
    },
  },
  {
    key: 'admin_delivery_boys',
    panel: 'ADMIN_STAFF',
    label: 'Delivery Partners',
    description: 'Manage delivery partner profiles, pay settings, and verification documents.',
    group: 'Management',
    routes: ['/delivery-boys'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_DELIVERY_BOYS',
    actionHints: {
      read: 'View delivery partners and documents',
      write: 'Add delivery partners and upload documents',
      edit: 'Edit partner details and status',
      delete: 'Remove delivery partners and documents',
    },
  },
  {
    key: 'admin_salaries',
    panel: 'ADMIN_STAFF',
    label: 'Salaries & Leave',
    description: 'Manage leave cover substitutions, monthly salary payouts, and partner cash notes.',
    group: 'Management',
    routes: ['/salaries'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_SALARIES',
    actionHints: {
      read: 'View salaries, leave covers, and cash notes',
      write: 'Generate salaries, add cash notes, and assign leave cover',
      edit: 'Adjust salaries, edit notes, and mark paid',
      delete: 'Remove leave substitutions',
    },
  },
  {
    key: 'admin_cod_cash',
    panel: 'ADMIN_STAFF',
    label: 'COD Cash',
    description: 'Monitor delivery partner cash balances and confirm cash handovers.',
    group: 'Management',
    routes: ['/cod-cash'],
    supported: READ_WRITE,
    defaultGrant: READ_WRITE,
    legacyStaffPermission: 'MANAGE_COD_CASH',
    actionHints: {
      read: 'View partner cash-in-hand balances',
      write: 'Confirm cash handovers',
    },
  },
  {
    key: 'admin_zones',
    panel: 'ADMIN_STAFF',
    label: 'Delivery Areas',
    description: 'Draw and maintain delivery area polygons, pincode links, and assignments.',
    group: 'Management',
    routes: ['/zones'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_ZONES',
    actionHints: {
      read: 'View delivery areas and test map points',
      write: 'Create delivery areas',
      edit: 'Update area boundaries and assignments',
      delete: 'Delete delivery areas',
    },
  },
  {
    key: 'admin_catalog',
    panel: 'ADMIN_STAFF',
    label: 'Milk Pouches, Products & Banners',
    description: 'Manage daily milk pouch prices, farm store products, stock, and home banners.',
    group: 'Management',
    routes: ['/milk-pouches', '/catalog'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_CATALOG',
    actionHints: {
      read: 'View milk pouches, store products, and banners',
      write: 'Add new milk pouches, products, media, and banners',
      edit: 'Update prices, stock, and display order',
      delete: 'Archive or remove catalog items',
    },
  },
  {
    key: 'admin_prepaid_pincodes',
    panel: 'ADMIN_STAFF',
    label: 'Prepaid Packs & Pincodes',
    description: 'Manage prepaid saver pack offers, serviceable pincodes, and area waitlist.',
    group: 'Management',
    routes: ['/prepaid-packs'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_CATALOG',
    actionHints: {
      read: 'View prepaid packs, pincodes, and waitlist',
      write: 'Create prepaid packs and add serviceable pincodes',
      edit: 'Update prepaid pack offers and pincode links',
      delete: 'Remove prepaid packs or pincodes',
    },
  },
  {
    key: 'admin_coupons',
    panel: 'ADMIN_STAFF',
    label: 'Coupons & Offers',
    description: 'Create and manage discount coupons and customer bill vouchers.',
    group: 'Management',
    routes: ['/coupons'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_COUPONS',
    actionHints: {
      read: 'View coupons and customer vouchers',
      write: 'Create coupons and vouchers',
      edit: 'Edit coupon settings and mark vouchers shared',
      delete: 'Delete coupons and vouchers',
    },
  },
  {
    key: 'admin_finance',
    panel: 'ADMIN_STAFF',
    label: 'Billing & Finance',
    description: 'View billing totals, customer accounts, ledger, refunds, and analytics.',
    group: 'Insights',
    routes: ['/finance'],
    supported: READ_WRITE,
    defaultGrant: READ_WRITE,
    legacyStaffPermission: 'VIEW_FINANCE',
    actionHints: {
      read: 'View billing summaries, accounts, ledger, and reports',
      write: 'Issue refunds and wallet adjustments',
    },
  },
  {
    key: 'admin_team',
    panel: 'ADMIN_STAFF',
    label: 'Team & Roles',
    description: 'Manage operations staff roles and sub-user accounts.',
    group: 'System',
    routes: ['/team'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_TEAM_ROLES',
    actionHints: {
      read: 'View staff roles and team members',
      write: 'Create staff roles and add team members',
      edit: 'Update roles, status, and passwords',
      delete: 'Remove roles and team members',
    },
  },
  {
    key: 'admin_policies',
    panel: 'ADMIN_STAFF',
    label: 'Terms, Rules & FAQs',
    description: 'Edit customer terms, delivery rules, refund policies, and help center FAQs.',
    group: 'System',
    routes: ['/policies'],
    supported: FULL_GRANT,
    defaultGrant: FULL_GRANT,
    legacyStaffPermission: 'MANAGE_POLICY_CMS',
    actionHints: {
      read: 'View legal policies and FAQs',
      write: 'Add new FAQs',
      edit: 'Update legal policies and rules',
      delete: 'Delete FAQs',
    },
  },
  {
    key: 'admin_activity',
    panel: 'ADMIN_STAFF',
    label: 'Activity Log',
    description: 'Inspect recorded account, order, payment, and operational changes.',
    group: 'System',
    routes: ['/activity'],
    supported: READ_ONLY,
    defaultGrant: READ_ONLY,
    legacyStaffPermission: 'VIEW_FINANCE',
    actionHints: { read: 'View system activity log' },
  },
] as const;

export const AUTHORITY_SECTIONS_BY_KEY: Record<
  AuthoritySectionKey,
  AuthoritySectionDefinition
> = AUTHORITY_SECTIONS.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<AuthoritySectionKey, AuthoritySectionDefinition>,
);

export function getSectionsForPanel(
  panel: AuthorityPanel,
): readonly AuthoritySectionDefinition[] {
  return AUTHORITY_SECTIONS.filter((s) => s.panel === panel);
}

export function roleToAuthorityPanel(role: UserRole | string): AuthorityPanel | null {
  switch (role) {
    case 'FINANCE':
      return 'FINANCE';
    case 'VENDOR':
      return 'VENDOR';
    case 'DELIVERY_BOY':
      return 'DELIVERY';
    case 'STAFF':
      return 'ADMIN_STAFF';
    default:
      return null;
  }
}

export function authorityPanelToRole(panel: AuthorityPanel): UserRole {
  return AUTHORITY_PANEL_META[panel].role;
}

/**
 * Normalizes a requested grant against a section's supported capabilities
 * and enforces the Read dependency invariant:
 * - Turning ON write, edit, or delete automatically turns ON read.
 * - Turning OFF read (when previously true or explicitly false with no new mutation turned on)
 *   turns OFF write, edit, and delete.
 * - Any action unsupported by the section is clamped to false.
 */
export function normalizeAuthorityGrant(
  input: Partial<AuthorityGrant>,
  supported: AuthorityGrant,
  previous?: AuthorityGrant,
): AuthorityGrant {
  const prev: AuthorityGrant = previous ?? {
    read: false,
    write: false,
    edit: false,
    delete: false,
  };

  let read = input.read !== undefined ? Boolean(input.read) : prev.read;
  let write = input.write !== undefined ? Boolean(input.write) : prev.write;
  let edit = input.edit !== undefined ? Boolean(input.edit) : prev.edit;
  let del = input.delete !== undefined ? Boolean(input.delete) : prev.delete;

  // Clamp to supported capabilities first
  read = supported.read && read;
  write = supported.write && write;
  edit = supported.edit && edit;
  del = supported.delete && del;

  // If caller explicitly turned Read OFF (prev.read was true and input.read === false),
  // cascade OFF to all mutation flags.
  if (input.read === false && prev.read === true) {
    return { read: false, write: false, edit: false, delete: false };
  }

  // If any mutation flag is ON, Read must be ON (when Read is supported).
  if ((write || edit || del) && supported.read) {
    read = true;
  }

  // Final hard invariant: if Read is still OFF, mutations cannot remain ON.
  if (!read) {
    return { read: false, write: false, edit: false, delete: false };
  }

  return { read, write, edit, delete: del };
}

export function grantsEqual(a: AuthorityGrant, b: AuthorityGrant): boolean {
  return (
    a.read === b.read &&
    a.write === b.write &&
    a.edit === b.edit &&
    a.delete === b.delete
  );
}

export function isSectionRestricted(
  grant: AuthorityGrant,
  supported: AuthorityGrant,
): boolean {
  if (supported.read && !grant.read) return true;
  if (supported.write && !grant.write) return true;
  if (supported.edit && !grant.edit) return true;
  if (supported.delete && !grant.delete) return true;
  return false;
}

export function getSectionAccessSummary(
  grant: AuthorityGrant,
  supported: AuthorityGrant,
): {
  label: string;
  tone: 'green' | 'amber' | 'neutral' | 'red';
} {
  if (!grant.read) {
    return { label: 'Hidden', tone: 'red' };
  }

  const hasMutationsSupported =
    supported.write || supported.edit || supported.delete;
  if (!hasMutationsSupported) {
    return { label: 'View Allowed', tone: 'green' };
  }

  const allSupportedEnabled =
    (!supported.read || grant.read) &&
    (!supported.write || grant.write) &&
    (!supported.edit || grant.edit) &&
    (!supported.delete || grant.delete);

  if (allSupportedEnabled) {
    return { label: 'Full Access', tone: 'green' };
  }

  if (!grant.write && !grant.edit && !grant.delete) {
    return { label: 'Read Only', tone: 'amber' };
  }

  const parts: string[] = ['Read'];
  if (grant.write) parts.push('Write');
  if (grant.edit) parts.push('Edit');
  if (grant.delete) parts.push('Delete');
  return { label: parts.join(' + '), tone: 'neutral' };
}

export function buildPresetGrant(
  preset: 'FULL' | 'READ_ONLY' | 'NONE',
  supported: AuthorityGrant,
): AuthorityGrant {
  if (preset === 'NONE') {
    return { read: false, write: false, edit: false, delete: false };
  }
  if (preset === 'READ_ONLY') {
    return { read: supported.read, write: false, edit: false, delete: false };
  }
  return {
    read: supported.read,
    write: supported.write,
    edit: supported.edit,
    delete: supported.delete,
  };
}

export function hasAuthority(
  authorityMap: EffectiveAuthorityMap | null | undefined,
  sectionKey: AuthoritySectionKey,
  action: AuthorityAction,
  role?: UserRole | string | null,
): boolean {
  if (role === 'SUPER_ADMIN') return true;
  if (!authorityMap) {
    const def = AUTHORITY_SECTIONS_BY_KEY[sectionKey];
    if (!def) return false;
    return grantAllowsAction(def.defaultGrant, action);
  }
  const grant = authorityMap[sectionKey];
  if (!grant) return false;
  return grantAllowsAction(grant, action);
}

export function grantAllowsAction(
  grant: AuthorityGrant,
  action: AuthorityAction,
): boolean {
  switch (action) {
    case 'READ':
      return grant.read;
    case 'WRITE':
      return grant.read && grant.write;
    case 'EDIT':
      return grant.read && grant.edit;
    case 'DELETE':
      return grant.read && grant.delete;
    default:
      return false;
  }
}

export function resolveSectionForRoute(
  panel: AuthorityPanel,
  pathname: string,
): AuthoritySectionDefinition | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const panelSections = getSectionsForPanel(panel);

  // Match exact or nested routes, preferring the longest route prefix first
  let bestMatch: { def: AuthoritySectionDefinition; len: number } | null = null;
  for (const def of panelSections) {
    for (const route of def.routes) {
      const normRoute = route.replace(/\/+$/, '') || '/';
      const matches =
        normRoute === '/'
          ? clean === '/' || clean === AUTHORITY_PANEL_META[panel].portalPath
          : clean === normRoute ||
            clean.startsWith(`${normRoute}/`) ||
            clean.endsWith(normRoute) ||
            clean.includes(`${normRoute}/`);
      if (matches && (!bestMatch || normRoute.length > bestMatch.len)) {
        bestMatch = { def, len: normRoute.length };
      }
    }
  }
  return bestMatch?.def ?? null;
}

export const AuthorityGrantUpdateSchema = z.object({
  sectionKey: authoritySectionKeySchema,
  read: z.boolean().optional(),
  write: z.boolean().optional(),
  edit: z.boolean().optional(),
  delete: z.boolean().optional(),
});

export const BulkAuthorityUpdateSchema = z.object({
  updates: z.array(AuthorityGrantUpdateSchema).min(1).max(60),
});
