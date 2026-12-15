import { describe, expect, it } from 'vitest';
import {
  AUTHORITY_PANELS,
  AUTHORITY_PANEL_META,
  AUTHORITY_SECTIONS,
  BANNED_UI_TERMS,
  buildPresetGrant,
  getSectionsForPanel,
  hasAuthority,
  normalizeAuthorityGrant,
  resolveSectionForRoute,
} from '@milkmania/shared';

describe('Authority UI catalog & panel route enforcement helpers', () => {
  it('exposes plain-language labels and descriptions with zero technical jargon across all 4 panels', () => {
    for (const panel of AUTHORITY_PANELS) {
      const meta = AUTHORITY_PANEL_META[panel];
      const text = `${meta.label} ${meta.shortLabel} ${meta.description}`.toLowerCase();
      for (const term of BANNED_UI_TERMS) {
        expect(text).not.toContain(term.toLowerCase());
      }
    }

    for (const section of AUTHORITY_SECTIONS) {
      const hints = Object.values(section.actionHints ?? {}).join(' ');
      const text = `${section.label} ${section.description} ${hints}`.toLowerCase();
      for (const term of BANNED_UI_TERMS) {
        expect(text).not.toContain(term.toLowerCase());
      }
    }
  });

  it('maps every panel route cleanly back to its authority section', () => {
    expect(resolveSectionForRoute('FINANCE', '/payments')?.key).toBe('finance_payments');
    expect(resolveSectionForRoute('FINANCE', '/accounts/cust_123')?.key).toBe('finance_accounts');
    expect(resolveSectionForRoute('VENDOR', '/reconciliation')?.key).toBe('vendor_reconciliation');
    expect(resolveSectionForRoute('DELIVERY', '/other-orders')?.key).toBe('delivery_other_orders');
    expect(resolveSectionForRoute('ADMIN_STAFF', '/customers')?.key).toBe('admin_customers');
    expect(resolveSectionForRoute('ADMIN_STAFF', '/milk-pouches')?.key).toBe('admin_catalog');
  });

  it('enforces Read dependency and keeps SUPER_ADMIN unconditionally allowed', () => {
    const sections = getSectionsForPanel('VENDOR');
    const cust = sections.find((s) => s.key === 'vendor_customers')!;
    const readOnly = buildPresetGrant('READ_ONLY', cust.supported);
    expect(readOnly).toEqual({
      read: true,
      write: false,
      edit: false,
      delete: false,
    });

    const locked = normalizeAuthorityGrant(
      { read: false },
      cust.supported,
      { read: true, write: true, edit: true, delete: false },
    );
    expect(locked).toEqual({
      read: false,
      write: false,
      edit: false,
      delete: false,
    });

    // Turning Write ON from locked automatically enables Read
    const writeOn = normalizeAuthorityGrant(
      { write: true },
      cust.supported,
      locked,
    );
    expect(writeOn).toEqual({
      read: true,
      write: true,
      edit: false,
      delete: false,
    });

    const map = { vendor_customers: locked };
    expect(hasAuthority(map, 'vendor_customers', 'READ', 'VENDOR')).toBe(false);
    expect(hasAuthority(map, 'vendor_customers', 'WRITE', 'VENDOR')).toBe(false);
    // Super Admin bypasses restrictions unconditionally
    expect(hasAuthority(map, 'vendor_customers', 'READ', 'SUPER_ADMIN')).toBe(true);
    expect(hasAuthority(map, 'vendor_customers', 'DELETE', 'SUPER_ADMIN')).toBe(true);
  });
});
