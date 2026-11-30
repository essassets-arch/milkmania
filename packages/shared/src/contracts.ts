import { z } from 'zod';
import { compareIstDates, isValidIstDateString } from './date-ist';
import {
  ClientType,
  P2pPaymentStatus,
  addonOrderStatusSchema,
  ledgerDirectionSchema,
  ledgerEntryTypeSchema,
  p2pPaymentStatusSchema,
} from './enums';
import { geoJsonPolygonSchema } from './geo';

export const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
export const entityIdSchema = z
  .string()
  .trim()
  .regex(ENTITY_ID_REGEX, 'Invalid identifier format.');

export const istDateSchema = z
  .string()
  .trim()
  .refine(isValidIstDateString, 'Please enter a valid calendar date.');

export const PAGINATION_DEFAULTS = {
  page: 1,
  limit: 25,
  maxLimit: 100,
} as const;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(PAGINATION_DEFAULTS.maxLimit),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export function createPaginatedResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    meta: PaginationMetaSchema,
  });
}

export const ApiErrorDetailSchema = z.object({
  field: z.string(),
  message: z.string(),
});
export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorEnvelopeSchema = z.object({
  statusCode: z.number().int(),
  code: z.string(),
  message: z.string(),
  userMessage: z.string().optional(),
  requestId: z.string(),
  details: z.array(ApiErrorDetailSchema).optional(),
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const GeoJsonPolygonSchema = geoJsonPolygonSchema;

export const TestPointSchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
});
export type TestPointInput = z.infer<typeof TestPointSchema>;

export const LoginSchema = z.object({
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(128),
  clientType: z.enum([ClientType.WEB, ClientType.MOBILE]).optional().default(ClientType.MOBILE),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ConsumerRegisterSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/, 'Please enter a valid phone number.'),
    email: z.string().trim().email().max(160).optional(),
    password: z
      .string()
      .min(10)
      .max(128)
      .regex(/\S/, 'Password must contain non-space characters.'),
    address: z.string().trim().min(5).max(300).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    landmark: z.string().trim().max(160).optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    clientType: z.enum([ClientType.WEB, ClientType.MOBILE]).optional().default(ClientType.MOBILE),
  })
  .superRefine((val, ctx) => {
    if (!val.name && !val.fullName) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['name'], message: 'Name is required.' });
    }
    if (!val.address && !val.addressLine) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['address'],
        message: 'Delivery address is required.',
      });
    }
    const hasLat = typeof val.latitude === 'number';
    const hasLng = typeof val.longitude === 'number';
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latitude'],
        message: 'Both latitude and longitude must be provided together.',
      });
    }
  });
export type ConsumerRegisterInput = z.infer<typeof ConsumerRegisterSchema>;

export const RefreshTokenSchema = z.object({
  refreshToken: z.string().min(20).max(256).optional(),
});
export type RefreshTokenInput = z.infer<typeof RefreshTokenSchema>;

export const CreateDeliveryBoySchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().regex(/^\+?[1-9]\d{9,14}$/, 'Please enter a valid phone number.'),
  email: z.string().trim().email().max(160).optional(),
  password: z
    .string()
    .min(10)
    .max(128)
    .regex(/\S/, 'Password must contain non-space characters.'),
  employeeCode: z.string().trim().min(2).max(40).optional(),
  vehicleType: z.string().trim().max(50).optional(),
  vehicleNumber: z.string().trim().max(30).optional(),
  licenseNumber: z.string().trim().max(50).optional(),
  notes: z.string().trim().max(300).optional(),
  isActive: z.boolean().optional().default(true),
});
export type CreateDeliveryBoyInput = z.infer<typeof CreateDeliveryBoySchema>;

export const UpdateDeliveryBoySchema = CreateDeliveryBoySchema.partial();
export type UpdateDeliveryBoyInput = z.infer<typeof UpdateDeliveryBoySchema>;

const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Please pick a valid color.');

export const CreateZoneSchema = z.object({
  name: z.string().trim().min(2).max(100),
  color: hexColorSchema.optional().default('#0E7A3E'),
  geoJsonPolygon: geoJsonPolygonSchema,
  assignedDeliveryBoyId: entityIdSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
  priority: z.number().int().min(0).max(1000).optional().default(0),
});
export type CreateZoneInput = z.infer<typeof CreateZoneSchema>;

export const UpdateZoneSchema = CreateZoneSchema.partial();
export type UpdateZoneInput = z.infer<typeof UpdateZoneSchema>;

const customerCoordinateChecks = <
  T extends {
    name?: string;
    fullName?: string;
    address?: string;
    addressLine?: string;
    latitude?: number | null;
    longitude?: number | null;
  },
>(
  val: T,
  ctx: z.RefinementCtx,
  requireNameAndAddress: boolean,
) => {
  if (requireNameAndAddress && !val.name && !val.fullName) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fullName'],
      message: 'Please enter the customer name.',
    });
  }
  if (requireNameAndAddress && !val.address && !val.addressLine) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['addressLine'],
      message: 'Please enter the delivery address.',
    });
  }
  const hasLat = typeof val.latitude === 'number';
  const hasLng = typeof val.longitude === 'number';
  if (hasLat !== hasLng) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['latitude'],
      message: 'Both latitude and longitude must be provided together.',
    });
  }
};

const phonePattern = /^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,18}$/;

export const SubmitCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().regex(phonePattern, 'Please enter a valid phone number.'),
    email: z.string().trim().email().max(160).nullable().optional(),
    address: z.string().trim().min(5).max(300).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    landmark: z.string().trim().max(160).nullable().optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((val, ctx) => customerCoordinateChecks(val, ctx, true));
export type SubmitCustomerInput = z.infer<typeof SubmitCustomerSchema>;

export const CreateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().regex(phonePattern, 'Please enter a valid phone number.'),
    email: z.string().trim().email().max(160).nullable().optional(),
    password: z
      .string()
      .min(10)
      .max(128)
      .regex(/\S/, 'Password must contain non-space characters.')
      .optional(),
    address: z.string().trim().min(5).max(300).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    landmark: z.string().trim().max(160).nullable().optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    zoneId: entityIdSchema.nullable().optional(),
    assignedDeliveryBoyId: entityIdSchema.nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((val, ctx) => customerCoordinateChecks(val, ctx, true));
export type CreateCustomerInput = z.infer<typeof CreateCustomerSchema>;

export const UpdateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    fullName: z.string().trim().min(2).max(100).optional(),
    phone: z.string().trim().regex(phonePattern, 'Please enter a valid phone number.').optional(),
    email: z.string().trim().email().max(160).nullable().optional(),
    password: z
      .string()
      .min(10)
      .max(128)
      .regex(/\S/, 'Password must contain non-space characters.')
      .optional(),
    address: z.string().trim().min(5).max(300).optional(),
    addressLine: z.string().trim().min(5).max(300).optional(),
    landmark: z.string().trim().max(160).nullable().optional(),
    latitude: z.number().finite().min(-90).max(90).nullable().optional(),
    longitude: z.number().finite().min(-180).max(180).nullable().optional(),
    zoneId: entityIdSchema.nullable().optional(),
    assignedDeliveryBoyId: entityIdSchema.nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((val, ctx) => customerCoordinateChecks(val, ctx, false));
export type UpdateCustomerInput = z.infer<typeof UpdateCustomerSchema>;

export const ApproveCustomerSchema = z.object({
  zoneId: entityIdSchema.nullable().optional(),
  assignedDeliveryBoyId: entityIdSchema.nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});
export type ApproveCustomerInput = z.infer<typeof ApproveCustomerSchema>;

export const RejectCustomerSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type RejectCustomerInput = z.infer<typeof RejectCustomerSchema>;

export const CreateMilkPouchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  volumeMl: z.number().int().min(1).max(100000),
  priceMinor: z.number().int().min(1).max(10000000),
  effectiveFromDate: istDateSchema.optional(),
  description: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(10000).optional().default(0),
});
export type CreateMilkPouchInput = z.infer<typeof CreateMilkPouchSchema>;

export const UpdateMilkPouchSchema = CreateMilkPouchSchema.partial();
export type UpdateMilkPouchInput = z.infer<typeof UpdateMilkPouchSchema>;

export const MilkPlanItemSchema = z.object({
  milkPouchId: entityIdSchema,
  quantity: z.number().int().min(0).max(100),
});
export type MilkPlanItemInput = z.infer<typeof MilkPlanItemSchema>;

function hasUniquePouchIds(items: ReadonlyArray<{ milkPouchId: string }>): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.milkPouchId)) return false;
    seen.add(item.milkPouchId);
  }
  return true;
}

export const UpdateMilkPlanSchema = z.object({
  items: z
    .array(MilkPlanItemSchema)
    .max(50)
    .refine(hasUniquePouchIds, 'Each milk size can only appear once.'),
});
export type UpdateMilkPlanInput = z.infer<typeof UpdateMilkPlanSchema>;

export const UpsertCalendarOverrideSchema = z.object({
  date: istDateSchema,
  items: z
    .array(MilkPlanItemSchema)
    .max(50)
    .refine(hasUniquePouchIds, 'Each milk size can only appear once.'),
});
export type UpsertCalendarOverrideInput = z.infer<typeof UpsertCalendarOverrideSchema>;

export const CreateLeaveRangeSchema = z
  .object({
    startDate: istDateSchema,
    endDate: istDateSchema,
    reason: z.string().trim().max(300).nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (compareIstDates(val.startDate, val.endDate) > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endDate'],
        message: 'The end date cannot be earlier than the start date.',
      });
    }
  });
export type CreateLeaveRangeInput = z.infer<typeof CreateLeaveRangeSchema>;

export const CreateSupplySchema = z.object({
  supplyDate: istDateSchema,
  supplierName: z.string().trim().min(2).max(120),
  volumeMl: z.number().int().min(1).max(100000000),
  fatPercent: z.number().finite().min(0).max(99.99).nullable().optional(),
  costMinor: z.number().int().min(0).max(1000000000),
  notes: z.string().trim().max(300).nullable().optional(),
});
export type CreateSupplyInput = z.infer<typeof CreateSupplySchema>;

export const UpdateSupplySchema = CreateSupplySchema.partial();
export type UpdateSupplyInput = z.infer<typeof UpdateSupplySchema>;

export const SAFE_IMAGE_URL_REGEX = /^(\/[^/]|https?:\/\/)/i;
export const safeImageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .regex(SAFE_IMAGE_URL_REGEX, 'Please enter a valid web or app image link.');

export const CreateP2pPaymentSchema = z.object({
  amountMinor: z.number().int().min(1).max(100_000_000),
  referenceNote: z.string().trim().max(300).nullable().optional(),
});
export type CreateP2pPaymentInput = z.infer<typeof CreateP2pPaymentSchema>;

export const ApproveP2pPaymentSchema = z.object({
  reason: z.string().trim().max(300).nullable().optional(),
});
export type ApproveP2pPaymentInput = z.infer<typeof ApproveP2pPaymentSchema>;

export const RejectP2pPaymentSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type RejectP2pPaymentInput = z.infer<typeof RejectP2pPaymentSchema>;

export const OverrideP2pPaymentSchema = z.object({
  decision: z.enum([P2pPaymentStatus.APPROVED, P2pPaymentStatus.REJECTED]),
  reason: z.string().trim().min(3).max(300),
});
export type OverrideP2pPaymentInput = z.infer<typeof OverrideP2pPaymentSchema>;

export const FinanceDateRangeSchema = z
  .object({
    fromDate: istDateSchema.optional(),
    toDate: istDateSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (
      val.fromDate &&
      val.toDate &&
      compareIstDates(val.fromDate, val.toDate) > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'The end date cannot be earlier than the start date.',
      });
    }
  });
export type FinanceDateRangeInput = z.infer<typeof FinanceDateRangeSchema>;

export const FinanceBillingQuerySchema = z
  .object({
    fromDate: istDateSchema.optional(),
    toDate: istDateSchema.optional(),
    year: z.number().int().min(1970).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
    customerId: entityIdSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if ((val.year !== undefined) !== (val.month !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['month'],
        message: 'Please provide both year and month together.',
      });
    }
    if (
      val.fromDate &&
      val.toDate &&
      compareIstDates(val.fromDate, val.toDate) > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'The end date cannot be earlier than the start date.',
      });
    }
  });
export type FinanceBillingQueryInput = z.infer<typeof FinanceBillingQuerySchema>;

export const ListLedgerQuerySchema = z
  .object({
    customerId: entityIdSchema.optional(),
    entryType: ledgerEntryTypeSchema.optional(),
    direction: ledgerDirectionSchema.optional(),
    fromDate: istDateSchema.optional(),
    toDate: istDateSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (
      val.fromDate &&
      val.toDate &&
      compareIstDates(val.fromDate, val.toDate) > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'The end date cannot be earlier than the start date.',
      });
    }
  });
export type ListLedgerQueryInput = z.infer<typeof ListLedgerQuerySchema>;

export const ListP2pPaymentsQuerySchema = z
  .object({
    status: p2pPaymentStatusSchema.optional(),
    customerId: entityIdSchema.optional(),
    isOverridden: z.boolean().optional(),
    fromDate: istDateSchema.optional(),
    toDate: istDateSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (
      val.fromDate &&
      val.toDate &&
      compareIstDates(val.fromDate, val.toDate) > 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['toDate'],
        message: 'The end date cannot be earlier than the start date.',
      });
    }
  });
export type ListP2pPaymentsQueryInput = z.infer<typeof ListP2pPaymentsQuerySchema>;

export const CreateAddonProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  unitLabel: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).nullable().optional(),
  priceMinor: z.number().int().min(1).max(100_000_000),
  stockQty: z.number().int().min(0).max(1_000_000).optional().default(0),
  imageUrl: safeImageUrlSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
  sortOrder: z.number().int().min(0).max(10_000).optional().default(0),
});
export type CreateAddonProductInput = z.infer<typeof CreateAddonProductSchema>;

export const UpdateAddonProductSchema = CreateAddonProductSchema.partial();
export type UpdateAddonProductInput = z.infer<typeof UpdateAddonProductSchema>;

export const CreatePromoBannerSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(240).nullable().optional(),
  imageUrl: safeImageUrlSchema.nullable().optional(),
  targetProductId: entityIdSchema.nullable().optional(),
  isActive: z.boolean().optional().default(true),
  displayOrder: z.number().int().min(0).max(10_000).optional().default(0),
});
export type CreatePromoBannerInput = z.infer<typeof CreatePromoBannerSchema>;

export const UpdatePromoBannerSchema = CreatePromoBannerSchema.partial();
export type UpdatePromoBannerInput = z.infer<typeof UpdatePromoBannerSchema>;

export const AddonOrderItemInputSchema = z.object({
  addonProductId: entityIdSchema,
  quantity: z.number().int().min(1).max(100),
});
export type AddonOrderItemInput = z.infer<typeof AddonOrderItemInputSchema>;

function hasUniqueAddonProductIds(
  items: ReadonlyArray<{ addonProductId: string }>,
): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.addonProductId)) return false;
    seen.add(item.addonProductId);
  }
  return true;
}

export const CreateAddonOrderSchema = z.object({
  items: z
    .array(AddonOrderItemInputSchema)
    .min(1)
    .max(50)
    .refine(hasUniqueAddonProductIds, 'Each product can only appear once.'),
  deliveryAddress: z.string().trim().min(5).max(300).optional(),
  deliveryNote: z.string().trim().max(300).nullable().optional(),
});
export type CreateAddonOrderInput = z.infer<typeof CreateAddonOrderSchema>;

export const UpdateAddonOrderStatusSchema = z.object({
  status: addonOrderStatusSchema,
  reason: z.string().trim().max(300).nullable().optional(),
});
export type UpdateAddonOrderStatusInput = z.infer<
  typeof UpdateAddonOrderStatusSchema
>;
