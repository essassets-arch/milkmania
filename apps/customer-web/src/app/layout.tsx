import type { Metadata, Viewport } from 'next';
import React from 'react';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';
import { StoreProvider } from '@/components/StoreContext';
import { env } from '@/lib/env';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(env.siteUrl),
  title: 'Organic HILLS™ — Fresh Gir Cow A2 Milk, Bilona Ghee & Farm Harvest',
  description:
    'Daily morning A2 cow milk delivery, traditionally hand-churned Bilona desi ghee, organic vegetables, and seasonal farm fruits from Organic HILLS™.',
  alternates: {
    canonical: '/',
    languages: {
      'en-IN': '/',
      'gu-IN': '/?lang=gu',
      'hi-IN': '/?lang=hi',
    },
  },
  openGraph: {
    title: 'Organic HILLS™ — Fresh Gir Cow A2 Milk, Bilona Ghee & Farm Harvest',
    description:
      'Pure farm-to-doorstep A2 cow milk subscriptions, Bilona ghee, and organic farm produce.',
    url: '/',
    type: 'website',
    locale: 'en_IN',
    siteName: 'Organic HILLS™',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#056340',
};

const ORG_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  name: 'Organic HILLS™',
  description:
    'Daily farm-fresh A2 cow milk delivery, Bilona desi ghee, organic vegetables, and seasonal farm fruits.',
  priceRange: '₹₹',
  areaServed: 'IN',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,300..600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen bg-white font-sans text-hills-text antialiased">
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
