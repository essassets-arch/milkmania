'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, MapPin, Sparkles, Truck, X } from 'lucide-react';
import { STORE_TRANSLATIONS } from '@milkmania/shared';
import { storeApi } from '@/lib/store-api';
import type { SavedPincodeInfo } from '@/lib/store-storage';
import { useStore } from '@/components/StoreContext';

export function PincodeModal() {
  const { pincodeModalOpen, closePincodeModal, checkedPincode, setCheckedPincode, locale } =
    useStore();
  const t = STORE_TRANSLATIONS[locale];

  const [pincode, setPincode] = useState('');
  const [result, setResult] = useState<SavedPincodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waitPhone, setWaitPhone] = useState('');
  const [waitSaved, setWaitSaved] = useState(false);

  useEffect(() => {
    if (!pincodeModalOpen) return;
    if (checkedPincode) {
      setPincode(checkedPincode.pincode);
      setResult(checkedPincode);
    }
    setErrorMsg(null);
    setWaitSaved(false);
  }, [pincodeModalOpen, checkedPincode]);

  if (!pincodeModalOpen) return null;

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pincode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    setBusy(true);
    setErrorMsg(null);
    setWaitSaved(false);
    try {
      const res = await storeApi.checkPincode(cleaned);
      const info: SavedPincodeInfo = {
        pincode: res.pincode,
        serviceable: res.serviceable,
        city: res.city,
        areaName: res.areaName,
        zoneName: res.zoneName ?? null,
      };
      setResult(info);
      setCheckedPincode(info);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check delivery area right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || waitPhone.replace(/\D/g, '').length < 10) return;
    setBusy(true);
    try {
      await storeApi.joinPincodeWaitlist({
        pincode: result.pincode,
        phone: waitPhone.trim(),
      });
      setWaitSaved(true);
    } catch {
      setErrorMsg('Could not save your waitlist request. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Check morning delivery area"
      onClick={closePincodeModal}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-t-3xl bg-white shadow-elevated sm:rounded-3xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-hills-border bg-hills-cream/70 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-hills-green-soft text-hills-green">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold text-hills-text">
                Check Your Delivery Area
              </h3>
              <p className="text-[11px] text-hills-muted">{t.checkPincode}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closePincodeModal}
            aria-label="Close delivery area checker"
            className="rounded-xl p-1.5 text-hills-muted hover:bg-hills-subtle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <form onSubmit={handleCheck} className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit pincode (e.g. 380015)"
              className="flex-1 rounded-2xl border border-hills-border bg-hills-canvas/50 px-4 py-2.5 text-sm font-bold tracking-wider text-hills-text tabular-nums focus:border-hills-green focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || pincode.length !== 6}
              className="rounded-2xl bg-hills-green px-5 py-2.5 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-50"
            >
              {busy ? '...' : 'Check'}
            </button>
          </form>

          {errorMsg ? (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-hills-danger">
              {errorMsg}
            </p>
          ) : null}

          {result ? (
            result.serviceable ? (
              <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/80 p-4 space-y-2">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-hills-green" />
                  <div>
                    <p className="text-sm font-bold text-hills-forest">{t.serviceableMsg}</p>
                    <p className="mt-0.5 text-xs font-semibold text-hills-green">
                      Pincode {result.pincode}
                      {result.zoneName
                        ? ` · ${result.zoneName}${result.city ? `, ${result.city}` : ''}`
                        : result.areaName
                          ? ` · ${result.areaName}${result.city ? `, ${result.city}` : ''}`
                          : result.city
                            ? ` · ${result.city}`
                            : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-[11px] font-medium text-hills-secondary">
                  <Truck className="h-3.5 w-3.5 text-hills-green" />
                  <span>Chilled morning doorstep drop · 5:30 AM – 7:30 AM</span>
                </div>
                <button
                  type="button"
                  onClick={closePincodeModal}
                  className="w-full rounded-xl bg-hills-green py-2 text-xs font-bold text-white hover:bg-hills-green-hover"
                >
                  Start Shopping for {result.pincode}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-xs text-amber-950">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold">
                      {result.pincode}: {t.notServiceableMsg}
                    </p>
                    <p className="mt-0.5 text-amber-900">
                      Leave your WhatsApp number — we prioritize new morning routes where families
                      request us most.
                    </p>
                  </div>
                </div>
                {waitSaved ? (
                  <p className="rounded-xl bg-hills-green-soft px-3 py-2 font-bold text-hills-green">
                    ✓ You&apos;re on the priority list! We&apos;ll message you on WhatsApp as soon
                    as we launch in {result.pincode}.
                  </p>
                ) : (
                  <form onSubmit={handleWaitlist} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="tel"
                      required
                      value={waitPhone}
                      onChange={(e) => setWaitPhone(e.target.value)}
                      placeholder="WhatsApp number (+91...)"
                      className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs text-hills-text focus:border-amber-600 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50"
                    >
                      {t.notifyMe}
                    </button>
                  </form>
                )}
              </div>
            )
          ) : (
            <div className="rounded-2xl border border-hills-border bg-hills-canvas/60 p-3.5 text-xs text-hills-secondary">
              Enter your 6-digit area pincode to confirm early-morning chilled milk &amp; organic
              produce delivery at your doorstep.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
