'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Cookie, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { storeApi } from '@/lib/store-api';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

function renderCleanPolicyLines(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line, idx) => {
      if (line.startsWith('#')) {
        const heading = line.replace(/^#+\s*/, '').replace(/\*\*/g, '');
        return (
          <h2 key={idx} className="pt-2 text-base font-bold text-hills-text">
            {heading}
          </h2>
        );
      }
      if (line.startsWith('- ') || line.startsWith('* ')) {
        const bullet = line.slice(2).replace(/\*\*/g, '');
        return (
          <p key={idx} className="pl-3 text-sm leading-relaxed text-hills-secondary">
            • {bullet}
          </p>
        );
      }
      return (
        <p key={idx} className="text-sm leading-relaxed text-hills-secondary">
          {line.replace(/\*\*/g, '')}
        </p>
      );
    });
}

export default function PrivacyPolicyPage() {
  const [cmsDoc, setCmsDoc] = useState<{
    title: string;
    contentMarkdown: string;
    version?: number;
    updatedAt?: string;
  } | null>(null);

  useEffect(() => {
    storeApi
      .getPublicPolicies()
      .then((res) => {
        const found = (res.items ?? []).find((p) => p.key === 'PRIVACY_POLICY');
        if (found && found.contentMarkdown.trim().length > 0) {
          setCmsDoc(found);
        }
      })
      .catch(() => {
        // Keep clean static default policy if offline
      });
  }, []);

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0">
      <StoreHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            {cmsDoc?.title ?? 'Privacy Policy, Cookies & Permissions'}
          </h1>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
            How Organic HILLS™ collects, protects, and uses your information in plain language
            {cmsDoc?.version ? ` · Version ${cmsDoc.version}` : ''}
          </p>
        </div>

        {cmsDoc ? (
          <div className="space-y-3 rounded-2xl border border-hills-border bg-white p-6">
            {renderCleanPolicyLines(cmsDoc.contentMarkdown)}
            <p className="pt-3 text-xs text-hills-muted border-t border-hills-border">
              Questions about your privacy or account data? Reach out via our{' '}
              <Link href="/support" className="font-semibold text-hills-green underline">
                Help Desk
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-4 rounded-2xl border border-hills-border bg-white p-6 text-sm leading-relaxed text-hills-secondary">
            <section className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-base font-bold text-hills-text">
                <ShieldCheck className="h-4 w-4 text-hills-green" />
                1. Information We Collect
              </h2>
              <p>
                You can browse our farm milk, ghee, vegetables, and seasonal produce openly without
                creating an account. Only when you place an order or set a daily milk calendar do we
                collect your <strong>Mobile Number</strong> (for OTP verification),{' '}
                <strong>Full Name</strong>, and <strong>Delivery Address / Map Pin</strong> so our
                delivery partner can deliver to your doorstep.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-base font-bold text-hills-text">
                <Cookie className="h-4 w-4 text-hills-green" />
                2. Cookies &amp; Secure Sessions
              </h2>
              <p>
                We use secure, HTTP-only session cookies to keep you signed in safely across the
                website and protect your account against unauthorized requests. You may choose{' '}
                <strong>Essential Only</strong> or customize optional preferences at any time.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-base font-bold text-hills-text">
                <MapPin className="h-4 w-4 text-hills-green" />
                3. Device Permissions (Location &amp; Camera)
              </h2>
              <p>
                We never access your location or camera automatically in the background. GPS location
                is requested only when you tap <strong>Pin My Location</strong> during delivery setup.
                Camera/media access is requested only when you choose to upload a product review photo
                or video.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="flex items-center gap-2 text-base font-bold text-hills-text">
                <Lock className="h-4 w-4 text-hills-green" />
                4. Payments &amp; Data Protection (India DPDP Aligned)
              </h2>
              <p>
                Online payments are processed securely through Cashfree; Organic HILLS™ never stores
                your card numbers, CVV, or UPI PIN. You may request a copy of your account data or
                account deletion at any time through our{' '}
                <Link href="/support" className="font-semibold text-hills-green underline">
                  Help Desk
                </Link>
                .
              </p>
            </section>
          </div>
        )}
      </main>
      <MobileBottomNav />
    </div>
  );
}
