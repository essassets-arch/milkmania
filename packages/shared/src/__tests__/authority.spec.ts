import { describe, expect, it } from 'vitest';
import {
  AUTHORITY_PANELS,
  AUTHORITY_PANEL_META,
  AUTHORITY_SECTIONS,
  AUTHORITY_SECTIONS_BY_KEY,
  buildPresetGrant,
  getSectionAccessSummary,
  getSectionsForPanel,
  hasAuthority,
  normalizeAuthorityGrant,
  resolveSectionForRoute,
  roleToAuthorityPanel,
} from '../authority';
import { BANNED_UI_TERMS, PLAIN_ERROR_MESSAGES } from '../copy';

describe('multi-panel authority catalog and helpers', () => {
  it('defines unique section keys across all 4 operational panels without banned UI jargon', () => {
    const keys = AUTHORITY_SECTIONS.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);

    for (const panel of AUTHORITY_PANELS) {
      const panelSections = getSectionsForPanel(panel);
      expect(panelSections.length).toBeGreaterThanOrEqual(5);
      const meta = AUTHORITY_PANEL_META[panel];
      expect(meta.label.trim().length).toBeGreaterThan(2);
    }

    const allUiStrings = [
      ...Object.values(AUTHORITY_PANEL_META).flatMap((m) => [
        m.label,
        m.shortLabel,
        m.description,
      ]),
      ...AUTHORITY_SECTIONS.flatMap((s) => [
        s.label,
        s.description,
        ...Object.values(s.actionHints ?? {}),
      ]),
      PLAIN_ERROR_MESSAGES.AUTHORITY_DENIED!,
      PLAIN_ERROR_MESSAGES.AUTHORITY_READ_DENIED!,
      PLAIN_ERROR_MESSAGES.AUTHORITY_WRITE_DENIED!,
      PLAIN_ERROR_MESSAGES.AUTHORITY_EDIT_DENIED!,
      PLAIN_ERROR_MESSAGES.AUTHORITY_DELETE_DENIED!,
      PLAIN_ERROR_MESSAGES.CANNOT_RESTRICT_SUPER_ADMIN!,
    ];

    for (const text of allUiStrings) {
      for (const banned of BANNED_UI_TERMS) {
        expect(text.toLowerCase()).not.toContain(banned.toLowerCase());
      }
      expect(text).not.toMatch(/prisma|sql|jwt|dto|stack|exception/i);
    }
  });

  it('enforces Read dependency and clamps unsupported capabilities in normalizeAuthorityGrant', () => {
    const fullSupported = { read: true, write: true, edit: true, delete: true };
    const readOnlySupported = { read: true, write: false, edit: false, delete: false };

    // Turning ON Edit from all-off automatically turns ON Read
    expect(
      normalizeAuthorityGrant(
        { edit: true },
        fullSupported,
        { read: false, write: false, edit: false, delete: false },
      ),
    ).toEqual({ read: true, write: false, edit: true, delete: false });

    // Turning OFF Read cascades OFF to Write, Edit, Delete
    expect(
      normalizeAuthorityGrant(
        { read: false },
        fullSupported,
        { read: true, write: true, edit: true, delete: true },
      ),
    ).toEqual({ read: false, write: false, edit: false, delete: false });

    // Unsupported actions are strictly clamped to false
    expect(
      normalizeAuthorityGrant(
        { read: true, write: true, edit: true, delete: true },
        readOnlySupported,
      ),
    ).toEqual({ read: true, write: false, edit: false, delete: false });
  });

  it('maps roles cleanly and always grants SUPER_ADMIN full access', () => {
    expect(roleToAuthorityPanel('FINANCE')).toBe('FINANCE');
    expect(roleToAuthorityPanel('VENDOR')).toBe('VENDOR');
    expect(roleToAuthorityPanel('DELIVERY_BOY')).toBe('DELIVERY');
    expect(roleToAuthorityPanel('STAFF')).toBe('ADMIN_STAFF');
    expect(roleToAuthorityPanel('SUPER_ADMIN')).toBeNull();
    expect(roleToAuthorityPanel('CONSUMER')).toBeNull();

    const emptyMap = {
      finance_payments: { read: false, write: false, edit: false, delete: false },
    };
    expect(hasAuthority(emptyMap, 'finance_payments', 'EDIT', 'SUPER_ADMIN')).toBe(true);
    expect(hasAuthority(emptyMap, 'finance_payments', 'EDIT', 'FINANCE')).toBe(false);
    expect(hasAuthority(emptyMap, 'finance_payments', 'READ', 'FINANCE')).toBe(false);
  });

  it('builds presets, summaries, and route lookups accurately', () => {
    const customersDef = AUTHORITY_SECTIONS_BY_KEY.vendor_customers;
    expect(buildPresetGrant('READ_ONLY', customersDef.supported)).toEqual({
      read: true,
      write: false,
      edit: false,
      delete: false,
    });
    expect(
      getSectionAccessSummary(
        buildPresetGrant('READ_ONLY', customersDef.supported),
        customersDef.supported,
      ),
    ).toEqual({ label: 'Read Only', tone: 'amber' });

    expect(
      getSectionAccessSummary(
        buildPresetGrant('NONE', customersDef.supported),
        customersDef.supported,
      ),
    ).toEqual({ label: 'Hidden', tone: 'red' });

    expect(resolveSectionForRoute('FINANCE', '/accounts/cust_123')?.key).toBe(
      'finance_accounts',
    );
    expect(resolveSectionForRoute('ADMIN_STAFF', '/milk-pouches')?.key).toBe(
      'admin_catalog',
    );
    expect(resolveSectionForRoute('DELIVERY', '/other-orders')?.key).toBe(
      'delivery_other_orders',
    );

    expect(AUTHORITY_PANEL_META.FINANCE.portalPath).toBe('/finance-panel');
    expect(AUTHORITY_PANEL_META.VENDOR.portalPath).toBe('/vendor');
    expect(AUTHORITY_PANEL_META.DELIVERY.portalPath).toBe('/delivery');
    expect(AUTHORITY_PANEL_META.ADMIN_STAFF.portalPath).toBe('/admin');
  });
});
