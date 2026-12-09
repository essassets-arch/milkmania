'use client';

import React, { useEffect, useId, useState } from 'react';
import { Search, X } from 'lucide-react';

export interface ActiveFilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function SearchFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search...',
  children,
  chips = [],
  onClearAll,
}: {
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  children?: React.ReactNode;
  chips?: ActiveFilterChip[];
  onClearAll?: () => void;
}) {
  const inputId = useId();
  const [draft, setDraft] = useState(searchValue);

  useEffect(() => {
    setDraft(searchValue);
  }, [searchValue]);

  useEffect(() => {
    if (draft === searchValue) return;
    const timer = setTimeout(() => {
      onSearchChange(draft);
    }, 300);
    return () => clearTimeout(timer);
  }, [draft, searchValue, onSearchChange]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2.5 rounded-xl border border-hills-border bg-hills-surface p-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-[220px] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted"
            aria-hidden="true"
          />
          <input
            id={inputId}
            name="tableSearch"
            type="search"
            aria-label={searchPlaceholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full rounded-lg border border-hills-border bg-hills-canvas/50 py-2 pl-9 pr-8 text-sm text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:bg-white focus:outline-none focus:ring-2 focus:ring-hills-green/20"
          />
          {draft ? (
            <button
              type="button"
              onClick={() => {
                setDraft('');
                onSearchChange('');
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-hills-muted hover:text-hills-text"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {children ? (
          <div className="flex flex-wrap items-center gap-2">{children}</div>
        ) : null}

        {onClearAll && (chips.length > 0 || searchValue) ? (
          <button
            type="button"
            onClick={() => {
              setDraft('');
              onClearAll();
            }}
            className="rounded-lg border border-hills-border px-3 py-2 text-xs font-medium text-hills-secondary hover:bg-hills-subtle"
          >
            Reset
          </button>
        ) : null}
      </div>

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1.5 rounded-full border border-hills-border bg-hills-surface px-2.5 py-1 text-xs font-medium text-hills-text"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remove ${chip.label} filter`}
                className="rounded-full p-0.5 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {onClearAll ? (
            <button
              type="button"
              onClick={onClearAll}
              className="text-xs font-medium text-hills-green hover:underline"
            >
              Clear all
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
