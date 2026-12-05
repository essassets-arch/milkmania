'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Lock,
  PauseCircle,
  PlayCircle,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatInrFromMinor,
  getTodayIst,
  getTomorrowIst,
  parseIstDateParts,
} from '@milkmania/shared';
import {
  storeApi,
  type CalendarDayEntry,
  type CalendarMonthResponse,
  type PublicCatalogResponse,
  type StoreUser,
} from '@/lib/store-api';
import { resolveStoreMediaUrl } from '@/lib/env';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatLitresShort(ml: number): string {
  if (ml <= 0) return '0L';
  const litres = ml / 1000;
  return Number.isInteger(litres) ? `${litres}L` : `${litres.toFixed(1)}L`;
}

function getMonthGridOffset(year: number, month: number): number {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

function buildDemoPreviewDays(year: number, month: number, todayYmd: string): CalendarDayEntry[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const days: CalendarDayEntry[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isPauseSample = d === 11 || d === 12;
    const isExtraSample = d === 6 || d === 18;
    const litresMl = isPauseSample ? 0 : isExtraSample ? 2000 : 1000;
    days.push({
      date,
      isDeliverable: !isPauseSample,
      onLeave: isPauseSample,
      leaveRangeId: null,
      leaveReason: isPauseSample ? 'Sample Out-of-Town Leave' : null,
      source: isPauseSample ? 'LEAVE' : isExtraSample ? 'OVERRIDE' : 'DEFAULT_PLAN',
      items: isPauseSample
        ? []
        : [
            {
              milkPouchId: 'preview',
              pouchName: '1 Litre Pouch',
              volumeMl: 1000,
              priceMinor: 7500,
              quantity: isExtraSample ? 2 : 1,
              totalVolumeMl: litresMl,
              lineAmountMinor: isExtraSample ? 15000 : 7500,
            },
          ],
      totalPouches: isPauseSample ? 0 : isExtraSample ? 2 : 1,
      totalLitresMl: litresMl,
      estimatedAmountMinor: isPauseSample ? 0 : isExtraSample ? 15000 : 7500,
    });
  }
  void todayYmd;
  return days;
}

export default function MilkPlanPage() {
  const todayYmd = useMemo(() => getTodayIst(), []);
  const tomorrowYmd = useMemo(() => getTomorrowIst(), []);
  const initialParts = useMemo(() => parseIstDateParts(todayYmd), [todayYmd]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [monthData, setMonthData] = useState<CalendarMonthResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(tomorrowYmd);
  const [dayOverrideQty, setDayOverrideQty] = useState<Record<string, number>>({});

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [leaveStart, setLeaveStart] = useState(() => getTomorrowIst());
  const [leaveEnd, setLeaveEnd] = useState(() => getTomorrowIst());
  const [leaveReason, setLeaveReason] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [staffSessionNotice, setStaffSessionNotice] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadMonth = useCallback(
    async (y: number, m: number, loggedInUser: StoreUser | null) => {
      if (!loggedInUser || loggedInUser.role !== 'CONSUMER') {
        setMonthData(null);
        return;
      }
      try {
        const res = await storeApi.getMyMonth(y, m);
        setMonthData(res);
      } catch {
        setMonthData(null);
      }
    },
    [],
  );

  useEffect(() => {
    Promise.all([
      storeApi.getCatalog(),
      storeApi.getMe().catch(() => null),
    ]).then(async ([cat, me]) => {
      setCatalog(cat);
      const rawUser = me?.user ?? null;
      const isConsumer = rawUser?.role === 'CONSUMER';
      setStaffSessionNotice(Boolean(rawUser && !isConsumer));
      const activeUser = isConsumer ? rawUser : null;
      setUser(activeUser);
      if (activeUser) {
        const plan = await storeApi.getMyMilkPlan().catch(() => null);
        if (plan?.items) {
          const map: Record<string, number> = {};
          for (const i of plan.items) map[i.milkPouchId] = i.quantity;
          setQuantities(map);
        }
        void loadMonth(viewYear, viewMonth, activeUser);
      } else {
        setMonthData(null);
      }
    });
  }, [loadMonth, viewYear, viewMonth]);

  const calendarDays = useMemo(() => {
    if (monthData?.days) return monthData.days;
    return buildDemoPreviewDays(viewYear, viewMonth, todayYmd);
  }, [monthData, viewYear, viewMonth, todayYmd]);

  const leadingBlanks = useMemo(
    () => getMonthGridOffset(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const selectedDay = useMemo(
    () => calendarDays.find((d) => d.date === selectedDate) ?? calendarDays[0] ?? null,
    [calendarDays, selectedDate],
  );

  useEffect(() => {
    if (!selectedDay) return;
    const map: Record<string, number> = {};
    for (const p of catalog?.milkPouches ?? []) {
      map[p.id] = 0;
    }
    for (const item of selectedDay.items) {
      map[item.milkPouchId] = item.quantity;
    }
    setDayOverrideQty(map);
  }, [selectedDay, catalog]);

  const tomorrowLocked = catalog?.operationalRules.tomorrowLocked ?? false;

  const isDateEditable = useCallback(
    (ymd: string): { editable: boolean; reason?: string } => {
      if (ymd <= todayYmd) {
        return { editable: false, reason: 'Past and today deliveries are already finalized.' };
      }
      if (ymd === tomorrowYmd && tomorrowLocked) {
        return {
          editable: false,
          reason: `Locked after ${catalog?.operationalRules.cutoffLabel ?? '19:00 IST'} cutoff for tomorrow.`,
        };
      }
      return { editable: true };
    },
    [todayYmd, tomorrowYmd, tomorrowLocked, catalog],
  );

  const goPrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSavePlan = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const items = Object.entries(quantities)
        .filter(([, q]) => q > 0)
        .map(([milkPouchId, quantity]) => ({ milkPouchId, quantity }));
      await storeApi.saveMyMilkPlan(items);
      await loadMonth(viewYear, viewMonth, user);
      setStatusMsg('Your everyday milk plan has been saved and synced.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save milk plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDayOverride = async () => {
    if (!selectedDay || busy) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const items = Object.entries(dayOverrideQty)
        .filter(([, q]) => q > 0)
        .map(([milkPouchId, quantity]) => ({ milkPouchId, quantity }));
      await storeApi.upsertOverride({ date: selectedDay.date, items });
      await loadMonth(viewYear, viewMonth, user);
      setStatusMsg(`Updated milk schedule for ${selectedDay.date}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update that day.');
    } finally {
      setBusy(false);
    }
  };

  const handlePauseSingleDay = async (dateYmd: string) => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await storeApi.createLeave({
        startDate: dateYmd,
        endDate: dateYmd,
        reason: 'Paused from calendar',
      });
      await loadMonth(viewYear, viewMonth, user);
      setStatusMsg(`Milk paused for ${dateYmd}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not pause milk for that day.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelLeave = async (leaveId: string) => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await storeApi.cancelLeave(leaveId);
      await loadMonth(viewYear, viewMonth, user);
      setStatusMsg('Leave cancelled — regular milk delivery resumed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not cancel leave.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await storeApi.createLeave({
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim() || undefined,
      });
      await loadMonth(viewYear, viewMonth, user);
      setStatusMsg(`No-delivery leave saved from ${leaveStart} to ${leaveEnd}.`);
      setLeaveReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save leave dates.');
    } finally {
      setBusy(false);
    }
  };

  const summary = monthData?.summary ?? {
    totalLitresMl: calendarDays.reduce((s, d) => s + d.totalLitresMl, 0),
    totalEstimatedAmountMinor: calendarDays.reduce((s, d) => s + d.estimatedAmountMinor, 0),
    activeDeliveryDays: calendarDays.filter((d) => d.isDeliverable).length,
    leaveDaysCount: calendarDays.filter((d) => d.onLeave).length,
    overrideDaysCount: calendarDays.filter((d) => d.source === 'OVERRIDE').length,
  };

  const selectedDayEditState = selectedDay
    ? isDateEditable(selectedDay.date)
    : { editable: false, reason: '' };

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0">
      <StoreHeader
        user={user}
        onSignedOut={() => {
          setUser(null);
          setMonthData(null);
          setQuantities({});
        }}
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
              Daily Milk Calendar
            </h1>
            <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
              See every day&apos;s delivery status at a glance — tap any future date to add extra milk or pause
            </p>
          </div>
        </div>

        {/* 7:00 PM Cutoff Notice */}
        {catalog?.businessProfile?.maintenanceMode ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
            Scheduled Maintenance in Progress — Milk plan updates are temporarily paused and will
            reopen shortly. Your already-scheduled deliveries continue normally.
          </div>
        ) : null}
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs font-semibold text-amber-900 sm:items-center sm:px-4">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />
          <span>
            Changes or leave for tomorrow must be saved before{' '}
            <strong>{catalog?.operationalRules.cutoffLabel ?? '19:00 IST'}</strong> today.
            {tomorrowLocked ? ' (Tomorrow is now locked.)' : ''}
          </span>
        </div>

        {staffSessionNotice ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
            <span>
              You are signed in with a staff/admin account in this browser. Sign in with a customer phone number on the Storefront (or open an incognito window) to manage a customer milk plan.
            </span>
            <Link
              href="/"
              className="shrink-0 rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
            >
              Go to Storefront
            </Link>
          </div>
        ) : null}

        {statusMsg ? (
          <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-sm font-medium text-hills-green">
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-hills-danger">
            {errorMsg}
          </div>
        ) : null}

        {/* Monthly At-a-Glance KPI Strip */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-2xl border border-hills-border bg-white p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Month Total
            </p>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-hills-green sm:text-xl">
              {formatLitresShort(summary.totalLitresMl)}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-white p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Delivery Days
            </p>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-hills-text sm:text-xl">
              {summary.activeDeliveryDays} days
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-white p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Paused / Leave
            </p>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-amber-700 sm:text-xl">
              {summary.leaveDaysCount} days
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-white p-3 sm:p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
              Est. Milk Bill
            </p>
            <p className="mt-1 text-lg font-extrabold tabular-nums text-hills-brown sm:text-xl">
              {formatInrFromMinor(summary.totalEstimatedAmountMinor)}
            </p>
          </div>
        </div>

        {/* Visual Monthly Calendar Card */}
        <section className="rounded-3xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-5 space-y-4">
          {/* Month Header & Switcher */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Previous month"
              className="inline-flex items-center justify-center rounded-xl border border-hills-border p-2 text-hills-text hover:bg-hills-subtle"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="text-center">
              <h2 className="text-base font-extrabold text-hills-text sm:text-lg">
                {MONTH_NAMES[viewMonth - 1]} {viewYear}
              </h2>
              {!user ? (
                <p className="text-[11px] font-medium text-amber-700">
                  Preview mode — sign in with OTP to edit your live calendar
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Next month"
              className="inline-flex items-center justify-center rounded-xl border border-hills-border p-2 text-hills-text hover:bg-hills-subtle"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Clear Visual Symbol Legend */}
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-hills-canvas px-3 py-2.5 text-[11px] font-semibold sm:gap-3 sm:text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Delivered
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-hills-green-soft px-2.5 py-1 text-hills-green">
              <Droplets className="h-3.5 w-3.5" />
              Regular Milk
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-sky-800">
              <Sparkles className="h-3.5 w-3.5" />
              Extra / Custom
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">
              <PauseCircle className="h-3.5 w-3.5" />
              Paused / Leave
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-stone-200 px-2.5 py-1 text-stone-700">
              <Lock className="h-3 w-3" />
              Cutoff Locked
            </span>
          </div>

          {/* 7-Column Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold uppercase tracking-wider text-hills-muted sm:gap-2">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* 7-Column Visual Symbol Day Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div key={`blank-${idx}`} className="min-h-[62px] sm:min-h-[76px]" />
            ))}

            {calendarDays.map((day) => {
              const dayNum = Number(day.date.slice(8, 10));
              const isToday = day.date === todayYmd;
              const isPast = day.date < todayYmd;
              const isSelected = selectedDay?.date === day.date;
              const isLockedTomorrow = day.date === tomorrowYmd && tomorrowLocked;

              const isPaused = day.onLeave || day.totalLitresMl === 0;
              const isCustom = !isPaused && day.source === 'OVERRIDE';
              const isDelivered = !isPaused && isPast;

              let cellStyle =
                'border-emerald-200 bg-hills-green-soft/60 text-hills-green hover:border-hills-green';
              if (isPaused) {
                cellStyle =
                  'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400';
              } else if (isCustom) {
                cellStyle = 'border-sky-200 bg-sky-50 text-sky-800 hover:border-sky-400';
              } else if (isDelivered) {
                cellStyle =
                  'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400';
              }

              return (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDate(day.date)}
                  className={`relative flex min-h-[62px] flex-col items-center justify-between rounded-xl border p-1.5 text-center transition sm:min-h-[76px] sm:rounded-2xl sm:p-2 ${cellStyle} ${
                    isSelected ? 'ring-2 ring-hills-brown ring-offset-1 shadow-sm' : ''
                  } ${isToday ? 'border-hills-green border-2' : ''}`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`text-[11px] font-bold leading-none sm:text-xs ${
                        isToday
                          ? 'rounded-full bg-hills-green px-1.5 py-0.5 text-white'
                          : 'text-hills-text'
                      }`}
                    >
                      {dayNum}
                    </span>
                    {isLockedTomorrow ? (
                      <Lock className="h-2.5 w-2.5 text-stone-500 sm:h-3 sm:w-3" />
                    ) : null}
                  </div>

                  {/* Center Visual Symbol */}
                  <div className="my-0.5 flex items-center justify-center">
                    {isPaused ? (
                      <PauseCircle className="h-4 w-4 text-amber-600 sm:h-5 sm:w-5" />
                    ) : isCustom ? (
                      <Sparkles className="h-4 w-4 text-sky-600 sm:h-5 sm:w-5" />
                    ) : isDelivered ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 sm:h-5 sm:w-5" />
                    ) : (
                      <Droplets className="h-4 w-4 text-hills-green sm:h-5 sm:w-5" />
                    )}
                  </div>

                  {/* Bottom Litre / Off Label */}
                  <span className="text-[10px] font-extrabold leading-none tabular-nums sm:text-[11px]">
                    {isPaused ? 'Off' : formatLitresShort(day.totalLitresMl)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Day Interactive Detail Panel */}
          {selectedDay ? (
            <div className="rounded-2xl border border-hills-border bg-hills-canvas p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-hills-muted">
                    Selected Day · {selectedDay.date}
                  </p>
                  <p className="text-sm font-bold text-hills-text">
                    {selectedDay.onLeave
                      ? `Paused / Out of Town${selectedDay.leaveReason ? ` (${selectedDay.leaveReason})` : ''}`
                      : selectedDay.totalLitresMl === 0
                        ? 'No Milk Scheduled (0L)'
                        : selectedDay.date < todayYmd
                          ? `Delivered · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatInrFromMinor(selectedDay.estimatedAmountMinor)})`
                          : selectedDay.source === 'OVERRIDE'
                            ? `Custom Schedule · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatInrFromMinor(selectedDay.estimatedAmountMinor)})`
                            : `Regular Milk · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatInrFromMinor(selectedDay.estimatedAmountMinor)})`}
                  </p>
                </div>

                {user && selectedDayEditState.editable ? (
                  selectedDay.onLeave && selectedDay.leaveRangeId ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCancelLeave(selectedDay.leaveRangeId!)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                    >
                      <PlayCircle className="h-4 w-4" />
                      Resume Milk
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePauseSingleDay(selectedDay.date)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200 disabled:opacity-60"
                    >
                      <PauseCircle className="h-4 w-4" />
                      Pause Milk This Day
                    </button>
                  )
                ) : null}
              </div>

              {!user ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3 border border-hills-border">
                  <p className="text-xs text-hills-secondary">
                    Sign in with your Mobile Number (OTP) to pause dates or add extra litres.
                  </p>
                  <Link
                    href="/"
                    className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white"
                  >
                    Sign In with OTP
                  </Link>
                </div>
              ) : !selectedDayEditState.editable ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-hills-muted">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  {selectedDayEditState.reason}
                </p>
              ) : !selectedDay.onLeave ? (
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-semibold text-hills-secondary">
                    Need extra or less milk on just {selectedDay.date}?
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {(catalog?.milkPouches ?? []).map((pouch) => {
                      const q = dayOverrideQty[pouch.id] ?? 0;
                      return (
                        <div
                          key={pouch.id}
                          className="flex items-center justify-between rounded-xl border border-hills-border bg-white px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-hills-text">
                              {pouch.name}
                            </p>
                            <p className="text-[11px] text-hills-muted">{pouch.priceFormatted}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setDayOverrideQty((prev) => ({
                                  ...prev,
                                  [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                                }))
                              }
                              className="rounded-lg border border-hills-border px-2.5 py-1 text-xs font-bold"
                            >
                              −
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-bold tabular-nums">
                              {q}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDayOverrideQty((prev) => ({
                                  ...prev,
                                  [pouch.id]: (prev[pouch.id] ?? 0) + 1,
                                }))
                              }
                              className="rounded-lg bg-hills-green px-2.5 py-1 text-xs font-bold text-white"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSaveDayOverride()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {busy ? 'Saving...' : `Save Custom Quantity for ${selectedDay.date}`}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Signed-in Everyday Plan + Multi-Day Leave Controls */}
        {user ? (
          <>
            <div className="rounded-2xl border border-hills-border bg-white p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-hills-green" />
                <h2 className="text-base font-bold text-hills-text">
                  Everyday Default Milk Quantity
                </h2>
              </div>
              <div className="space-y-3">
                {(catalog?.milkPouches ?? []).map((pouch) => {
                  const qty = quantities[pouch.id] ?? 0;
                  return (
                    <div
                      key={pouch.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-hills-border p-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {pouch.imageUrl ? (
                          <img
                            src={resolveStoreMediaUrl(pouch.imageUrl) ?? pouch.imageUrl}
                            alt={pouch.name}
                            className="h-12 w-12 shrink-0 rounded-xl border border-hills-border object-cover bg-hills-canvas"
                          />
                        ) : null}
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-hills-text">{pouch.name}</p>
                          <p className="text-xs text-hills-muted">{pouch.priceFormatted} / pouch</p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setQuantities((prev) => ({
                              ...prev,
                              [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                            }))
                          }
                          className="rounded-lg border border-hills-border px-3 py-1 text-sm font-bold"
                        >
                          −
                        </button>
                        <span className="min-w-[24px] text-center font-bold tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQuantities((prev) => ({
                              ...prev,
                              [pouch.id]: (prev[pouch.id] ?? 0) + 1,
                            }))
                          }
                          className="rounded-lg bg-hills-green px-3 py-1 text-sm font-bold text-white"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSavePlan()}
                className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {busy ? 'Saving...' : 'Save Everyday Plan'}
              </button>
            </div>

            <form
              onSubmit={handleMarkLeave}
              className="rounded-2xl border border-hills-border bg-white p-4 sm:p-5 space-y-4"
            >
              <h2 className="text-base font-bold text-hills-text">
                Mark Multi-Day Out-of-Town Leave
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="lv-start" className="block text-xs font-medium">
                    From Date
                  </label>
                  <input
                    id="lv-start"
                    type="date"
                    required
                    value={leaveStart}
                    onChange={(e) => setLeaveStart(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="lv-end" className="block text-xs font-medium">
                    To Date
                  </label>
                  <input
                    id="lv-end"
                    type="date"
                    required
                    value={leaveEnd}
                    onChange={(e) => setLeaveEnd(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <input
                type="text"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Reason (optional, e.g. Out of town)"
                className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                Pause Milk for Selected Dates
              </button>

              {monthData && monthData.leaves.length > 0 ? (
                <div className="space-y-2 border-t border-hills-border pt-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-hills-muted">
                    Active Paused Dates This Month
                  </p>
                  {monthData.leaves.map((lv) => (
                    <div
                      key={lv.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-amber-900">
                          {lv.startDate === lv.endDate
                            ? lv.startDate
                            : `${lv.startDate} → ${lv.endDate}`}
                        </p>
                        {lv.reason ? (
                          <p className="truncate text-amber-800/80">{lv.reason}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancelLeave(lv.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </form>
          </>
        ) : null}
      </main>

      <MobileBottomNav />
    </div>
  );
}
