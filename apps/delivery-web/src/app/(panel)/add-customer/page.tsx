'use client';

import React, { useRef, useState } from 'react';
import { MapPin, UserPlus } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { deliveryApi } from '@/lib/delivery-api';

export default function AddCustomerPage() {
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
        `Submitted "${created.fullName}" for Super Admin approval! You can track the status under My Requests.`,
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
          Add New Customer
        </h1>
        <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
          Submit a new household from your route. Super Admin will review and activate their daily milk plan.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-hills-border bg-white p-5 shadow-sm space-y-4"
      >
        {success ? (
          <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-3.5 py-2.5 text-xs font-semibold text-hills-green">
            {success}
          </div>
        ) : null}
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-hills-danger">
            {error}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ac-name" className="block text-xs font-semibold text-hills-text">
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
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ac-phone" className="block text-xs font-semibold text-hills-text">
              Mobile Number *
            </label>
            <input
              id="ac-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <p className="mt-1 text-[11px] text-hills-muted">
              Sent directly to office for account activation and hidden after submission for customer privacy.
            </p>
          </div>
        </div>

        <div>
          <label htmlFor="ac-addr" className="block text-xs font-semibold text-hills-text">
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
            className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ac-land" className="block text-xs font-semibold text-hills-text">
              Landmark (optional)
            </label>
            <input
              id="ac-land"
              type="text"
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="Near main gate / temple"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ac-email" className="block text-xs font-semibold text-hills-text">
              Email (optional)
            </label>
            <input
              id="ac-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="customer@example.com"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-hills-text">
              Doorstep GPS Pin (auto-matches Delivery Area)
            </span>
            <button
              type="button"
              disabled={pinning}
              onClick={handlePinGps}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hills-green bg-hills-green-soft px-3 py-1.5 text-xs font-semibold text-hills-green"
            >
              <MapPin className="h-3.5 w-3.5" />
              {pinning ? 'Finding GPS...' : 'Pin Current Location'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              type="number"
              step="any"
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="Latitude"
              className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs tabular-nums"
            />
            <input
              type="number"
              step="any"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="Longitude"
              className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs tabular-nums"
            />
          </div>
        </div>

        <div>
          <label htmlFor="ac-notes" className="block text-xs font-semibold text-hills-text">
            Notes for Office (optional)
          </label>
          <input
            id="ac-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Wants 1L morning milk starting tomorrow"
            className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
        >
          <UserPlus className="h-4 w-4" />
          {submitting ? 'Submitting...' : 'Submit Customer for Approval'}
        </button>
      </form>
    </div>
  );
}
