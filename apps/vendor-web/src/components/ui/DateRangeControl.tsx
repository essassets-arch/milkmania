'use client';

import React from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysIst, getIstMonthBounds, getTodayIst, getTomorrowIst } from '@milkmania/shared';

export function shiftDateRange(
  fromDate: string,
  toDate: string,
  direction: -1 | 1,
): { fromDate: string; toDate: string } {
  const fromMs = Date.parse(`${fromDate}T00:00:00.000Z`);
  const toMs = Date.parse(`${toDate}T00:00:00.000Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
    return { fromDate, toDate };
  }
  const spanDays = Math.max(1, Math.round((toMs - fromMs) / 86_400_000) + 1);
  const delta = direction * spanDays;
  return {
    fromDate: addDaysIst(fromDate, delta),
    toDate: addDaysIst(toDate, delta),
  };
}

export function DateRangeControl({
  fromDate,
  toDate,
  onChange,
  showTomorrow = true,
  allowRangeToggle = true,
  maxDate,
}: {
  fromDate: string;
  toDate: string;
  onChange: (next: { fromDate: string; toDate: string }) => void;
  showTomorrow?: boolean;
  allowRangeToggle?: boolean;
  maxDate?: string;
}) {
  const todayIst = getTodayIst();
  const tomorrowIst = getTomorrowIst();
  const isSingleDay = fromDate === toDate;

  const applySingleDay = (ymd: string) => onChange({ fromDate: ymd, toDate: ymd });

  const applyRollingDays = (days: number) => {
    const end = todayIst;
    const start = addDaysIst(end, -(days - 1));
    onChange({ fromDate: start, toDate: end });
  };

  const applyThisMonth = () => {
    const [yStr, mStr] = todayIst.split('-');
    const bounds = getIstMonthBounds(Number(yStr), Number(mStr));
    onChange({
      fromDate: bounds.startDate,
      toDate: maxDate && bounds.endDate > maxDate ? maxDate : bounds.endDate,
    });
  };

  const handleShift = (dir: -1 | 1) => {
    const shifted = shiftDateRange(fromDate, toDate, dir);
    if (maxDate && shifted.toDate > maxDate) {
      if (isSingleDay) {
        onChange({ fromDate: maxDate, toDate: maxDate });
      }
      return;
    }
    onChange(shifted);
  };

  const spanDays =
    Math.max(
      1,
      Math.round(
        (Date.parse(`${toDate}T00:00:00.000Z`) - Date.parse(`${fromDate}T00:00:00.000Z`)) /
          86_400_000,
      ) + 1,
    ) || 1;

  const isToday = isSingleDay && fromDate === todayIst;
  const isTomorrow = isSingleDay && fromDate === tomorrowIst;
  const is7d = !isSingleDay && toDate === todayIst && spanDays === 7;
  const is14d = !isSingleDay && toDate === todayIst && spanDays === 14;
  const is30d = !isSingleDay && toDate === todayIst && spanDays === 30;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Quick Presets */}
      <div
        role="group"
        aria-label="Date range presets"
        className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-hills-border bg-white p-1"
      >
        <button
          type="button"
          onClick={() => applySingleDay(todayIst)}
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
            isToday
              ? 'bg-hills-green text-white shadow-sm'
              : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
          }`}
        >
          Today
        </button>
        {showTomorrow ? (
          <button
            type="button"
            onClick={() => applySingleDay(tomorrowIst)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              isTomorrow
                ? 'bg-hills-green text-white shadow-sm'
                : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
            }`}
          >
            Tomorrow
          </button>
        ) : null}
        {allowRangeToggle ? (
          <>
            <button
              type="button"
              onClick={() => applyRollingDays(7)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                is7d
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              7D
            </button>
            <button
              type="button"
              onClick={() => applyRollingDays(14)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                is14d
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              14D
            </button>
            <button
              type="button"
              onClick={() => applyRollingDays(30)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                is30d
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              30D
            </button>
            <button
              type="button"
              onClick={applyThisMonth}
              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-hills-secondary transition hover:bg-hills-subtle hover:text-hills-text"
            >
              This Month
            </button>
          </>
        ) : null}
      </div>

      {/* Decrement / Date Range Picker / Increment */}
      <div className="inline-flex items-center overflow-hidden rounded-xl border border-hills-border bg-white">
        <button
          type="button"
          onClick={() => handleShift(-1)}
          title={isSingleDay ? 'Previous day' : `Previous ${spanDays} days`}
          aria-label={isSingleDay ? 'Previous day' : 'Previous date range'}
          className="inline-flex h-9 w-8 items-center justify-center border-r border-hills-border bg-hills-canvas/70 text-hills-text transition hover:bg-hills-subtle"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-hills-green" />
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            max={maxDate && toDate > maxDate ? maxDate : toDate}
            onChange={(e) => {
              const nextFrom = e.target.value;
              if (!nextFrom) return;
              onChange({
                fromDate: nextFrom,
                toDate: nextFrom > toDate ? nextFrom : toDate,
              });
            }}
            className="bg-transparent text-xs font-semibold tabular-nums text-hills-text focus:outline-none"
          />
          {allowRangeToggle ? (
            <>
              <span className="text-hills-muted">to</span>
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                min={fromDate}
                max={maxDate}
                onChange={(e) => {
                  const nextTo = e.target.value;
                  if (!nextTo) return;
                  onChange({
                    fromDate: nextTo < fromDate ? nextTo : fromDate,
                    toDate: nextTo,
                  });
                }}
                className="bg-transparent text-xs font-semibold tabular-nums text-hills-text focus:outline-none"
              />
            </>
          ) : null}
        </div>

        <button
          type="button"
          disabled={Boolean(maxDate && toDate >= maxDate)}
          onClick={() => handleShift(1)}
          title={isSingleDay ? 'Next day' : `Next ${spanDays} days`}
          aria-label={isSingleDay ? 'Next day' : 'Next date range'}
          className="inline-flex h-9 w-8 items-center justify-center border-l border-hills-border bg-hills-canvas/70 text-hills-text transition hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
