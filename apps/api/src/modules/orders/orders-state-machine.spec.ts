import { ConflictException } from '@nestjs/common';
import { AddonOrderStatus } from '@prisma/client';
import {
  assertValidOrderTransition,
  isValidOrderTransition,
} from './orders-state-machine';

describe('AddonOrder state machine', () => {
  it('allows valid forward and cancellation transitions', () => {
    expect(
      isValidOrderTransition(AddonOrderStatus.PLACED, AddonOrderStatus.CONFIRMED),
    ).toBe(true);
    expect(
      isValidOrderTransition(AddonOrderStatus.PLACED, AddonOrderStatus.CANCELLED),
    ).toBe(true);
    expect(
      isValidOrderTransition(
        AddonOrderStatus.CONFIRMED,
        AddonOrderStatus.OUT_FOR_DELIVERY,
      ),
    ).toBe(true);
    expect(
      isValidOrderTransition(
        AddonOrderStatus.CONFIRMED,
        AddonOrderStatus.CANCELLED,
      ),
    ).toBe(true);
    expect(
      isValidOrderTransition(
        AddonOrderStatus.OUT_FOR_DELIVERY,
        AddonOrderStatus.DELIVERED,
      ),
    ).toBe(true);
    expect(
      isValidOrderTransition(
        AddonOrderStatus.OUT_FOR_DELIVERY,
        AddonOrderStatus.CANCELLED,
      ),
    ).toBe(true);
  });

  it('rejects terminal, backward, skipped, and same-status transitions with ConflictException', () => {
    const invalidPairs: Array<[AddonOrderStatus, AddonOrderStatus]> = [
      [AddonOrderStatus.PLACED, AddonOrderStatus.PLACED],
      [AddonOrderStatus.PLACED, AddonOrderStatus.OUT_FOR_DELIVERY],
      [AddonOrderStatus.PLACED, AddonOrderStatus.DELIVERED],
      [AddonOrderStatus.CONFIRMED, AddonOrderStatus.PLACED],
      [AddonOrderStatus.CONFIRMED, AddonOrderStatus.DELIVERED],
      [AddonOrderStatus.OUT_FOR_DELIVERY, AddonOrderStatus.CONFIRMED],
      [AddonOrderStatus.DELIVERED, AddonOrderStatus.CANCELLED],
      [AddonOrderStatus.DELIVERED, AddonOrderStatus.DELIVERED],
      [AddonOrderStatus.DELIVERED, AddonOrderStatus.PLACED],
      [AddonOrderStatus.CANCELLED, AddonOrderStatus.PLACED],
      [AddonOrderStatus.CANCELLED, AddonOrderStatus.CONFIRMED],
      [AddonOrderStatus.CANCELLED, AddonOrderStatus.DELIVERED],
    ];

    for (const [from, to] of invalidPairs) {
      expect(isValidOrderTransition(from, to)).toBe(false);
      expect(() => assertValidOrderTransition(from, to)).toThrow(
        ConflictException,
      );
    }
  });
});
