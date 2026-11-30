import { describe, expect, it } from 'vitest';
import {
  ApiErrorEnvelopeSchema,
  ApproveCustomerSchema,
  ApproveP2pPaymentSchema,
  ConsumerRegisterSchema,
  CreateAddonOrderSchema,
  CreateAddonProductSchema,
  CreateCustomerSchema,
  CreateDeliveryBoySchema,
  CreateLeaveRangeSchema,
  CreateMilkPouchSchema,
  CreateP2pPaymentSchema,
  CreatePromoBannerSchema,
  CreateSupplySchema,
  CreateZoneSchema,
  FinanceBillingQuerySchema,
  FinanceDateRangeSchema,
  ListLedgerQuerySchema,
  ListP2pPaymentsQuerySchema,
  LoginSchema,
  OverrideP2pPaymentSchema,
  PaginationMetaSchema,
  RefreshTokenSchema,
  RejectCustomerSchema,
  RejectP2pPaymentSchema,
  SubmitCustomerSchema,
  TestPointSchema,
  UpdateAddonOrderStatusSchema,
  UpdateAddonProductSchema,
  UpdateDeliveryBoySchema,
  UpdateMilkPlanSchema,
  UpdateMilkPouchSchema,
  UpdatePromoBannerSchema,
  UpsertCalendarOverrideSchema,
  createPaginatedResponseSchema,
  entityIdSchema,
} from '../contracts';
import { z } from 'zod';

describe('shared Zod contracts', () => {
  it('validates entity IDs and pagination envelopes', () => {
    expect(entityIdSchema.safeParse('usr_super_admin_01').success).toBe(true);
    expect(entityIdSchema.safeParse('bad!id').success).toBe(false);

    const metaResult = PaginationMetaSchema.safeParse({
      page: 1,
      limit: 25,
      total: 40,
      totalPages: 2,
    });
    expect(metaResult.success).toBe(true);
    expect(
      PaginationMetaSchema.safeParse({
        page: 1,
        limit: 101,
        total: 40,
        totalPages: 1,
      }).success,
    ).toBe(false);

    const listSchema = createPaginatedResponseSchema(z.object({ id: z.string() }));
    expect(
      listSchema.safeParse({
        items: [{ id: 'db_boy_01' }],
        meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
      }).success,
    ).toBe(true);
  });

  it('validates error envelopes, geo test points, and auth schemas', () => {
    expect(
      ApiErrorEnvelopeSchema.safeParse({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Please check the highlighted details and try again.',
        userMessage: 'Please check the highlighted details and try again.',
        requestId: 'req_12345678',
      }).success,
    ).toBe(true);

    expect(TestPointSchema.safeParse({ latitude: 18.52, longitude: 73.85 }).success).toBe(
      true,
    );
    expect(TestPointSchema.safeParse({ latitude: 95, longitude: 73.85 }).success).toBe(
      false,
    );

    const loginParsed = LoginSchema.parse({
      identifier: 'admin@organichills.in',
      password: 'Password@123',
    });
    expect(loginParsed.clientType).toBe('mobile');

    expect(RefreshTokenSchema.safeParse({ refreshToken: 'short' }).success).toBe(false);
    expect(RefreshTokenSchema.safeParse({}).success).toBe(true);
  });

  it('enforces ConsumerRegisterSchema superRefine rules and DeliveryBoy schemas', () => {
    expect(
      ConsumerRegisterSchema.safeParse({
        fullName: 'Meera Kulkarni',
        phone: '+919811112233',
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
        latitude: 18.52,
        longitude: 73.85,
      }).success,
    ).toBe(true);

    // Missing both name and fullName
    expect(
      ConsumerRegisterSchema.safeParse({
        phone: '+919811112233',
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
      }).success,
    ).toBe(false);

    // Missing both address and addressLine
    expect(
      ConsumerRegisterSchema.safeParse({
        name: 'Meera',
        phone: '+919811112233',
        password: 'StrongPassword@1',
      }).success,
    ).toBe(false);

    // Only latitude provided without longitude
    expect(
      ConsumerRegisterSchema.safeParse({
        name: 'Meera',
        phone: '+919811112233',
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
        latitude: 18.52,
      }).success,
    ).toBe(false);

    // Explicit null coordinates together are allowed, while paired number + null or empty strings are rejected
    expect(
      ConsumerRegisterSchema.safeParse({
        name: 'Meera',
        phone: '+919811112233',
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
        latitude: null,
        longitude: null,
      }).success,
    ).toBe(true);

    expect(
      ConsumerRegisterSchema.safeParse({
        name: 'Meera',
        phone: '+919811112233',
        password: 'StrongPassword@1',
        address: 'Plot 12, Green Valley Road',
        latitude: 18.52,
        longitude: null,
      }).success,
    ).toBe(false);

    expect(
      ConsumerRegisterSchema.safeParse({
        name: 'Meera',
        phone: '+919811112233',
        password: '          ',
        address: 'Plot 12, Green Valley Road',
      }).success,
    ).toBe(false);

    expect(
      CreateDeliveryBoySchema.safeParse({
        fullName: 'Suresh Nair',
        phone: '+919811112234',
        password: 'Delivery@98765',
      }).success,
    ).toBe(true);

    expect(
      CreateDeliveryBoySchema.safeParse({
        fullName: 'Suresh Nair',
        phone: '----------',
        password: 'Delivery@98765',
      }).success,
    ).toBe(false);

    expect(
      CreateDeliveryBoySchema.safeParse({
        fullName: 'Suresh Nair',
        phone: '+919811112234',
        password: '          ',
      }).success,
    ).toBe(false);

    expect(UpdateDeliveryBoySchema.safeParse({ isActive: false }).success).toBe(true);
    expect(UpdateDeliveryBoySchema.safeParse({ password: '          ' }).success).toBe(
      false,
    );
  });

  it('validates M2 zone, customer, milk pouch, calendar, leave, and supply schemas', () => {
    expect(
      CreateZoneSchema.safeParse({
        name: 'East Hills',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [73.84, 18.51],
              [73.87, 18.51],
              [73.87, 18.54],
              [73.84, 18.51],
            ],
          ],
        },
      }).success,
    ).toBe(true);

    expect(
      CreateZoneSchema.safeParse({
        name: 'Bad Color Zone',
        color: 'green',
        geoJsonPolygon: {
          type: 'Polygon',
          coordinates: [
            [
              [73.84, 18.51],
              [73.87, 18.51],
              [73.87, 18.54],
              [73.84, 18.51],
            ],
          ],
        },
      }).success,
    ).toBe(false);

    expect(
      SubmitCustomerSchema.safeParse({
        name: 'Rohan Joshi',
        phone: '+919822334455',
        address: '12 Hillcrest Lane, Pune',
        latitude: 18.52,
        longitude: 73.85,
      }).success,
    ).toBe(true);

    expect(
      CreateCustomerSchema.safeParse({
        fullName: 'Priya Nair',
        phone: '+919822334456',
        addressLine: '44 Forest Avenue, Pune',
        password: 'StrongPassword@1',
      }).success,
    ).toBe(true);

    expect(ApproveCustomerSchema.safeParse({ zoneId: null }).success).toBe(true);
    expect(RejectCustomerSchema.safeParse({ reason: '  ' }).success).toBe(false);

    expect(
      CreateMilkPouchSchema.safeParse({
        name: '1 Litre A2 Pouch',
        volumeMl: 1000,
        priceMinor: 7500,
      }).success,
    ).toBe(true);
    expect(
      CreateMilkPouchSchema.safeParse({
        name: 'Free Pouch',
        volumeMl: 1000,
        priceMinor: 0,
      }).success,
    ).toBe(false);
    expect(UpdateMilkPouchSchema.safeParse({ priceMinor: 8000 }).success).toBe(true);

    expect(
      UpdateMilkPlanSchema.safeParse({
        items: [
          { milkPouchId: 'pouch_1l', quantity: 2 },
          { milkPouchId: 'pouch_1l', quantity: 1 },
        ],
      }).success,
    ).toBe(false);

    expect(
      UpsertCalendarOverrideSchema.safeParse({
        date: '2026-02-30',
        items: [{ milkPouchId: 'pouch_1l', quantity: 0 }],
      }).success,
    ).toBe(false);
    expect(
      UpsertCalendarOverrideSchema.safeParse({
        date: '2026-12-05',
        items: [{ milkPouchId: 'pouch_1l', quantity: 0 }],
      }).success,
    ).toBe(true);

    expect(
      CreateLeaveRangeSchema.safeParse({
        startDate: '2026-12-07',
        endDate: '2026-12-03',
      }).success,
    ).toBe(false);
    expect(
      CreateLeaveRangeSchema.safeParse({
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Out of town',
      }).success,
    ).toBe(true);

    expect(
      CreateSupplySchema.safeParse({
        supplyDate: '2026-12-01',
        supplierName: 'Sahyadri Dairy Farm',
        volumeMl: 250000,
        fatPercent: 4.5,
        costMinor: 1200000,
      }).success,
    ).toBe(true);
    expect(
      CreateSupplySchema.safeParse({
        supplyDate: '2026-12-01',
        supplierName: 'Max Valid Fat',
        volumeMl: 1000,
        fatPercent: 99.99,
        costMinor: 100,
      }).success,
    ).toBe(true);
    expect(
      CreateSupplySchema.safeParse({
        supplyDate: '2026-12-01',
        supplierName: 'Overflow Fat',
        volumeMl: 1000,
        fatPercent: 100,
        costMinor: 100,
      }).success,
    ).toBe(false);
    expect(
      CreateSupplySchema.safeParse({
        supplyDate: '2026-12-01',
        supplierName: 'Bad Fat',
        volumeMl: 1000,
        fatPercent: 105,
        costMinor: 100,
      }).success,
    ).toBe(false);
  });

  it('validates M3 P2P payment, finance, addon, promo banner, and order schemas', () => {
    expect(
      CreateP2pPaymentSchema.safeParse({
        amountMinor: 50000,
        referenceNote: 'UPI ref 123456',
      }).success,
    ).toBe(true);
    expect(
      CreateP2pPaymentSchema.safeParse({
        amountMinor: 0,
      }).success,
    ).toBe(false);
    expect(
      CreateP2pPaymentSchema.safeParse({
        amountMinor: 100.5,
      }).success,
    ).toBe(false);

    expect(ApproveP2pPaymentSchema.safeParse({ reason: null }).success).toBe(true);
    expect(RejectP2pPaymentSchema.safeParse({ reason: 'ok' }).success).toBe(false);
    expect(
      RejectP2pPaymentSchema.safeParse({ reason: 'Screenshot unclear' }).success,
    ).toBe(true);

    expect(
      OverrideP2pPaymentSchema.safeParse({
        decision: 'PENDING_REVIEW',
        reason: 'Not allowed',
      }).success,
    ).toBe(false);
    expect(
      OverrideP2pPaymentSchema.safeParse({
        decision: 'REJECTED',
        reason: 'Bank statement mismatch',
      }).success,
    ).toBe(true);

    expect(
      FinanceDateRangeSchema.safeParse({
        fromDate: '2026-12-10',
        toDate: '2026-12-01',
      }).success,
    ).toBe(false);
    expect(
      FinanceBillingQuerySchema.safeParse({
        year: 2026,
      }).success,
    ).toBe(false);
    expect(
      FinanceBillingQuerySchema.safeParse({
        year: 2026,
        month: 12,
        customerId: 'cust_profile_01',
      }).success,
    ).toBe(true);
    expect(
      ListLedgerQuerySchema.safeParse({
        entryType: 'P2P_PAYMENT_CREDIT',
        direction: 'CREDIT',
      }).success,
    ).toBe(true);
    expect(
      ListP2pPaymentsQuerySchema.safeParse({
        status: 'PENDING_REVIEW',
        isOverridden: true,
      }).success,
    ).toBe(true);

    expect(
      CreateAddonProductSchema.safeParse({
        name: 'Pure A2 Desi Cow Ghee',
        unitLabel: '500 ml Glass Jar',
        priceMinor: 85000,
        stockQty: 25,
        imageUrl: '/images/ghee.png',
      }).success,
    ).toBe(true);
    expect(
      CreateAddonProductSchema.safeParse({
        name: 'Bad Link Product',
        unitLabel: '1 Jar',
        priceMinor: 5000,
        imageUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
    expect(UpdateAddonProductSchema.safeParse({ stockQty: 10 }).success).toBe(true);

    expect(
      CreatePromoBannerSchema.safeParse({
        title: 'Fresh Bilona Ghee',
        targetProductId: 'addon_ghee_01',
      }).success,
    ).toBe(true);
    expect(UpdatePromoBannerSchema.safeParse({ isActive: false }).success).toBe(true);

    expect(
      CreateAddonOrderSchema.safeParse({
        items: [
          { addonProductId: 'addon_ghee_01', quantity: 2 },
          { addonProductId: 'addon_ghee_01', quantity: 1 },
        ],
      }).success,
    ).toBe(false);
    expect(
      CreateAddonOrderSchema.safeParse({
        items: [{ addonProductId: 'addon_ghee_01', quantity: 2 }],
        deliveryNote: 'Leave with watchman',
      }).success,
    ).toBe(true);
    expect(
      UpdateAddonOrderStatusSchema.safeParse({
        status: 'CONFIRMED',
      }).success,
    ).toBe(true);
  });
});
