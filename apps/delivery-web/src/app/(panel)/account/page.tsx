'use client';

import React, { useEffect, useState } from 'react';
import { Banknote, MapPin, Truck, Wallet } from 'lucide-react';
import { formatInrFromMinor, getTodayIst } from '@milkmania/shared';
import { useAuth } from '@/lib/auth-context';
import {
  deliveryApi,
  type AssignedRouteZone,
  type MyCodCashResponse,
  type MyEarningsResponse,
} from '@/lib/delivery-api';

export default function AccountAndEarningsPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [earnings, setEarnings] = useState<MyEarningsResponse | null>(null);
  const [codCash, setCodCash] = useState<MyCodCashResponse | null>(null);
  const [assignedZones, setAssignedZones] = useState<AssignedRouteZone[]>([]);

  useEffect(() => {
    Promise.all([
      deliveryApi.getMyEarnings(month).catch(() => null),
      deliveryApi.getMyCodCash().catch(() => null),
      deliveryApi.getRouteByDate(getTodayIst()).catch(() => null),
    ]).then(([eRes, cRes, rRes]) => {
      setEarnings(eRes);
      setCodCash(cRes);
      setAssignedZones(rRes?.assignedZones ?? []);
    });
  }, [month]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Earnings, COD Cash &amp; Profile
          </h1>
          <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
            Review your monthly delivery payout, cash-in-hand balance, and vehicle profile
          </p>
        </div>
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          aria-label="Select earnings month"
          className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold sm:text-sm"
        />
      </div>

      {/* Earnings & COD Cash Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-hills-green to-emerald-800 p-5 text-white shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-100">
            <Wallet className="h-4 w-4" />
            <span>Estimated Payout ({month})</span>
          </div>
          <p className="text-3xl font-black tabular-nums">
            {formatInrFromMinor(earnings?.earnings?.grossSalaryMinor ?? 0)}
          </p>
          <p className="text-xs text-emerald-100">
            {earnings?.earnings?.deliveredPouches ?? 0} pouches ·{' '}
            {(earnings?.earnings?.totalLitres ?? 0).toFixed(1)} L delivered
          </p>
        </div>

        <div className="rounded-2xl border border-hills-border bg-white p-5 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-hills-muted">
            <Banknote className="h-4 w-4 text-hills-brown" />
            <span>COD Cash in Hand</span>
          </div>
          <p className="text-3xl font-black tabular-nums text-hills-brown">
            {formatInrFromMinor(codCash?.summary.cashInHandMinor ?? 0)}
          </p>
          <p className="text-xs text-hills-secondary">
            Collected: {formatInrFromMinor(codCash?.summary.totalCollectedMinor ?? 0)} · Handed over:{' '}
            {formatInrFromMinor(codCash?.summary.totalHandedOverMinor ?? 0)}
          </p>
        </div>
      </div>

      {/* Partner Profile */}
      <section className="rounded-2xl border border-hills-border bg-white p-5 shadow-sm space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-hills-text">
          <Truck className="h-4 w-4 text-hills-green" />
          <span>Partner Details</span>
        </div>
        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-hills-muted">Full Name</p>
            <p className="font-semibold text-hills-text">{user?.fullName}</p>
          </div>
          <div>
            <p className="text-xs text-hills-muted">Phone</p>
            <p className="font-semibold text-hills-text">{user?.phone}</p>
          </div>
          <div>
            <p className="text-xs text-hills-muted">Partner Code</p>
            <p className="font-semibold text-hills-text">
              {user?.deliveryBoyProfile?.employeeCode ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-hills-muted">Vehicle</p>
            <p className="font-semibold text-hills-text">
              {user?.deliveryBoyProfile?.vehicleType ?? '—'}{' '}
              {user?.deliveryBoyProfile?.vehicleNumber
                ? `(${user.deliveryBoyProfile.vehicleNumber})`
                : ''}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-xs text-hills-muted">Assigned Delivery Areas</p>
            {assignedZones.length === 0 ? (
              <p className="mt-0.5 text-xs text-hills-secondary">No delivery area assigned yet</p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-2">
                {assignedZones.map((zone) => (
                  <span
                    key={zone.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-hills-border bg-hills-canvas px-3 py-1 text-xs font-semibold text-hills-text"
                  >
                    <MapPin className="h-3.5 w-3.5 text-hills-green" />
                    {zone.name}
                    {zone.pincodes.length > 0
                      ? ` (${zone.pincodes.map((p) => p.pincode).join(', ')})`
                      : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
