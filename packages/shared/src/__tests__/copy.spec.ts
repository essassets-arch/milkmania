import { describe, expect, it } from 'vitest';
import {
  APPROVAL_STATUS_LABELS,
  BANNED_UI_TERMS,
  DELIVERY_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  ORDER_STATUS_LABELS,
  P2P_STATUS_LABELS,
  PLAIN_ERROR_MESSAGES,
  ROLE_LABELS,
  getPlainErrorMessage,
} from '../copy';
import {
  AddonOrderStatus,
  ApprovalStatus,
  DeliveryStatus,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
} from '../enums';

describe('plain-language copy dictionary', () => {
  it('provides clean everyday English labels for every enum value without raw underscores', () => {
    const groups: Array<[Record<string, string>, Record<string, string>]> = [
      [UserRole, ROLE_LABELS],
      [ApprovalStatus, APPROVAL_STATUS_LABELS],
      [DeliveryStatus, DELIVERY_STATUS_LABELS],
      [P2pPaymentStatus, P2P_STATUS_LABELS],
      [AddonOrderStatus, ORDER_STATUS_LABELS],
      [LedgerEntryType, LEDGER_TYPE_LABELS],
    ];

    for (const [enumObj, labels] of groups) {
      for (const value of Object.values(enumObj)) {
        const label = labels[value];
        expect(typeof label).toBe('string');
        expect(label!.trim().length).toBeGreaterThan(2);
        expect(label).not.toContain('_');
      }
    }
  });

  it('never leaks any BANNED_UI_TERMS in labels or PLAIN_ERROR_MESSAGES values', () => {
    const allStrings = [
      ...Object.values(ROLE_LABELS),
      ...Object.values(APPROVAL_STATUS_LABELS),
      ...Object.values(DELIVERY_STATUS_LABELS),
      ...Object.values(P2P_STATUS_LABELS),
      ...Object.values(ORDER_STATUS_LABELS),
      ...Object.values(LEDGER_TYPE_LABELS),
      ...Object.values(PLAIN_ERROR_MESSAGES),
    ];

    for (const text of allStrings) {
      for (const banned of BANNED_UI_TERMS) {
        expect(text.toLowerCase()).not.toContain(banned.toLowerCase());
      }
    }
  });

  it('maps error codes to plain-English messages without technical jargon', () => {
    for (const [code, msg] of Object.entries(PLAIN_ERROR_MESSAGES)) {
      expect(msg.trim().length).toBeGreaterThan(5);
      expect(msg).not.toMatch(/prisma|sql|jwt|dto|stack|exception/i);
      expect(getPlainErrorMessage(code)).toBe(msg);
    }
    expect(getPlainErrorMessage('UNKNOWN_ERROR_CODE')).toBe(
      PLAIN_ERROR_MESSAGES.INTERNAL_ERROR,
    );
    expect(getPlainErrorMessage('INSUFFICIENT_STOCK')).toBe(
      PLAIN_ERROR_MESSAGES.INSUFFICIENT_STOCK,
    );
    expect(getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT')).toBe(
      PLAIN_ERROR_MESSAGES.DUPLICATE_REQUEST_CONFLICT,
    );
    expect(getPlainErrorMessage('UPLOAD_REQUIRED')).toBe(
      PLAIN_ERROR_MESSAGES.UPLOAD_REQUIRED,
    );
  });
});
