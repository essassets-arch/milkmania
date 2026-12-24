'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Banknote,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Droplets,
  ExternalLink,
  FileText,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  Milk,
  Package,
  Search,
  Settings,
  Shield,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getTodayIst, hasAuthority, type AuthoritySectionKey } from '@milkmania/shared';
import {
  customersApi,
  ordersApi,
  p2pApi,
  reviewsApi,
  settingsApi,
  ticketsApi,
  vendorOpsApi,
} from '@/lib/admin-api';
import { useAuth } from '@/lib/auth-context';
import { resolveAdminAsset } from '@/lib/env';
import { SectionGuard } from './SectionGuard';

type BadgeKey =
  | 'pendingCustomers'
  | 'pendingPayments'
  | 'placedOrders'
  | 'openTickets'
  | 'pendingLeakages'
  | 'pendingReviews';

interface NavSubItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  authoritySection?: AuthoritySectionKey;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: BadgeKey;
  permission?: string;
  authoritySection?: AuthoritySectionKey;
  superAdminOnly?: boolean;
  children?: NavSubItem[];
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface PortalLinkItem {
  key: 'store' | 'finance' | 'vendor' | 'delivery';
  label: string;
  subtitle: string;
  prodPath: string;
  devPort: number;
  icon: React.ComponentType<{ className?: string }>;
}

const PORTAL_LINKS: PortalLinkItem[] = [
  {
    key: 'store',
    label: 'Customer Storefront',
    subtitle: 'Public shop, cart & daily milk calendar',
    prodPath: '/',
    devPort: 3003,
    icon: Store,
  },
  {
    key: 'finance',
    label: 'Finance Portal',
    subtitle: 'Payments, ledger, refunds & payroll',
    prodPath: '/finance-panel',
    devPort: 3001,
    icon: IndianRupee,
  },
  {
    key: 'vendor',
    label: 'Vendor Portal',
    subtitle: 'Daily demand, dispatch & leakage review',
    prodPath: '/vendor',
    devPort: 3002,
    icon: ClipboardCheck,
  },
  {
    key: 'delivery',
    label: 'Delivery Partner Portal',
    subtitle: 'Doorstep route, COD & leakage proof',
    prodPath: '/delivery',
    devPort: 3004,
    icon: Truck,
  },
];

function resolvePortalHref(portal: PortalLinkItem): string {
  if (typeof window === 'undefined') return portal.prodPath;
  const { hostname, port, protocol } = window.location;
  if (
    (hostname === 'localhost' || hostname === '127.0.0.1') &&
    port === '3000'
  ) {
    return `${protocol}//${hostname}:${portal.devPort}`;
  }
  return portal.prodPath;
}

const TOP_GROUPS: NavGroup[] = [
  {
    title: 'Core',
    items: [
      { href: '/', label: 'Overview', icon: LayoutDashboard },
      {
        href: '/vendor-ops',
        label: 'Vendor & 0-0 Sheet',
        icon: ClipboardCheck,
        badgeKey: 'pendingLeakages',
        permission: 'MANAGE_VENDOR_OPS',
        authoritySection: 'admin_vendor_ops',
      },
      { href: '/supply', label: 'Incoming Supply', icon: Droplets, permission: 'MANAGE_VENDOR_OPS', authoritySection: 'admin_supply' },
      { href: '/orders', label: 'Extra Orders', icon: ShoppingBag, badgeKey: 'placedOrders', permission: 'MANAGE_ORDERS', authoritySection: 'admin_orders' },
      { href: '/tickets', label: 'Support Tickets', icon: LifeBuoy, badgeKey: 'openTickets', permission: 'MANAGE_TICKETS', authoritySection: 'admin_tickets' },
      { href: '/reviews', label: 'Customer Reviews', icon: Star, badgeKey: 'pendingReviews', permission: 'MANAGE_REVIEWS', authoritySection: 'admin_reviews' },
      { href: '/payments', label: 'Payment Checks', icon: CreditCard, badgeKey: 'pendingPayments', permission: 'VIEW_FINANCE', authoritySection: 'admin_payments' },
    ],
  },
  {
    title: 'Management',
    items: [
      { href: '/customers', label: 'Customers', icon: Users, badgeKey: 'pendingCustomers', permission: 'MANAGE_CUSTOMERS', authoritySection: 'admin_customers' },
      { href: '/delivery-boys', label: 'Delivery Partners', icon: Truck, permission: 'MANAGE_DELIVERY_BOYS', authoritySection: 'admin_delivery_boys' },
      { href: '/salaries', label: 'Salaries & Leave', icon: Wallet, permission: 'MANAGE_SALARIES', authoritySection: 'admin_salaries' },
      { href: '/cod-cash', label: 'COD Cash', icon: Banknote, permission: 'MANAGE_COD_CASH', authoritySection: 'admin_cod_cash' },
      { href: '/zones', label: 'Delivery Areas', icon: MapPin, permission: 'MANAGE_ZONES', authoritySection: 'admin_zones' },
      {
        href: '/catalog',
        label: 'Products',
        icon: Package,
        permission: 'MANAGE_CATALOG',
        authoritySection: 'admin_catalog',
        children: [
          {
            href: '/milk-pouches',
            label: 'Milk Pouches',
            icon: Milk,
            permission: 'MANAGE_CATALOG',
            authoritySection: 'admin_catalog',
          },
          {
            href: '/catalog',
            label: 'Products & Banners',
            icon: Package,
            permission: 'MANAGE_CATALOG',
            authoritySection: 'admin_catalog',
          },
        ],
      },
      { href: '/prepaid-packs', label: 'Prepaid Packs & Pincodes', icon: Wallet, permission: 'MANAGE_CATALOG', authoritySection: 'admin_prepaid_pincodes' },
      { href: '/coupons', label: 'Coupons & Offers', icon: Tag, permission: 'MANAGE_COUPONS', authoritySection: 'admin_coupons' },
    ],
  },
  {
    title: 'Insights',
    items: [{ href: '/finance', label: 'Billing & Finance', icon: IndianRupee, permission: 'VIEW_FINANCE', authoritySection: 'admin_finance' }],
  },
];

const SYSTEM_GROUP: NavGroup[] = [
  {
    title: 'System',
    items: [
      { href: '/authority', label: 'Authority', icon: KeyRound, superAdminOnly: true },
      { href: '/team', label: 'Team & Roles', icon: Shield, permission: 'MANAGE_TEAM_ROLES', authoritySection: 'admin_team' },
      { href: '/policies', label: 'Terms & Rules CMS', icon: FileText, permission: 'MANAGE_POLICY_CMS', authoritySection: 'admin_policies' },
      { href: '/activity', label: 'Activity Log', icon: Activity, permission: 'VIEW_FINANCE', authoritySection: 'admin_activity' },
      { href: '/settings', label: 'Account & Settings', icon: Settings },
    ],
  },
];

const ALL_NAV_ITEMS: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
}> = [...TOP_GROUPS, ...SYSTEM_GROUP].flatMap((g) =>
  g.items.flatMap((item) => (item.children ? item.children : [item])),
);

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

type QuickJumpOption =
  | { kind: 'nav'; href: string; label: string; icon: React.ComponentType<{ className?: string }> }
  | { kind: 'portal'; href: string; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> };

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openSubmenu, setOpenSubmenu] = useState<string | null>(() =>
    isRouteActive(pathname, '/milk-pouches') || isRouteActive(pathname, '/catalog')
      ? 'Products'
      : null,
  );
  const [compactPopup, setCompactPopup] = useState<{
    label: string;
    top: number;
    left: number;
    items: NavSubItem[];
  } | null>(null);
  const compactPopupRef = useRef<HTMLDivElement | null>(null);
  const [portalMenuOpen, setPortalMenuOpen] = useState(false);
  const portalMenuRef = useRef<HTMLDivElement | null>(null);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [activeQuickIdx, setActiveQuickIdx] = useState(0);
  const [badges, setBadges] = useState<Record<BadgeKey, number>>({
    pendingCustomers: 0,
    pendingPayments: 0,
    placedOrders: 0,
    openTickets: 0,
    pendingLeakages: 0,
    pendingReviews: 0,
  });
  const [maintenanceMode, setMaintenanceMode] = useState(false);

  useEffect(() => {
    const onMaint = (ev: Event) => {
      const detail = (ev as CustomEvent<{ maintenanceMode?: boolean }>).detail;
      if (typeof detail?.maintenanceMode === 'boolean') {
        setMaintenanceMode(detail.maintenanceMode);
      }
    };
    window.addEventListener('oh-maintenance-updated', onMaint);
    return () => window.removeEventListener('oh-maintenance-updated', onMaint);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setPortalMenuOpen(false);
    setCompactPopup(null);
    if (isRouteActive(pathname, '/milk-pouches') || isRouteActive(pathname, '/catalog')) {
      setOpenSubmenu('Products');
    }
  }, [pathname]);

  useEffect(() => {
    if (!compactPopup) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        compactPopupRef.current &&
        !compactPopupRef.current.contains(e.target as Node)
      ) {
        setCompactPopup(null);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [compactPopup]);

  useEffect(() => {
    if (!portalMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        portalMenuRef.current &&
        !portalMenuRef.current.contains(e.target as Node)
      ) {
        setPortalMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [portalMenuOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((prev) => {
          const next = !prev;
          if (next) {
            setQuickQuery('');
            setActiveQuickIdx(0);
          }
          return next;
        });
      } else if (e.key === 'Escape') {
        setQuickJumpOpen(false);
        setPortalMenuOpen(false);
        setCompactPopup(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hasPermission = React.useCallback(
    (item: {
      permission?: string;
      authoritySection?: AuthoritySectionKey;
      superAdminOnly?: boolean;
    }): boolean => {
      if (!user) return false;
      if (user.role === 'SUPER_ADMIN') return true;
      if (item.superAdminOnly) return false;
      if (item.authoritySection && user.effectiveAuthority) {
        return hasAuthority(
          user.effectiveAuthority,
          item.authoritySection,
          'READ',
          user.role,
        );
      }
      if (!item.permission) return true;
      return Boolean(user.staffRole?.permissions?.includes(item.permission));
    },
    [user],
  );

  const lastBadgeFetchRef = React.useRef<number>(0);
  const [badgeRefreshSeq, setBadgeRefreshSeq] = useState(0);

  useEffect(() => {
    const onBadgeRefresh = () => {
      lastBadgeFetchRef.current = 0;
      if (user) {
        try {
          window.sessionStorage.removeItem(`organic_hills_admin_badges_v2_${user.id}`);
        } catch {
          // Ignore sessionStorage errors
        }
      }
      setBadgeRefreshSeq((s) => s + 1);
    };
    window.addEventListener('oh-badges-refresh', onBadgeRefresh);
    return () => window.removeEventListener('oh-badges-refresh', onBadgeRefresh);
  }, [user]);

  useEffect(() => {
    if (!user || (user.role !== 'SUPER_ADMIN' && user.role !== 'STAFF')) {
      return;
    }
    const STORAGE_KEY = `organic_hills_admin_badges_v2_${user.id}`;
    const COOLDOWN_MS = 60_000;
    const now = Date.now();
    let lastTs = lastBadgeFetchRef.current;

    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          ts?: number;
          badges?: Partial<Record<BadgeKey, number>>;
          maintenanceMode?: boolean;
        };
        if (typeof parsed.ts === 'number') {
          lastTs = Math.max(lastTs, parsed.ts);
          lastBadgeFetchRef.current = lastTs;
        }
        if (parsed.badges && now - lastTs < COOLDOWN_MS) {
          setBadges((prev) => ({ ...prev, ...parsed.badges }));
          if (typeof parsed.maintenanceMode === 'boolean') {
            setMaintenanceMode(parsed.maintenanceMode);
          }
        }
      }
    } catch {
      // Ignore sessionStorage errors
    }

    if (now - lastTs < COOLDOWN_MS) {
      return;
    }

    lastBadgeFetchRef.current = now;
    const controller = new AbortController();
    const todayIst = getTodayIst();

    const canCustomers = hasPermission({
      permission: 'MANAGE_CUSTOMERS',
      authoritySection: 'admin_customers',
    });
    const canPayments = hasPermission({
      permission: 'VIEW_FINANCE',
      authoritySection: 'admin_payments',
    });
    const canOrders = hasPermission({
      permission: 'MANAGE_ORDERS',
      authoritySection: 'admin_orders',
    });
    const canTickets = hasPermission({
      permission: 'MANAGE_TICKETS',
      authoritySection: 'admin_tickets',
    });
    const canVendorOps = hasPermission({
      permission: 'MANAGE_VENDOR_OPS',
      authoritySection: 'admin_vendor_ops',
    });
    const canReviews = hasPermission({
      permission: 'MANAGE_REVIEWS',
      authoritySection: 'admin_reviews',
    });

    Promise.all([
      canCustomers
        ? customersApi
            .list({ approvalStatus: 'PENDING_APPROVAL', limit: 1 }, controller.signal)
            .catch(() => null)
        : Promise.resolve(null),
      canPayments
        ? p2pApi
            .list({ status: 'PENDING_REVIEW', limit: 1 }, controller.signal)
            .catch(() => null)
        : Promise.resolve(null),
      canOrders
        ? ordersApi
            .list({ status: 'PLACED', limit: 1 }, controller.signal)
            .catch(() => null)
        : Promise.resolve(null),
      canTickets
        ? ticketsApi.list('OPEN', controller.signal).catch(() => null)
        : Promise.resolve(null),
      canVendorOps
        ? vendorOpsApi.getReconciliation(todayIst, controller.signal).catch(() => null)
        : Promise.resolve(null),
      canReviews
        ? reviewsApi.list(controller.signal).catch(() => null)
        : Promise.resolve(null),
      settingsApi.getOperationalRules(controller.signal).catch(() => null),
    ])
      .then(([custRes, payRes, ordRes, ticketRes, vendorRes, revRes, rulesRes]) => {
        const nextBadges: Record<BadgeKey, number> = {
          pendingCustomers: custRes?.meta.total ?? 0,
          pendingPayments: payRes?.meta.total ?? 0,
          placedOrders: ordRes?.meta.total ?? 0,
          openTickets: ticketRes?.items.length ?? 0,
          pendingLeakages: vendorRes?.pendingClaims.length ?? 0,
          pendingReviews:
            revRes?.summary?.pendingCount ??
            revRes?.items.filter((r) => !r.isApproved).length ??
            0,
        };
        const nextMaint = Boolean(rulesRes?.maintenanceMode);
        setBadges(nextBadges);
        if (rulesRes) {
          setMaintenanceMode(nextMaint);
        }
        try {
          window.sessionStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              ts: Date.now(),
              badges: nextBadges,
              maintenanceMode: nextMaint,
            }),
          );
        } catch {
          // Ignore sessionStorage errors
        }
      })
      .catch(() => {
        // Non-blocking attention count fetch
      });
    return () => controller.abort();
  }, [pathname, user, hasPermission, badgeRefreshSeq]);

  const visibleGroups = useMemo(() => {
    return [...TOP_GROUPS, ...SYSTEM_GROUP]
      .map((g) => ({
        ...g,
        items: g.items
          .map((item) => {
            if (!item.children) return item;
            const visibleChildren = item.children.filter((c) => hasPermission(c));
            return { ...item, children: visibleChildren };
          })
          .filter((item) => {
            if (item.children) return item.children.length > 0;
            return hasPermission(item);
          }),
      }))
      .filter((g) => g.items.length > 0);
  }, [hasPermission]);

  const visibleNavItems = useMemo(
    () =>
      visibleGroups.flatMap((g) =>
        g.items.flatMap((item) => (item.children ? item.children : [item])),
      ),
    [visibleGroups],
  );

  const currentPageLabel = useMemo(() => {
    const match = ALL_NAV_ITEMS.find((item) => isRouteActive(pathname, item.href));
    return match?.label ?? 'Overview';
  }, [pathname]);

  const quickJumpOptions = useMemo<QuickJumpOption[]>(() => {
    const q = quickQuery.trim().toLowerCase();
    const navOpts: QuickJumpOption[] = visibleNavItems
      .filter((item) => !q || item.label.toLowerCase().includes(q))
      .map((item) => ({
        kind: 'nav',
        href: item.href,
        label: item.label,
        icon: item.icon,
      }));
    const portalOpts: QuickJumpOption[] = PORTAL_LINKS.filter(
      (p) =>
        !q ||
        p.label.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        'portal'.includes(q),
    ).map((p) => ({
      kind: 'portal',
      href: resolvePortalHref(p),
      label: `Open ${p.label}`,
      subtitle: p.subtitle,
      icon: p.icon,
    }));
    return [...navOpts, ...portalOpts];
  }, [quickQuery, visibleNavItems]);

  useEffect(() => {
    setActiveQuickIdx(0);
  }, [quickQuery, quickJumpOpen]);

  const executeQuickOption = (opt: QuickJumpOption) => {
    setQuickJumpOpen(false);
    if (opt.kind === 'portal') {
      window.open(opt.href, '_blank', 'noopener,noreferrer');
    } else {
      router.push(opt.href);
    }
  };

  const handleQuickInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (quickJumpOptions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveQuickIdx((prev) => (prev + 1) % quickJumpOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveQuickIdx((prev) =>
        prev <= 0 ? quickJumpOptions.length - 1 : prev - 1,
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = quickJumpOptions[activeQuickIdx] ?? quickJumpOptions[0];
      if (target) {
        executeQuickOption(target);
      }
    }
  };

  const renderNavGroup = (group: NavGroup, isCompact: boolean) => (
    <div key={group.title} className="space-y-1">
      {!isCompact ? (
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
          {group.title}
        </p>
      ) : null}
      {group.items.map((item) => {
        const Icon = item.icon;
        const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0;

        if (item.children && item.children.length > 0) {
          const childActive = item.children.some((c) => isRouteActive(pathname, c.href));
          const isOpen = openSubmenu === item.label;
          return (
            <div key={item.label} className="space-y-1">
              <button
                type="button"
                aria-expanded={isCompact ? compactPopup?.label === item.label : isOpen}
                title={isCompact ? item.label : undefined}
                onClick={(e) => {
                  if (isCompact) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setCompactPopup((prev) =>
                      prev?.label === item.label
                        ? null
                        : {
                            label: item.label,
                            top: Math.max(12, Math.min(rect.top, window.innerHeight - 160)),
                            left: rect.right + 10,
                            items: item.children!,
                          },
                    );
                  } else {
                    setOpenSubmenu((prev) => (prev === item.label ? null : item.label));
                  }
                }}
                className={`group flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
                  childActive || isOpen
                    ? 'bg-hills-green-soft text-hills-green'
                    : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      childActive || isOpen
                        ? 'text-hills-green'
                        : 'text-hills-muted group-hover:text-hills-text'
                    }`}
                  />
                  {!isCompact ? <span className="truncate">{item.label}</span> : null}
                </span>
                {!isCompact ? (
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                      isOpen ? 'rotate-180 text-hills-green' : 'text-hills-muted'
                    }`}
                  />
                ) : null}
              </button>

              {!isCompact && isOpen ? (
                <div className="ml-3 space-y-1 rounded-xl border border-hills-border bg-hills-canvas/85 p-1.5 shadow-sm">
                  {item.children.map((sub) => {
                    const subActive = isRouteActive(pathname, sub.href);
                    const SubIcon = sub.icon;
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition sm:text-[13px] ${
                          subActive
                            ? 'bg-hills-green text-white shadow-xs'
                            : 'text-hills-secondary hover:bg-white hover:text-hills-text'
                        }`}
                      >
                        <SubIcon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            subActive
                              ? 'text-white'
                              : 'text-hills-green group-hover:text-hills-green'
                          }`}
                        />
                        <span className="truncate">{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        }

        const active = isRouteActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={isCompact ? item.label : undefined}
            className={`group flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium transition ${
              active
                ? 'bg-hills-green-soft text-hills-green'
                : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active
                    ? 'text-hills-green'
                    : 'text-hills-muted group-hover:text-hills-text'
                }`}
              />
              {!isCompact ? <span className="truncate">{item.label}</span> : null}
            </span>
            {!isCompact && badgeCount > 0 ? (
              <span className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full bg-hills-accent/20 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-hills-brown">
                {badgeCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );

  const sidebarContent = (isCompact: boolean) => (
    <div className="no-scrollbar flex h-full flex-col gap-5 overflow-y-auto bg-hills-surface px-3 py-4">
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex items-center justify-between gap-2 px-1">
          <Link href="/" className="flex min-w-0 items-center gap-2.5">
            <img
              src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS Gaay Mata emblem"
              className="h-9 w-9 shrink-0 rounded-lg border border-hills-border bg-white object-contain p-0.5"
            />
            {!isCompact ? (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-hills-text">
                  Organic HILLS™
                </p>
                <p className="truncate text-[10px] font-medium text-hills-green">
                  || सर्वे संतु निरामया ||
                </p>
              </div>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-hills-muted hover:bg-hills-subtle hover:text-hills-text lg:inline-flex"
          >
            {isCompact ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {!isCompact ? (
          <div className="rounded-xl border border-hills-border bg-hills-canvas px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-brown">
              Milk Mania · Super Admin
            </p>
            <p className="text-xs text-hills-muted">Daily operations &amp; control</p>
          </div>
        ) : null}

        <nav aria-label="Primary navigation" className="space-y-5">
          {visibleGroups.map((g) => renderNavGroup(g, isCompact))}
        </nav>
      </div>

      <div className="pt-2">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 p-2.5">
          {!isCompact ? (
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-hills-text">
                {user?.fullName ?? 'Super Admin'}
              </p>
              <p className="truncate text-[11px] text-hills-muted">
                {user?.role === 'STAFF'
                  ? (user.staffRole?.name ?? 'Team Staff')
                  : 'Super Admin'}
              </p>
            </div>
          ) : null}
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-hills-secondary hover:bg-red-50 hover:text-hills-danger"
          >
            <LogOut className="h-4 w-4" />
            {!isCompact ? <span>Sign out</span> : null}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen overflow-x-clip bg-hills-canvas text-hills-text">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-hills-border bg-hills-surface transition-all duration-200 lg:block ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent(collapsed)}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-hills-text/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] border-r border-hills-border bg-hills-surface shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-hills-muted hover:bg-hills-subtle"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent(false)}
          </div>
        </div>
      ) : null}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-hills-border bg-hills-surface/95 px-3 backdrop-blur sm:gap-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex shrink-0 rounded-lg border border-hills-border p-1.5 text-hills-text hover:bg-hills-subtle lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS"
              className="h-7 w-7 shrink-0 rounded-lg border border-hills-border bg-white object-contain p-0.5 lg:hidden"
            />
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden text-hills-muted sm:inline">Super Admin</span>
              <span className="hidden text-hills-muted sm:inline">/</span>
              <span className="truncate font-semibold text-hills-text">
                {currentPageLabel}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {maintenanceMode ? (
              <Link
                href="/settings"
                title="Customer maintenance mode is active — click to manage in Settings"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                <span>Maintenance ON</span>
              </Link>
            ) : null}

            {/* 5-Portal Switcher / Demo Launcher */}
            <div className="relative" ref={portalMenuRef}>
              <button
                type="button"
                onClick={() => setPortalMenuOpen((v) => !v)}
                aria-expanded={portalMenuOpen}
                aria-haspopup="menu"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text transition hover:bg-hills-subtle sm:px-3"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-hills-green" />
                <span className="hidden sm:inline">Portals</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-hills-muted transition ${
                    portalMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {portalMenuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 rounded-2xl border border-hills-border bg-white p-2 shadow-xl"
                >
                  <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-hills-muted">
                    Open Organic HILLS™ Portals
                  </p>
                  <div className="space-y-1">
                    {PORTAL_LINKS.map((portal) => {
                      const PIcon = portal.icon;
                      return (
                        <a
                          key={portal.key}
                          href={resolvePortalHref(portal)}
                          target="_blank"
                          rel="noreferrer"
                          role="menuitem"
                          onClick={() => setPortalMenuOpen(false)}
                          className="flex items-start justify-between gap-2.5 rounded-xl px-2.5 py-2 transition hover:bg-hills-green-soft/60"
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <div className="mt-0.5 rounded-lg bg-hills-canvas p-1.5 text-hills-green">
                              <PIcon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold text-hills-text">
                                {portal.label}
                              </p>
                              <p className="truncate text-[11px] text-hills-muted">
                                {portal.subtitle}
                              </p>
                            </div>
                          </div>
                          <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-hills-muted" />
                        </a>
                      );
                    })}
                  </div>
                  <div className="mt-2 border-t border-hills-border px-2.5 pt-2 text-[10px] leading-snug text-hills-muted">
                    Each portal has its own isolated login session — keep all 5 open side-by-side in one browser.
                  </div>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => {
                setQuickQuery('');
                setActiveQuickIdx(0);
                setQuickJumpOpen(true);
              }}
              aria-label="Quick page jump"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-hills-border bg-hills-canvas/70 px-2.5 py-1.5 text-xs text-hills-secondary transition hover:bg-hills-subtle sm:px-3"
            >
              <Search className="h-3.5 w-3.5 text-hills-muted" />
              <span className="hidden sm:inline">Quick jump...</span>
              <kbd className="hidden rounded border border-hills-border bg-white px-1.5 py-0.5 text-[10px] font-medium text-hills-muted md:inline">
                Ctrl+K
              </kbd>
            </button>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6">
          <SectionGuard>{children}</SectionGuard>
        </main>
      </div>

      {/* Compact Sidebar Sub-Menu Popup */}
      {compactPopup ? (
        <div
          ref={compactPopupRef}
          role="menu"
          aria-label={compactPopup.label}
          style={{ top: compactPopup.top, left: compactPopup.left }}
          className="fixed z-[65] w-56 rounded-2xl border border-hills-border bg-white p-2 shadow-xl"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-hills-muted">
            {compactPopup.label}
          </p>
          <div className="space-y-1">
            {compactPopup.items.map((sub) => {
              const subActive = isRouteActive(pathname, sub.href);
              const SubIcon = sub.icon;
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  role="menuitem"
                  onClick={() => setCompactPopup(null)}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    subActive
                      ? 'bg-hills-green text-white shadow-xs'
                      : 'text-hills-text hover:bg-hills-green-soft/60 hover:text-hills-green'
                  }`}
                >
                  <SubIcon
                    className={`h-4 w-4 shrink-0 ${
                      subActive ? 'text-white' : 'text-hills-green'
                    }`}
                  />
                  <span>{sub.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Quick Jump Command Palette */}
      {quickJumpOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center p-4 pt-20"
          role="dialog"
          aria-modal="true"
          aria-label="Quick page jump"
        >
          <div
            className="fixed inset-0 bg-hills-text/40 backdrop-blur-[1px]"
            onClick={() => setQuickJumpOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-hills-border bg-hills-surface shadow-2xl">
            <div className="flex items-center gap-2 border-b border-hills-border px-3.5 py-2.5">
              <Search className="h-4 w-4 text-hills-muted" />
              <input
                autoFocus
                type="text"
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                onKeyDown={handleQuickInputKeyDown}
                placeholder="Jump to page or portal (↑/↓ and Enter)..."
                className="w-full bg-transparent text-sm text-hills-text placeholder:text-hills-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQuickJumpOpen(false)}
                aria-label="Close quick jump"
                className="rounded p-1 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="no-scrollbar max-h-80 overflow-y-auto p-2">
              {quickJumpOptions.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-hills-muted">
                  No matching pages or portals found.
                </p>
              ) : (
                quickJumpOptions.map((opt, idx) => {
                  const Icon = opt.icon;
                  const isActive = idx === activeQuickIdx;
                  return (
                    <button
                      key={`${opt.kind}-${opt.href}`}
                      type="button"
                      onMouseEnter={() => setActiveQuickIdx(idx)}
                      onClick={() => executeQuickOption(opt)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition ${
                        isActive
                          ? 'bg-hills-green-soft text-hills-green font-semibold'
                          : 'text-hills-text hover:bg-hills-subtle'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </span>
                      {opt.kind === 'portal' ? (
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
            <div className="flex items-center justify-between border-t border-hills-border bg-hills-canvas/60 px-3.5 py-2 text-[11px] text-hills-muted">
              <span>↑ / ↓ to move · Enter to open</span>
              <span>Esc to close</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
