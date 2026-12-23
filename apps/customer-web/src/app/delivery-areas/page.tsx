'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  LocateFixed,
  MapPin,
  ShieldCheck,
  Sunrise,
  Truck,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import { storeApi } from '@/lib/store-api';
import { formatCompactInrFromMinor, formatCutoffTime12h } from '@/lib/storefront-helpers';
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

  const cutoffShort = formatCutoffTime12h(catalog?.operationalRules, false);
  const cutoffWithIst = formatCutoffTime12h(catalog?.operationalRules, true);
  const freeThresholdMinor = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;
  const liveStats = catalog?.liveStats;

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
      setErrorMsg(
        'Location detection is not supported on this browser. Please enter your 6-digit pincode.',
      );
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
          'Location permission was declined. You can type your 6-digit pincode directly above.',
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
      {/* Full-Width Warm Ivory Editorial Header */}
      <section className="w-full border-b border-[#EAE0D3] bg-[#FAF7F1] py-8 sm:py-11">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="oh-editorial-heading text-3xl sm:text-[42px] sm:leading-[1.12]">
              Check Your Morning Delivery Area
            </h1>
            <p className="mt-2.5 text-xs leading-relaxed text-[#52463D] sm:text-sm">
              Enter your 6-digit pincode or pin your live location to confirm instant morning route
              coverage for daily A2 cow milk and fresh farm store orders.
            </p>
          </div>

          {/* Live Route Coverage Strip */}
          <div className="mx-auto mt-6 grid max-w-4xl grid-cols-2 overflow-hidden rounded-2xl border border-[#E4D8C7] bg-white/90 sm:grid-cols-4">
            <div className="flex items-center gap-2 px-3 py-3 sm:gap-2.5 sm:px-4">
              <MapPin className="h-4 w-4 shrink-0 text-[#A03315]" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Active Routes
                </p>
                <p className="truncate text-xs font-extrabold tabular-nums text-[#00422B]">
                  {liveStats ? `${liveStats.serviceableAreas} Delivery Areas` : 'Expanding Daily'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 border-l border-[#E4D8C7] px-3 py-3 sm:gap-2.5 sm:px-4">
              <Compass className="h-4 w-4 shrink-0 text-[#056340]" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Covered Pincodes
                </p>
                <p className="truncate text-xs font-extrabold tabular-nums text-[#00422B]">
                  {liveStats
                    ? `${liveStats.serviceablePincodes} Active Pincodes`
                    : 'Check Below'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 border-t border-[#E4D8C7] px-3 py-3 sm:gap-2.5 sm:border-l sm:border-t-0 sm:px-4">
              <Sunrise className="h-4 w-4 shrink-0 text-[#A03315]" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Drop Window
                </p>
                <p className="truncate text-xs font-extrabold text-[#00422B]">5:30 AM – 7:30 AM</p>
              </div>
            </div>
            <div className="flex items-center gap-2 border-l border-t border-[#E4D8C7] px-3 py-3 sm:gap-2.5 sm:border-t-0 sm:px-4">
              <Clock className="h-4 w-4 shrink-0 text-[#056340]" />
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#6D6358]">
                  Daily Cutoff
                </p>
                <p className="truncate text-xs font-extrabold text-[#00422B]">{cutoffWithIst}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width 12-Column Asymmetric Coverage Workspace (Zero Side Gaps) */}
      <section className="mx-auto max-w-[1380px] space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          {/* Left: Interactive Pincode & GPS Checker + Onboarding Steps */}
          <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div className="space-y-5 rounded-3xl border border-[#E5D9C8] bg-white p-6 shadow-[0_14px_40px_-24px_rgba(35,26,19,0.16)] sm:p-8">
              <div className="space-y-1">
                <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                  Instant Route Lookup
                </h2>
                <p className="text-xs text-[#5A4E44] sm:text-sm">
                  Type your 6-digit pincode to see assigned neighbourhood coverage and delivery fee
                  rules right away.
                </p>
              </div>

              <form onSubmit={handleCheckPincode} className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <MapPin className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A03315]" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincodeInput}
                    onChange={(e) =>
                      setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="Enter 6-digit pincode (e.g. 380015)"
                    aria-label="Enter 6-digit pincode"
                    className="min-h-[48px] w-full rounded-full border border-[#E2D5C5] bg-[#FAF7F1] py-3 pl-11 pr-4 text-sm font-bold tracking-wider text-[#161514] placeholder:font-medium placeholder:tracking-normal placeholder:text-[#7D7368] focus:border-[#056340] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={checking}
                  className="btn-terra min-h-[48px] shrink-0 rounded-full px-7 py-3 text-sm font-bold shadow-sm disabled:opacity-55"
                >
                  {checking ? 'Checking...' : 'Check Availability'}
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFE7DC] pt-4">
                <p className="text-xs font-medium text-[#5A4E44]">
                  Prefer automatic neighbourhood detection? Pin your exact doorstep:
                </p>
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleDetectGps}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-full border border-[#056340]/45 bg-[#E7F4EE] px-4 py-2 text-xs font-bold text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white disabled:opacity-55 sm:w-auto"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  {locating ? 'Detecting Location...' : 'Pin My Current Location'}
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
                  <div className="space-y-4 rounded-2xl border border-[#056340]/30 bg-[#E7F4EE]/75 p-5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#056340] text-white">
                        <CheckCircle2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-display text-xl font-medium italic text-[#00422B]">
                          Great news! We deliver to {result.pincode}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-[#4A4038]">
                          {[result.areaName, result.zoneName, result.city]
                            .filter(Boolean)
                            .join(' · ') ||
                            result.formattedAddress ||
                            'Active Organic HILLS™ Morning Delivery Route'}
                        </p>
                        {typeof result.deliveryFeeMinor === 'number' ? (
                          <p className="mt-1.5 text-xs font-medium text-[#00422B]">
                            Daily A2 milk plans: <strong>FREE morning drop</strong> · Farm store
                            orders:{' '}
                            <strong>
                              {result.deliveryFeeMinor === 0
                                ? 'FREE'
                                : formatCompactInrFromMinor(result.deliveryFeeMinor)}
                            </strong>{' '}
                            (Free above {formatCompactInrFromMinor(freeThresholdMinor)})
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <Link
                        href="/milk-plan"
                        className="btn-terra inline-flex min-h-[42px] items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm"
                      >
                        Start Daily A2 Milk Plan
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href="/a2-ghee"
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                      >
                        Shop A2 Bilona Ghee
                      </Link>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 rounded-2xl border border-[#A03315]/30 bg-[#FFF4EE] p-5">
                    <div>
                      <p className="font-display text-xl font-medium italic text-[#A03315]">
                        We&apos;re expanding near {result.pincode} soon!
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[#4A4038]">
                        Our morning milk route hasn&apos;t opened in this pincode yet. Leave your
                        mobile number below and our team will notify you as soon as a chilled route
                        opens in your area.
                      </p>
                    </div>

                    {waitlistDone ? (
                      <p className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-xs font-bold text-[#056340]">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        You&apos;re on the priority waitlist for {result.pincode}! We&apos;ll reach
                        out soon.
                      </p>
                    ) : (
                      <form
                        onSubmit={handleJoinWaitlist}
                        className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                      >
                        <input
                          type="text"
                          value={waitlistName}
                          onChange={(e) => setWaitlistName(e.target.value)}
                          placeholder="Your name (optional)"
                          className="rounded-full border border-[#E2D5C5] bg-white px-4 py-2.5 text-xs text-[#161514] focus:border-[#056340] focus:outline-none"
                        />
                        <input
                          type="tel"
                          required
                          value={waitlistPhone}
                          onChange={(e) => setWaitlistPhone(e.target.value)}
                          placeholder="Mobile / WhatsApp number *"
                          className="rounded-full border border-[#E2D5C5] bg-white px-4 py-2.5 text-xs text-[#161514] focus:border-[#056340] focus:outline-none"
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

            {/* 3-Step Route Onboarding Hairline Card */}
            <div className="rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] p-6 sm:p-7">
              <h3 className="font-display text-xl font-medium italic text-[#00422B]">
                How Morning Delivery Works in Your Neighbourhood
              </h3>
              <div className="mt-4 grid grid-cols-1 divide-y divide-[#E2D4C1] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                {[
                  {
                    step: '01',
                    title: 'Confirm Pincode',
                    desc: 'Verify instant route coverage or join our priority expansion list.',
                  },
                  {
                    step: '02',
                    title: 'Set Your Milk Plan',
                    desc: `Pick 500 ml, 1 L, or 5 L pouches and edit anytime before ${cutoffShort}.`,
                  },
                  {
                    step: '03',
                    title: 'Silent Dawn Drop',
                    desc: 'Chilled A2 milk placed quietly at your doorstep between 5:30 and 7:30 AM.',
                  },
                ].map((item, idx) => (
                  <div
                    key={item.step}
                    className={`py-3 sm:py-0 ${
                      idx === 0 ? 'sm:pr-4' : idx === 1 ? 'sm:px-4' : 'sm:pl-4'
                    }`}
                  >
                    <span className="font-display text-lg font-medium italic text-[#A03315]">
                      {item.step}
                    </span>
                    <p className="mt-1 text-xs font-extrabold text-[#00422B]">{item.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#52463D]">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Full-Bleed Doorstep Photo + Delivery Standards Card */}
          <div className="flex flex-col overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_14px_40px_-24px_rgba(35,26,19,0.16)] lg:col-span-5">
            <div className="relative aspect-[16/10] w-full shrink-0 overflow-hidden bg-[#ECE3D5]">
              <img
                src={resolvePublicAsset('/images/milk-doorstep-delivery.jpg')}
                alt="Organic HILLS morning A2 milk delivered quietly to your doorstep"
                className="h-full w-full object-cover object-center"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#161514]/80 via-[#161514]/25 to-transparent"
              />
              <div className="absolute bottom-3.5 left-4 right-4 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-black/35 px-3.5 py-2 text-white backdrop-blur-md">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478]">
                    Chilled Cold-Chain Route
                  </p>
                  <p className="text-xs font-semibold">Dedicated Local Neighbourhood Partners</p>
                </div>
                <Sunrise className="h-4 w-4 shrink-0 text-[#E8C478]" />
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-5 p-6">
              <div className="space-y-4">
                {[
                  {
                    icon: Sunrise,
                    title: '5:30 AM – 7:30 AM Quiet Drop',
                    body: 'Delivered silently before your family wakes up — zero noisy doorbell rings unless requested.',
                  },
                  {
                    icon: Clock,
                    title: `Flexible Edits Before ${cutoffShort}`,
                    body: 'Hosting guests or heading out of town? Adjust litres or pause mornings with zero penalty.',
                  },
                  {
                    icon: Truck,
                    title: 'Free Daily Milk Delivery',
                    body: `Always free on daily milk plans, plus free farm store delivery above ${formatCompactInrFromMinor(freeThresholdMinor)}.`,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#056340] ring-1 ring-[#E5D9C8]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-xs font-extrabold text-[#00422B]">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[#52463D]">{item.body}</p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 border-t border-[#E2D4C1] pt-4 text-xs font-semibold text-[#00422B]">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#056340]" />
                <span>Every active route is served by a verified Organic HILLS™ partner</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </StoreShell>
  );
}
