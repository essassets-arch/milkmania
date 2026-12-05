'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Banknote,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CreditCard,
  Droplets,
  FileText,
  IndianRupee,
  LayoutDashboard,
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
  Tag,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { customersApi, ordersApi, p2pApi, settingsApi } from '@/lib/admin-api';
import { useAuth } from '@/lib/auth-context';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: 'pendingCustomers' | 'pendingPayments' | 'placedOrders';
  permission?: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const TOP_GROUPS: NavGroup[] = [
  {
    title: 'Core',
    items: [
      { href: '/', label: 'Overview', icon: LayoutDashboard },
      { href: '/vendor-ops', label: 'Vendor & 0-0 Sheet', icon: ClipboardCheck, permission: 'MANAGE_VENDOR_OPS' },
      { href: '/supply', label: 'Incoming Supply', icon: Droplets, permission: 'MANAGE_VENDOR_OPS' },
      { href: '/orders', label: 'Extra Orders', icon: ShoppingBag, badgeKey: 'placedOrders', permission: 'MANAGE_ORDERS' },
      { href: '/tickets', label: 'Support Tickets', icon: LifeBuoy, permission: 'MANAGE_TICKETS' },
      { href: '/reviews', label: 'Customer Reviews', icon: Star, permission: 'MANAGE_REVIEWS' },
      { href: '/payments', label: 'Payment Checks', icon: CreditCard, badgeKey: 'pendingPayments', permission: 'VIEW_FINANCE' },
    ],
  },
  {
    title: 'Management',
    items: [
      { href: '/customers', label: 'Customers', icon: Users, badgeKey: 'pendingCustomers', permission: 'MANAGE_CUSTOMERS' },
      { href: '/delivery-boys', label: 'Delivery Partners', icon: Truck, permission: 'MANAGE_DELIVERY_BOYS' },
      { href: '/salaries', label: 'Salaries & Leave', icon: Wallet, permission: 'MANAGE_SALARIES' },
      { href: '/cod-cash', label: 'COD Cash', icon: Banknote, permission: 'MANAGE_COD_CASH' },
      { href: '/zones', label: 'Delivery Areas', icon: MapPin, permission: 'MANAGE_ZONES' },
      { href: '/milk-pouches', label: 'Milk Pouches', icon: Milk, permission: 'MANAGE_CATALOG' },
      { href: '/prepaid-packs', label: 'Prepaid Packs & Pincodes', icon: Wallet, permission: 'MANAGE_CATALOG' },
      { href: '/catalog', label: 'Products & Banners', icon: Package, permission: 'MANAGE_CATALOG' },
      { href: '/coupons', label: 'Coupons & Offers', icon: Tag, permission: 'MANAGE_COUPONS' },
    ],
  },
  {
    title: 'Insights',
    items: [{ href: '/finance', label: 'Billing & Finance', icon: IndianRupee, permission: 'VIEW_FINANCE' }],
  },
];

const SYSTEM_GROUP: NavGroup = {
  title: 'System',
  items: [
    { href: '/team', label: 'Team & Roles', icon: Shield, permission: 'MANAGE_TEAM_ROLES' },
    { href: '/policies', label: 'Terms & Rules CMS', icon: FileText, permission: 'MANAGE_POLICY_CMS' },
    { href: '/activity', label: 'Activity Log', icon: Activity, permission: 'VIEW_FINANCE' },
    { href: '/settings', label: 'Account & Settings', icon: Settings },
  ],
};

const ALL_NAV_ITEMS = [
  ...TOP_GROUPS.flatMap((g) => g.items),
  ...SYSTEM_GROUP.items,
];

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [badges, setBadges] = useState({
    pendingCustomers: 0,
    pendingPayments: 0,
    placedOrders: 0,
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
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickJumpOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickJumpOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const lastBadgeFetchRef = React.useRef<number>(0);

  useEffect(() => {
    if (!user || user.role !== 'SUPER_ADMIN') {
      return;
    }
    const STORAGE_KEY = 'organic_hills_admin_badges_v1';
    const COOLDOWN_MS = 15000;
    const now = Date.now();
    let lastTs = lastBadgeFetchRef.current;

    try {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          ts?: number;
          badges?: {
            pendingCustomers: number;
            pendingPayments: number;
            placedOrders: number;
          };
          maintenanceMode?: boolean;
        };
        if (typeof parsed.ts === 'number') {
          lastTs = Math.max(lastTs, parsed.ts);
          lastBadgeFetchRef.current = lastTs;
        }
        if (parsed.badges && now - lastTs < COOLDOWN_MS) {
          setBadges(parsed.badges);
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
    Promise.all([
      customersApi.list(
        { approvalStatus: 'PENDING_APPROVAL', limit: 1 },
        controller.signal,
      ),
      p2pApi.list({ status: 'PENDING_REVIEW', limit: 1 }, controller.signal),
      ordersApi.list({ status: 'PLACED', limit: 1 }, controller.signal),
      settingsApi.getOperationalRules(controller.signal).catch(() => null),
    ])
      .then(([custRes, payRes, ordRes, rulesRes]) => {
        const nextBadges = {
          pendingCustomers: custRes.meta.total,
          pendingPayments: payRes.meta.total,
          placedOrders: ordRes.meta.total,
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
  }, [pathname, user]);

  const canAccessNavItem = React.useCallback(
    (item: NavItem): boolean => {
      if (!user) return false;
      if (user.role === 'SUPER_ADMIN') return true;
      if (!item.permission) return true;
      return Boolean(user.staffRole?.permissions?.includes(item.permission));
    },
    [user],
  );

  const visibleGroups = useMemo(() => {
    return [...TOP_GROUPS, SYSTEM_GROUP]
      .map((g) => ({
        ...g,
        items: g.items.filter(canAccessNavItem),
      }))
      .filter((g) => g.items.length > 0);
  }, [canAccessNavItem]);

  const visibleNavItems = useMemo(
    () => visibleGroups.flatMap((g) => g.items),
    [visibleGroups],
  );

  const currentPageLabel = useMemo(() => {
    const match = ALL_NAV_ITEMS.find((item) => isRouteActive(pathname, item.href));
    return match?.label ?? 'Overview';
  }, [pathname]);

  const filteredQuickItems = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return visibleNavItems;
    return visibleNavItems.filter((item) =>
      item.label.toLowerCase().includes(q),
    );
  }, [quickQuery, visibleNavItems]);

  const renderNavGroup = (group: NavGroup, isCompact: boolean) => (
    <div key={group.title} className="space-y-1">
      {!isCompact ? (
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
          {group.title}
        </p>
      ) : null}
      {group.items.map((item) => {
        const active = isRouteActive(pathname, item.href);
        const Icon = item.icon;
        const badgeCount = item.badgeKey ? badges[item.badgeKey] : 0;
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
              src="/brand/organic-hills-emblem-square-512.png"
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
            <p className="text-xs text-hills-muted">Daily operations & control</p>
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
              src="/brand/organic-hills-emblem-square-512.png"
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
            <button
              type="button"
              onClick={() => {
                setQuickQuery('');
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

        <main className="mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6">
          {children}
        </main>
      </div>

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
                placeholder="Jump to page (Customers, Areas, Pouches...)"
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
            <div className="max-h-72 overflow-y-auto p-2">
              {filteredQuickItems.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-hills-muted">
                  No matching pages found.
                </p>
              ) : (
                filteredQuickItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.href}
                      type="button"
                      onClick={() => {
                        setQuickJumpOpen(false);
                        router.push(item.href);
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-hills-text hover:bg-hills-green-soft hover:text-hills-green"
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
