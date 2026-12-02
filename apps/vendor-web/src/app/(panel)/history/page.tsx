'use client';

import React from 'react';
import { OwnerHistorySection } from '@/components/OwnerHistorySection';

export default function VendorHistoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
          Operations &amp; Sales History
        </h1>
        <p className="text-xs text-hills-secondary sm:text-sm">
          Review previous days&apos; milk imports, deliveries, leakage, revenue, and past store orders
        </p>
      </div>
      <OwnerHistorySection />
    </div>
  );
}
