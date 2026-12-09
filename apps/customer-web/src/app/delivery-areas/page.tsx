'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  ShieldCheck,
  Sunrise,
  Truck,
} from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { storeApi } from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';

interface CoverageResult {
  pincode: string;
  serviceable: boolean;
  city: string | null;
  areaName: string | null;
  zoneName?: string | null;
  deliveryFeeMinor?: number | null;
  formattedAddress?: string | null;
}

export default function DeliveryAreasPage() {
  const { catalog, user, checkedPincode, setCheckedPincode } = useStore();
  const [pincodeInput, setPincodeInput] = useState(checkedPincode?.pincode ?? '');
  const [checking, setChecking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<CoverageResult | null>(
    checkedPincode
      ? {
          pincode: checkedPincode.pincode,
          serviceable: checkedPincode.serviceable,
          city: checkedPincode.city,
          areaName: checkedPincode.areaName,
          zoneName: checkedPincode.zoneName ?? null,
        }
      : null,
  );

  // Waitlist state when pincode is outside current route
  const [waitlistPhone, setWaitlistPhone] = useState(user?.phone ?? '');
  const [waitlistName, setWaitlistName] = useState(user?.fullName ?? '');
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);
  const [waitlistDone, setWaitlistDone] = useState(false);

  const cutoffLabel = catalog?.operationalRules.cutoffLabel ?? '7:00 PM IST';
  const freeThresholdMinor = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;

  const handleCheckPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pincodeInput.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setErrorMsg('Please enter a valid 6-digit Indian pincode.');
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    setWaitlistDone(false);
    try {
      const res = await storeApi.checkPincode(clean);
      const nextResult: CoverageResult = {
        pincode: res.pincode,
        serviceable: res.serviceable,
        city: res.city,
        areaName: res.areaName,
        zoneName: res.zoneName ?? null,
        deliveryFeeMinor: res.deliveryFeeMinor,
      };
      setResult(nextResult);
      setCheckedPincode({
        pincode: res.pincode,
        serviceable: res.serviceable,
        city: res.city,
        areaName: res.areaName,
        zoneName: res.zoneName ?? null,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not check delivery availability right now.',
      );
    } finally {
      setChecking(false);
    }
  };

  const handleDetectGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Location detection is not supported on this browser. Please enter your 6-digit pincode.');
      return;
    }
    setLocating(true);
    setErrorMsg(null);
    setWaitlistDone(false);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const detected = await storeApi.detectLocation(
            pos.coords.latitude,
            pos.coords.longitude,
          );
          const pin = detected.pincode || '';
          if (pin) setPincodeInput(pin);
          const nextResult: CoverageResult = {
            pincode: pin || 'Detected Location',
            serviceable: detected.serviceable,
            city: detected.city,
            areaName: detected.areaName,
            zoneName: detected.zoneName,
            formattedAddress: detected.formattedAddress,
          };
          setResult(nextResult);
          if (/^\d{6}$/.test(pin)) {
            setCheckedPincode({
              pincode: pin,
              serviceable: detected.serviceable,
              city: detected.city,
              areaName: detected.areaName,
              zoneName: detected.zoneName,
            });
          }
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Could not verify your location right now. Try entering your 6-digit pincode.',
          );
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setErrorMsg(
          'Location permission was declined. You can type your 6-digit pincode directly below.',
        );
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleJoinWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || waitlistPhone.replace(/\D/g, '').length < 10) return;
    setWaitlistSubmitting(true);
    setErrorMsg(null);
    try {
      await storeApi.joinPincodeWaitlist({
        pincode: result.pincode,
        phone: waitlistPhone.trim(),
        fullName: waitlistName.trim() || undefined,
      });
      setWaitlistDone(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not join the waitlist right now.');
    } finally {
      setWaitlistSubmitting(false);
    }
  };

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Header Banner */}
      <section className="w-full border-b border-[#E8D9C6] bg-[#FFFFF0] py-12 sm:py-16">
        <div className="mx-auto max-w-3xl space-y-3 px-4 text-center sm:px-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#056340]/20 bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#056340]">
            <MapPin className="h-3.5 w-3.5" />
            Morning Route Coverage
          </span>
          <h1 className="oh-editorial-heading text-3xl sm:text-5xl">
            Check Your Morning Delivery Area
          </h1>
          <p className="text-xs leading-relaxed text-[#727373] sm:text-sm">
            Enter your 6-digit pincode or use live GPS to see instant route availability for daily
            A2 milk subscriptions and farm store deliveries.
          </p>
        </div>
      </section>

      {/* Live Pincode & GPS Checker Card */}
      <section className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 sm:py-14">
        <div className="space-y-5 rounded-3xl border border-[#A03315]/55 bg-white p-6 shadow-elevated sm:p-8">
          <form onSubmit={handleCheckPincode} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <MapPin className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A03315]" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincodeInput}
                onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Enter 6-digit pincode (e.g. 380015)"
                aria-label="Enter 6-digit pincode"
                className="min-h-[48px] w-full rounded-full border border-[#E8D9C6] bg-[#FFFFF0]/60 py-3 pl-11 pr-4 text-sm font-bold tracking-wider text-[#101010] focus:border-[#056340] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={checking}
              className="btn-terra min-h-[48px] shrink-0 rounded-full px-7 py-3 text-sm font-bold shadow-soft disabled:opacity-55"
            >
              {checking ? 'Checking...' : 'Check Availability'}
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E8D9C6]/80 pt-4">
            <p className="text-xs text-[#727373]">
              Want automatic zone matching? Detect your exact street pin:
            </p>
            <button
              type="button"
              disabled={locating}
              onClick={handleDetectGps}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#056340] bg-[#E7F4EE] px-4 py-2 text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white disabled:opacity-55"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              {locating ? 'Detecting Location...' : 'Use Current GPS Location'}
            </button>
          </div>

          {errorMsg ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-hills-danger">
              {errorMsg}
            </div>
          ) : null}

          {/* Result Panel */}
          {result ? (
            result.serviceable ? (
              <div className="space-y-4 rounded-2xl border border-[#056340]/35 bg-[#E7F4EE]/70 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#056340] text-white">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-display text-xl font-medium italic text-[#00422B]">
                      Great news! We deliver to {result.pincode}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-[#4E4C4A]">
                      {[result.areaName, result.zoneName, result.city].filter(Boolean).join(' · ') ||
                        result.formattedAddress ||
                        'Active Organic HILLS™ Morning Delivery Route'}
                    </p>
                    {typeof result.deliveryFeeMinor === 'number' ? (
                      <p className="mt-1 text-xs text-[#056340]">
                        Daily milk plans: <strong>FREE delivery</strong> · Farm store orders:{' '}
                        <strong>
                          {result.deliveryFeeMinor === 0
                            ? 'FREE'
                            : formatInrFromMinor(result.deliveryFeeMinor)}
                        </strong>{' '}
                        (Free above {formatInrFromMinor(freeThresholdMinor)})
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Link
                    href="/milk-plan"
                    className="btn-terra inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold shadow-soft"
                  >
                    Start Daily Milk Plan
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/shop"
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#056340] bg-white px-5 py-2.5 text-xs font-bold text-[#056340] hover:bg-[#056340] hover:text-white"
                  >
                    Shop Farm Harvest
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4 rounded-2xl border border-[#A03315]/40 bg-[#FFF0E0] p-5">
                <div>
                  <p className="font-display text-xl font-medium italic text-[#A03315]">
                    We&apos;re expanding near {result.pincode} soon!
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4E4C4A]">
                    Our morning milk route hasn&apos;t opened in this pincode yet. Leave your mobile
                    number below and our team will notify you on WhatsApp as soon as we launch a van
                    in your area.
                  </p>
                </div>

                {waitlistDone ? (
                  <p className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-[#056340]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    You&apos;re on the priority waitlist for {result.pincode}! We&apos;ll reach out soon.
                  </p>
                ) : (
                  <form onSubmit={handleJoinWaitlist} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <input
                      type="text"
                      value={waitlistName}
                      onChange={(e) => setWaitlistName(e.target.value)}
                      placeholder="Your name (optional)"
                      className="rounded-full border border-[#E8D9C6] bg-white px-4 py-2.5 text-xs text-[#101010] focus:border-[#056340] focus:outline-none"
                    />
                    <input
                      type="tel"
                      required
                      value={waitlistPhone}
                      onChange={(e) => setWaitlistPhone(e.target.value)}
                      placeholder="Mobile / WhatsApp number *"
                      className="rounded-full border border-[#E8D9C6] bg-white px-4 py-2.5 text-xs text-[#101010] focus:border-[#056340] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={waitlistSubmitting}
                      className="btn-terra rounded-full px-5 py-2.5 text-xs font-bold disabled:opacity-50"
                    >
                      {waitlistSubmitting ? 'Saving...' : 'Notify Me'}
                    </button>
                  </form>
                )}
              </div>
            )
          ) : null}
        </div>

        {/* 3 Morning Delivery Standards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[
            {
              icon: Sunrise,
              title: '5:30 AM – 7:30 AM Drop',
              body: 'Quiet early-morning doorstep delivery before your family wakes up.',
            },
            {
              icon: Clock,
              title: `Cutoff at ${cutoffLabel}`,
              body: 'Edit tomorrow’s milk quantity, request extra litres, or pause anytime before cutoff.',
            },
            {
              icon: Truck,
              title: `Free Store Delivery`,
              body: `Always free on daily milk subscriptions and store orders above ${formatInrFromMinor(freeThresholdMinor)}.`,
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0] p-5 text-center shadow-soft"
              >
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#FDF2EE] text-[#A03315]">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-3 font-display text-base font-bold text-[#056340]">
                  {card.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#727373]">{card.body}</p>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#727373]">
          <ShieldCheck className="h-4 w-4 text-[#056340]" />
          <span>Dedicated local Organic HILLS™ delivery partner assigned to every active route</span>
        </div>
      </section>
    </StoreShell>
  );
}
