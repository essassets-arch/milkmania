import type { Metadata } from 'next';
import React from 'react';
import { AuthProvider } from '@/lib/auth-context';
import './globals.css';

export const metadata: Metadata = {
  title: 'Organic HILLS™ — Delivery Partner Portal',
  description:
    'Daily milk route, one-tap delivery confirmation, leakage photo reporting, field customer onboarding, and earnings.',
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
