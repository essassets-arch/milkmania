'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Lock,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Sunrise,
  Trash2,
} from 'lucide-react';
import {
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
import { resolvePublicAsset, resolveStoreMediaUrl } from '@/lib/env';
import {
  formatCompactInrFromMinor,
  formatCutoffTime12h,
  formatHumanDateIst,
} from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';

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

const MILK_POUCH_FALLBACK_IMAGES = [
  '/images/milk-doorstep-delivery.jpg',
  '/images/hero-farm-morning.jpg',
  '/images/hero-milk-banner.jpg',
];

function formatLitresShort(ml: number): string {
  if (ml <= 0) return '0L';
  const litres = ml / 1000;
  return Number.isInteger(litres) ? `${litres}L` : `${litres.toFixed(1)}L`;
}

function getMonthGridOffset(year: number, month: number): number {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

function buildDemoPreviewDays(
  year: number,
  month: number,
  referencePouch?: PublicCatalogResponse['milkPouches'][number] | null,
): CalendarDayEntry[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const unitVolumeMl = referencePouch?.volumeMl ?? 1000;
  const unitPriceMinor = referencePouch?.priceMinor ?? 15000;
  const unitName = referencePouch?.name ?? '1 Litre A2 Milk Pouch';
  const unitId = referencePouch?.id ?? 'preview';

  const days: CalendarDayEntry[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isPauseSample = d === 11 || d === 12;
    const isExtraSample = d === 6 || d === 18;
    const qty = isPauseSample ? 0 : isExtraSample ? 2 : 1;
    const litresMl = qty * unitVolumeMl;
    const amountMinor = qty * unitPriceMinor;

    days.push({
      date,
      isDeliverable: !isPauseSample,
      onLeave: isPauseSample,
      leaveRangeId: null,
      leaveReason: isPauseSample ? 'Sample Out-of-Town Pause' : null,
      source: isPauseSample ? 'LEAVE' : isExtraSample ? 'OVERRIDE' : 'DEFAULT_PLAN',
      items: isPauseSample
        ? []
        : [
            {
              milkPouchId: unitId,
              pouchName: unitName,
              volumeMl: unitVolumeMl,
              priceMinor: unitPriceMinor,
              quantity: qty,
              totalVolumeMl: litresMl,
              lineAmountMinor: amountMinor,
            },
          ],
      totalPouches: qty,
      totalLitresMl: litresMl,
      estimatedAmountMinor: amountMinor,
    });
  }
  return days;
}

export default function MilkPlanPage() {
  const { catalog, catalogLoading, user, openAuthModal } = useStore();

  const todayYmd = useMemo(() => getTodayIst(), []);
  const tomorrowYmd = useMemo(() => getTomorrowIst(), []);
  const initialParts = useMemo(() => parseIstDateParts(todayYmd), [todayYmd]);

  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);
  const [monthData, setMonthData] = useState<CalendarMonthResponse | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(tomorrowYmd);
  const [dayOverrideQty, setDayOverrideQty] = useState<Record<string, number>>({});

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [leaveStart, setLeaveStart] = useState(() => getTomorrowIst());
  const [leaveEnd, setLeaveEnd] = useState(() => getTomorrowIst());
  const [leaveReason, setLeaveReason] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const milkPouches = catalog?.milkPouches ?? [];

  const referenceOneLitrePouch = useMemo(() => {
    return (
      milkPouches.find((p) => p.volumeMl === 1000) ??
      milkPouches[0] ??
      null
    );
  }, [milkPouches]);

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
    if (!user) {
      setMonthData(null);
      setQuantities({});
      return;
    }
    let cancelled = false;
    storeApi
      .getMyMilkPlan()
      .then((plan) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const i of plan.items ?? []) map[i.milkPouchId] = i.quantity;
        setQuantities(map);
      })
      .catch(() => undefined);
    void loadMonth(viewYear, viewMonth, user);
    return () => {
      cancelled = true;
    };
  }, [user, loadMonth, viewYear, viewMonth]);

  const calendarDays = useMemo(() => {
    if (monthData?.days) return monthData.days;
    return buildDemoPreviewDays(viewYear, viewMonth, referenceOneLitrePouch);
  }, [monthData, viewYear, viewMonth, referenceOneLitrePouch]);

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
    for (const p of milkPouches) {
      map[p.id] = 0;
    }
    for (const item of selectedDay.items) {
      map[item.milkPouchId] = item.quantity;
    }
    setDayOverrideQty(map);
  }, [selectedDay, milkPouches]);

  const tomorrowLocked = catalog?.operationalRules.tomorrowLocked ?? false;
  const cutoffShort = formatCutoffTime12h(
    {
      cutoffHourIst: catalog?.operationalRules.cutoffHourIst,
      cutoffMinuteIst: catalog?.operationalRules.cutoffMinuteIst,
      cutoffLabel: catalog?.operationalRules.cutoffLabel,
    },
    false,
  );
  const cutoffWithIst = formatCutoffTime12h(
    {
      cutoffHourIst: catalog?.operationalRules.cutoffHourIst,
      cutoffMinuteIst: catalog?.operationalRules.cutoffMinuteIst,
      cutoffLabel: catalog?.operationalRules.cutoffLabel,
    },
    true,
  );

  const isDateEditable = useCallback(
    (ymd: string): { editable: boolean; reason?: string } => {
      if (ymd <= todayYmd) {
        return { editable: false, reason: 'Past and today deliveries are already finalized.' };
      }
      if (ymd === tomorrowYmd && tomorrowLocked) {
        return {
          editable: false,
          reason: `Tomorrow is locked after the ${cutoffShort} cutoff.`,
        };
      }
      return { editable: true };
    },
    [todayYmd, tomorrowYmd, tomorrowLocked, cutoffShort],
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
      setStatusMsg('Your everyday A2 milk plan has been saved and synced.');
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
      setStatusMsg(`Updated milk schedule for ${formatHumanDateIst(selectedDay.date)}.`);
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
      setStatusMsg(`Milk paused for ${formatHumanDateIst(dateYmd)}.`);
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
      setStatusMsg(
        `No-delivery pause saved from ${formatHumanDateIst(leaveStart)} to ${formatHumanDateIst(leaveEnd)}.`,
      );
      setLeaveReason('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save pause dates.');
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

  const selectedPlanSummary = useMemo(() => {
    let totalMl = 0;
    let totalMinor = 0;
    for (const pouch of milkPouches) {
      const q = quantities[pouch.id] ?? 0;
      if (q > 0) {
        totalMl += pouch.volumeMl * q;
        totalMinor += pouch.priceMinor * q;
      }
    }
    return { totalMl, totalMinor };
  }, [milkPouches, quantities]);

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Warm Ivory Editorial Header — Matches Organic HILLS™ Storefront System */}
      <section className="w-full border-b border-[#EAE0D3] bg-[#FAF7F1] py-8 sm:py-11">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="oh-editorial-heading text-3xl sm:text-[42px] sm:leading-[1.12]">
              Daily A2 Gir Cow Milk &amp; Calendar
            </h1>
            <p className="mt-2.5 text-xs leading-relaxed text-[#52463D] sm:text-sm">
              Choose your morning A2 milk pouches, add extra milk for guests, or pause while
              travelling — synced live with your neighbourhood delivery partner.
            </p>
          </div>

          {/* Hairline-Divided Morning Service Strip (12-Hour Human Time) */}
          <div className="mx-auto mt-6 grid max-w-4xl grid-cols-1 divide-y divide-[#E4D8C7] rounded-2xl border border-[#E4D8C7] bg-white/90 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex items-center justify-start gap-2.5 px-4 py-3 text-left sm:justify-center">
              <Sunrise className="h-4 w-4 shrink-0 text-[#A03315]" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Doorstep Window
                </p>
                <p className="text-xs font-extrabold text-[#00422B]">5:30 AM – 7:30 AM</p>
              </div>
            </div>
            <div className="flex items-center justify-start gap-2.5 px-4 py-3 text-left sm:justify-center">
              <Clock className="h-4 w-4 shrink-0 text-[#056340]" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Daily Edit Cutoff
                </p>
                <p className="text-xs font-extrabold text-[#00422B]">
                  {cutoffWithIst}
                  {tomorrowLocked ? ' · Tomorrow Locked' : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-start gap-2.5 px-4 py-3 text-left sm:justify-center">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#056340]" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Flexible Pause
                </p>
                <p className="text-xs font-extrabold text-[#00422B]">Free Drop · ₹0 When Paused</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1380px] space-y-10 px-4 py-8 sm:px-6 sm:py-10">
        {catalog?.businessProfile?.maintenanceMode ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-xs font-semibold text-amber-950">
            Scheduled Maintenance in Progress — Milk plan updates are temporarily paused and will
            reopen shortly. Your already-scheduled deliveries continue normally.
          </div>
        ) : null}

        {statusMsg ? (
          <div className="rounded-2xl border border-emerald-200 bg-[#E7F4EE] px-5 py-3.5 text-sm font-semibold text-[#00422B]">
            {statusMsg}
          </div>
        ) : null}
        {errorMsg ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm font-semibold text-hills-danger">
            {errorMsg}
          </div>
        ) : null}

        {/* Section 1: Live Everyday A2 Milk Pouches (Visible to BOTH Guests & Signed-In Families) */}
        <section className="space-y-5">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                {user ? 'Your Everyday Milk Plan' : 'Choose Your Daily A2 Milk Pack'}
              </h2>
              <p className="mt-1 text-xs text-[#52463D] sm:text-sm">
                {user
                  ? 'Delivered automatically every morning unless paused or adjusted on a specific date.'
                  : 'Single-origin Gir herd A2 milk chilled to 4°C at dawn with free doorstep delivery.'}
              </p>
            </div>

            {user ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-3.5 py-1.5 text-xs font-bold text-[#00422B] tabular-nums">
                  Daily Total: {formatLitresShort(selectedPlanSummary.totalMl)} ·{' '}
                  {formatCompactInrFromMinor(selectedPlanSummary.totalMinor)}/day
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSavePlan()}
                  className="btn-terra inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 py-2 text-xs font-bold shadow-sm disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {busy ? 'Saving Plan...' : 'Save Everyday Plan'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PHONE' })}
                className="btn-terra inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-full px-5 py-2 text-xs font-bold shadow-sm"
              >
                Sign In to Start Plan
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {catalogLoading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[340px] animate-pulse rounded-2xl bg-[#FAF7F1]" />
              ))}
            </div>
          ) : milkPouches.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {milkPouches.map((pouch, idx) => {
                const litres = pouch.volumeMl / 1000;
                const perLitreMinor =
                  litres > 0 ? Math.round(pouch.priceMinor / litres) : pouch.priceMinor;
                const qty = quantities[pouch.id] ?? 0;
                const fallbackPath =
                  MILK_POUCH_FALLBACK_IMAGES[idx % MILK_POUCH_FALLBACK_IMAGES.length] ??
                  '/images/milk-doorstep-delivery.jpg';
                const pouchImg =
                  resolveStoreMediaUrl(pouch.imageUrl) ?? resolvePublicAsset(fallbackPath);

                return (
                  <article
                    key={pouch.id}
                    className={`group flex flex-col justify-between overflow-hidden rounded-2xl border bg-white transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_38px_-16px_rgba(35,26,19,0.14)] ${
                      qty > 0
                        ? 'border-[#056340] ring-1 ring-[#056340]/20'
                        : 'border-[#EAE0D3]'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-[16/9.5] w-full overflow-hidden bg-[#F2EBE1]">
                        <img
                          src={pouchImg}
                          alt={pouch.name}
                          className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
                        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-[#00422B] shadow-sm backdrop-blur-sm">
                          {litres.toFixed(1).replace(/\.0$/, '')} L Pouch
                        </span>
                        {qty > 0 ? (
                          <span className="absolute right-3 top-3 rounded-full bg-[#056340] px-2.5 py-1 text-[10px] font-bold text-white shadow-sm">
                            {qty} / morning
                          </span>
                        ) : null}
                      </div>

                      <div className="space-y-2 px-4 pb-3 pt-4">
                        <h3 className="font-display text-[19px] font-medium leading-snug text-[#00422B]">
                          {pouch.name}
                        </h3>
                        <p className="line-clamp-2 min-h-[34px] text-xs leading-relaxed text-[#4A4038]">
                          {pouch.description ||
                            'Raw chilled Gir cow A2 milk delivered quietly to your doorstep every dawn.'}
                        </p>

                        <div className="flex items-center justify-between gap-2 border-t border-[#EFE7DC] pt-2.5">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-xl font-extrabold tabular-nums text-[#161514]">
                              {formatCompactInrFromMinor(pouch.priceMinor)}
                            </span>
                            <span className="text-[11px] font-medium text-[#5A4E44]">
                              ({formatCompactInrFromMinor(perLitreMinor)}/L)
                            </span>
                          </div>
                          <span className="rounded-md bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#056340]">
                            Free Drop
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-1">
                      {user ? (
                        <div className="flex min-h-[42px] items-center justify-between rounded-xl border border-[#E2D5C5] bg-[#FAF7F1] px-2">
                          <button
                            type="button"
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                              }))
                            }
                            aria-label={`Decrease daily ${pouch.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#00422B] shadow-sm transition hover:bg-[#056340] hover:text-white"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-xs font-extrabold tabular-nums text-[#00422B]">
                            {qty === 0 ? 'Not in plan' : `${qty} daily`}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setQuantities((prev) => ({
                                ...prev,
                                [pouch.id]: (prev[pouch.id] ?? 0) + 1,
                              }))
                            }
                            aria-label={`Increase daily ${pouch.name}`}
                            className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#056340] text-white shadow-sm transition hover:bg-[#00422B]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openAuthModal({ step: 'PHONE' })}
                          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#00422B] px-4 py-2 text-xs font-bold tracking-wide text-white shadow-sm transition hover:bg-[#056340]"
                        >
                          Start Daily Delivery
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Section 2: Interactive Monthly Milk Calendar + Right-Side Date Editor Workspace */}
        <section className="space-y-6 border-t border-[#EFE7DC] pt-10">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                Interactive Monthly Delivery Calendar
              </h2>
              <p className="mt-1 text-xs text-[#52463D] sm:text-sm">
                {user
                  ? 'Tap any future date to add extra milk for guests, reduce quantity, or pause.'
                  : 'Preview how effortless daily adjustments are — sign in to edit your live calendar.'}
              </p>
            </div>

            {!user ? (
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PHONE' })}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border border-[#056340] bg-[#E7F4EE] px-4 py-2 text-xs font-bold text-[#00422B] transition hover:bg-[#056340] hover:text-white"
              >
                <Calendar className="h-3.5 w-3.5" />
                Sign In to Manage Live Calendar
              </button>
            ) : null}
          </div>

          {/* Unified Hairline-Divided Monthly Summary Strip (Zero Floating Box Clutter) */}
          <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] sm:grid-cols-4">
            <div className="p-4 sm:px-6 sm:py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6D6358]">
                Month Total
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight tabular-nums text-[#056340] sm:text-2xl">
                {formatLitresShort(summary.totalLitresMl)}
              </p>
            </div>
            <div className="border-l border-[#EAE0D3] p-4 sm:px-6 sm:py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6D6358]">
                Delivery Days
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight tabular-nums text-[#161514] sm:text-2xl">
                {summary.activeDeliveryDays}{' '}
                <span className="text-xs font-semibold text-[#5A4E44] sm:text-sm">days</span>
              </p>
            </div>
            <div className="border-t border-[#EAE0D3] p-4 sm:border-l sm:border-t-0 sm:px-6 sm:py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6D6358]">
                Paused / Leave
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight tabular-nums text-[#A03315] sm:text-2xl">
                {summary.leaveDaysCount}{' '}
                <span className="text-xs font-semibold text-[#7A5745] sm:text-sm">days</span>
              </p>
            </div>
            <div className="border-l border-t border-[#EAE0D3] p-4 sm:border-t-0 sm:px-6 sm:py-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6D6358]">
                Est. Milk Bill
              </p>
              <p className="mt-1 text-xl font-extrabold tracking-tight tabular-nums text-[#00422B] sm:text-2xl">
                {formatCompactInrFromMinor(summary.totalEstimatedAmountMinor)}
              </p>
            </div>
          </div>

          {/* 12-Column Asymmetric Split: Calendar Left (8 cols) + Date Inspector & Vacation Right (4 cols) */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Calendar Panel */}
            <div className="space-y-4 rounded-3xl border border-[#EAE0D3] bg-white p-3 shadow-[0_12px_36px_-24px_rgba(35,26,19,0.14)] sm:space-y-5 sm:p-6 lg:col-span-8">
              <div className="flex items-center justify-between gap-2 border-b border-[#EFE7DC] pb-4">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Previous month"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5D9C8] bg-[#FAF7F1] text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="text-center">
                  <h3 className="font-display text-xl font-medium italic text-[#00422B] sm:text-2xl">
                    {MONTH_NAMES[viewMonth - 1]} {viewYear}
                  </h3>
                  {!user ? (
                    <p className="mt-0.5 text-[11px] font-medium text-[#7A5745]">
                      Interactive preview based on{' '}
                      {referenceOneLitrePouch
                        ? `${referenceOneLitrePouch.name} (${formatCompactInrFromMinor(referenceOneLitrePouch.priceMinor)})`
                        : '1 Litre daily plan'}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Next month"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E5D9C8] bg-[#FAF7F1] text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              {/* Clean Dot Legend */}
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-[#52463D]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                  Delivered
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#056340]" />
                  Regular Milk
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
                  Extra / Custom
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Paused
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-[#7A7066]" />
                  Cutoff Locked
                </span>
              </div>

              {/* 7-Column Weekday Headers */}
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#6D6358] sm:gap-2 sm:text-[11px]">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>

              {/* 7-Column Day Grid */}
              <div className="grid grid-cols-7 gap-1 sm:gap-2">
                {Array.from({ length: leadingBlanks }).map((_, idx) => (
                  <div key={`blank-${idx}`} className="min-h-[56px] sm:min-h-[74px]" />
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
                    'border-[#D9EAE1] bg-[#F3FAF6] text-[#00422B] hover:border-[#056340]';
                  if (isPaused) {
                    cellStyle =
                      'border-amber-200/90 bg-amber-50/90 text-amber-900 hover:border-amber-400';
                  } else if (isCustom) {
                    cellStyle =
                      'border-sky-200 bg-sky-50/90 text-sky-900 hover:border-sky-400';
                  } else if (isDelivered) {
                    cellStyle =
                      'border-[#E2ECE6] bg-[#F8FBF9] text-[#2C5C48] hover:border-emerald-400';
                  }

                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={`relative flex min-h-[56px] flex-col items-center justify-between rounded-xl border p-1 text-center transition sm:min-h-[74px] sm:rounded-2xl sm:p-2 ${cellStyle} ${
                        isSelected
                          ? 'ring-2 ring-[#A03315] ring-offset-1 shadow-sm'
                          : ''
                      } ${isToday ? 'border-2 border-[#00422B]' : ''}`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span
                          className={`text-[10px] font-bold leading-none sm:text-xs ${
                            isToday
                              ? 'rounded-full bg-[#00422B] px-1 py-0.5 text-white sm:px-1.5'
                              : 'text-[#161514]'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {isLockedTomorrow ? (
                          <Lock className="h-2.5 w-2.5 text-[#7A7066] sm:h-3 sm:w-3" />
                        ) : null}
                      </div>

                      <div className="my-0.5 flex items-center justify-center">
                        {isPaused ? (
                          <PauseCircle className="h-3 w-3 text-amber-600 sm:h-4 sm:w-4" />
                        ) : isCustom ? (
                          <Sparkles className="h-3 w-3 text-sky-600 sm:h-4 sm:w-4" />
                        ) : isDelivered ? (
                          <CheckCircle2 className="h-3 w-3 text-emerald-600 sm:h-4 sm:w-4" />
                        ) : (
                          <Droplets className="h-3 w-3 text-[#056340] sm:h-4 sm:w-4" />
                        )}
                      </div>

                      <span className="text-[9px] font-extrabold leading-none tabular-nums sm:text-[11px]">
                        {isPaused ? 'Off' : formatLitresShort(day.totalLitresMl)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Sticky Inspector Column: Selected Day Controls + Vacation / Guide */}
            <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-4">
              {selectedDay ? (
                <div className="space-y-4 rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] p-5 sm:p-6">
                  <div className="space-y-1 border-b border-[#E5D9C8] pb-3.5">
                    <h3 className="font-display text-2xl font-medium italic text-[#00422B]">
                      {formatHumanDateIst(selectedDay.date)}
                    </h3>
                    <p className="text-xs font-semibold text-[#4A4038]">
                      {selectedDay.onLeave
                        ? `Paused${selectedDay.leaveReason ? ` · ${selectedDay.leaveReason}` : ''}`
                        : selectedDay.totalLitresMl === 0
                          ? 'No milk scheduled (0L)'
                          : selectedDay.date < todayYmd
                            ? `Delivered · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatCompactInrFromMinor(selectedDay.estimatedAmountMinor)})`
                            : selectedDay.source === 'OVERRIDE'
                              ? `Custom Quantity · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatCompactInrFromMinor(selectedDay.estimatedAmountMinor)})`
                              : `Regular Delivery · ${formatLitresShort(selectedDay.totalLitresMl)} (${formatCompactInrFromMinor(selectedDay.estimatedAmountMinor)})`}
                    </p>
                  </div>

                  {!user ? (
                    <div className="space-y-3">
                      <p className="text-xs leading-relaxed text-[#4A4038]">
                        Sign in with your mobile number to add extra milk for guests, reduce
                        pouches, or pause any morning delivery before {cutoffShort}.
                      </p>
                      <button
                        type="button"
                        onClick={() => openAuthModal({ step: 'PHONE' })}
                        className="btn-terra inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm"
                      >
                        Sign In to Edit This Date
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : !selectedDayEditState.editable ? (
                    <p className="flex items-start gap-2 rounded-2xl border border-[#E5D9C8] bg-white px-3.5 py-3 text-xs font-medium text-[#5A4E44]">
                      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7A7066]" />
                      <span>{selectedDayEditState.reason}</span>
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {selectedDay.onLeave && selectedDay.leaveRangeId ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleCancelLeave(selectedDay.leaveRangeId!)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#056340] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#00422B] disabled:opacity-60"
                        >
                          <PlayCircle className="h-4 w-4" />
                          Resume Milk Delivery
                        </button>
                      ) : (
                        <>
                          <div className="space-y-2">
                            <p className="text-xs font-bold text-[#00422B]">
                              Adjust quantity for this day only:
                            </p>
                            {milkPouches.map((pouch) => {
                              const q = dayOverrideQty[pouch.id] ?? 0;
                              return (
                                <div
                                  key={pouch.id}
                                  className="flex items-center justify-between gap-2 rounded-2xl border border-[#E5D9C8] bg-white px-3.5 py-2.5"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-bold text-[#161514]">
                                      {pouch.name}
                                    </p>
                                    <p className="text-[11px] font-medium text-[#5A4E44]">
                                      {formatCompactInrFromMinor(pouch.priceMinor)}
                                    </p>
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
                                      aria-label={`Decrease ${pouch.name} for selected date`}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#E2D5C5] bg-[#FAF7F1] text-xs font-bold text-[#00422B] hover:bg-[#056340] hover:text-white"
                                    >
                                      <Minus className="h-3 w-3" />
                                    </button>
                                    <span className="min-w-[18px] text-center text-xs font-extrabold tabular-nums text-[#161514]">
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
                                      aria-label={`Increase ${pouch.name} for selected date`}
                                      className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#056340] text-xs font-bold text-white hover:bg-[#00422B]"
                                    >
                                      <Plus className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          <div className="space-y-2 pt-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveDayOverride()}
                              className="btn-terra inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold shadow-sm disabled:opacity-60"
                            >
                              <Sparkles className="h-3.5 w-3.5" />
                              {busy ? 'Saving...' : 'Save Custom Quantity'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePauseSingleDay(selectedDay.date)}
                              className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                              Pause Milk for This Day
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ) : null}

              {/* Vacation / Multi-Day Pause Card (Signed-in) OR Flexible Plan Promise (Guest) */}
              {user ? (
                <form
                  onSubmit={handleMarkLeave}
                  className="space-y-4 rounded-3xl border border-[#EAE0D3] bg-white p-5 shadow-[0_12px_36px_-24px_rgba(35,26,19,0.12)] sm:p-6"
                >
                  <div>
                    <h3 className="font-display text-xl font-medium italic text-[#00422B]">
                      Vacation &amp; Travel Pause
                    </h3>
                    <p className="mt-0.5 text-xs text-[#5A4E44]">
                      Pause deliveries cleanly across a date range with zero charges.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="lv-start" className="block text-[11px] font-bold text-[#161514]">
                        From Date
                      </label>
                      <input
                        id="lv-start"
                        type="date"
                        required
                        value={leaveStart}
                        onChange={(e) => setLeaveStart(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E2D5C5] bg-[#FAF7F1] px-2.5 py-2 text-xs font-medium text-[#161514] focus:border-[#056340] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="lv-end" className="block text-[11px] font-bold text-[#161514]">
                        To Date
                      </label>
                      <input
                        id="lv-end"
                        type="date"
                        required
                        value={leaveEnd}
                        onChange={(e) => setLeaveEnd(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#E2D5C5] bg-[#FAF7F1] px-2.5 py-2 text-xs font-medium text-[#161514] focus:border-[#056340] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <input
                    type="text"
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder="Reason (optional, e.g. Family holiday)"
                    className="w-full rounded-xl border border-[#E2D5C5] bg-[#FAF7F1] px-3.5 py-2.5 text-xs text-[#161514] placeholder:text-[#7D7368] focus:border-[#056340] focus:bg-white focus:outline-none"
                  />

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-full border border-amber-300 bg-amber-50 px-5 py-2.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
                  >
                    Pause Selected Dates
                  </button>

                  {monthData && monthData.leaves.length > 0 ? (
                    <div className="space-y-2 border-t border-[#EFE7DC] pt-3.5">
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6D6358]">
                        Active Paused Dates
                      </p>
                      {monthData.leaves.map((lv) => (
                        <div
                          key={lv.id}
                          className="flex items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-amber-950">
                              {lv.startDate === lv.endDate
                                ? formatHumanDateIst(lv.startDate)
                                : `${formatHumanDateIst(lv.startDate)} → ${formatHumanDateIst(lv.endDate)}`}
                            </p>
                            {lv.reason ? (
                              <p className="truncate text-[11px] text-amber-800/80">{lv.reason}</p>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancelLeave(lv.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                          >
                            <Trash2 className="h-3 w-3" />
                            Resume
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </form>
              ) : (
                <div className="space-y-3.5 rounded-3xl border border-[#EAE0D3] bg-white p-5 sm:p-6">
                  <h3 className="font-display text-xl font-medium italic text-[#00422B]">
                    Zero-Hassle Morning Routine
                  </h3>
                  <ul className="space-y-2.5 text-xs font-medium text-[#3A3530]">
                    {[
                      `Modify tomorrow's milk anytime before ${cutoffShort}`,
                      'Pause for travel days with zero billing on skipped mornings',
                      'Transparent monthly passbook synced after every doorstep drop',
                    ].map((point) => (
                      <li key={point} className="flex items-start gap-2.5">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
                        <span className="leading-snug">{point}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </StoreShell>
  );
}
