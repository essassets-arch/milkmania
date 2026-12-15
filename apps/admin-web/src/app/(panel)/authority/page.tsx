'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Check,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  IndianRupee,
  KeyRound,
  Layers,
  Lock,
  Pencil,
  PlusCircle,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Truck,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  AUTHORITY_PANELS,
  buildPresetGrant,
  getSectionAccessSummary,
  normalizeAuthorityGrant,
  type AuthorityGrant,
  type AuthorityPanel,
} from '@milkmania/shared';
import { authorityApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type {
  AuthorityOverviewDto,
  AuthorityPanelMatrixDto,
  AuthorityPersonDetailDto,
  AuthoritySectionRowDto,
  AuthorityUpdateItemInput,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type ActionField = 'read' | 'write' | 'edit' | 'delete';
type PeopleFilter = 'all' | 'custom' | 'default' | 'restricted';

const PANEL_ICONS: Record<AuthorityPanel, React.ComponentType<{ className?: string }>> = {
  FINANCE: IndianRupee,
  VENDOR: ClipboardCheck,
  DELIVERY: Truck,
  ADMIN_STAFF: Shield,
};

const ACTION_CONFIG: ReadonlyArray<{
  field: ActionField;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    field: 'read',
    label: 'Read',
    shortLabel: 'Read',
    icon: Eye,
    activeClass: 'border-hills-green bg-hills-green text-white shadow-xs',
  },
  {
    field: 'write',
    label: 'Write',
    shortLabel: 'Write',
    icon: PlusCircle,
    activeClass: 'border-emerald-700 bg-emerald-700 text-white shadow-xs',
  },
  {
    field: 'edit',
    label: 'Edit',
    shortLabel: 'Edit',
    icon: Pencil,
    activeClass: 'border-hills-brown bg-hills-brown text-white shadow-xs',
  },
  {
    field: 'delete',
    label: 'Delete',
    shortLabel: 'Delete',
    icon: Trash2,
    activeClass: 'border-rose-700 bg-rose-700 text-white shadow-xs',
  },
];

export default function AuthorityPage() {
  const { showToast } = useToast();

  const [overview, setOverview] = useState<AuthorityOverviewDto | null>(null);
  const [activePanel, setActivePanel] = useState<AuthorityPanel>('FINANCE');
  const [panelData, setPanelData] = useState<AuthorityPanelMatrixDto | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [personDetail, setPersonDetail] = useState<AuthorityPersonDetailDto | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('all');

  const [loadingPanel, setLoadingPanel] = useState(true);
  const [loadingPerson, setLoadingPerson] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingKeys, setSavingKeys] = useState<Record<string, boolean>>({});
  const [applyingPreset, setApplyingPreset] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Finance member quick create / edit drawer
  const [financeDrawerOpen, setFinanceDrawerOpen] = useState(false);
  const [editingFinanceUserId, setEditingFinanceUserId] = useState<string | null>(null);
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPassword, setFPassword] = useState('');
  const [fActive, setFActive] = useState(true);
  const [showFPass, setShowFPass] = useState(false);
  const [savingFinanceUser, setSavingFinanceUser] = useState(false);
  const financeSubmitLockRef = useRef(false);

  // Debounce people search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await authorityApi.getOverview(signal);
      setOverview(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
    }
  }, []);

  const loadPanel = useCallback(
    async (
      panel: AuthorityPanel,
      search: string,
      filter: PeopleFilter,
      signal?: AbortSignal,
    ) => {
      setLoadingPanel(true);
      setErrorMsg(null);
      try {
        const res = await authorityApi.getPanel(
          panel,
          { search: search || undefined, filter, limit: 100 },
          signal,
        );
        setPanelData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load panel authority settings.',
        );
      } finally {
        setLoadingPanel(false);
      }
    },
    [],
  );

  const loadPerson = useCallback(async (userId: string, signal?: AbortSignal) => {
    setLoadingPerson(true);
    try {
      const res = await authorityApi.getPerson(userId, signal);
      setPersonDetail(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load this person’s authority settings.',
        'error',
      );
      setSelectedUserId(null);
      setPersonDetail(null);
    } finally {
      setLoadingPerson(false);
    }
  }, [showToast]);

  useEffect(() => {
    const c = new AbortController();
    void loadOverview(c.signal);
    return () => c.abort();
  }, [loadOverview]);

  useEffect(() => {
    const c = new AbortController();
    void loadPanel(activePanel, debouncedSearch, peopleFilter, c.signal);
    return () => c.abort();
  }, [activePanel, debouncedSearch, peopleFilter, loadPanel]);

  useEffect(() => {
    if (!selectedUserId) {
      setPersonDetail(null);
      return;
    }
    const c = new AbortController();
    void loadPerson(selectedUserId, c.signal);
    return () => c.abort();
  }, [selectedUserId, loadPerson]);

  const switchPanel = (nextPanel: AuthorityPanel) => {
    if (nextPanel === activePanel) return;
    setActivePanel(nextPanel);
    setSelectedUserId(null);
    setPersonDetail(null);
    setSearchQuery('');
    setDebouncedSearch('');
    setPeopleFilter('all');
  };

  const activeSections: AuthoritySectionRowDto[] = useMemo(() => {
    if (selectedUserId && personDetail) {
      return personDetail.sections;
    }
    return panelData?.sections ?? [];
  }, [selectedUserId, personDetail, panelData]);

  const groupedSections = useMemo(() => {
    const groups: Array<{ group: string; items: AuthoritySectionRowDto[] }> = [];
    const map = new Map<string, AuthoritySectionRowDto[]>();
    for (const sec of activeSections) {
      const list = map.get(sec.group);
      if (list) {
        list.push(sec);
      } else {
        const next = [sec];
        map.set(sec.group, next);
        groups.push({ group: sec.group, items: next });
      }
    }
    return groups;
  }, [activeSections]);

  const impactStats = useMemo(() => {
    const total = activeSections.length;
    let visible = 0;
    let full = 0;
    let readOnly = 0;
    let hidden = 0;
    for (const sec of activeSections) {
      if (!sec.grant.read) {
        hidden += 1;
      } else {
        visible += 1;
        if (sec.summary.label === 'Full Access' || sec.summary.label === 'View Allowed') {
          full += 1;
        } else if (sec.summary.label === 'Read Only') {
          readOnly += 1;
        }
      }
    }
    return { total, visible, full, readOnly, hidden };
  }, [activeSections]);

  const applySectionUpdates = useCallback(
    async (
      updates: AuthorityUpdateItemInput[],
      cellKey: string,
      successMessage: string,
    ) => {
      if (savingKeys[cellKey]) return;

      const prevPanel = panelData;
      const prevPerson = personDetail;
      const updateByKey = new Map(updates.map((u) => [u.sectionKey, u]));

      const patchRows = (rows: AuthoritySectionRowDto[]): AuthoritySectionRowDto[] =>
        rows.map((row) => {
          const req = updateByKey.get(row.key);
          if (!req) return row;
          const nextGrant = normalizeAuthorityGrant(
            {
              read: req.read,
              write: req.write,
              edit: req.edit,
              delete: req.delete,
            },
            row.supported,
            row.grant,
          );
          return {
            ...row,
            grant: nextGrant,
            summary: getSectionAccessSummary(nextGrant, row.supported),
            hasOverride: selectedUserId ? true : row.hasOverride,
          };
        });

      // Optimistic update
      if (selectedUserId && personDetail) {
        setPersonDetail({
          ...personDetail,
          sections: patchRows(personDetail.sections),
        });
      } else if (panelData) {
        setPanelData({
          ...panelData,
          sections: patchRows(panelData.sections),
        });
      }

      setSavingKeys((prev) => ({ ...prev, [cellKey]: true }));
      try {
        if (selectedUserId) {
          const updatedPerson = await authorityApi.updatePerson(selectedUserId, updates);
          setPersonDetail(updatedPerson);
        } else {
          await authorityApi.updatePanel(activePanel, updates);
        }
        showToast(successMessage);
        // Refresh sidebar directory badges & KPI summary silently
        void Promise.all([
          loadOverview(),
          loadPanel(activePanel, debouncedSearch, peopleFilter),
        ]);
      } catch (err) {
        // Rollback optimistic state
        setPanelData(prevPanel);
        setPersonDetail(prevPerson);
        showToast(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not save authority update. Please try again.',
          'error',
        );
      } finally {
        setSavingKeys((prev) => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });
      }
    },
    [
      activePanel,
      debouncedSearch,
      loadOverview,
      loadPanel,
      panelData,
      peopleFilter,
      personDetail,
      savingKeys,
      selectedUserId,
      showToast,
    ],
  );

  const handleToggleButton = (section: AuthoritySectionRowDto, field: ActionField) => {
    if (!section.supported[field]) return;
    const nextValue = !section.grant[field];
    const nextGrant = normalizeAuthorityGrant(
      { [field]: nextValue },
      section.supported,
      section.grant,
    );
    const targetName =
      selectedUserId && personDetail
        ? personDetail.user.fullName
        : `${panelData?.panel.shortLabel ?? 'Panel'} Default`;
    const actionLabel =
      ACTION_CONFIG.find((a) => a.field === field)?.label ?? field;
    void applySectionUpdates(
      [
        {
          sectionKey: section.key,
          read: nextGrant.read,
          write: nextGrant.write,
          edit: nextGrant.edit,
          delete: nextGrant.delete,
        },
      ],
      `${section.key}:${field}`,
      `${targetName} · ${section.label}: ${actionLabel} ${nextValue ? 'enabled' : 'turned off'}.`,
    );
  };

  const handleRowPreset = (
    section: AuthoritySectionRowDto,
    preset: 'FULL' | 'READ_ONLY' | 'NONE',
  ) => {
    const nextGrant: AuthorityGrant = buildPresetGrant(preset, section.supported);
    const labelMap = {
      FULL: 'Full Access',
      READ_ONLY: 'Read Only',
      NONE: 'Hidden',
    };
    const targetName =
      selectedUserId && personDetail
        ? personDetail.user.fullName
        : `${panelData?.panel.shortLabel ?? 'Panel'} Default`;
    void applySectionUpdates(
      [
        {
          sectionKey: section.key,
          read: nextGrant.read,
          write: nextGrant.write,
          edit: nextGrant.edit,
          delete: nextGrant.delete,
        },
      ],
      `${section.key}:preset`,
      `${targetName} · ${section.label} set to ${labelMap[preset]}.`,
    );
  };

  const handleGlobalPreset = async (preset: 'FULL' | 'READ_ONLY' | 'NONE') => {
    if (applyingPreset || activeSections.length === 0) return;
    setApplyingPreset(preset);
    try {
      const updates: AuthorityUpdateItemInput[] = activeSections.map((sec) => {
        const g = buildPresetGrant(preset, sec.supported);
        return {
          sectionKey: sec.key,
          read: g.read,
          write: g.write,
          edit: g.edit,
          delete: g.delete,
        };
      });
      const presetTitle =
        preset === 'FULL'
          ? 'Full Access'
          : preset === 'READ_ONLY'
            ? 'Read Only'
            : 'All Sections Locked';
      const targetName =
        selectedUserId && personDetail
          ? personDetail.user.fullName
          : `${panelData?.panel.label ?? 'Panel'} defaults`;
      await applySectionUpdates(
        updates,
        `global:${preset}`,
        `Applied "${presetTitle}" to ${targetName}.`,
      );
    } finally {
      setApplyingPreset(null);
    }
  };

  const handleConfirmReset = async () => {
    if (!selectedUserId || resetting) return;
    setResetting(true);
    try {
      const res = await authorityApi.resetPerson(selectedUserId);
      setPersonDetail(res);
      setResetDialogOpen(false);
      showToast(
        `${res.user.fullName} now inherits ${panelData?.panel.shortLabel ?? 'Panel'} default rules.`,
      );
      void Promise.all([
        loadOverview(),
        loadPanel(activePanel, debouncedSearch, peopleFilter),
      ]);
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not reset person authority.',
        'error',
      );
    } finally {
      setResetting(false);
    }
  };

  const openAddFinanceMember = () => {
    setEditingFinanceUserId(null);
    setFName('');
    setFPhone('');
    setFEmail('');
    setFPassword('');
    setFActive(true);
    setShowFPass(false);
    setFinanceDrawerOpen(true);
  };

  const openEditFinanceMember = () => {
    if (!personDetail || personDetail.user.panel !== 'FINANCE') return;
    setEditingFinanceUserId(personDetail.user.userId);
    setFName(personDetail.user.fullName);
    setFPhone(personDetail.user.phone);
    setFEmail(personDetail.user.email ?? '');
    setFPassword('');
    setFActive(personDetail.user.isActive);
    setShowFPass(false);
    setFinanceDrawerOpen(true);
  };

  const handleSaveFinanceMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (financeSubmitLockRef.current || savingFinanceUser) return;
    financeSubmitLockRef.current = true;
    setSavingFinanceUser(true);
    try {
      if (editingFinanceUserId) {
        await authorityApi.updateFinanceUser(editingFinanceUserId, {
          fullName: fName.trim(),
          phone: fPhone.trim(),
          email: fEmail.trim() || null,
          isActive: fActive,
          ...(fPassword.trim() ? { password: fPassword } : {}),
        });
        showToast(`Updated Finance member "${fName.trim()}".`);
        setFinanceDrawerOpen(false);
        await Promise.all([
          loadOverview(),
          loadPanel('FINANCE', debouncedSearch, peopleFilter),
          loadPerson(editingFinanceUserId),
        ]);
      } else {
        const created = await authorityApi.createFinanceUser({
          fullName: fName.trim(),
          phone: fPhone.trim(),
          email: fEmail.trim() || undefined,
          password: fPassword,
        });
        showToast(
          `Added Finance member "${created.fullName}". You can now customize their section buttons.`,
        );
        setFinanceDrawerOpen(false);
        await Promise.all([
          loadOverview(),
          loadPanel('FINANCE', debouncedSearch, peopleFilter),
        ]);
        setSelectedUserId(created.id);
      }
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save Finance team member.',
        'error',
      );
    } finally {
      setSavingFinanceUser(false);
      financeSubmitLockRef.current = false;
    }
  };

  const activeTargetLabel =
    selectedUserId && personDetail
      ? personDetail.user.fullName
      : `${panelData?.panel.label ?? 'Panel'} — Default Rules`;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-hills-green-soft text-hills-green">
              <KeyRound className="h-4 w-4" />
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-hills-text">
              Authority
            </h1>
          </div>
          <p className="mt-1 text-sm text-hills-secondary">
            Click Read, Write, Edit, or Delete buttons to control every panel and every person immediately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/activity"
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-semibold text-hills-text transition hover:bg-hills-subtle"
          >
            <History className="h-4 w-4 text-hills-muted" />
            Change History
          </Link>
        </div>
      </div>

      {/* 4 Actionable KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Managed Panels
            </p>
            <Layers className="h-4 w-4 text-hills-green" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {overview?.summary.panelsCount ?? 4}
          </p>
          <p className="mt-0.5 text-xs text-hills-secondary">
            Finance, Vendor, Delivery &amp; Staff
          </p>
        </div>

        <button
          type="button"
          onClick={() => setPeopleFilter('all')}
          className="rounded-2xl border border-hills-border bg-white p-4 text-left shadow-xs transition hover:border-hills-green/50 hover:bg-hills-canvas/40"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Active People
            </p>
            <Users className="h-4 w-4 text-hills-green" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {overview?.summary.activePeopleCount ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-hills-secondary">
            Across all 4 panels
          </p>
        </button>

        <button
          type="button"
          onClick={() => setPeopleFilter('custom')}
          className={`rounded-2xl border p-4 text-left shadow-xs transition ${
            peopleFilter === 'custom'
              ? 'border-hills-green bg-hills-green-soft/40'
              : 'border-hills-border bg-white hover:border-hills-green/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Custom Person Rules
            </p>
            <UserCheck className="h-4 w-4 text-hills-brown" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {overview?.summary.customOverrideUsersCount ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-hills-secondary">
            Click to filter custom accounts
          </p>
        </button>

        <button
          type="button"
          onClick={() => setPeopleFilter('restricted')}
          className={`rounded-2xl border p-4 text-left shadow-xs transition ${
            peopleFilter === 'restricted'
              ? 'border-amber-500 bg-amber-50/70'
              : 'border-hills-border bg-white hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Restricted Sections
            </p>
            <Lock className="h-4 w-4 text-amber-700" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {overview?.summary.restrictedSectionsCount ?? 0}
          </p>
          <p className="mt-0.5 text-xs text-hills-secondary">
            Click to filter restricted accounts
          </p>
        </button>
      </div>

      {/* Panel Switcher Tabs */}
      <div
        role="tablist"
        aria-label="Select panel to manage authority"
        className="grid grid-cols-2 gap-2 rounded-2xl border border-hills-border bg-white p-1.5 shadow-xs lg:grid-cols-4"
      >
        {AUTHORITY_PANELS.map((panelKey) => {
          const Icon = PANEL_ICONS[panelKey];
          const meta = overview?.panels.find((p) => p.panel === panelKey);
          const active = activePanel === panelKey;
          return (
            <button
              key={panelKey}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchPanel(panelKey)}
              className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left transition ${
                active
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate text-sm font-semibold">
                  {meta?.shortLabel ?? panelKey}
                </span>
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  active
                    ? 'bg-white/20 text-white'
                    : 'bg-hills-canvas text-hills-secondary'
                }`}
              >
                {meta?.peopleCount ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {errorMsg ? (
        <ErrorBanner
          message={errorMsg}
          onRetry={() =>
            void loadPanel(activePanel, debouncedSearch, peopleFilter)
          }
        />
      ) : null}

      {/* Main 2-Column Interactive Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_1fr]">
        {/* LEFT COLUMN: Panel Default + People Directory */}
        <aside className="flex flex-col gap-3 rounded-2xl border border-hills-border bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-hills-text">
              {panelData?.panel.shortLabel ?? 'Panel'} People
            </h2>
            {activePanel === 'FINANCE' ? (
              <button
                type="button"
                onClick={openAddFinanceMember}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Member
              </button>
            ) : panelData?.panel.managePeopleHref ? (
              <Link
                href={panelData.panel.managePeopleHref}
                className="inline-flex items-center gap-1 text-xs font-semibold text-hills-green hover:underline"
              >
                <span>{panelData.panel.managePeopleLabel}</span>
                <ExternalLink className="h-3 w-3" />
              </Link>
            ) : null}
          </div>

          {/* Pinned Panel Default Selector */}
          <button
            type="button"
            onClick={() => setSelectedUserId(null)}
            className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
              selectedUserId === null
                ? 'border-hills-green bg-hills-green-soft/60 shadow-xs'
                : 'border-hills-border bg-hills-canvas/60 hover:border-hills-green/50'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-hills-green" />
                <span className="truncate text-sm font-bold text-hills-text">
                  Panel Default Rules
                </span>
              </div>
              <p className="mt-0.5 text-xs text-hills-secondary">
                Applies to all {panelData?.peopleCounts.default ?? 0} people using default rules
              </p>
            </div>
            {selectedUserId === null ? (
              <span className="shrink-0 rounded-full bg-hills-green px-2 py-0.5 text-[10px] font-bold text-white">
                Editing
              </span>
            ) : null}
          </button>

          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search person by name or phone..."
              className="w-full rounded-xl border border-hills-border bg-hills-canvas/40 py-2 pl-9 pr-3 text-xs text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:bg-white focus:outline-none"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: 'all', label: `All (${panelData?.peopleCounts.all ?? 0})` },
                { key: 'custom', label: `Custom (${panelData?.peopleCounts.custom ?? 0})` },
                { key: 'default', label: `Default (${panelData?.peopleCounts.default ?? 0})` },
                {
                  key: 'restricted',
                  label: `Restricted (${panelData?.peopleCounts.restricted ?? 0})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setPeopleFilter(f.key)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  peopleFilter === f.key
                    ? 'bg-hills-text text-white'
                    : 'bg-hills-canvas text-hills-secondary hover:bg-hills-subtle'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* People List */}
          <div className="no-scrollbar max-h-[540px] space-y-1.5 overflow-y-auto pr-0.5">
            {loadingPanel && !panelData ? (
              <TableSkeleton rows={4} cols={1} />
            ) : (panelData?.people.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-dashed border-hills-border p-4 text-center">
                <p className="text-xs font-semibold text-hills-text">
                  No people match this filter
                </p>
                <p className="mt-1 text-[11px] text-hills-muted">
                  {activePanel === 'FINANCE'
                    ? 'Add a Finance team member or clear your search filter.'
                    : 'Try clearing your search or switch the filter to All.'}
                </p>
              </div>
            ) : (
              panelData!.people.map((person) => {
                const isSelected = selectedUserId === person.userId;
                return (
                  <button
                    key={person.userId}
                    type="button"
                    onClick={() => setSelectedUserId(person.userId)}
                    className={`flex w-full items-start justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-hills-green bg-hills-green-soft/50 shadow-xs'
                        : 'border-hills-border bg-white hover:border-hills-green/40 hover:bg-hills-canvas/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            person.isActive ? 'bg-hills-green' : 'bg-hills-muted'
                          }`}
                          title={person.isActive ? 'Active account' : 'Paused account'}
                        />
                        <p className="truncate text-xs font-bold text-hills-text">
                          {person.fullName}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-hills-secondary">
                        {person.subtitle}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {person.hasCustomOverrides ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Custom
                        </span>
                      ) : (
                        <span className="rounded-full bg-hills-canvas px-2 py-0.5 text-[10px] font-medium text-hills-muted">
                          Default
                        </span>
                      )}
                      {person.restrictedCount > 0 ? (
                        <span className="text-[10px] font-semibold text-hills-brown">
                          {person.restrictedCount} limited
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* RIGHT COLUMN: Live Read / Write / Edit / Delete Matrix */}
        <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-hills-border bg-white p-4 shadow-xs sm:p-5">
          {/* Active Target Header */}
          <div className="flex flex-col justify-between gap-3 border-b border-hills-border pb-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-hills-text">
                  {activeTargetLabel}
                </h2>
                {selectedUserId && personDetail ? (
                  <StatusBadge
                    label={
                      personDetail.user.hasCustomOverrides
                        ? 'Custom Authority Active'
                        : 'Using Panel Default'
                    }
                    tone={personDetail.user.hasCustomOverrides ? 'amber' : 'green'}
                  />
                ) : (
                  <StatusBadge label="Panel Baseline" tone="green" />
                )}
              </div>
              <p className="mt-1 text-xs text-hills-secondary">
                {selectedUserId && personDetail
                  ? [
                      personDetail.user.phone,
                      personDetail.user.email,
                      personDetail.user.companyName,
                      personDetail.user.employeeCode,
                      personDetail.user.staffRoleName
                        ? `Role: ${personDetail.user.staffRoleName}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : panelData?.panel.description ??
                    'Configure default section permissions for everyone in this panel.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedUserId &&
              personDetail &&
              personDetail.user.panel === 'FINANCE' ? (
                <button
                  type="button"
                  onClick={openEditFinanceMember}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit Account
                </button>
              ) : null}

              {selectedUserId && personDetail?.user.hasCustomOverrides ? (
                <button
                  type="button"
                  onClick={() => setResetDialogOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset to Default
                </button>
              ) : null}
            </div>
          </div>

          {/* Quick Global Preset Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2 text-xs text-hills-secondary">
              <SlidersHorizontal className="h-3.5 w-3.5 text-hills-green" />
              <span className="font-semibold text-hills-text">Quick Presets:</span>
              <span className="hidden sm:inline">
                Apply to all {activeSections.length} sections at once
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPanel || loadingPerson}
                onClick={() => void handleGlobalPreset('FULL')}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-green/30 bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-green transition hover:bg-hills-green hover:text-white disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {applyingPreset === 'FULL' ? 'Applying...' : 'Full Access'}
              </button>
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPanel || loadingPerson}
                onClick={() => void handleGlobalPreset('READ_ONLY')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-50 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                {applyingPreset === 'READ_ONLY' ? 'Applying...' : 'Read Only'}
              </button>
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPanel || loadingPerson}
                onClick={() => void handleGlobalPreset('NONE')}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                {applyingPreset === 'NONE' ? 'Locking...' : 'Lock All'}
              </button>
            </div>
          </div>

          {/* Section-by-Section Interactive Button Matrix */}
          {(loadingPanel && !panelData) || loadingPerson ? (
            <TableSkeleton rows={6} cols={5} />
          ) : activeSections.length === 0 ? (
            <EmptyState
              title="No sections found"
              description="Select a panel tab above to configure Read, Write, Edit, and Delete access."
            />
          ) : (
            <div className="space-y-5">
              {groupedSections.map(({ group, items }) => (
                <div key={group} className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-hills-muted">
                    {group}
                  </p>

                  {/* Desktop & Tablet Table View */}
                  <div className="hidden overflow-x-auto rounded-xl border border-hills-border md:block">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-hills-border bg-hills-canvas/70 text-[11px] font-bold uppercase tracking-wider text-hills-muted">
                          <th className="px-4 py-2.5">Section</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-2 py-2.5 text-center">Read</th>
                          <th className="px-2 py-2.5 text-center">Write</th>
                          <th className="px-2 py-2.5 text-center">Edit</th>
                          <th className="px-2 py-2.5 text-center">Delete</th>
                          <th className="px-3 py-2.5 text-right">Row</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hills-border">
                        {items.map((sec) => (
                          <tr
                            key={sec.key}
                            className="transition hover:bg-hills-canvas/35"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <p className="font-semibold text-hills-text">
                                  {sec.label}
                                </p>
                                {sec.hasOverride ? (
                                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    Custom
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-0.5 text-xs text-hills-secondary">
                                {sec.description}
                              </p>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3">
                              <StatusBadge
                                label={sec.summary.label}
                                tone={sec.summary.tone}
                              />
                            </td>
                            {ACTION_CONFIG.map((act) => {
                              const Icon = act.icon;
                              const supported = sec.supported[act.field];
                              const active = sec.grant[act.field];
                              const cellKey = `${sec.key}:${act.field}`;
                              const busy = Boolean(
                                savingKeys[cellKey] || savingKeys[`${sec.key}:preset`],
                              );
                              const hint = sec.actionHints?.[act.field];

                              return (
                                <td
                                  key={act.field}
                                  className="whitespace-nowrap px-2 py-3 text-center"
                                >
                                  {supported ? (
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={active}
                                      aria-label={`${sec.label} ${act.label}`}
                                      title={hint ?? `${act.label} in ${sec.label}`}
                                      disabled={busy}
                                      onClick={() => handleToggleButton(sec, act.field)}
                                      className={`inline-flex min-w-[78px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition active:scale-95 disabled:opacity-60 ${
                                        active
                                          ? act.activeClass
                                          : 'border-hills-border bg-white text-hills-muted hover:border-hills-green/60 hover:text-hills-text'
                                      }`}
                                    >
                                      <Icon className="h-3.5 w-3.5 shrink-0" />
                                      <span>{act.shortLabel}</span>
                                    </button>
                                  ) : (
                                    <span
                                      className="inline-block text-xs text-hills-muted/60"
                                      title="Not applicable for this section"
                                    >
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
                            <td className="whitespace-nowrap px-3 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleRowPreset(sec, 'FULL')}
                                  className="rounded-md border border-hills-border bg-white px-2 py-1 text-[11px] font-semibold text-hills-green hover:bg-hills-green-soft"
                                  title="Enable all available actions for this section"
                                >
                                  All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRowPreset(sec, 'READ_ONLY')}
                                  className="rounded-md border border-hills-border bg-white px-2 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-50"
                                  title="Allow Read Only for this section"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRowPreset(sec, 'NONE')}
                                  className="rounded-md border border-hills-border bg-white px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                  title="Hide this section completely"
                                >
                                  Off
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card View (< 768px) */}
                  <div className="space-y-2.5 md:hidden">
                    {items.map((sec) => (
                      <div
                        key={sec.key}
                        className="rounded-xl border border-hills-border bg-hills-canvas/30 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-bold text-hills-text">
                              {sec.label}
                            </p>
                            <p className="mt-0.5 text-xs text-hills-secondary">
                              {sec.description}
                            </p>
                          </div>
                          <StatusBadge
                            label={sec.summary.label}
                            tone={sec.summary.tone}
                          />
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {ACTION_CONFIG.map((act) => {
                            const Icon = act.icon;
                            const supported = sec.supported[act.field];
                            const active = sec.grant[act.field];
                            if (!supported) return null;
                            return (
                              <button
                                key={act.field}
                                type="button"
                                role="switch"
                                aria-checked={active}
                                onClick={() => handleToggleButton(sec, act.field)}
                                className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                                  active
                                    ? act.activeClass
                                    : 'border-hills-border bg-white text-hills-muted'
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{act.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Live Impact Footer Bar */}
          {activeSections.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 px-4 py-2.5 text-xs">
              <p className="text-hills-secondary">
                <strong className="text-hills-text">Live Effect:</strong>{' '}
                {impactStats.visible} of {impactStats.total} sections visible ·{' '}
                {impactStats.full} full access · {impactStats.readOnly} read-only ·{' '}
                {impactStats.hidden} hidden
              </p>
              <span className="text-[11px] font-medium text-hills-green">
                Changes apply immediately — no sign-out required
              </span>
            </div>
          ) : null}
        </section>
      </div>

      {/* Add / Edit Finance Team Member Drawer */}
      <SlideOverDrawer
        open={financeDrawerOpen}
        onClose={() => setFinanceDrawerOpen(false)}
        title={
          editingFinanceUserId
            ? 'Edit Finance Team Member'
            : 'Add Finance Team Member'
        }
      >
        <form
          onSubmit={handleSaveFinanceMember}
          autoComplete="off"
          className="space-y-4"
        >
          <div>
            <label htmlFor="fin-name" className="block text-sm font-medium">
              Full Name *
            </label>
            <input
              id="fin-name"
              type="text"
              required
              value={fName}
              onChange={(e) => setFName(e.target.value)}
              placeholder="e.g. Priya Sharma"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fin-phone" className="block text-sm font-medium">
                Phone *
              </label>
              <input
                id="fin-phone"
                type="tel"
                required
                value={fPhone}
                onChange={(e) => setFPhone(e.target.value)}
                placeholder="+919876543210"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="fin-email" className="block text-sm font-medium">
                Email
              </label>
              <input
                id="fin-email"
                type="email"
                value={fEmail}
                onChange={(e) => setFEmail(e.target.value)}
                placeholder="priya@organichills.in"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="fin-pass" className="block text-sm font-medium">
              {editingFinanceUserId
                ? 'Reset Password (optional, min 8 characters)'
                : 'Password * (min 8 characters)'}
            </label>
            <div className="relative mt-1">
              <input
                id="fin-pass"
                type={showFPass ? 'text' : 'password'}
                autoComplete="new-password"
                required={!editingFinanceUserId}
                minLength={editingFinanceUserId ? undefined : 8}
                placeholder={
                  editingFinanceUserId ? 'Leave blank to keep current password' : ''
                }
                value={fPassword}
                onChange={(e) => setFPassword(e.target.value)}
                className="w-full rounded-xl border border-hills-border py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowFPass((v) => !v)}
                aria-label={showFPass ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted hover:text-hills-text"
              >
                {showFPass ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          {editingFinanceUserId ? (
            <label className="flex items-center gap-2 rounded-xl border border-hills-border px-3 py-2.5 text-sm">
              <input
                type="checkbox"
                checked={fActive}
                onChange={(e) => setFActive(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green"
              />
              <span>Account is active (uncheck to pause sign-in)</span>
            </label>
          ) : null}
          <button
            type="submit"
            disabled={savingFinanceUser}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {savingFinanceUser
              ? 'Saving...'
              : editingFinanceUserId
                ? 'Save Changes'
                : 'Create Finance Account'}
          </button>
        </form>
      </SlideOverDrawer>

      {/* Reset to Panel Default Confirmation */}
      <ConfirmDialog
        open={resetDialogOpen}
        title="Reset to Panel Default?"
        description={
          personDetail
            ? `Remove all custom authority overrides for ${personDetail.user.fullName}? They will immediately follow the ${panelData?.panel.label ?? 'Panel'} default rules.`
            : ''
        }
        confirmLabel="Reset to Default"
        tone="primary"
        isSubmitting={resetting}
        onClose={() => setResetDialogOpen(false)}
        onConfirm={() => void handleConfirmReset()}
      />
    </div>
  );
}
