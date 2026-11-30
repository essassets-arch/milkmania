import type { Metadata } from 'next';
import React from 'react';
import { CookieConsentBanner } from '@/components/CookieConsentBanner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Fresh Farm Milk, Ghee & Organic Produce',
  description:
    'Daily 1L cow milk delivery, desi A2 ghee, farm-fresh vegetables, and seasonal fruits from Organic HILLS.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-hills-canvas font-sans text-hills-text antialiased">
        {children}
        <CookieConsentBanner />
      </body>
    </html>
  );
}
