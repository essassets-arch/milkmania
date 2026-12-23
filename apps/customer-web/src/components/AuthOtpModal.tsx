'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  LocateFixed,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import { resolveAuthModalStepOnOpen } from '@/lib/storefront-helpers';
import { storeApi, StoreApiError } from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';

export function AuthOtpModal() {
  const {
    authModalOpen,
    authInitialStep,
    closeAuthModal,
    notifyAuthSuccess,
    user,
    setUser,
    checkedPincode,
    setCheckedPincode,
  } = useStore();

  const [authStep, setAuthStep] = useState<'PHONE' | 'OTP' | 'PROFILE'>('PHONE');
  const wasOpenRef = React.useRef(false);
  const onboardingPendingRef = React.useRef(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [fullNameInput, setFullNameInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [pincodeInput, setPincodeInput] = useState('');
  const [latInput, setLatInput] = useState<number | undefined>(undefined);
  const [lngInput, setLngInput] = useState<number | undefined>(undefined);
  const [detectingGps, setDetectingGps] = useState(false);
  const [detectedZoneLabel, setDetectedZoneLabel] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAttemptsLeft, setAuthAttemptsLeft] = useState<number | null>(null);
  const [authLockedUntilMs, setAuthLockedUntilMs] = useState(0);
  const [authLockSecondsLeft, setAuthLockSecondsLeft] = useState(0);

  const formatLockCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Initialize modal step & defaults ONLY on closed -> open transition (never mid-flow when user/checkedPincode updates)
  useEffect(() => {
    if (!authModalOpen) {
      wasOpenRef.current = false;
      onboardingPendingRef.current = false;
      return;
    }

    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const isConsumer = user?.role === 'CONSUMER';
    const nextStep = resolveAuthModalStepOnOpen({
      requestedStep: authInitialStep,
      isSignedInConsumer: isConsumer,
    });

    if (nextStep === null) {
      closeAuthModal();
      return;
    }

    setAuthStep(nextStep);
    setAuthError(null);
    setAuthAttemptsLeft(null);
    setDevOtpHint(null);
    setOtpInput('');

    if (nextStep === 'PROFILE' && user) {
      onboardingPendingRef.current = true;
      setFullNameInput(user.fullName === 'Organic HILLS Customer' ? '' : user.fullName);
      setAddressInput(user.customerProfile?.addressLine ?? '');
      setPincodeInput(
        user.customerProfile?.pincode ||
          (checkedPincode?.serviceable ? checkedPincode.pincode : '') ||
          '',
      );
      setLatInput(user.customerProfile?.latitude ?? undefined);
      setLngInput(user.customerProfile?.longitude ?? undefined);
      setDetectedZoneLabel(checkedPincode?.zoneName ?? checkedPincode?.areaName ?? null);
    }
  }, [authModalOpen, authInitialStep, user, checkedPincode, closeAuthModal]);

  // Safety net: if user becomes signed in while still viewing Step 1 ('PHONE'), auto-close immediately
  useEffect(() => {
    if (!authModalOpen) return;
    if (user?.role === 'CONSUMER' && authStep === 'PHONE' && !onboardingPendingRef.current) {
      closeAuthModal();
    }
  }, [authModalOpen, user, authStep, closeAuthModal]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem('oh_login_lock_store');
      if (stored) {
        const until = Number.parseInt(stored, 10);
        if (Number.isFinite(until) && until > Date.now()) {
          setAuthLockedUntilMs(until);
          setAuthLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
        } else {
          window.sessionStorage.removeItem('oh_login_lock_store');
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (authLockedUntilMs <= Date.now()) {
      setAuthLockSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((authLockedUntilMs - Date.now()) / 1000);
      if (left <= 0) {
        setAuthLockSecondsLeft(0);
        setAuthLockedUntilMs(0);
        setAuthError(null);
        try {
          window.sessionStorage.removeItem('oh_login_lock_store');
        } catch {
          // Ignore
        }
      } else {
        setAuthLockSecondsLeft(left);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [authLockedUntilMs]);

  if (!authModalOpen) return null;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await storeApi.requestOtp(phoneInput.trim());
      setDevOtpHint(res.devOtp ?? null);
      setOtpInput('');
      setAuthStep('OTP');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy || authLockSecondsLeft > 0) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await storeApi.verifyOtp(
        phoneInput.trim(),
        otpInput.trim(),
        checkedPincode?.serviceable ? checkedPincode.pincode : undefined,
      );
      try {
        window.sessionStorage.removeItem('oh_login_lock_store');
      } catch {
        // Ignore
      }
      if (res.needsProfileOnboarding) {
        onboardingPendingRef.current = true;
        setFullNameInput(
          res.user.fullName === 'Organic HILLS Customer' ? '' : res.user.fullName,
        );
        setAddressInput(res.user.customerProfile?.addressLine ?? '');
        setPincodeInput(
          res.user.customerProfile?.pincode ||
            (checkedPincode?.serviceable ? checkedPincode.pincode : '') ||
            '',
        );
        setAuthStep('PROFILE');
        setUser(res.user);
      } else {
        onboardingPendingRef.current = false;
        notifyAuthSuccess(res.user);
      }
    } catch (err) {
      if (err instanceof StoreApiError) {
        if (typeof err.attemptsRemaining === 'number' && err.attemptsRemaining > 0) {
          setAuthAttemptsLeft(err.attemptsRemaining);
        } else {
          setAuthAttemptsLeft(null);
        }
      }
      if (err instanceof StoreApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        const until = err.lockedUntil
          ? Date.parse(err.lockedUntil)
          : Date.now() + err.retryAfterSeconds * 1000;
        if (Number.isFinite(until) && until > Date.now()) {
          setAuthLockedUntilMs(until);
          setAuthLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
          try {
            window.sessionStorage.setItem('oh_login_lock_store', String(until));
          } catch {
            // Ignore
          }
        }
      }
      setAuthError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUseBrowserGps = () => {
    if (detectingGps) return;
    if (!navigator.geolocation) {
      setAuthError('Location access is not available in this browser.');
      return;
    }
    setDetectingGps(true);
    setAuthError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatInput(lat);
        setLngInput(lng);
        void (async () => {
          try {
            const detected = await storeApi.detectLocation(lat, lng);
            if (detected.pincode) {
              setPincodeInput(detected.pincode);
              setCheckedPincode({
                pincode: detected.pincode,
                serviceable: detected.serviceable,
                city: detected.city,
                areaName: detected.areaName,
                zoneName: detected.zoneName,
              });
            }
            if (detected.formattedAddress && !addressInput.trim()) {
              setAddressInput(detected.formattedAddress);
            }
            if (detected.zoneName) {
              setDetectedZoneLabel(detected.zoneName);
            } else if (detected.areaName || detected.city) {
              setDetectedZoneLabel(
                [detected.areaName, detected.city].filter(Boolean).join(', '),
              );
            }
            setAuthError(null);
          } catch {
            // Keep raw GPS coordinates even if reverse-geocoding fails
          } finally {
            setDetectingGps(false);
          }
        })();
      },
      (geoErr) => {
        setDetectingGps(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setAuthError(
            'Location permission was blocked. Please allow location access or enter your full address and pincode below.',
          );
        } else {
          setAuthError('Could not read GPS location. You can still enter your full address.');
        }
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await storeApi.completeOnboarding({
        fullName: fullNameInput.trim(),
        addressLine: addressInput.trim(),
        pincode: pincodeInput.trim() || undefined,
        latitude: latInput,
        longitude: lngInput,
      });
      if (/^\d{6}$/.test(pincodeInput.trim())) {
        storeApi
          .checkPincode(pincodeInput.trim())
          .then((pinRes) => {
            setCheckedPincode({
              pincode: pinRes.pincode,
              serviceable: pinRes.serviceable,
              city: pinRes.city,
              areaName: pinRes.areaName,
              zoneName: pinRes.zoneName ?? null,
            });
          })
          .catch(() => undefined);
      }
      const me = await storeApi.getMe();
      if (me.user) {
        notifyAuthSuccess(me.user);
      } else {
        closeAuthModal();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save delivery details.');
    } finally {
      setAuthBusy(false);
    }
  };

  const stepNumber = authStep === 'PHONE' ? 1 : authStep === 'OTP' ? 2 : 3;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Customer sign in and delivery setup"
      onClick={closeAuthModal}
    >
      <div
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white shadow-elevated sm:rounded-3xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Warm Editorial Header Strip */}
        <div className="relative bg-gradient-to-br from-hills-forest via-hills-green to-emerald-800 px-6 py-5 text-white">
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in"
            className="absolute right-4 top-4 rounded-full bg-white/15 p-1.5 text-white transition hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-3">
            <img
              src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS"
              className="h-11 w-11 rounded-2xl bg-white p-1 shadow-sm object-contain"
            />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">
                Organic HILLS™ · Step {stepNumber} of 3
              </p>
              <h3 className="font-display text-xl font-bold leading-tight">
                {authStep === 'PHONE'
                  ? 'Welcome to Fresh Mornings'
                  : authStep === 'OTP'
                    ? 'Enter Verification Code'
                    : 'Your Doorstep Details'}
              </h3>
            </div>
          </div>
          <div className="mt-4 flex gap-1.5">
            {[1, 2, 3].map((step) => (
              <div
                key={step}
                className={`h-1 flex-1 rounded-full transition-all ${
                  step <= stepNumber ? 'bg-amber-300' : 'bg-white/25'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="p-6 space-y-4">
          {authLockSecondsLeft > 0 ? (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-950">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div>
                <p className="font-bold">
                  Sign-in temporarily paused ({formatLockCountdown(authLockSecondsLeft)})
                </p>
                <p className="mt-0.5 text-amber-900">
                  {authError ?? 'Too many incorrect codes. Please wait for the countdown to finish.'}
                </p>
              </div>
            </div>
          ) : authError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-hills-danger space-y-1">
              <p className="font-medium">{authError}</p>
              {authAttemptsLeft !== null ? (
                <span className="inline-block rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-[11px] font-bold text-red-800">
                  Attempts remaining: {authAttemptsLeft}
                </span>
              ) : null}
            </div>
          ) : null}

          {authStep === 'PHONE' ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <p className="text-xs leading-relaxed text-hills-secondary">
                Sign in with a quick WhatsApp / SMS code to manage your daily milk calendar, wallet
                balance, saved favorites, and orders seamlessly across web and mobile.
              </p>
              <div className="space-y-1.5">
                <label htmlFor="store-auth-phone" className="text-xs font-bold text-hills-text">
                  Mobile Number
                </label>
                <div className="relative">
                  <Smartphone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
                  <input
                    id="store-auth-phone"
                    type="tel"
                    required
                    autoFocus
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    placeholder="+91 98220 11223"
                    className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 py-3 pl-10 pr-4 text-sm font-semibold text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-2xl bg-hills-green py-3 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-50"
              >
                {authBusy ? 'Sending Code...' : 'Send Verification Code'}
              </button>
              <p className="flex items-center justify-center gap-1.5 text-[11px] text-hills-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-hills-green" />
                Zero spam · Used only for delivery &amp; account security
              </p>
            </form>
          ) : authStep === 'OTP' ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs text-hills-secondary">
                <span>
                  Code sent to <strong className="text-hills-text">{phoneInput}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAuthStep('PHONE');
                    setAuthError(null);
                  }}
                  className="inline-flex items-center gap-1 font-bold text-hills-green hover:underline"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Change
                </button>
              </div>
              {devOtpHint ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-hills-green-soft px-3.5 py-2.5 text-xs font-semibold text-hills-forest">
                  <span>
                    Verification code:{' '}
                    <span className="font-black tracking-wider text-hills-green">{devOtpHint}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpInput(devOtpHint)}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-hills-green shadow-sm hover:bg-emerald-50"
                  >
                    Fill Code
                  </button>
                </div>
              ) : null}
              <input
                type="text"
                inputMode="numeric"
                required
                autoFocus
                maxLength={6}
                value={otpInput}
                onChange={(e) => {
                  setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                  if (authError) setAuthError(null);
                }}
                placeholder="• • • • • •"
                className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-4 py-3 text-center text-xl font-extrabold tracking-[0.35em] text-hills-text tabular-nums focus:border-hills-green focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={authBusy || authLockSecondsLeft > 0 || otpInput.length < 4}
                className="w-full rounded-2xl bg-hills-green py-3 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-50"
              >
                {authLockSecondsLeft > 0
                  ? `Try again in ${formatLockCountdown(authLockSecondsLeft)}`
                  : authBusy
                    ? 'Verifying...'
                    : 'Verify & Continue'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <p className="text-xs text-hills-secondary">
                Add your doorstep address so our morning milk partner reaches the right home.
              </p>
              <input
                type="text"
                required
                value={fullNameInput}
                onChange={(e) => setFullNameInput(e.target.value)}
                placeholder="Your Full Name *"
                className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
              />
              <textarea
                required
                rows={2}
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Flat / House No., Society, Street & Landmark *"
                className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincodeInput}
                onChange={(e) => setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-Digit Area Pincode (Auto-Assigns Route)"
                className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-sm font-semibold tracking-wider text-hills-text tabular-nums focus:border-hills-green focus:bg-white focus:outline-none"
              />
              {detectedZoneLabel || (checkedPincode?.serviceable && pincodeInput === checkedPincode.pincode) ? (
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-hills-green">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {pincodeInput ? `Pincode ${pincodeInput}` : 'Location pinned'}
                  {detectedZoneLabel
                    ? ` · ${detectedZoneLabel}`
                    : checkedPincode?.zoneName
                      ? ` · Delivery Area: ${checkedPincode.zoneName}`
                      : ' verified'}
                </p>
              ) : null}
              <button
                type="button"
                disabled={detectingGps}
                onClick={handleUseBrowserGps}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-hills-green/40 bg-hills-green-soft py-2.5 text-xs font-bold text-hills-green transition hover:bg-emerald-100 disabled:opacity-60"
              >
                <LocateFixed className={`h-4 w-4 ${detectingGps ? 'animate-spin' : ''}`} />
                {detectingGps
                  ? 'Detecting your address & pincode...'
                  : latInput && lngInput
                    ? `Location Pinned (${latInput}, ${lngInput}) · Re-detect`
                    : 'Detect & Pin My Current Location (GPS)'}
              </button>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-2xl bg-hills-green py-3 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-50"
              >
                {authBusy ? 'Saving Details...' : 'Save & Continue'}
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => {
                  onboardingPendingRef.current = false;
                  if (user) {
                    notifyAuthSuccess(user);
                  } else {
                    closeAuthModal();
                  }
                }}
                className="w-full rounded-2xl py-2 text-xs font-semibold text-hills-secondary transition hover:bg-hills-subtle hover:text-hills-text"
              >
                Skip for now — I&apos;ll add my address later
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
