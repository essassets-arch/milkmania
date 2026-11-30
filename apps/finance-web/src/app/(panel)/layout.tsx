import React from 'react';
import { AuthGuard } from '@/components/layout/AuthGuard';
import { FinanceShell } from '@/components/layout/FinanceShell';

export default function PanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <FinanceShell>{children}</FinanceShell>
    </AuthGuard>
  );
}
