'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  IndianRupee,
  KeyRound,
  Layers,
  Loader2,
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
  X,
} from 'lucide-react';
import {
  AUTHORITY_PANELS,
  AUTHORITY_SYNC_CHANNEL,
  AUTHORITY_SYNC_STORAGE_KEY,
  buildPresetGrant,
  getSectionAccessSummary,
  normalizeAuthorityGrant,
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
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

const PANEL_ICONS: Record<AuthorityPanel, React.ComponentType<{ className?: string }>> = {
  FINANCE: IndianRupee,
  VENDOR: ClipboardCheck,
  DELIVERY: Truck,
  ADMIN_STAFF: Shield,
};

const PANEL_DEV_PORTS: Record<AuthorityPanel, number> = {
  FINANCE: 3001,
  VENDOR: 3002,
  DELIVERY: 3004,
  ADMIN_STAFF: 3000,
};

function resolveLivePortalHref(panel: AuthorityPanel, prodPath: string): string {
  if (typeof window === 'undefined') return prodPath;
  const { hostname, port, protocol } = window.location;
  if ((hostname === 'localhost' || hostname === '127.0.0.1') && port === '3000') {
    return `${protocol}//${hostname}:${PANEL_DEV_PORTS[panel]}`;
  }
  return prodPath;
}

function broadcastAuthoritySync(): void {
  if (typeof window === 'undefined') return;
  const stamp = String(Date.now());
  try {
    window.localStorage.setItem(AUTHORITY_SYNC_STORAGE_KEY, stamp);
  } catch {
    // Ignore storage errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(AUTHORITY_SYNC_CHANNEL);
      ch.postMessage({ type: 'authority-updated', ts: stamp });
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
}

const ACTION_CONFIG: ReadonlyArray<{
  field: ActionField;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    field: 'read',
    label: 'Read',
    icon: Eye,
    activeClass:
      'border-hills-green bg-hills-green text-white shadow-xs hover:bg-hills-green-hover',
  },
  {
    field: 'write',
    label: 'Write',
    icon: PlusCircle,
    activeClass:
      'border-emerald-600 bg-emerald-600 text-white shadow-xs hover:bg-emerald-700',
  },
  {
    field: 'edit',
    label: 'Edit',
    icon: Pencil,
    activeClass:
      'border-teal-700 bg-teal-700 text-white shadow-xs hover:bg-teal-800',
  },
  {
    field: 'delete',
    label: 'Delete',
    icon: Trash2,
    activeClass:
      'border-rose-600 bg-rose-600 text-white shadow-xs hover:bg-rose-700',
  },
];

function patchSectionRows(
  rows: AuthoritySectionRowDto[],
  updateByKey: Map<string, AuthorityUpdateItemInput>,
  isPersonTarget: boolean,
): AuthoritySectionRowDto[] {
  return rows.map((row) => {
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
      hasOverride: isPersonTarget ? true : row.hasOverride,
    };
  });
}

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
  const [sectionFilter, setSectionFilter] = useState('');

  const [loadingPanel, setLoadingPanel] = useState(true);
  const [loadingPerson, setLoadingPerson] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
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

  // Concurrency & race-free sequencing refs
  const mutationSeqRef = useRef(0);
  const inFlightMutationsRef = useRef(0);
  const busyKeysRef = useRef<Set<string>>(new Set());
  const sectionSeqRef = useRef<Map<string, number>>(new Map());
  const panelRefreshAbortRef = useRef<AbortController | null>(null);
  const saveResetTimerRef = useRef<number | null>(null);
  const activePanelRef = useRef<AuthorityPanel>(activePanel);
  const selectedUserIdRef = useRef<string | null>(selectedUserId);

  activePanelRef.current = activePanel;
  selectedUserIdRef.current = selectedUserId;

  useEffect(() => {
    return () => {
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current);
      }
      panelRefreshAbortRef.current?.abort();
    };
  }, []);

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
      options: { signal?: AbortSignal; silent?: boolean; expectedSeq?: number } = {},
    ) => {
      const { signal, silent = false, expectedSeq } = options;
      if (!silent) {
        setLoadingPanel(true);
        setErrorMsg(null);
      }
      try {
        const res = await authorityApi.getPanel(
          panel,
          { search: search || undefined, filter, limit: 100 },
          signal,
        );
        // Never overwrite fresher optimistic clicks or switched panels
        if (activePanelRef.current !== panel) return;
        if (
          expectedSeq !== undefined &&
          (mutationSeqRef.current !== expectedSeq || inFlightMutationsRef.current > 0)
        ) {
          // Still safe to refresh people directory counts without touching sections
          setPanelData((prev) =>
            prev && prev.panel.key === panel
              ? { ...prev, people: res.people, peopleCounts: res.peopleCounts, meta: res.meta }
              : res,
          );
          return;
        }
        setPanelData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!silent) {
          setErrorMsg(
            err instanceof ApiClientError
              ? err.userMessage
              : 'Could not load panel authority settings.',
          );
        }
      } finally {
        if (!silent) {
          setLoadingPanel(false);
        }
      }
    },
    [],
  );

  const loadPerson = useCallback(
    async (userId: string, signal?: AbortSignal) => {
      setLoadingPerson(true);
      setMutationError(null);
      try {
        const res = await authorityApi.getPerson(userId, signal);
        if (selectedUserIdRef.current !== userId) return;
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
        if (selectedUserIdRef.current === userId) {
          setLoadingPerson(false);
        }
      }
    },
    [showToast],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadOverview(c.signal);
    return () => c.abort();
  }, [loadOverview]);

  useEffect(() => {
    const c = new AbortController();
    void loadPanel(activePanel, debouncedSearch, peopleFilter, { signal: c.signal });
    return () => c.abort();
  }, [activePanel, debouncedSearch, peopleFilter, loadPanel]);

  useEffect(() => {
    if (!selectedUserId) {
      setPersonDetail(null);
      setLoadingPerson(false);
      return;
    }
    const c = new AbortController();
    void loadPerson(selectedUserId, c.signal);
    return () => c.abort();
  }, [selectedUserId, loadPerson]);

  const switchPanel = (nextPanel: AuthorityPanel) => {
    if (nextPanel === activePanel) return;
    panelRefreshAbortRef.current?.abort();
    sectionSeqRef.current.clear();
    setActivePanel(nextPanel);
    setSelectedUserId(null);
    setPersonDetail(null);
    setSearchQuery('');
    setDebouncedSearch('');
    setPeopleFilter('all');
    setSectionFilter('');
    setMutationError(null);
    setSaveStatus('idle');
  };

  const selectTargetUser = (userId: string | null) => {
    if (userId === selectedUserId) return;
    sectionSeqRef.current.clear();
    setMutationError(null);
    setSaveStatus('idle');
    if (userId === null) {
      setSelectedUserId(null);
      setPersonDetail(null);
    } else {
      setPersonDetail(null);
      setSelectedUserId(userId);
    }
  };

  const activeSections: AuthoritySectionRowDto[] = useMemo(() => {
    if (selectedUserId && personDetail) {
      return personDetail.sections;
    }
    if (!selectedUserId) {
      return panelData?.sections ?? [];
    }
    return [];
  }, [selectedUserId, personDetail, panelData]);

  const filteredSections = useMemo(() => {
    const q = sectionFilter.trim().toLowerCase();
    if (!q) return activeSections;
    return activeSections.filter(
      (sec) =>
        sec.label.toLowerCase().includes(q) ||
        sec.description.toLowerCase().includes(q) ||
        sec.group.toLowerCase().includes(q),
    );
  }, [activeSections, sectionFilter]);

  const groupedSections = useMemo(() => {
    const groups: Array<{ group: string; items: AuthoritySectionRowDto[] }> = [];
    const map = new Map<string, AuthoritySectionRowDto[]>();
    for (const sec of filteredSections) {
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
  }, [filteredSections]);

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

  const scheduleSilentDirectorySync = useCallback(
    (panel: AuthorityPanel, seq: number) => {
      panelRefreshAbortRef.current?.abort();
      const ctrl = new AbortController();
      panelRefreshAbortRef.current = ctrl;
      void Promise.all([
        loadOverview(ctrl.signal),
        loadPanel(panel, debouncedSearch, peopleFilter, {
          signal: ctrl.signal,
          silent: true,
          expectedSeq: seq,
        }),
      ]);
    },
    [debouncedSearch, loadOverview, loadPanel, peopleFilter],
  );

  const applySectionUpdates = useCallback(
    async (
      updates: AuthorityUpdateItemInput[],
      cellKey: string,
      successMessage: string,
    ) => {
      if (busyKeysRef.current.has(cellKey)) return;

      const targetPanel = activePanelRef.current;
      const targetUserId = selectedUserIdRef.current;
      const seq = ++mutationSeqRef.current;

      busyKeysRef.current.add(cellKey);
      inFlightMutationsRef.current += 1;
      panelRefreshAbortRef.current?.abort();
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current);
        saveResetTimerRef.current = null;
      }

      const updateByKey = new Map(updates.map((u) => [u.sectionKey, u]));
      for (const u of updates) {
        sectionSeqRef.current.set(u.sectionKey, seq);
      }

      setMutationError(null);
      setSaveStatus('saving');
      setSavingKeys((prev) => ({ ...prev, [cellKey]: true }));

      // Race-safe functional optimistic update
      if (targetUserId) {
        setPersonDetail((prev) =>
          prev && prev.user.userId === targetUserId
            ? { ...prev, sections: patchSectionRows(prev.sections, updateByKey, true) }
            : prev,
        );
      } else {
        setPanelData((prev) =>
          prev && prev.panel.key === targetPanel
            ? { ...prev, sections: patchSectionRows(prev.sections, updateByKey, false) }
            : prev,
        );
      }

      try {
        if (targetUserId) {
          const updatedPerson = await authorityApi.updatePerson(targetUserId, updates);
          if (selectedUserIdRef.current === targetUserId) {
            if (mutationSeqRef.current === seq) {
              setPersonDetail(updatedPerson);
            } else {
              // Merge only sections whose latest mutation is this request
              const serverByKey = new Map(updatedPerson.sections.map((s) => [s.key, s]));
              setPersonDetail((prev) =>
                prev && prev.user.userId === targetUserId
                  ? {
                      ...prev,
                      user: updatedPerson.user,
                      sections: prev.sections.map((row) =>
                        sectionSeqRef.current.get(row.key) === seq
                          ? (serverByKey.get(row.key) ?? row)
                          : row,
                      ),
                    }
                  : prev,
              );
            }
          }
        } else {
          const updatedPanel = await authorityApi.updatePanel(targetPanel, updates);
          if (activePanelRef.current === targetPanel && updatedPanel.sections) {
            if (mutationSeqRef.current === seq) {
              setPanelData((prev) =>
                prev && prev.panel.key === targetPanel
                  ? { ...prev, sections: updatedPanel.sections! }
                  : prev,
              );
            } else {
              const serverByKey = new Map(updatedPanel.sections.map((s) => [s.key, s]));
              setPanelData((prev) =>
                prev && prev.panel.key === targetPanel
                  ? {
                      ...prev,
                      sections: prev.sections.map((row) =>
                        sectionSeqRef.current.get(row.key) === seq
                          ? (serverByKey.get(row.key) ?? row)
                          : row,
                      ),
                    }
                  : prev,
              );
            }
          }
        }

        broadcastAuthoritySync();
        showToast(successMessage);
        if (mutationSeqRef.current === seq) {
          setSaveStatus('saved');
          saveResetTimerRef.current = window.setTimeout(() => {
            setSaveStatus((cur) => (cur === 'saved' ? 'idle' : cur));
          }, 3000);
        }
      } catch (err) {
        const msg =
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not save authority update. Please try again.';
        setMutationError(msg);
        setSaveStatus('error');
        showToast(msg, 'error');
        // Re-fetch authoritative state from server instead of rolling back stale closures
        if (targetUserId && selectedUserIdRef.current === targetUserId) {
          void loadPerson(targetUserId);
        } else if (activePanelRef.current === targetPanel) {
          void loadPanel(targetPanel, debouncedSearch, peopleFilter, { silent: true });
        }
      } finally {
        busyKeysRef.current.delete(cellKey);
        inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
        setSavingKeys((prev) => {
          const next = { ...prev };
          delete next[cellKey];
          return next;
        });
        if (inFlightMutationsRef.current === 0) {
          scheduleSilentDirectorySync(targetPanel, mutationSeqRef.current);
        }
      }
    },
    [
      debouncedSearch,
      loadPanel,
      loadPerson,
      peopleFilter,
      scheduleSilentDirectorySync,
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
    setMutationError(null);
    try {
      const res = await authorityApi.resetPerson(selectedUserId);
      setPersonDetail(res);
      setResetDialogOpen(false);
      broadcastAuthoritySync();
      showToast(
        `${res.user.fullName} now follows ${panelData?.panel.shortLabel ?? 'Panel'} default rules.`,
      );
      scheduleSilentDirectorySync(activePanel, ++mutationSeqRef.current);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not reset person authority.';
      setMutationError(msg);
      showToast(msg, 'error');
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
        broadcastAuthoritySync();
        showToast(`Updated Finance member "${fName.trim()}".`);
        setFinanceDrawerOpen(false);
        await Promise.all([
          loadOverview(),
          loadPanel('FINANCE', debouncedSearch, peopleFilter, { silent: true }),
          loadPerson(editingFinanceUserId),
        ]);
      } else {
        const created = await authorityApi.createFinanceUser({
          fullName: fName.trim(),
          phone: fPhone.trim(),
          email: fEmail.trim() || undefined,
          password: fPassword,
        });
        broadcastAuthoritySync();
        showToast(
          `Added Finance member "${created.fullName}". You can now set their section access.`,
        );
        setFinanceDrawerOpen(false);
        await Promise.all([
          loadOverview(),
          loadPanel('FINANCE', debouncedSearch, peopleFilter, { silent: true }),
        ]);
        selectTargetUser(created.id);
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

  const portalHref = panelData
    ? resolveLivePortalHref(activePanel, panelData.panel.portalPath)
    : null;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-hills-green-soft text-hills-green">
              <KeyRound className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-hills-text sm:text-2xl">
                Authority Control
              </h1>
              <p className="text-xs text-hills-secondary sm:text-sm">
                Toggle Read, Write, Edit, or Delete for any portal or team member — changes take effect live.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {portalHref && activePanel !== 'ADMIN_STAFF' ? (
            <a
              href={portalHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-green/30 bg-hills-green-soft/60 px-3.5 py-2 text-xs font-semibold text-hills-green transition hover:bg-hills-green hover:text-white"
            >
              <span>Open {panelData?.panel.shortLabel} Portal</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}
          <Link
            href="/activity"
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-text transition hover:bg-hills-subtle"
          >
            <History className="h-3.5 w-3.5 text-hills-muted" />
            Change History
          </Link>
        </div>
      </div>

      {/* 4 Compact Clickable KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-white px-4 py-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Managed Panels
            </p>
            <Layers className="h-4 w-4 text-hills-green" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-hills-text">
              {overview?.summary.panelsCount ?? 4}
            </p>
            <span className="truncate text-[11px] text-hills-secondary">
              All operational portals
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPeopleFilter('all')}
          className={`rounded-2xl border px-4 py-3.5 text-left shadow-xs transition ${
            peopleFilter === 'all'
              ? 'border-hills-green/60 bg-white ring-1 ring-hills-green/20'
              : 'border-hills-border bg-white hover:border-hills-green/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Active People
            </p>
            <Users className="h-4 w-4 text-hills-green" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-hills-text">
              {overview?.summary.activePeopleCount ?? 0}
            </p>
            <span className="truncate text-[11px] text-hills-secondary">
              Across 4 panels
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setPeopleFilter('custom')}
          className={`rounded-2xl border px-4 py-3.5 text-left shadow-xs transition ${
            peopleFilter === 'custom'
              ? 'border-hills-green bg-hills-green-soft/40'
              : 'border-hills-border bg-white hover:border-hills-green/40'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Custom Rules
            </p>
            <UserCheck className="h-4 w-4 text-teal-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-hills-text">
              {overview?.summary.customOverrideUsersCount ?? 0}
            </p>
            <span className="truncate text-[11px] text-hills-secondary">
              Filter custom people
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setPeopleFilter('restricted')}
          className={`rounded-2xl border px-4 py-3.5 text-left shadow-xs transition ${
            peopleFilter === 'restricted'
              ? 'border-amber-500 bg-amber-50/70'
              : 'border-hills-border bg-white hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Restricted Sections
            </p>
            <Lock className="h-4 w-4 text-amber-700" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p className="text-2xl font-bold tabular-nums text-hills-text">
              {overview?.summary.restrictedSectionsCount ?? 0}
            </p>
            <span className="truncate text-[11px] text-hills-secondary">
              Filter limited people
            </span>
          </div>
        </button>
      </div>

      {/* 4-Panel Segmented Tab Switcher */}
      <div
        role="tablist"
        aria-label="Select panel to manage authority"
        className="grid grid-cols-2 gap-1.5 rounded-2xl border border-hills-border bg-white p-1.5 shadow-xs lg:grid-cols-4"
      >
        {AUTHORITY_PANELS.map((panelKey) => {
          const Icon = PANEL_ICONS[panelKey];
          const meta = overview?.panels.find((p) => p.panel === panelKey);
          const active = activePanel === panelKey;
          const hasRestricted = (meta?.restrictedDefaultCount ?? 0) > 0;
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
              <span className="flex min-w-0 items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate text-sm font-semibold">
                  {meta?.shortLabel ?? panelKey}
                </span>
                {hasRestricted ? (
                  <span
                    title={`${meta?.restrictedDefaultCount} restricted default section(s)`}
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      active ? 'bg-amber-300' : 'bg-amber-500'
                    }`}
                  />
                ) : null}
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

      {/* Main Master-Detail Workspace (Stacks cleanly < 1280px so matrix NEVER cramps; pinned compact left rail >= 1280px with zero tall void) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[268px_minmax(0,1fr)] xl:items-start">
        {/* TARGET / PEOPLE DIRECTORY */}
        <aside className="flex flex-col gap-3 rounded-2xl border border-hills-border bg-white p-4 shadow-xs xl:sticky xl:top-20">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-hills-text">
              {panelData?.panel.shortLabel ?? 'Panel'} Scope
            </h2>
            {activePanel === 'FINANCE' ? (
              <button
                type="button"
                onClick={openAddFinanceMember}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-hills-green-hover"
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
            onClick={() => selectTargetUser(null)}
            className={`flex w-full items-start justify-between gap-2 rounded-xl border p-3 text-left transition ${
              selectedUserId === null
                ? 'border-hills-green bg-hills-green-soft/65 ring-1 ring-hills-green/20'
                : 'border-hills-border bg-hills-canvas/50 hover:border-hills-green/40 hover:bg-hills-canvas'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-hills-green" />
                <span className="truncate text-xs font-bold text-hills-text">
                  Panel Default Rules
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-hills-secondary">
                Applies to all {panelData?.peopleCounts.default ?? 0} people using defaults
              </p>
            </div>
            {selectedUserId === null ? (
              <span className="shrink-0 rounded-full bg-hills-green px-2 py-0.5 text-[10px] font-bold text-white">
                Active
              </span>
            ) : null}
          </button>

          {/* Search & Filter */}
          <div className="space-y-2 border-t border-hills-border/80 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-hills-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search person by name or phone..."
                className="w-full rounded-xl border border-hills-border bg-hills-canvas/40 py-1.5 pl-8 pr-3 text-xs text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { key: 'all', label: `All (${panelData?.peopleCounts.all ?? 0})` },
                  { key: 'custom', label: `Custom (${panelData?.peopleCounts.custom ?? 0})` },
                  { key: 'default', label: `Default (${panelData?.peopleCounts.default ?? 0})` },
                  {
                    key: 'restricted',
                    label: `Limited (${panelData?.peopleCounts.restricted ?? 0})`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setPeopleFilter(f.key)}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    peopleFilter === f.key
                      ? 'bg-hills-text text-white'
                      : 'bg-hills-canvas text-hills-secondary hover:bg-hills-subtle'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Compact People List */}
          <div className="no-scrollbar max-h-[340px] grid grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2 xl:grid-cols-1">
            {loadingPanel && !panelData ? (
              <TableSkeleton rows={3} cols={1} />
            ) : (panelData?.people.length ?? 0) === 0 ? (
              <div className="rounded-xl border border-dashed border-hills-border p-3.5 text-center">
                <p className="text-xs font-semibold text-hills-text">
                  No people match this filter
                </p>
                <p className="mt-0.5 text-[11px] text-hills-muted">
                  {activePanel === 'FINANCE'
                    ? 'Add a Finance team member or clear your filter.'
                    : 'Clear search or switch filter to All.'}
                </p>
              </div>
            ) : (
              panelData!.people.map((person) => {
                const isSelected = selectedUserId === person.userId;
                return (
                  <button
                    key={person.userId}
                    type="button"
                    onClick={() => selectTargetUser(person.userId)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-hills-green bg-hills-green-soft/60 ring-1 ring-hills-green/20'
                        : 'border-hills-border bg-white hover:border-hills-green/40 hover:bg-hills-canvas/50'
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
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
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
                        <span className="text-[10px] font-semibold text-amber-800">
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

        {/* RIGHT COLUMN: Spacious 5-Column Read / Write / Edit / Delete Matrix */}
        <section className="flex min-w-0 flex-col gap-4 rounded-2xl border border-hills-border bg-white p-4 shadow-xs sm:p-5">
          {/* Active Target Header + Live Save Status */}
          <div className="flex flex-col justify-between gap-3 border-b border-hills-border pb-4 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-hills-text">
                  {activeTargetLabel}
                </h2>
                {selectedUserId && personDetail ? (
                  <StatusBadge
                    label={
                      personDetail.user.hasCustomOverrides
                        ? 'Custom Overrides'
                        : 'Following Panel Default'
                    }
                    tone={personDetail.user.hasCustomOverrides ? 'amber' : 'green'}
                  />
                ) : (
                  <StatusBadge label="Panel Baseline" tone="green" />
                )}

                {saveStatus === 'saving' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-hills-canvas px-2.5 py-0.5 text-[11px] font-semibold text-hills-secondary">
                    <Loader2 className="h-3 w-3 animate-spin text-hills-green" />
                    Saving...
                  </span>
                ) : saveStatus === 'saved' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-hills-green">
                    <CheckCircle2 className="h-3 w-3" />
                    Saved &amp; live
                  </span>
                ) : saveStatus === 'error' ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700">
                    <AlertCircle className="h-3 w-3" />
                    Save failed
                  </span>
                ) : null}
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
                    'Configure default Read, Write, Edit, and Delete permissions for this portal.'}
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

          {/* Inline Mutation Error Alert (Zero Silent Failures) */}
          {mutationError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <p className="font-medium leading-snug">{mutationError}</p>
              </div>
              <button
                type="button"
                onClick={() => setMutationError(null)}
                aria-label="Dismiss error"
                className="rounded p-0.5 text-rose-600 hover:bg-rose-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Quick Global Preset + Section Filter Bar */}
          <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-hills-border bg-hills-canvas/60 px-3.5 py-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-hills-text">
                <SlidersHorizontal className="h-3.5 w-3.5 text-hills-green" />
                Presets:
              </span>
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPerson || activeSections.length === 0}
                onClick={() => void handleGlobalPreset('FULL')}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-green/35 bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-green transition hover:bg-hills-green hover:text-white disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {applyingPreset === 'FULL' ? 'Applying...' : 'Full Access'}
              </button>
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPerson || activeSections.length === 0}
                onClick={() => void handleGlobalPreset('READ_ONLY')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-50 disabled:opacity-50"
              >
                <Eye className="h-3.5 w-3.5" />
                {applyingPreset === 'READ_ONLY' ? 'Applying...' : 'Read Only'}
              </button>
              <button
                type="button"
                disabled={Boolean(applyingPreset) || loadingPerson || activeSections.length === 0}
                onClick={() => void handleGlobalPreset('NONE')}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                {applyingPreset === 'NONE' ? 'Locking...' : 'Lock All'}
              </button>
            </div>

            {activeSections.length > 5 ? (
              <div className="relative w-full sm:w-52">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-hills-muted" />
                <input
                  type="text"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  placeholder="Filter sections..."
                  className="w-full rounded-lg border border-hills-border bg-white py-1.5 pl-8 pr-7 text-xs text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:outline-none"
                />
                {sectionFilter ? (
                  <button
                    type="button"
                    onClick={() => setSectionFilter('')}
                    aria-label="Clear section filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-hills-muted hover:text-hills-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Spacious 5-Column Section-by-Section Permission Matrix */}
          {(loadingPanel && !panelData) || loadingPerson ? (
            <TableSkeleton rows={6} cols={5} />
          ) : activeSections.length === 0 ? (
            <EmptyState
              title="No sections found"
              description="Select a panel tab above to configure Read, Write, Edit, and Delete access."
            />
          ) : groupedSections.length === 0 ? (
            <EmptyState
              title="No matching sections"
              description={`No sections match "${sectionFilter}". Clear the search box to see all sections.`}
            />
          ) : (
            <div className="space-y-5">
              {groupedSections.map(({ group, items }) => (
                <div key={group} className="space-y-2">
                  <div className="flex items-center justify-between px-0.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-hills-muted">
                      {group}
                    </p>
                    <span className="text-[11px] text-hills-muted">
                      {items.length} {items.length === 1 ? 'section' : 'sections'}
                    </span>
                  </div>

                  {/* Desktop & Tablet Clean 5-Column Table */}
                  <div className="hidden overflow-hidden rounded-xl border border-hills-border md:block">
                    <table className="w-full table-fixed border-collapse text-left text-sm">
                      <colgroup>
                        <col />
                        <col className="w-[90px]" />
                        <col className="w-[90px]" />
                        <col className="w-[90px]" />
                        <col className="w-[90px]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-hills-border bg-hills-canvas/75 text-[11px] font-bold uppercase tracking-wider text-hills-muted">
                          <th className="px-4 py-2.5">Section &amp; Access</th>
                          <th className="px-1.5 py-2.5 text-center">Read</th>
                          <th className="px-1.5 py-2.5 text-center">Write</th>
                          <th className="px-1.5 py-2.5 text-center">Edit</th>
                          <th className="px-1.5 py-2.5 text-center">Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hills-border/80">
                        {items.map((sec) => (
                          <tr
                            key={sec.key}
                            className={`transition ${
                              !sec.grant.read
                                ? 'bg-hills-canvas/45 hover:bg-hills-canvas/70'
                                : 'bg-white hover:bg-hills-canvas/30'
                            }`}
                          >
                            <td className="px-4 py-3.5 align-middle">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-semibold ${
                                    sec.grant.read
                                      ? 'text-hills-text'
                                      : 'text-hills-muted line-through decoration-hills-muted/50'
                                  }`}
                                >
                                  {sec.label}
                                </span>
                                <StatusBadge
                                  label={sec.summary.label}
                                  tone={sec.summary.tone}
                                />
                                {sec.hasOverride ? (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    Custom
                                  </span>
                                ) : null}
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-hills-secondary">
                                {sec.description}
                              </p>
                            </td>

                            {ACTION_CONFIG.map((act) => {
                              const Icon = act.icon;
                              const supported = sec.supported[act.field];
                              const active = sec.grant[act.field];
                              const cellKey = `${sec.key}:${act.field}`;
                              const busy = Boolean(savingKeys[cellKey]);
                              const hint = sec.actionHints?.[act.field];

                              return (
                                <td
                                  key={act.field}
                                  className="px-1.5 py-3.5 text-center align-middle"
                                >
                                  {supported ? (
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={active}
                                      aria-label={`${sec.label} ${act.label}`}
                                      title={
                                        hint
                                          ? `${hint} (${active ? 'Click to turn off' : 'Click to enable'})`
                                          : `${act.label} in ${sec.label}`
                                      }
                                      disabled={busy}
                                      onClick={() => handleToggleButton(sec, act.field)}
                                      className={`inline-flex h-9 w-[80px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition active:scale-[0.97] disabled:cursor-wait disabled:opacity-70 ${
                                        active
                                          ? act.activeClass
                                          : 'border-hills-border bg-hills-canvas/60 text-hills-muted hover:border-hills-green/50 hover:bg-white hover:text-hills-text'
                                      }`}
                                    >
                                      {busy ? (
                                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                      ) : active ? (
                                        <Check className="h-3.5 w-3.5 shrink-0 stroke-[2.5]" />
                                      ) : (
                                        <Icon className="h-3.5 w-3.5 shrink-0 opacity-65" />
                                      )}
                                      <span>{act.label}</span>
                                    </button>
                                  ) : (
                                    <span
                                      className="inline-flex h-9 w-[80px] items-center justify-center rounded-xl text-[11px] font-medium text-hills-muted/45 select-none"
                                      title={`No ${act.label.toLowerCase()} action in this section`}
                                    >
                                      —
                                    </span>
                                  )}
                                </td>
                              );
                            })}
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
                        className="rounded-xl border border-hills-border bg-white p-3.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-bold text-hills-text">
                                {sec.label}
                              </p>
                              {sec.hasOverride ? (
                                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  Custom
                                </span>
                              ) : null}
                            </div>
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
                            const cellKey = `${sec.key}:${act.field}`;
                            const busy = Boolean(savingKeys[cellKey]);
                            if (!supported) return null;
                            return (
                              <button
                                key={act.field}
                                type="button"
                                role="switch"
                                aria-checked={active}
                                aria-label={`${sec.label} ${act.label}`}
                                disabled={busy}
                                onClick={() => handleToggleButton(sec, act.field)}
                                className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition active:scale-95 disabled:opacity-70 ${
                                  active
                                    ? act.activeClass
                                    : 'border-hills-border bg-hills-canvas/60 text-hills-muted'
                                }`}
                              >
                                {busy ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : active ? (
                                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                                ) : (
                                  <Icon className="h-3.5 w-3.5 opacity-65" />
                                )}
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/65 px-4 py-2.5 text-xs">
              <p className="text-hills-secondary">
                <strong className="text-hills-text">Live Summary:</strong>{' '}
                {impactStats.visible} of {impactStats.total} sections visible ·{' '}
                {impactStats.full} full access · {impactStats.readOnly} read-only ·{' '}
                {impactStats.hidden} hidden
              </p>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-hills-green">
                <span className="h-2 w-2 rounded-full bg-hills-green" />
                Live sync active — open portals update automatically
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
