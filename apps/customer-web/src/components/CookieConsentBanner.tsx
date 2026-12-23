'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';

interface CookiePrefs {
  essential: true;
  analytics: boolean;
  promotions: boolean;
  updatedAt: string;
}

const STORAGE_KEY = 'organic_hills_cookie_consent_v1';

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [promotions, setPromotions] = useState(true);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      setVisible(true);
    }
  }, []);

  const savePrefs = (next: { analytics: boolean; promotions: boolean }) => {
    const payload: CookiePrefs = {
      essential: true,
      analytics: next.analytics,
      promotions: next.promotions,
      updatedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors in private browsing
    }
    setVisible(false);
    setShowPrefs(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie and Privacy Preferences"
      className="fixed bottom-[82px] left-3 right-3 z-[60] mx-auto max-h-[76vh] max-w-4xl overflow-y-auto rounded-3xl border border-hills-border bg-white/95 p-4 shadow-elevated backdrop-blur md:bottom-5 md:left-5 md:right-5 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-hills-green-soft p-2.5 text-hills-green shrink-0">
            <Cookie className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-hills-text">
              Your Privacy, Cookies &amp; Permissions
            </h2>
            <p className="text-xs leading-relaxed text-hills-secondary">
              We use essential session cookies to keep your cart, milk calendar, and OTP login
              secure. Location and camera permissions are requested only when you tap to pin your
              address or upload a photo. Read our{' '}
              <Link href="/privacy" className="font-semibold text-hills-green underline">
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link href="/support" className="font-semibold text-hills-green underline">
                Terms &amp; Rules
              </Link>
              .
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => savePrefs({ analytics: false, promotions: false })}
          aria-label="Close with essential cookies only"
          className="self-end rounded-lg p-1 text-hills-muted hover:bg-hills-subtle sm:self-start"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showPrefs ? (
        <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5 sm:grid-cols-3">
          <div className="rounded-lg bg-white p-2.5 border border-hills-border">
            <div className="flex items-center justify-between text-xs font-bold text-hills-text">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-hills-green" />
                Essential Session
              </span>
              <span className="text-[10px] font-semibold text-hills-green">Always On</span>
            </div>
            <p className="mt-1 text-[11px] text-hills-muted">
              Required for secure login, cart sync, and order checkout.
            </p>
          </div>

          <label className="rounded-lg bg-white p-2.5 border border-hills-border cursor-pointer">
            <div className="flex items-center justify-between text-xs font-bold text-hills-text">
              <span>Performance &amp; Usage</span>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green"
              />
            </div>
            <p className="mt-1 text-[11px] text-hills-muted">
              Helps us improve delivery speed and storefront reliability.
            </p>
          </label>

          <label className="rounded-lg bg-white p-2.5 border border-hills-border cursor-pointer">
            <div className="flex items-center justify-between text-xs font-bold text-hills-text">
              <span>Seasonal Offers</span>
              <input
                type="checkbox"
                checked={promotions}
                onChange={(e) => setPromotions(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green"
              />
            </div>
            <p className="mt-1 text-[11px] text-hills-muted">
              Shows relevant seasonal mango, ghee, and coupon alerts.
            </p>
          </label>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setShowPrefs((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-secondary hover:bg-hills-subtle"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {showPrefs ? 'Hide Preferences' : 'Manage Preferences'}
        </button>
        <button
          type="button"
          onClick={() => savePrefs({ analytics: false, promotions: false })}
          className="rounded-xl border border-hills-border bg-hills-canvas px-3.5 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
        >
          Essential Only
        </button>
        {showPrefs ? (
          <button
            type="button"
            onClick={() => savePrefs({ analytics, promotions })}
            className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={() => savePrefs({ analytics: true, promotions: true })}
            className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
          >
            Accept All
          </button>
        )}
      </div>
    </div>
  );
}
