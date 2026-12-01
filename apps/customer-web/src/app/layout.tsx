import type { Metadata } from 'next';
import React from 'react';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Fresh Farm Milk, Ghee & Organic Produce',
  description:
    'Daily 1L cow milk delivery, desi A2 ghee, farm-fresh vegetables, and seasonal fruits from Organic HILLS.',
  alternates: {
    languages: {
      'en-IN': '/',
      'gu-IN': '/?lang=gu',
      'hi-IN': '/?lang=hi',
    },
  },
  openGraph: {
    title: 'Organic HILLS™ — Fresh Farm Milk, Ghee & Organic Produce',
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
    <html lang="en">
      <body className="min-h-screen bg-hills-canvas font-sans text-hills-text antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_JSON_LD) }}
        />
        {children}
        <CookieConsentBanner />
      </body>
    </html>
  );
}
