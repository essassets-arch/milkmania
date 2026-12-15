'use client';

import React, { useRef, useState } from 'react';
import { MapPin, UserPlus } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { deliveryApi } from '@/lib/delivery-api';
import { useAuthority } from '@/lib/use-authority';

export default function AddCustomerPage() {
  const { canWrite, syncIfAuthorityError } = useAuthority();
  const canSubmitCustomer = canWrite('delivery_add_customer');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [notes, setNotes] = useState('');
  const [pinning, setPinning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);

  const handlePinGps = () => {
    setError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('Location access is not available in this browser.');
      return;
    }
    setPinning(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setPinning(false);
      },
      () => {
        setError('Could not read GPS location. You can still submit the address.');
        setPinning(false);
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current || submitting) return;
    setError(null);
    setSuccess(null);

    const latNum = latitude.trim() ? Number.parseFloat(latitude) : null;
    const lngNum = longitude.trim() ? Number.parseFloat(longitude) : null;
    if ((latNum !== null) !== (lngNum !== null)) {
      setError('Please provide both latitude and longitude, or leave both empty.');
      return;
    }

    lockRef.current = true;
    setSubmitting(true);
    try {
      const created = await deliveryApi.submitCustomer({
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        addressLine: addressLine.trim(),
        landmark: landmark.trim() || undefined,
        latitude: latNum,
        longitude: lngNum,
        notes: notes.trim() || undefined,
      });
      setSuccess(
        `Submitted "${created.fullName}" for approval! Track status under My Requests.`,
      );
      setFullName('');
      setPhone('');
      setEmail('');
      setAddressLine('');
      setLandmark('');
      setLatitude('');
      setLongitude('');
      setNotes('');
    } catch (err) {
      syncIfAuthorityError(err);
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not submit customer request right now.',
      );
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="hidden md:block">
        <h1 className="text-2xl font-bold text-hills-text">Add New Customer</h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Submit a new household from your route. Office will review and activate their daily milk plan.
        </p>
      </div>
      <p className="text-xs font-medium text-hills-secondary md:hidden">
        Submit a new household from your route for office approval.
      </p>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-hills-border bg-white p-4 shadow-sm sm:p-5"
      >
        {success ? (
          <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-3.5 py-3 text-xs font-semibold text-hills-green">
            {success}
          </div>
        ) : null}
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-semibold text-hills-danger">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ac-name" className="block text-xs font-bold text-hills-text">
              Customer Full Name *
            </label>
            <input
              id="ac-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Rajesh Patel"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:min-h-0 sm:py-2 sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="ac-phone" className="block text-xs font-bold text-hills-text">
              Mobile Number *
            </label>
            <input
              id="ac-phone"
              type="tel"
              inputMode="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:min-h-0 sm:py-2 sm:text-sm"
            />
            <p className="mt-1 text-[11px] text-hills-muted">
              Sent directly to office for account activation and hidden after submission for privacy.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="ac-addr" className="block text-xs font-bold text-hills-text">
            Full Delivery Address *
          </label>
          <textarea
            id="ac-addr"
            rows={2}
            required
            minLength={5}
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            placeholder="Flat/House No., Society, Street, Area"
            className="mt-1.5 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:py-2 sm:text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ac-land" className="block text-xs font-bold text-hills-text">
              Landmark (optional)
            </label>
            <input
              id="ac-land"
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="Near main gate / temple"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:min-h-0 sm:py-2 sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="ac-email" className="block text-xs font-bold text-hills-text">
              Email (optional)
            </label>
            <input
              id="ac-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="customer@example.com"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:min-h-0 sm:py-2 sm:text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-xs font-bold text-hills-text">
              Doorstep GPS Pin (auto-matches Delivery Area)
            </span>
            <button
              type="button"
              disabled={pinning}
              onClick={handlePinGps}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-hills-green bg-hills-green-soft px-3.5 py-2 text-xs font-bold text-hills-green active:scale-[0.98] sm:min-h-0 sm:w-auto sm:py-1.5"
            >
              <MapPin className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              {pinning ? 'Finding GPS...' : 'Pin Current Location'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              step="any"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="Latitude"
              className="min-h-[42px] rounded-xl border border-hills-border bg-white px-3 py-2 text-sm tabular-nums sm:min-h-0 sm:py-1.5 sm:text-xs"
            />
            <input
              type="number"
              step="any"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="Longitude"
              className="min-h-[42px] rounded-xl border border-hills-border bg-white px-3 py-2 text-sm tabular-nums sm:min-h-0 sm:py-1.5 sm:text-xs"
            />
          </div>
        </div>

        <div>
          <label htmlFor="ac-notes" className="block text-xs font-bold text-hills-text">
            Notes for Office (optional)
          </label>
          <input
            id="ac-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Wants 1L morning milk starting tomorrow"
            className="mt-1.5 min-h-[44px] w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-base focus:border-hills-green focus:outline-none sm:min-h-0 sm:py-2 sm:text-sm"
          />
        </div>

        {canSubmitCustomer ? (
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-hills-green py-3 text-sm font-extrabold text-white shadow-sm hover:bg-hills-green-hover active:scale-[0.98] disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Customer for Approval'}
          </button>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-center text-xs font-semibold text-amber-900">
            Adding new customer requests is currently turned off by Super Admin.
          </div>
        )}
      </form>
    </div>
  );
}
