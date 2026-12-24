import type { Metadata, Viewport } from 'next';
import React from 'react';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Delivery Partner Portal',
  description:
    'Daily milk route, other products orders, one-tap delivery confirmation, leakage photo reporting, field customer onboarding, and earnings.',
  robots: {
    index: false,
    follow: false,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0E7A3E',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-hills-canvas font-sans text-hills-text antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
