'use client';

import React from 'react';
import { Minus, Plus } from 'lucide-react';

export function stepNumberValue(
  rawValue: string,
  delta: number,
  options: { min?: number; max?: number; decimals?: number } = {},
): string {
  const { min = 0, max, decimals = 2 } = options;
  const parsed = Number(rawValue);
  const base = Number.isFinite(parsed) ? parsed : 0;
  let next = base + delta;
  if (next < min) next = min;
  if (max !== undefined && next > max) next = max;
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(next * factor) / factor;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(decimals).replace(/\.?0+$/, '');
}

export function NumberStepper({
  id,
  value,
  onChange,
  step = 1,
  min = 0,
  max,
  suffix,
  ariaLabel,
  disabled = false,
  compact = false,
}: {
  id?: string;
  value: string;
  onChange: (next: string) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
  ariaLabel: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  const decimals = Number.isInteger(step) ? 0 : 2;
  const currentNum = Number(value);
  const atMin = Number.isFinite(currentNum) && currentNum <= min;
  const atMax = max !== undefined && Number.isFinite(currentNum) && currentNum >= max;

  return (
    <div
      className={`inline-flex items-center overflow-hidden rounded-lg border border-hills-border bg-white focus-within:border-hills-green focus-within:ring-2 focus-within:ring-hills-green/20 ${
        disabled ? 'opacity-60' : ''
      }`}
    >
      <button
        type="button"
        disabled={disabled || atMin}
        onClick={() => onChange(stepNumberValue(value, -step, { min, max, decimals }))}
        aria-label={`Decrease ${ariaLabel} by ${step}`}
        className={`inline-flex items-center justify-center border-r border-hills-border bg-hills-canvas/80 text-hills-text transition hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-40 ${
          compact ? 'h-8 w-7' : 'h-10 w-9'
        }`}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <input
        id={id}
        type="number"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`bg-white text-center font-semibold tabular-nums text-hills-text focus:outline-none ${
          compact ? 'w-16 px-1.5 py-1 text-xs sm:text-sm' : 'w-24 px-2 py-2 text-sm'
        }`}
      />

      {suffix ? (
        <span
          className={`border-l border-hills-border/60 bg-hills-canvas/50 font-semibold text-hills-secondary ${
            compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-2 text-xs'
          }`}
        >
          {suffix}
        </span>
      ) : null}

      <button
        type="button"
        disabled={disabled || atMax}
        onClick={() => onChange(stepNumberValue(value, step, { min, max, decimals }))}
        aria-label={`Increase ${ariaLabel} by ${step}`}
        className={`inline-flex items-center justify-center border-l border-hills-border bg-hills-canvas/80 text-hills-text transition hover:bg-hills-green-soft hover:text-hills-green disabled:cursor-not-allowed disabled:opacity-40 ${
          compact ? 'h-8 w-7' : 'h-10 w-9'
        }`}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
