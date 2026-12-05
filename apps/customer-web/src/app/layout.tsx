import type { Metadata } from 'next';
import React from 'react';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';
import { StoreProvider } from '@/components/StoreContext';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Fresh Farm Milk, A2 Desi Ghee & Organic Produce',
  description:
    'Daily morning cow milk delivery, traditionally churned desi A2 ghee, farm-fresh organic vegetables, and seasonal fruits from Organic HILLS.',
  alternates: {
    languages: {
      'en-IN': '/',
      'gu-IN': '/?lang=gu',
      'hi-IN': '/?lang=hi',
    },
  },
  openGraph: {
    title: 'Organic HILLS™ — Fresh Farm Milk, A2 Desi Ghee & Organic Produce',
    description:
      'Pure farm-to-doorstep cow milk subscriptions, A2 ghee, and organic produce.',
    type: 'website',
    locale: 'en_IN',
    siteName: 'Organic HILLS™',
  },
};

const ORG_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  name: 'Organic HILLS™',
  description:
    'Daily farm-fresh cow milk delivery, A2 ghee, organic vegetables, and seasonal fruits.',
  priceRange: '₹₹',
  areaServed: 'IN',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${plusJakarta.variable}`}>
      <body className="min-h-screen bg-hills-canvas font-sans text-hills-text antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_JSON_LD) }}
        />
        <StoreProvider>
          {children}
          <CookieConsentBanner />
        </StoreProvider>
      </body>
    </html>
  );
}
