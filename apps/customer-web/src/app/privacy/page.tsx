import React from 'react';
import Link from 'next/link';
import { Cookie, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-0">
      <StoreHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-5 sm:space-y-6">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Privacy Policy, Cookies &amp; Permissions
          </h1>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
            How Organic HILLS™ collects, protects, and uses your information in plain language
          </p>
        </div>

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
      </main>
      <MobileBottomNav />
    </div>
  );
}
