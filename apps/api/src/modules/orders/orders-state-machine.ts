import { ConflictException } from '@nestjs/common';
import { AddonOrderStatus } from '@prisma/client';
import { getPlainErrorMessage } from '@milkmania/shared';

export const ALLOWED_ORDER_TRANSITIONS: Readonly<
  Record<AddonOrderStatus, readonly AddonOrderStatus[]>
> = {
  [AddonOrderStatus.PLACED]: [
    AddonOrderStatus.CONFIRMED,
    AddonOrderStatus.CANCELLED,
  ],
  [AddonOrderStatus.CONFIRMED]: [
    AddonOrderStatus.OUT_FOR_DELIVERY,
    AddonOrderStatus.CANCELLED,
  ],
  [AddonOrderStatus.OUT_FOR_DELIVERY]: [
    AddonOrderStatus.DELIVERED,
    AddonOrderStatus.CANCELLED,
  ],
  [AddonOrderStatus.DELIVERED]: [],
  [AddonOrderStatus.CANCELLED]: [],
};

export function isValidOrderTransition(
  fromStatus: AddonOrderStatus,
  toStatus: AddonOrderStatus,
): boolean {
  if (fromStatus === toStatus) {
    return false;
  }
  const allowed = ALLOWED_ORDER_TRANSITIONS[fromStatus] ?? [];
  return allowed.includes(toStatus);
}

export function assertValidOrderTransition(
  fromStatus: AddonOrderStatus,
  toStatus: AddonOrderStatus,
): void {
  if (!isValidOrderTransition(fromStatus, toStatus)) {
    const code =
      toStatus === AddonOrderStatus.CANCELLED &&
      fromStatus === AddonOrderStatus.DELIVERED
        ? 'ORDER_NOT_CANCELLABLE'
        : 'INVALID_STATE_TRANSITION';
    throw new ConflictException({
      code,
      message: getPlainErrorMessage(code),
      userMessage: getPlainErrorMessage(code),
    });
  }
}
