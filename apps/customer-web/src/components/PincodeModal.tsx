'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, LocateFixed, MapPin, Sparkles, Truck, X } from 'lucide-react';
import { STORE_TRANSLATIONS } from '@milkmania/shared';
import { storeApi } from '@/lib/store-api';
import type { SavedPincodeInfo } from '@/lib/store-storage';
import { useStore } from '@/components/StoreContext';

export function PincodeModal() {
  const {
    pincodeModalOpen,
    closePincodeModal,
    checkedPincode,
    setCheckedPincode,
    locale,
    user,
    setUser,
    openAuthModal,
  } = useStore();
  const t = STORE_TRANSLATIONS[locale];

  const [pincode, setPincode] = useState('');
  const [result, setResult] = useState<SavedPincodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [detectingGps, setDetectingGps] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [detectedAddressHint, setDetectedAddressHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [waitPhone, setWaitPhone] = useState('');
  const [waitSaved, setWaitSaved] = useState(false);

  useEffect(() => {
    if (!pincodeModalOpen) return;
    if (checkedPincode) {
      setPincode(checkedPincode.pincode);
      setResult(checkedPincode);
    } else if (user?.customerProfile?.pincode) {
      setPincode(user.customerProfile.pincode);
    }
    setErrorMsg(null);
    setWaitSaved(false);
    setSavedNotice(null);
    setDetectedAddressHint(null);
  }, [pincodeModalOpen, checkedPincode, user?.customerProfile?.pincode]);

  if (!pincodeModalOpen) return null;

  const syncLocationToAccount = async (payload: {
    pincode?: string;
    latitude?: number;
    longitude?: number;
    addressLine?: string;
  }) => {
    if (!user || user.role !== 'CONSUMER') return;
    try {
      const updated = await storeApi.updateMyLocation(payload);
      if (updated.customerProfile) {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                customerProfile: {
                  ...(prev.customerProfile ?? updated.customerProfile!),
                  ...updated.customerProfile!,
                },
              }
            : prev,
        );
      }
      if (updated.matchedZoneName) {
        setSavedNotice(
          `Saved to your account · Delivery Area: ${updated.matchedZoneName}${
            updated.assignedDeliveryBoyName
              ? ` · Partner: ${updated.assignedDeliveryBoyName}`
              : ''
          }`,
        );
      } else if (payload.pincode) {
        setSavedNotice(`Saved pincode ${payload.pincode} to your account.`);
      }
    } catch {
      // Non-blocking account sync
    }
  };

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pincode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    setBusy(true);
    setErrorMsg(null);
    setWaitSaved(false);
    setSavedNotice(null);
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
      if (res.serviceable && user?.role === 'CONSUMER') {
        await syncLocationToAccount({ pincode: res.pincode });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not check delivery area right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleDetectCurrentLocation = () => {
    if (detectingGps || busy) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg(
        'Location detection is not supported in this browser. Please enter your 6-digit pincode instead.',
      );
      return;
    }
    setDetectingGps(true);
    setErrorMsg(null);
    setSavedNotice(null);
    setWaitSaved(false);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        void (async () => {
          try {
            const detected = await storeApi.detectLocation(lat, lng);
            if (detected.formattedAddress) {
              setDetectedAddressHint(detected.formattedAddress);
            }
            if (detected.pincode) {
              setPincode(detected.pincode);
              const info: SavedPincodeInfo = {
                pincode: detected.pincode,
                serviceable: detected.serviceable,
                city: detected.city,
                areaName: detected.areaName,
                zoneName: detected.zoneName,
              };
              setResult(info);
              setCheckedPincode(info);
            } else if (detected.serviceable) {
              setResult({
                pincode: user?.customerProfile?.pincode ?? '000000',
                serviceable: true,
                city: detected.city,
                areaName: detected.areaName,
                zoneName: detected.zoneName,
              });
            } else {
              setErrorMsg(
                'We pinned your GPS location, but could not identify a 6-digit pincode automatically. Please type your 6-digit pincode above.',
              );
            }

            if (user?.role === 'CONSUMER') {
              await syncLocationToAccount({
                pincode: detected.pincode ?? undefined,
                latitude: lat,
                longitude: lng,
                addressLine:
                  !user.customerProfile?.addressLine && detected.formattedAddress
                    ? detected.formattedAddress
                    : undefined,
              });
            }
          } catch (err) {
            setErrorMsg(
              err instanceof Error
                ? err.message
                : 'Could not detect your delivery area from GPS. Please enter your 6-digit pincode.',
            );
          } finally {
            setDetectingGps(false);
          }
        })();
      },
      (geoErr) => {
        setDetectingGps(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setErrorMsg(
            'Location permission was blocked. Please allow location access in your browser or enter your 6-digit pincode.',
          );
        } else if (geoErr.code === geoErr.TIMEOUT) {
          setErrorMsg(
            'Location lookup timed out. Please try again or enter your 6-digit pincode.',
          );
        } else {
          setErrorMsg(
            'Could not read your device location right now. Please enter your 6-digit pincode.',
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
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

  const needsDoorstepProfile = Boolean(
    user &&
      (user.fullName === 'Organic HILLS Customer' || !user.customerProfile?.addressLine?.trim()),
  );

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
          <button
            type="button"
            disabled={detectingGps || busy}
            onClick={handleDetectCurrentLocation}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-hills-green/40 bg-hills-green-soft/70 px-4 py-2.5 text-xs font-bold text-hills-forest transition hover:bg-hills-green-soft disabled:opacity-60"
          >
            <LocateFixed className={`h-4 w-4 text-hills-green ${detectingGps ? 'animate-spin' : ''}`} />
            {detectingGps ? 'Detecting your current location...' : 'Detect My Current Location (GPS)'}
          </button>

          <form onSubmit={handleCheck} className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pincode}
              onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit pincode (e.g. 380006)"
              className="flex-1 rounded-2xl border border-hills-border bg-hills-canvas/50 px-4 py-2.5 text-sm font-bold tracking-wider text-hills-text tabular-nums focus:border-hills-green focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy || detectingGps || pincode.length !== 6}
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
              <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/80 p-4 space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-hills-green" />
                  <div>
                    <p className="text-sm font-bold text-hills-forest">{t.serviceableMsg}</p>
                    <p className="mt-0.5 text-xs font-semibold text-hills-green">
                      {result.pincode !== '000000' ? `Pincode ${result.pincode}` : 'GPS area matched'}
                      {result.zoneName
                        ? ` · ${result.zoneName}${result.city ? `, ${result.city}` : ''}`
                        : result.areaName
                          ? ` · ${result.areaName}${result.city ? `, ${result.city}` : ''}`
                          : result.city
                            ? ` · ${result.city}`
                            : ''}
                    </p>
                    {detectedAddressHint ? (
                      <p className="mt-1 text-[11px] text-hills-secondary">
                        Detected: {detectedAddressHint}
                      </p>
                    ) : null}
                    {savedNotice ? (
                      <p className="mt-1 text-[11px] font-bold text-hills-forest">
                        ✓ {savedNotice}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-[11px] font-medium text-hills-secondary">
                  <Truck className="h-3.5 w-3.5 text-hills-green" />
                  <span>Chilled morning doorstep drop · 5:30 AM – 7:30 AM</span>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={closePincodeModal}
                    className="w-full rounded-xl bg-hills-green py-2 text-xs font-bold text-white hover:bg-hills-green-hover"
                  >
                    Start Shopping{result.pincode !== '000000' ? ` for ${result.pincode}` : ''}
                  </button>
                  {needsDoorstepProfile ? (
                    <button
                      type="button"
                      onClick={() => {
                        closePincodeModal();
                        openAuthModal({ step: 'PROFILE' });
                      }}
                      className="w-full rounded-xl border border-hills-green/40 bg-white py-2 text-xs font-bold text-hills-forest hover:bg-emerald-50"
                    >
                      Complete Name &amp; Full Doorstep Address
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3 text-xs text-amber-950">
                <div className="flex items-start gap-2">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold">
                      {result.pincode}: {t.notServiceableMsg}
                    </p>
                    {detectedAddressHint ? (
                      <p className="mt-0.5 text-[11px] text-amber-900">
                        Detected: {detectedAddressHint}
                      </p>
                    ) : null}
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
              Use GPS location detection or enter your 6-digit area pincode to confirm early-morning
              chilled milk &amp; organic produce delivery at your doorstep.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
