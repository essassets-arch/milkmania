'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Cookie, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { storeApi } from '@/lib/store-api';
import { StoreShell } from '@/components/StoreChrome';

function renderCleanPolicyLines(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line, idx) => {
      if (line.startsWith('#')) {
        const heading = line.replace(/^#+\s*/, '').replace(/\*\*/g, '');
        return (
          <h2 key={idx} className="pt-3 font-display text-lg font-bold text-hills-text">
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
    <StoreShell mainClassName="mx-auto w-full max-w-3xl flex-1 px-3 py-6 sm:px-4 sm:py-10 space-y-6">
      <div className="space-y-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-hills-green hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Farm Store
        </Link>
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-forest">
            <ShieldCheck className="h-3.5 w-3.5 text-hills-green" />
            Plain-Language Privacy
          </span>
          <h1 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            {cmsDoc?.title ?? 'Privacy Policy, Cookies & Permissions'}
          </h1>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
            How Organic HILLS™ collects, protects, and uses your information cleanly and honestly
            {cmsDoc?.version ? ` · Version ${cmsDoc.version}` : ''}
          </p>
        </div>
      </div>

      {cmsDoc ? (
        <div className="space-y-3 rounded-4xl border border-hills-border bg-white p-6 shadow-soft sm:p-8">
          {renderCleanPolicyLines(cmsDoc.contentMarkdown)}
          <p className="border-t border-hills-border pt-4 text-xs text-hills-muted">
            Questions about your privacy or account data? Reach out via our{' '}
            <Link href="/support" className="font-bold text-hills-green underline">
              Help Desk
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-6 rounded-4xl border border-hills-border bg-white p-6 text-sm leading-relaxed text-hills-secondary shadow-soft sm:p-8">
          <section className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-hills-text">
              <ShieldCheck className="h-5 w-5 text-hills-green" />
              1. Information We Collect
            </h2>
            <p>
              You can browse our farm milk, ghee, vegetables, and seasonal produce openly without
              creating an account. Only when you place an order or set a daily milk calendar do we
              collect your <strong className="text-hills-text">Mobile Number</strong> (for
              verification), <strong className="text-hills-text">Full Name</strong>, and{' '}
              <strong className="text-hills-text">Delivery Address / Map Pin</strong> so our morning
              delivery partner can reach your doorstep.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-hills-text">
              <Cookie className="h-5 w-5 text-hills-green" />
              2. Cookies &amp; Secure Sessions
            </h2>
            <p>
              We use secure session cookies to keep you signed in safely across the storefront and
              protect your account against unauthorized requests. You may choose{' '}
              <strong className="text-hills-text">Essential Only</strong> or customize optional
              preferences at any time.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-hills-text">
              <MapPin className="h-5 w-5 text-hills-green" />
              3. Device Permissions (Location &amp; Camera)
            </h2>
            <p>
              We never access your location or camera automatically in the background. GPS location
              is requested only when you tap{' '}
              <strong className="text-hills-text">Pin My Live Map Location</strong> during delivery
              setup. Camera/media access is requested only when you choose to upload a product
              review photo or payment receipt.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-hills-text">
              <Lock className="h-5 w-5 text-hills-green" />
              4. Payments &amp; Data Protection (India DPDP Aligned)
            </h2>
            <p>
              Online payments are processed securely through Cashfree; Organic HILLS™ never stores
              your card numbers, CVV, or UPI PIN. You may request a copy of your account data or
              account deletion at any time through our{' '}
              <Link href="/support" className="font-bold text-hills-green underline">
                Help Desk
              </Link>
              .
            </p>
          </section>
        </div>
      )}
    </StoreShell>
  );
}
