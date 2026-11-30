import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { isDateInRangeInclusive, listDatesInRange, todayIst } from '../helpers/dates.ts';
import { isClosedPolygonRing, isPointInGeoJsonPolygon, type GeoJsonPolygon } from '../helpers/geo.ts';
import { createValidPngBuffer } from '../helpers/media.ts';

type Role = 'SUPER_ADMIN' | 'FINANCE' | 'DELIVERY_BOY' | 'CONSUMER';
type ApprovalStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
type PaymentStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
type OrderStatus = 'PLACED' | 'CONFIRMED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';

interface StubUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: Role;
  isActive: boolean;
  deliveryBoyId?: string;
  customerId?: string;
}

interface StubZone {
  id: string;
  name: string;
  color: string;
  assignedDeliveryBoyId: string;
  geoJsonPolygon: GeoJsonPolygon;
  isActive: boolean;
}

interface StubCustomer {
  id: string;
  userId?: string;
  fullName: string;
  phone: string;
  email?: string;
  address: string;
  latitude?: number;
  longitude?: number;
  zoneId: string | null;
  assignedDeliveryBoyId: string | null;
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  submittedByUserId?: string;
  defaultPlan: Array<{ milkPouchId: string; quantity: number }>;
  overrides: Map<string, Array<{ milkPouchId: string; quantity: number }>>;
  leaves: Array<{ id: string; startDate: string; endDate: string; reason?: string }>;
}

interface StubPouch {
  id: string;
  name: string;
  volumeMl: number;
  priceMinor: number;
  isActive: boolean;
  priceHistory: Array<{ effectiveFromDate: string; priceMinor: number }>;
}

interface StubSupply {
  id: string;
  date: string;
  litres: number;
  costMinor: number;
  supplier: string;
}

interface StubPayment {
  id: string;
  customerId: string;
  amountMinor: number;
  referenceNote: string;
  status: PaymentStatus;
  rejectionReason?: string;
  overrideByAdmin?: boolean;
  overrideReason?: string;
  reviewedByRole?: Role;
  mimeType: string;
  imageBuffer: Buffer;
  idempotencyKey?: string;
  createdAt: string;
}

interface StubLedgerEntry {
  id: string;
  customerId: string;
  type: 'DEBIT' | 'CREDIT';
  category: string;
  amountMinor: number;
  description: string;
  createdAt: string;
}

interface StubAddon {
  id: string;
  name: string;
  description: string;
  priceMinor: number;
  stockQty: number;
  isActive: boolean;
}

interface StubBanner {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  isActive: boolean;
}

interface StubOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  items: Array<{ addonProductId: string; name: string; quantity: number; unitPriceMinor: number }>;
  totalMinor: number;
  status: OrderStatus;
  deliveryNote?: string;
  createdAt: string;
}

interface StubAuditLog {
  id: string;
  actorUserId: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

const PLAIN_STATUS_LABELS: Record<string, string> = {
  PENDING_APPROVAL: 'Waiting for Approval',
  APPROVED: 'Approved',
  REJECTED: 'Declined',
  PENDING_REVIEW: 'Waiting for Review',
  PLACED: 'Order Placed',
  CONFIRMED: 'Order Confirmed',
  OUT_FOR_DELIVERY: 'On the Way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string | string[]>): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    ...(extraHeaders ?? {}),
  });
  res.end(payload);
}

function sendError(res: ServerResponse, statusCode: number, code: string, userMessage: string, extraHeaders?: Record<string, string>): void {
  sendJson(
    res,
    statusCode,
    {
      statusCode,
      code,
      message: userMessage,
      userMessage,
      requestId: `req_${randomUUID().slice(0, 8)}`,
    },
    extraHeaders,
  );
}

async function readBodyBuffer(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const buf = await readBodyBuffer(req);
  if (buf.length === 0) return {};
  return JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
}

function parseMultipart(contentType: string, body: Buffer): {
  fields: Record<string, string>;
  file?: { fieldName: string; filename: string; mimeType: string; buffer: Buffer };
} {
  const boundaryMatch = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  if (!boundaryMatch) {
    return { fields: {} };
  }
  const boundary = boundaryMatch[1] ?? boundaryMatch[2]!;
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const fields: Record<string, string> = {};
  let file: { fieldName: string; filename: string; mimeType: string; buffer: Buffer } | undefined;

  let pos = body.indexOf(boundaryBuf);
  while (pos !== -1) {
    const start = pos + boundaryBuf.length;
    if (body.subarray(start, start + 2).toString() === '--') break;
    const headerStart = body[start] === 0x0d && body[start + 1] === 0x0a ? start + 2 : start;
    const nextBoundary = body.indexOf(boundaryBuf, headerStart);
    if (nextBoundary === -1) break;

    const part = body.subarray(headerStart, nextBoundary - 2); // strip trailing \r\n
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headersText = part.subarray(0, headerEnd).toString('utf8');
      const contentBuf = part.subarray(headerEnd + 4);
      const nameMatch = /name="([^"]+)"/i.exec(headersText);
      const filenameMatch = /filename="([^"]*)"/i.exec(headersText);
      const ctMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headersText);

      if (nameMatch) {
        const fieldName = nameMatch[1]!;
        if (filenameMatch) {
          file = {
            fieldName,
            filename: filenameMatch[1] || 'upload.bin',
            mimeType: (ctMatch?.[1] ?? 'application/octet-stream').trim().toLowerCase(),
            buffer: contentBuf,
          };
        } else {
          fields[fieldName] = contentBuf.toString('utf8');
        }
      }
    }
    pos = nextBoundary;
  }

  return { fields, file };
}

function detectImageMime(buf: Buffer): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    // Reject truncated/corrupt PNG missing IHDR or IEND
    if (buf.length < 32 || !buf.includes(Buffer.from('IHDR')) || !buf.includes(Buffer.from('IEND'))) {
      return null;
    }
    return 'image/png';
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[buf.length - 2] === 0xff && buf[buf.length - 1] === 0xd9) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 16 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}

function paginate<T>(items: T[], query: URLSearchParams): {
  error?: string;
  envelope?: { items: T[]; meta: { page: number; limit: number; total: number; totalPages: number } };
} {
  const pageRaw = query.get('page');
  const limitRaw = query.get('limit');
  const sortBy = query.get('sortBy');

  if (sortBy && !['createdAt', 'name', 'date', 'amountMinor', 'fullName'].includes(sortBy)) {
    return { error: 'Please choose a supported sort option.' };
  }

  const page = pageRaw ? Number(pageRaw) : 1;
  const limit = limitRaw ? Number(limitRaw) : 25;

  if (!Number.isInteger(page) || page < 1 || page > 1000000) {
    return { error: 'Page number must be between 1 and 1000000.' };
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return { error: 'Items per page must be between 1 and 100.' };
  }

  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  return {
    envelope: {
      items: items.slice(start, start + limit),
      meta: { page, limit, total, totalPages },
    },
  };
}

export interface RunningStubServers {
  apiUrl: string;
  adminUrl: string;
  financeUrl: string;
  close: () => Promise<void>;
}

export async function startContractStubServers(): Promise<RunningStubServers> {
  const users = new Map<string, StubUser>();
  const zones = new Map<string, StubZone>();
  const customers = new Map<string, StubCustomer>();
  const pouches = new Map<string, StubPouch>();
  const supplies = new Map<string, StubSupply>();
  const payments = new Map<string, StubPayment>();
  const ledger: StubLedgerEntry[] = [];
  const addons = new Map<string, StubAddon>();
  const banners = new Map<string, StubBanner>();
  const orders = new Map<string, StubOrder>();
  const auditLogs: StubAuditLog[] = [];

  const sessions = new Map<string, { userId: string; csrf: string }>();
  const accessTokens = new Map<string, { userId: string; familyId?: string }>();
  const refreshTokens = new Map<string, { userId: string; familyId: string; rotated: boolean }>();
  const revokedFamilies = new Set<string>();
  const loginFailures = new Map<string, number>();
  const idempotencyCache = new Map<string, StubPayment>();

  const seedAdmin: StubUser = {
    id: 'usr_super_admin_01',
    fullName: 'Organic HILLS Admin',
    email: 'admin@organichills.in',
    phone: '+919000000001',
    password: 'Admin@12345',
    role: 'SUPER_ADMIN',
    isActive: true,
  };
  const seedFinance: StubUser = {
    id: 'usr_finance_01',
    fullName: 'Organic HILLS Finance',
    email: 'finance@organichills.in',
    phone: '+919000000002',
    password: 'Finance@12345',
    role: 'FINANCE',
    isActive: true,
  };
  const seedDelivery: StubUser = {
    id: 'usr_delivery_01',
    fullName: 'Ramesh Patil',
    email: 'ramesh@organichills.in',
    phone: '+919000000003',
    password: 'Delivery@12345',
    role: 'DELIVERY_BOY',
    isActive: true,
    deliveryBoyId: 'db_boy_01',
  };
  const seedConsumer: StubUser = {
    id: 'usr_consumer_01',
    fullName: 'Anita Sharma',
    email: 'anita@organichills.in',
    phone: '+919000000004',
    password: 'Consumer@12345',
    role: 'CONSUMER',
    isActive: true,
    customerId: 'cust_profile_01',
  };
  for (const u of [seedAdmin, seedFinance, seedDelivery, seedConsumer]) {
    users.set(u.id, u);
  }

  pouches.set('pouch_1l', {
    id: 'pouch_1l',
    name: '1 L Fresh Cow Milk',
    volumeMl: 1000,
    priceMinor: 7000,
    isActive: true,
    priceHistory: [{ effectiveFromDate: '2026-01-01', priceMinor: 7000 }],
  });
  pouches.set('pouch_2l', {
    id: 'pouch_2l',
    name: '2 L Family Cow Milk',
    volumeMl: 2000,
    priceMinor: 13800,
    isActive: true,
    priceHistory: [{ effectiveFromDate: '2026-01-01', priceMinor: 13800 }],
  });

  customers.set('cust_profile_01', {
    id: 'cust_profile_01',
    userId: seedConsumer.id,
    fullName: 'Anita Sharma',
    phone: seedConsumer.phone,
    email: seedConsumer.email,
    address: 'Flat 204, Green Valley Apartments',
    latitude: 18.525,
    longitude: 73.855,
    zoneId: null,
    assignedDeliveryBoyId: 'db_boy_01',
    approvalStatus: 'APPROVED',
    defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1 }],
    overrides: new Map(),
    leaves: [],
  });

  addons.set('addon_ghee_seed', {
    id: 'addon_ghee_seed',
    name: 'Pure A2 Desi Cow Ghee (500ml)',
    description: 'Traditional bilona churned cow ghee.',
    priceMinor: 95000,
    stockQty: 100,
    isActive: true,
  });

  banners.set('banner_seed_1', {
    id: 'banner_seed_1',
    title: 'Fresh Batch A2 Desi Ghee',
    subtitle: 'Hand-churned farm ghee delivered with your morning milk.',
    imageUrl: 'https://cdn.organichills.local/banners/ghee.png',
    isActive: true,
  });

  function toSafeUser(user: StubUser): Record<string, unknown> {
    const cust = user.customerId ? customers.get(user.customerId) : undefined;
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      deliveryBoyProfile: user.deliveryBoyId
        ? { id: user.deliveryBoyId, isActive: user.isActive }
        : null,
      customerProfile: cust
        ? {
            id: cust.id,
            addressLine: cust.address,
            latitude: cust.latitude ?? null,
            longitude: cust.longitude ?? null,
            approvalStatus: cust.approvalStatus,
            zoneId: cust.zoneId,
            assignedDeliveryBoyId: cust.assignedDeliveryBoyId,
          }
        : null,
    };
  }

  function addAudit(actor: StubUser, action: string, targetType: string, targetId: string, summary: string): void {
    auditLogs.unshift({
      id: `aud_${randomUUID().slice(0, 8)}`,
      actorUserId: actor.id,
      actorRole: actor.role,
      action,
      entityType: targetType,
      entityId: targetId,
      targetType,
      targetId,
      summary,
      createdAt: new Date().toISOString(),
    } as StubAuditLog & { entityType: string; entityId: string });
  }

  function findMatchingZone(lat?: number, lng?: number): StubZone | null {
    if (typeof lat !== 'number' || typeof lng !== 'number') return null;
    for (const z of zones.values()) {
      if (z.isActive && isPointInGeoJsonPolygon(lat, lng, z.geoJsonPolygon)) {
        return z;
      }
    }
    return null;
  }

  function resolveStubPouchPriceForDate(pouch: StubPouch, dateStr: string): number {
    if (!pouch.priceHistory || pouch.priceHistory.length === 0) {
      return pouch.priceMinor;
    }
    let best: { effectiveFromDate: string; priceMinor: number } | null = null;
    let earliest: { effectiveFromDate: string; priceMinor: number } | null = null;
    for (const h of pouch.priceHistory) {
      if (!earliest || h.effectiveFromDate < earliest.effectiveFromDate) {
        earliest = h;
      }
      if (
        h.effectiveFromDate <= dateStr &&
        (!best || h.effectiveFromDate > best.effectiveFromDate)
      ) {
        best = h;
      }
    }
    return best ? best.priceMinor : earliest ? earliest.priceMinor : pouch.priceMinor;
  }

  function resolveEffectiveItems(cust: StubCustomer, dateStr: string): {
    onLeave: boolean;
    items: Array<{ milkPouchId: string; name: string; volumeMl: number; quantity: number; unitPriceMinor: number }>;
  } {
    const onLeave = cust.leaves.some((l) => isDateInRangeInclusive(dateStr, l.startDate, l.endDate));
    if (onLeave) {
      return { onLeave: true, items: [] };
    }
    const rawItems = cust.overrides.get(dateStr) ?? cust.defaultPlan;
    const resolved = rawItems
      .filter((i) => i.quantity > 0)
      .map((i) => {
        const pouch = pouches.get(i.milkPouchId);
        if (!pouch) return null;
        const unitPriceMinor = resolveStubPouchPriceForDate(pouch, dateStr);
        return {
          milkPouchId: pouch.id,
          name: pouch.name,
          volumeMl: pouch.volumeMl,
          quantity: i.quantity,
          unitPriceMinor,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    return { onLeave: false, items: resolved };
  }

  function computeCustomerBillingSummary(cust: StubCustomer, fromDate?: string, toDate?: string): {
    milkBilledMinor: number;
    milkAmountMinor: number;
    leaveDaysExcluded: number;
    addonBilledMinor: number;
    approvedPaymentsMinor: number;
    balanceDueMinor: number;
    totalCreditsMinor: number;
    totalDebitsMinor: number;
    balanceMinor: number;
    amountDueMinor: number;
    advanceCreditMinor: number;
  } {
    const today = todayIst();
    const dates =
      fromDate && toDate
        ? new Set<string>(listDatesInRange(fromDate, toDate))
        : new Set<string>([today, ...cust.overrides.keys()]);
    let milkBilledMinor = 0;
    let leaveDaysExcluded = 0;
    for (const d of dates) {
      if (fromDate && d < fromDate) continue;
      if (toDate && d > toDate) continue;
      const eff = resolveEffectiveItems(cust, d);
      if (eff.onLeave) {
        leaveDaysExcluded += 1;
        continue;
      }
      for (const item of eff.items) {
        milkBilledMinor += item.quantity * item.unitPriceMinor;
      }
    }

    let addonBilledMinor = 0;
    for (const ord of orders.values()) {
      if (ord.customerId === cust.id && ord.status !== 'CANCELLED') {
        addonBilledMinor += ord.totalMinor;
      }
    }

    let approvedPaymentsMinor = 0;
    for (const p of payments.values()) {
      if (p.customerId === cust.id && p.status === 'APPROVED') {
        approvedPaymentsMinor += p.amountMinor;
      }
    }

    let totalCreditsMinor = 0;
    let totalDebitsMinor = 0;
    for (const entry of ledger) {
      if (entry.customerId !== cust.id) continue;
      if (entry.type === 'CREDIT') totalCreditsMinor += entry.amountMinor;
      else totalDebitsMinor += entry.amountMinor;
    }
    const balanceMinor = totalCreditsMinor - totalDebitsMinor;
    const amountDueMinor = balanceMinor < 0 ? -balanceMinor : 0;
    const advanceCreditMinor = balanceMinor > 0 ? balanceMinor : 0;

    const balanceDueMinor = milkBilledMinor + addonBilledMinor - approvedPaymentsMinor;
    return {
      milkBilledMinor,
      milkAmountMinor: milkBilledMinor,
      leaveDaysExcluded,
      addonBilledMinor,
      approvedPaymentsMinor,
      balanceDueMinor,
      totalCreditsMinor,
      totalDebitsMinor,
      balanceMinor,
      amountDueMinor,
      advanceCreditMinor,
    };
  }

  function authenticate(req: IncomingMessage): { user: StubUser | null; viaCookie: boolean; csrfOk: boolean } {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const entry = accessTokens.get(token);
      if (!entry || (entry.familyId && revokedFamilies.has(entry.familyId))) {
        return { user: null, viaCookie: false, csrfOk: true };
      }
      const user = users.get(entry.userId) ?? null;
      return { user: user && user.isActive ? user : null, viaCookie: false, csrfOk: true };
    }

    const cookieHeader = req.headers.cookie ?? '';
    const sessionMatch = /mm_session=([^;]+)/.exec(cookieHeader);
    if (sessionMatch) {
      const sess = sessions.get(sessionMatch[1]!);
      if (sess) {
        const user = users.get(sess.userId) ?? null;
        const csrfHeader = String(req.headers['x-csrf-token'] ?? '');
        return {
          user: user && user.isActive ? user : null,
          viaCookie: true,
          csrfOk: csrfHeader === sess.csrf,
        };
      }
    }

    return { user: null, viaCookie: false, csrfOk: true };
  }

  function parseCookies(req: IncomingMessage): Record<string, string> {
    const out: Record<string, string> = {};
    const header = req.headers.cookie ?? '';
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
      }
    }
    return out;
  }

  const apiServer = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const method = (req.method ?? 'GET').toUpperCase();
    const path = url.pathname;

    // CORS for web panels on different localhost ports
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-CSRF-Token, Idempotency-Key');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      if (method === 'GET' && path === '/api/v1/health') {
        sendJson(res, 200, { status: 'ok', service: 'milkmania-api' });
        return;
      }
      if (method === 'GET' && path === '/api/v1/health/ready') {
        sendJson(res, 200, { status: 'ready', postgres: 'up', redis: 'up' });
        return;
      }

      if (method === 'GET' && path === '/api/v1/auth/csrf') {
        const cookies = parseCookies(req);
        const sessId = cookies.mm_session;
        const sess = sessId ? sessions.get(sessId) : undefined;
        const csrfToken = sess?.csrf ?? randomUUID();
        sendJson(res, 200, { csrfToken }, { 'Set-Cookie': `XSRF-TOKEN=${csrfToken}; Path=/; SameSite=Lax` });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/login') {
        const body = await readJsonBody(req);
        const identifier = String(body.identifier ?? '').trim().toLowerCase();
        const password = String(body.password ?? '');
        const clientType = body.clientType === 'web' ? 'web' : 'mobile';

        const failCount = loginFailures.get(identifier) ?? 0;
        if (failCount >= 5) {
          sendError(res, 429, 'RATE_LIMITED', 'Too many sign-in attempts. Please wait a moment and try again.', {
            'Retry-After': '30',
          });
          return;
        }

        const user = Array.from(users.values()).find(
          (u) => u.email.toLowerCase() === identifier || u.phone === identifier,
        );
        if (!user || user.password !== password) {
          loginFailures.set(identifier, failCount + 1);
          sendError(res, 401, 'INVALID_CREDENTIALS', 'The email, phone number, or password is incorrect.');
          return;
        }
        if (!user.isActive) {
          sendError(res, 403, 'ACCOUNT_INACTIVE', 'Your account is currently inactive. Please contact your manager.');
          return;
        }
        loginFailures.delete(identifier);

        if (clientType === 'web') {
          const sessionId = randomUUID();
          const csrf = randomUUID();
          sessions.set(sessionId, { userId: user.id, csrf });
          sendJson(
            res,
            200,
            {
              user: toSafeUser(user),
              csrfToken: csrf,
            },
            {
              'Set-Cookie': [
                `mm_session=${sessionId}; Path=/; HttpOnly; SameSite=Lax`,
                `XSRF-TOKEN=${csrf}; Path=/; SameSite=Lax`,
              ],
            },
          );
          return;
        }

        const accessToken = `at_${randomUUID()}`;
        const refreshToken = `rt_${randomUUID()}`;
        const familyId = `fam_${randomUUID()}`;
        accessTokens.set(accessToken, { userId: user.id, familyId });
        refreshTokens.set(refreshToken, { userId: user.id, familyId, rotated: false });

        sendJson(res, 200, {
          accessToken,
          refreshToken,
          user: toSafeUser(user),
        });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/register') {
        const body = await readJsonBody(req);
        const fullName = String(body.fullName ?? '').trim();
        const phone = String(body.phone ?? '').trim();
        const email = String(body.email ?? `${phone}@consumer.local`).trim().toLowerCase();
        const password = String(body.password ?? '');
        const address = String(body.address ?? '').trim();
        const latitude = typeof body.latitude === 'number' ? body.latitude : undefined;
        const longitude = typeof body.longitude === 'number' ? body.longitude : undefined;

        if (!fullName || !phone || !password || !address) {
          sendError(res, 400, 'VALIDATION_ERROR', 'Please enter your name, phone, address, and password.');
          return;
        }

        const dup = Array.from(users.values()).some((u) => u.phone === phone || u.email.toLowerCase() === email);
        if (dup) {
          sendError(res, 409, 'DUPLICATE_ACCOUNT', 'An account with this phone number or email already exists.');
          return;
        }

        const matchedZone = findMatchingZone(latitude, longitude);
        const userId = `usr_${randomUUID().slice(0, 8)}`;
        const customerId = `cust_${randomUUID().slice(0, 8)}`;
        const newUser: StubUser = {
          id: userId,
          fullName,
          email,
          phone,
          password,
          role: 'CONSUMER',
          isActive: true,
          customerId,
        };
        const newCustomer: StubCustomer = {
          id: customerId,
          userId,
          fullName,
          phone,
          email,
          address,
          latitude,
          longitude,
          zoneId: matchedZone?.id ?? null,
          assignedDeliveryBoyId: matchedZone?.assignedDeliveryBoyId ?? null,
          approvalStatus: 'APPROVED',
          defaultPlan: [],
          overrides: new Map(),
          leaves: [],
        };
        users.set(userId, newUser);
        customers.set(customerId, newCustomer);

        const accessToken = `at_${randomUUID()}`;
        const refreshToken = `rt_${randomUUID()}`;
        const familyId = `fam_${randomUUID()}`;
        accessTokens.set(accessToken, { userId, familyId });
        refreshTokens.set(refreshToken, { userId, familyId, rotated: false });

        sendJson(res, 201, {
          accessToken,
          refreshToken,
          user: toSafeUser(newUser),
          customer: {
            id: customerId,
            fullName,
            phone,
            address,
            zoneId: newCustomer.zoneId,
            assignedDeliveryBoyId: newCustomer.assignedDeliveryBoyId,
            approvalStatus: newCustomer.approvalStatus,
            statusLabel: PLAIN_STATUS_LABELS[newCustomer.approvalStatus],
          },
        });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/refresh') {
        const body = await readJsonBody(req);
        const token = String(body.refreshToken ?? '');
        const entry = refreshTokens.get(token);
        if (!entry || revokedFamilies.has(entry.familyId)) {
          sendError(res, 401, 'TOKEN_INVALID', 'Your session has ended. Please sign in again.');
          return;
        }
        if (entry.rotated) {
          revokedFamilies.add(entry.familyId);
          sendError(res, 401, 'TOKEN_REUSED', 'For your safety, please sign in again.');
          return;
        }
        entry.rotated = true;
        const user = users.get(entry.userId);
        if (!user || !user.isActive) {
          sendError(res, 401, 'TOKEN_INVALID', 'Please sign in again.');
          return;
        }
        const nextAccess = `at_${randomUUID()}`;
        const nextRefresh = `rt_${randomUUID()}`;
        accessTokens.set(nextAccess, { userId: user.id, familyId: entry.familyId });
        refreshTokens.set(nextRefresh, { userId: user.id, familyId: entry.familyId, rotated: false });
        sendJson(res, 200, { accessToken: nextAccess, refreshToken: nextRefresh, user: toSafeUser(user) });
        return;
      }

      if (method === 'POST' && path === '/api/v1/auth/logout') {
        const body = await readJsonBody(req);
        const authHeader = req.headers.authorization;
        if (authHeader?.startsWith('Bearer ')) {
          const at = authHeader.slice(7).trim();
          const atEntry = accessTokens.get(at);
          if (atEntry?.familyId) {
            revokedFamilies.add(atEntry.familyId);
          }
          accessTokens.delete(at);
        }
        if (typeof body.refreshToken === 'string' && body.refreshToken) {
          const rtEntry = refreshTokens.get(body.refreshToken);
          if (rtEntry) {
            revokedFamilies.add(rtEntry.familyId);
          }
        }
        const cookies = parseCookies(req);
        if (cookies.mm_session) {
          sessions.delete(cookies.mm_session);
        }
        sendJson(res, 200, { ok: true, userMessage: 'Signed out safely.' });
        return;
      }

      // All endpoints below require authentication
      const auth = authenticate(req);
      if (!auth.user) {
        sendError(res, 401, 'UNAUTHORIZED', 'Please sign in again.');
        return;
      }
      const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
      if (auth.viaCookie && isMutating && !auth.csrfOk) {
        sendError(res, 403, 'FORBIDDEN', 'Your page session expired. Please refresh and try again.');
        return;
      }
      const actor = auth.user;

      if (method === 'GET' && path === '/api/v1/auth/me') {
        sendJson(res, 200, { user: toSafeUser(actor) });
        return;
      }

      // Delivery Boys CRUD (SUPER_ADMIN only)
      if (path === '/api/v1/delivery-boys' || path.startsWith('/api/v1/delivery-boys/')) {
        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have access to manage delivery partners.");
          return;
        }
        if (method === 'GET' && path === '/api/v1/delivery-boys') {
          const list = Array.from(users.values())
            .filter((u) => u.role === 'DELIVERY_BOY')
            .map((u) => ({
              id: u.deliveryBoyId!,
              userId: u.id,
              fullName: u.fullName,
              phone: u.phone,
              email: u.email,
              isActive: u.isActive,
            }))
            .reverse();
          const paged = paginate(list, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (method === 'POST' && path === '/api/v1/delivery-boys') {
          const body = await readJsonBody(req);
          const fullName = String(body.fullName ?? '').trim();
          const phone = String(body.phone ?? '').trim();
          const email = String(body.email ?? '').trim().toLowerCase();
          const password = String(body.password ?? 'DeliveryPass#2026');
          if (!fullName || !phone || !email) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter full name, phone, and email.');
            return;
          }
          const deliveryBoyId = `drv_${randomUUID().slice(0, 8)}`;
          const userId = `usr_${randomUUID().slice(0, 8)}`;
          const drvUser: StubUser = {
            id: userId,
            fullName,
            email,
            phone,
            password,
            role: 'DELIVERY_BOY',
            isActive: true,
            deliveryBoyId,
          };
          users.set(userId, drvUser);
          addAudit(actor, 'DELIVERY_BOY_CREATED', 'DeliveryBoy', deliveryBoyId, `Added delivery partner ${fullName}`);
          sendJson(res, 201, { id: deliveryBoyId, userId, fullName, phone, email, isActive: true });
          return;
        }
        const drvId = path.replace('/api/v1/delivery-boys/', '');
        const drvUser = Array.from(users.values()).find((u) => u.deliveryBoyId === drvId);
        if (!drvUser) {
          sendError(res, 404, 'NOT_FOUND', 'Delivery partner could not be found.');
          return;
        }
        if (method === 'GET') {
          sendJson(res, 200, {
            id: drvUser.deliveryBoyId,
            userId: drvUser.id,
            fullName: drvUser.fullName,
            phone: drvUser.phone,
            email: drvUser.email,
            isActive: drvUser.isActive,
          });
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.fullName === 'string' && body.fullName.trim()) drvUser.fullName = body.fullName.trim();
          if (typeof body.isActive === 'boolean') drvUser.isActive = body.isActive;
          sendJson(res, 200, {
            id: drvUser.deliveryBoyId,
            fullName: drvUser.fullName,
            phone: drvUser.phone,
            email: drvUser.email,
            isActive: drvUser.isActive,
          });
          return;
        }
        if (method === 'DELETE') {
          drvUser.isActive = false;
          addAudit(actor, 'DELIVERY_BOY_DEACTIVATED', 'DeliveryBoy', drvId, `Deactivated delivery partner ${drvUser.fullName}`);
          sendJson(res, 200, { id: drvId, isActive: false, userMessage: 'Delivery partner deactivated.' });
          return;
        }
      }

      // Zones
      if (path === '/api/v1/zones' || path.startsWith('/api/v1/zones/')) {
        if (method === 'GET' && path === '/api/v1/zones') {
          if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to view delivery areas.");
            return;
          }
          const list = Array.from(zones.values())
            .map((z) => {
              const drv = Array.from(users.values()).find((u) => u.deliveryBoyId === z.assignedDeliveryBoyId);
              return { ...z, assignedDeliveryBoyName: drv?.fullName ?? 'Unassigned' };
            })
            .reverse();
          const paged = paginate(list, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }

        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have access to change delivery areas.");
          return;
        }

        if (method === 'POST' && path === '/api/v1/zones/test-point') {
          const body = await readJsonBody(req);
          const lat = Number(body.latitude);
          const lng = Number(body.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid map location.');
            return;
          }
          const matched = findMatchingZone(lat, lng);
          if (!matched) {
            sendJson(res, 200, { matched: false, zone: null, assignedDeliveryBoy: null });
            return;
          }
          const drv = Array.from(users.values()).find((u) => u.deliveryBoyId === matched.assignedDeliveryBoyId);
          const drvObj = drv ? { id: drv.deliveryBoyId, fullName: drv.fullName } : null;
          sendJson(res, 200, {
            matched: true,
            zone: {
              ...matched,
              zoneId: matched.id,
              zoneName: matched.name,
              assignedDeliveryBoy: drvObj,
            },
            assignedDeliveryBoy: drvObj,
          });
          return;
        }

        if (method === 'POST' && path === '/api/v1/zones') {
          const body = await readJsonBody(req);
          const name = String(body.name ?? '').trim();
          const color = String(body.color ?? '#0E7A3E');
          const assignedDeliveryBoyId = String(body.assignedDeliveryBoyId ?? '');
          const poly = body.geoJsonPolygon as GeoJsonPolygon | undefined;
          const isActive = body.isActive !== false;

          if (!name || !poly || !isClosedPolygonRing(poly)) {
            sendError(
              res,
              400,
              'VALIDATION_ERROR',
              'Please draw a complete area boundary with at least 3 corners and give it a name.',
            );
            return;
          }
          const outOfBounds = poly.coordinates[0]!.some(
            ([lng, lat]) => lat < -90 || lat > 90 || lng < -180 || lng > 180,
          );
          if (outOfBounds) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Some map boundary corners are outside valid coordinates.');
            return;
          }
          const drv = Array.from(users.values()).find(
            (u) => u.deliveryBoyId === assignedDeliveryBoyId && u.isActive,
          );
          if (!drv) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please assign an active delivery partner to this area.');
            return;
          }
          const id = `zone_${randomUUID().slice(0, 8)}`;
          const zone: StubZone = { id, name, color, assignedDeliveryBoyId, geoJsonPolygon: poly, isActive };
          zones.set(id, zone);
          addAudit(actor, 'ZONE_CREATED', 'DeliveryZone', id, `Created delivery area ${name}`);
          sendJson(res, 201, zone);
          return;
        }

        const zoneId = path.replace('/api/v1/zones/', '');
        const zone = zones.get(zoneId);
        if (!zone) {
          sendError(res, 404, 'NOT_FOUND', 'Delivery area was not found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.name === 'string' && body.name.trim()) zone.name = body.name.trim();
          if (typeof body.assignedDeliveryBoyId === 'string') {
            const drv = Array.from(users.values()).find(
              (u) => u.deliveryBoyId === body.assignedDeliveryBoyId && u.isActive,
            );
            if (!drv) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Please choose an active delivery partner.');
              return;
            }
            zone.assignedDeliveryBoyId = body.assignedDeliveryBoyId;
          }
          if (body.geoJsonPolygon) {
            const poly = body.geoJsonPolygon as GeoJsonPolygon;
            if (!isClosedPolygonRing(poly)) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Please provide a closed area boundary with at least 3 corners.');
              return;
            }
            zone.geoJsonPolygon = poly;
          }
          if (typeof body.isActive === 'boolean') zone.isActive = body.isActive;
          sendJson(res, 200, zone);
          return;
        }
        if (method === 'DELETE') {
          zones.delete(zoneId);
          sendJson(res, 200, { id: zoneId, deleted: true });
          return;
        }
      }

      // Customers
      if (path === '/api/v1/customers' || path.startsWith('/api/v1/customers/')) {
        if (method === 'POST' && path === '/api/v1/customers/submit') {
          if (actor.role !== 'DELIVERY_BOY') {
            sendError(res, 403, 'FORBIDDEN', 'Only delivery partners can submit new household requests here.');
            return;
          }
          const body = await readJsonBody(req);
          const fullName = String(body.fullName ?? '').trim();
          const phone = String(body.phone ?? '').trim();
          const address = String(body.address ?? '').trim();
          if (!fullName || !phone || !address) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please fill in customer name, phone, and address.');
            return;
          }
          if (Array.from(customers.values()).some((c) => c.phone === phone)) {
            sendError(res, 409, 'DUPLICATE_CUSTOMER', 'A customer with this phone number already exists.');
            return;
          }
          const id = `cust_${randomUUID().slice(0, 8)}`;
          const latitude = typeof body.latitude === 'number' ? body.latitude : undefined;
          const longitude = typeof body.longitude === 'number' ? body.longitude : undefined;
          const cust: StubCustomer = {
            id,
            fullName,
            phone,
            address,
            latitude,
            longitude,
            zoneId: null,
            assignedDeliveryBoyId: null,
            // Always forced regardless of client-supplied body fields
            approvalStatus: 'PENDING_APPROVAL',
            submittedByUserId: actor.id,
            defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1 }],
            overrides: new Map(),
            leaves: [],
          };
          customers.set(id, cust);
          sendJson(res, 201, {
            id: cust.id,
            fullName: cust.fullName,
            phone: cust.phone,
            address: cust.address,
            approvalStatus: cust.approvalStatus,
            statusLabel: PLAIN_STATUS_LABELS[cust.approvalStatus],
            submittedByUserId: cust.submittedByUserId,
          });
          return;
        }

        if (method === 'GET' && path === '/api/v1/customers/my-submissions') {
          if (actor.role !== 'DELIVERY_BOY') {
            sendError(res, 403, 'FORBIDDEN', 'Only delivery partners can view their submitted requests.');
            return;
          }
          const list = Array.from(customers.values())
            .filter((c) => c.submittedByUserId === actor.id)
            .map((c) => ({
              id: c.id,
              fullName: c.fullName,
              phone: c.phone,
              address: c.address,
              approvalStatus: c.approvalStatus,
              statusLabel: PLAIN_STATUS_LABELS[c.approvalStatus],
            }))
            .reverse();
          const paged = paginate(list, url.searchParams);
          sendJson(res, 200, paged.envelope);
          return;
        }

        if (method === 'GET' && path === '/api/v1/customers') {
          if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to the full customer directory.");
            return;
          }
          const statusFilter = url.searchParams.get('approvalStatus');
          const search = (url.searchParams.get('search') ?? '').trim().toLowerCase();
          const zoneFilter = url.searchParams.get('zoneId');
          const drvFilter = url.searchParams.get('deliveryBoyId');

          const list = Array.from(customers.values())
            .filter((c) => !statusFilter || c.approvalStatus === statusFilter)
            .filter((c) => !zoneFilter || c.zoneId === zoneFilter)
            .filter((c) => !drvFilter || c.assignedDeliveryBoyId === drvFilter)
            .filter(
              (c) =>
                !search ||
                c.fullName.toLowerCase().includes(search) ||
                c.phone.toLowerCase().includes(search) ||
                c.address.toLowerCase().includes(search),
            )
            .map((c) => ({
              id: c.id,
              fullName: c.fullName,
              phone: c.phone,
              address: c.address,
              zoneId: c.zoneId,
              assignedDeliveryBoyId: c.assignedDeliveryBoyId,
              approvalStatus: c.approvalStatus,
              statusLabel: PLAIN_STATUS_LABELS[c.approvalStatus],
            }))
            .reverse();
          const paged = paginate(list, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }

        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have permission to update customer records.");
          return;
        }

        if (method === 'POST' && path === '/api/v1/customers') {
          const body = await readJsonBody(req);
          const fullName = String(body.fullName ?? '').trim();
          const phone = String(body.phone ?? '').trim();
          const address = String(body.address ?? '').trim();
          const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase() : undefined;
          const password = typeof body.password === 'string' && body.password ? body.password : undefined;
          const lat = typeof body.latitude === 'number' ? body.latitude : undefined;
          const lng = typeof body.longitude === 'number' ? body.longitude : undefined;
          if (!fullName || !phone || !address) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter customer name, phone, and address.');
            return;
          }
          const matched = findMatchingZone(lat, lng);
          const id = `cust_${randomUUID().slice(0, 8)}`;
          let userId: string | undefined;
          if (email && password) {
            userId = `usr_${randomUUID().slice(0, 8)}`;
            users.set(userId, {
              id: userId,
              fullName,
              email,
              phone,
              password,
              role: 'CONSUMER',
              isActive: true,
              customerId: id,
            });
          }
          const cust: StubCustomer = {
            id,
            userId,
            fullName,
            phone,
            email,
            address,
            latitude: lat,
            longitude: lng,
            zoneId: matched?.id ?? (typeof body.zoneId === 'string' ? body.zoneId : null),
            assignedDeliveryBoyId:
              matched?.assignedDeliveryBoyId ??
              (typeof body.assignedDeliveryBoyId === 'string' ? body.assignedDeliveryBoyId : null),
            approvalStatus: 'APPROVED',
            defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1 }],
            overrides: new Map(),
            leaves: [],
          };
          customers.set(id, cust);
          sendJson(res, 201, {
            id: cust.id,
            userId: cust.userId,
            fullName: cust.fullName,
            zoneId: cust.zoneId,
            assignedDeliveryBoyId: cust.assignedDeliveryBoyId,
            approvalStatus: cust.approvalStatus,
          });
          return;
        }

        const approveMatch = /^\/api\/v1\/customers\/([^/]+)\/approve$/.exec(path);
        if (method === 'POST' && approveMatch) {
          const cust = customers.get(approveMatch[1]!);
          if (!cust) {
            sendError(res, 404, 'NOT_FOUND', 'Customer record could not be found.');
            return;
          }
          if (cust.approvalStatus === 'APPROVED') {
            sendError(res, 409, 'CONFLICT', 'This customer is already approved.');
            return;
          }
          const body = await readJsonBody(req);
          const matched = findMatchingZone(cust.latitude, cust.longitude);
          cust.zoneId =
            (typeof body.zoneId === 'string' && body.zoneId) || matched?.id || cust.zoneId;
          const submitter = cust.submittedByUserId ? users.get(cust.submittedByUserId) : undefined;
          cust.assignedDeliveryBoyId =
            (typeof body.assignedDeliveryBoyId === 'string' && body.assignedDeliveryBoyId) ||
            matched?.assignedDeliveryBoyId ||
            submitter?.deliveryBoyId ||
            cust.assignedDeliveryBoyId;
          cust.approvalStatus = 'APPROVED';
          addAudit(actor, 'CUSTOMER_APPROVED', 'Customer', cust.id, `Approved customer ${cust.fullName}`);
          sendJson(res, 200, {
            id: cust.id,
            fullName: cust.fullName,
            zoneId: cust.zoneId,
            assignedDeliveryBoyId: cust.assignedDeliveryBoyId,
            approvalStatus: cust.approvalStatus,
            statusLabel: PLAIN_STATUS_LABELS[cust.approvalStatus],
          });
          return;
        }

        const rejectMatch = /^\/api\/v1\/customers\/([^/]+)\/reject$/.exec(path);
        if (method === 'POST' && rejectMatch) {
          const cust = customers.get(rejectMatch[1]!);
          if (!cust) {
            sendError(res, 404, 'NOT_FOUND', 'Customer record could not be found.');
            return;
          }
          const body = await readJsonBody(req);
          const reason = String(body.reason ?? '').trim();
          if (!reason) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a short reason before declining.');
            return;
          }
          cust.approvalStatus = 'REJECTED';
          cust.rejectionReason = reason;
          sendJson(res, 200, {
            id: cust.id,
            approvalStatus: cust.approvalStatus,
            statusLabel: PLAIN_STATUS_LABELS[cust.approvalStatus],
            rejectionReason: reason,
          });
          return;
        }

        const custId = path.replace('/api/v1/customers/', '');
        const cust = customers.get(custId);
        if (!cust) {
          sendError(res, 404, 'NOT_FOUND', 'Customer record could not be found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.fullName === 'string' && body.fullName.trim()) cust.fullName = body.fullName.trim();
          if (typeof body.assignedDeliveryBoyId === 'string') cust.assignedDeliveryBoyId = body.assignedDeliveryBoyId;
          if (typeof body.zoneId === 'string') cust.zoneId = body.zoneId;
          if (typeof body.email === 'string' && body.email.trim()) {
            cust.email = body.email.trim().toLowerCase();
          }
          const nextPw = typeof body.password === 'string' && body.password ? body.password : undefined;
          if (cust.userId && users.has(cust.userId)) {
            const linked = users.get(cust.userId)!;
            linked.fullName = cust.fullName;
            if (cust.email) linked.email = cust.email;
            if (nextPw) linked.password = nextPw;
          } else if (cust.email && nextPw) {
            const newUserId = `usr_${randomUUID().slice(0, 8)}`;
            cust.userId = newUserId;
            users.set(newUserId, {
              id: newUserId,
              fullName: cust.fullName,
              email: cust.email,
              phone: cust.phone,
              password: nextPw,
              role: 'CONSUMER',
              isActive: cust.approvalStatus === 'APPROVED',
              customerId: cust.id,
            });
          }
          sendJson(res, 200, {
            id: cust.id,
            userId: cust.userId,
            fullName: cust.fullName,
            email: cust.email,
            zoneId: cust.zoneId,
            assignedDeliveryBoyId: cust.assignedDeliveryBoyId,
            approvalStatus: cust.approvalStatus,
          });
          return;
        }
        if (method === 'DELETE') {
          customers.delete(custId);
          sendJson(res, 200, { id: custId, deleted: true });
          return;
        }
      }

      // Milk Pouches
      if (path === '/api/v1/milk-pouches' || path.startsWith('/api/v1/milk-pouches/')) {
        if (method === 'GET' && path === '/api/v1/milk-pouches') {
          const activeOnlyParam = url.searchParams.get('activeOnly');
          const activeOnly =
            activeOnlyParam !== null
              ? activeOnlyParam === 'true'
              : actor.role === 'CONSUMER' || actor.role === 'DELIVERY_BOY';
          const today = todayIst();
          const list = Array.from(pouches.values())
            .filter((p) => !activeOnly || p.isActive)
            .map((p) => ({
              id: p.id,
              name: p.name,
              volumeMl: p.volumeMl,
              priceMinor: resolveStubPouchPriceForDate(p, today),
              isActive: p.isActive,
            }))
            .reverse();
          const paged = paginate(list, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (method === 'GET') {
          const pouchId = path.replace('/api/v1/milk-pouches/', '');
          const pouch = pouches.get(pouchId);
          if (!pouch || ((actor.role === 'CONSUMER' || actor.role === 'DELIVERY_BOY') && !pouch.isActive)) {
            sendError(res, 404, 'NOT_FOUND', 'Milk pack could not be found.');
            return;
          }
          sendJson(res, 200, {
            id: pouch.id,
            name: pouch.name,
            volumeMl: pouch.volumeMl,
            priceMinor: resolveStubPouchPriceForDate(pouch, todayIst()),
            isActive: pouch.isActive,
          });
          return;
        }
        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have permission to edit milk pack sizes.");
          return;
        }
        if (method === 'POST' && path === '/api/v1/milk-pouches') {
          const body = await readJsonBody(req);
          const name = String(body.name ?? '').trim();
          const volumeMl = Number(body.volumeMl);
          const priceMinor = Number(body.priceMinor);
          const isActive = body.isActive !== false;
          const effectiveFromDate =
            typeof body.effectiveFromDate === 'string' && isValidIsoDate(body.effectiveFromDate)
              ? body.effectiveFromDate
              : todayIst();
          if (!name || !Number.isInteger(volumeMl) || volumeMl <= 0 || !Number.isInteger(priceMinor) || priceMinor <= 0) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid pack name, volume, and price.');
            return;
          }
          if (Array.from(pouches.values()).some((p) => p.name.toLowerCase() === name.toLowerCase())) {
            sendError(res, 409, 'DUPLICATE_POUCH', 'A milk pack with this name already exists.');
            return;
          }
          const id = `pouch_${randomUUID().slice(0, 8)}`;
          const pouch: StubPouch = {
            id,
            name,
            volumeMl,
            priceMinor,
            isActive,
            priceHistory: [{ effectiveFromDate, priceMinor }],
          };
          pouches.set(id, pouch);
          addAudit(actor, 'MILK_POUCH_CREATED', 'MilkPouch', id, `Added milk pouch ${name}`);
          sendJson(res, 201, { id, name, volumeMl, priceMinor, isActive });
          return;
        }
        const pouchId = path.replace('/api/v1/milk-pouches/', '');
        const pouch = pouches.get(pouchId);
        if (!pouch) {
          sendError(res, 404, 'NOT_FOUND', 'Milk pack could not be found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.name === 'string' && body.name.trim()) pouch.name = body.name.trim();
          if (body.priceMinor !== undefined) {
            const p = Number(body.priceMinor);
            if (!Number.isInteger(p) || p <= 0) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Pack price must be a positive whole amount.');
              return;
            }
            const effectiveDate =
              typeof body.effectiveFromDate === 'string' && isValidIsoDate(body.effectiveFromDate)
                ? body.effectiveFromDate
                : todayIst();
            const existingIdx = pouch.priceHistory.findIndex((h) => h.effectiveFromDate === effectiveDate);
            if (existingIdx >= 0) {
              pouch.priceHistory[existingIdx] = { effectiveFromDate: effectiveDate, priceMinor: p };
            } else {
              pouch.priceHistory.push({ effectiveFromDate: effectiveDate, priceMinor: p });
            }
            pouch.priceMinor = resolveStubPouchPriceForDate(pouch, todayIst());
          }
          if (typeof body.isActive === 'boolean') pouch.isActive = body.isActive;
          const activePrice = resolveStubPouchPriceForDate(pouch, todayIst());
          addAudit(actor, 'MILK_POUCH_UPDATED', 'MilkPouch', pouch.id, `Updated milk pouch ${pouch.name}`);
          sendJson(res, 200, {
            id: pouch.id,
            name: pouch.name,
            volumeMl: pouch.volumeMl,
            priceMinor: activePrice,
            isActive: pouch.isActive,
          });
          return;
        }
        if (method === 'DELETE') {
          pouches.delete(pouchId);
          sendJson(res, 200, { id: pouchId, isActive: false });
          return;
        }
      }

      // Calendar & Leaves
      if (path.startsWith('/api/v1/calendar')) {
        if (actor.role !== 'CONSUMER' || !actor.customerId) {
          sendError(res, 403, 'FORBIDDEN', 'Only customers can change their daily milk plan.');
          return;
        }
        const cust = customers.get(actor.customerId)!;

        const validateItems = (rawItems: unknown): Array<{ milkPouchId: string; quantity: number }> | string => {
          if (!Array.isArray(rawItems)) return 'Please provide milk pack items.';
          const validated: Array<{ milkPouchId: string; quantity: number }> = [];
          for (const item of rawItems) {
            const obj = item as Record<string, unknown>;
            const milkPouchId = String(obj.milkPouchId ?? '');
            const quantity = Number(obj.quantity);
            const pouch = pouches.get(milkPouchId);
            if (!pouch || !pouch.isActive) {
              return 'Please choose an active milk pack.';
            }
            if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100) {
              return 'Please enter a whole pack count between 0 and 100.';
            }
            validated.push({ milkPouchId, quantity });
          }
          return validated;
        };

        if (method === 'GET' && path === '/api/v1/calendar/my-plan') {
          const today = todayIst();
          sendJson(res, 200, {
            items: cust.defaultPlan.map((item) => {
              const pouch = pouches.get(item.milkPouchId);
              const priceMinor = pouch ? resolveStubPouchPriceForDate(pouch, today) : 0;
              return {
                milkPouchId: item.milkPouchId,
                pouchName: pouch?.name ?? 'Milk Pack',
                volumeMl: pouch?.volumeMl ?? 0,
                priceMinor,
                quantity: item.quantity,
              };
            }),
          });
          return;
        }
        if (method === 'PUT' && path === '/api/v1/calendar/my-plan') {
          const body = await readJsonBody(req);
          const validated = validateItems(body.items);
          if (typeof validated === 'string') {
            sendError(res, 400, 'VALIDATION_ERROR', validated);
            return;
          }
          cust.defaultPlan = validated;
          sendJson(res, 200, { items: cust.defaultPlan });
          return;
        }
        if (method === 'PUT' && path === '/api/v1/calendar/override') {
          const body = await readJsonBody(req);
          const date = String(body.date ?? '');
          if (!isValidIsoDate(date)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please choose a valid calendar date.');
            return;
          }
          const validated = validateItems(body.items);
          if (typeof validated === 'string') {
            sendError(res, 400, 'VALIDATION_ERROR', validated);
            return;
          }
          cust.overrides.set(date, validated);
          sendJson(res, 200, { date, items: validated });
          return;
        }
        if (method === 'GET' && path === '/api/v1/calendar/month') {
          const year = Number(url.searchParams.get('year'));
          const month = Number(url.searchParams.get('month'));
          if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please select a valid month and year.');
            return;
          }
          const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
          const days = [];
          for (let d = 1; d <= daysInMonth; d += 1) {
            const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const eff = resolveEffectiveItems(cust, dateStr);
            const totalLitres = eff.items.reduce((acc, i) => acc + (i.volumeMl * i.quantity) / 1000, 0);
            const totalLitresMl = eff.items.reduce((acc, i) => acc + i.volumeMl * i.quantity, 0);
            const isOverride = cust.overrides.has(dateStr);
            days.push({
              date: dateStr,
              onLeave: eff.onLeave,
              isOverride,
              source: eff.onLeave ? 'LEAVE' : isOverride ? 'OVERRIDE' : 'DEFAULT_PLAN',
              items: eff.items,
              totalLitres,
              totalLitresMl,
            });
          }
          sendJson(res, 200, { year, month, days });
          return;
        }
        if (method === 'GET' && path === '/api/v1/calendar/leaves') {
          sendJson(res, 200, { items: cust.leaves });
          return;
        }
        if (method === 'POST' && path === '/api/v1/calendar/leaves') {
          const body = await readJsonBody(req);
          const startDate = String(body.startDate ?? '');
          const endDate = String(body.endDate ?? '');
          const reason = typeof body.reason === 'string' ? body.reason : undefined;
          if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please choose valid start and end away dates.');
            return;
          }
          if (startDate > endDate) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Return date cannot be earlier than the start date.');
            return;
          }
          const overlaps = cust.leaves.some((l) => !(endDate < l.startDate || startDate > l.endDate));
          if (overlaps) {
            sendError(res, 409, 'OVERLAPPING_LEAVE', 'These away dates overlap with an existing break.');
            return;
          }
          const leave = { id: `lv_${randomUUID().slice(0, 8)}`, startDate, endDate, reason };
          cust.leaves.push(leave);
          sendJson(res, 201, leave);
          return;
        }
        if (method === 'DELETE' && path.startsWith('/api/v1/calendar/leaves/')) {
          const leaveId = path.replace('/api/v1/calendar/leaves/', '');
          const idx = cust.leaves.findIndex((l) => l.id === leaveId);
          if (idx === -1) {
            // Also check if another customer owns it to enforce IDOR 403/404
            const ownedByOther = Array.from(customers.values()).some((c) =>
              c.leaves.some((l) => l.id === leaveId),
            );
            if (ownedByOther) {
              sendError(res, 403, 'FORBIDDEN', "You can't cancel someone else's away dates.");
              return;
            }
            sendError(res, 404, 'NOT_FOUND', 'Away dates entry could not be found.');
            return;
          }
          cust.leaves.splice(idx, 1);
          sendJson(res, 200, { id: leaveId, deleted: true });
          return;
        }
      }

      // Deliveries route
      if (method === 'GET' && (path === '/api/v1/deliveries/today' || path === '/api/v1/deliveries/route')) {
        if (actor.role !== 'DELIVERY_BOY' || !actor.deliveryBoyId) {
          sendError(res, 403, 'FORBIDDEN', 'Only delivery partners can view daily delivery routes.');
          return;
        }
        const dateParam = url.searchParams.get('date');
        const dateStr = dateParam ?? todayIst();
        if (!isValidIsoDate(dateStr)) {
          sendError(res, 400, 'VALIDATION_ERROR', 'Please provide a valid delivery date.');
          return;
        }

        const assignedCustomers = Array.from(customers.values()).filter(
          (c) => c.approvalStatus === 'APPROVED' && c.assignedDeliveryBoyId === actor.deliveryBoyId,
        );

        const pouchBuckets = new Map<string, { milkPouchId: string; name: string; volumeMl: number; totalQuantity: number }>();
        let totalLitres = 0;
        const stops = [];

        for (const c of assignedCustomers) {
          const eff = resolveEffectiveItems(c, dateStr);
          if (eff.onLeave) {
            continue;
          }
          const custLitres = eff.items.reduce((acc, i) => acc + (i.volumeMl * i.quantity) / 1000, 0);
          if (custLitres <= 0) continue;
          totalLitres += custLitres;
          for (const item of eff.items) {
            const existing = pouchBuckets.get(item.milkPouchId) ?? {
              milkPouchId: item.milkPouchId,
              name: item.name,
              volumeMl: item.volumeMl,
              totalQuantity: 0,
            };
            existing.totalQuantity += item.quantity;
            pouchBuckets.set(item.milkPouchId, existing);
          }
          stops.push({
            customerId: c.id,
            fullName: c.fullName,
            phone: c.phone,
            address: c.address,
            items: eff.items,
            totalLitres: custLitres,
          });
        }

        const totalsByPouch = Array.from(pouchBuckets.values());
        sendJson(res, 200, {
          date: dateStr,
          deliveryBoyId: actor.deliveryBoyId,
          stops,
          deliveries: stops,
          customers: stops,
          pouchSummary: totalsByPouch,
          totalsByPouch,
          totalLitres,
          totalLitresMl: Math.round(totalLitres * 1000),
        });
        return;
      }

      // Incoming Milk Supply
      if (path === '/api/v1/supply' || path.startsWith('/api/v1/supply/')) {
        if (method === 'GET' && path === '/api/v1/supply/reconciliation') {
          if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to supply summaries.");
            return;
          }
          const dateStr = url.searchParams.get('date') ?? todayIst();
          if (!isValidIsoDate(dateStr)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please select a valid date.');
            return;
          }
          const supplyLitres = Array.from(supplies.values())
            .filter((s) => s.date === dateStr)
            .reduce((acc, s) => acc + s.litres, 0);
          let demandLitres = 0;
          for (const c of customers.values()) {
            if (c.approvalStatus !== 'APPROVED') continue;
            const eff = resolveEffectiveItems(c, dateStr);
            if (!eff.onLeave) {
              demandLitres += eff.items.reduce((acc, i) => acc + (i.volumeMl * i.quantity) / 1000, 0);
            }
          }
          const totalSupplyVolumeMl = Math.round(supplyLitres * 1000);
          const scheduledDemandMl = Math.round(demandLitres * 1000);
          sendJson(res, 200, {
            date: dateStr,
            supplyLitres,
            demandLitres,
            deltaLitres: Number((supplyLitres - demandLitres).toFixed(3)),
            totalSupplyVolumeMl,
            scheduledDemandMl,
            varianceMl: totalSupplyVolumeMl - scheduledDemandMl,
          });
          return;
        }

        if (method === 'GET' && path === '/api/v1/supply') {
          if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to supply records.");
            return;
          }
          const mapped = Array.from(supplies.values())
            .map((s) => ({
              ...s,
              supplyDate: s.date,
              supplierName: s.supplier,
              volumeMl: Math.round(s.litres * 1000),
            }))
            .reverse();
          const paged = paginate(mapped, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }

        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have permission to edit incoming milk supply.");
          return;
        }
        if (method === 'POST' && path === '/api/v1/supply') {
          const body = await readJsonBody(req);
          const volumeMl = body.volumeMl !== undefined ? Number(body.volumeMl) : Number(body.litres) * 1000;
          const litres = body.litres !== undefined ? Number(body.litres) : volumeMl / 1000;
          const costMinor = Number(body.costMinor);
          const supplier = String(body.supplierName ?? body.supplier ?? '').trim();
          const date = String(body.supplyDate ?? body.date ?? todayIst());
          if (!Number.isFinite(litres) || litres <= 0 || !Number.isInteger(costMinor) || costMinor < 0 || !supplier || !isValidIsoDate(date)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid farm name, litres, cost, and date.');
            return;
          }
          const id = `sup_${randomUUID().slice(0, 8)}`;
          const item: StubSupply = { id, date, litres, costMinor, supplier };
          supplies.set(id, item);
          sendJson(res, 201, {
            ...item,
            supplyDate: item.date,
            supplierName: item.supplier,
            volumeMl: Math.round(item.litres * 1000),
          });
          return;
        }
        const supId = path.replace('/api/v1/supply/', '');
        const existing = supplies.get(supId);
        if (!existing) {
          sendError(res, 404, 'NOT_FOUND', 'Supply entry could not be found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (body.volumeMl !== undefined || body.litres !== undefined) {
            const l = body.litres !== undefined ? Number(body.litres) : Number(body.volumeMl) / 1000;
            if (!Number.isFinite(l) || l <= 0) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Litres must be greater than zero.');
              return;
            }
            existing.litres = l;
          }
          if (body.costMinor !== undefined) {
            const c = Number(body.costMinor);
            if (!Number.isInteger(c) || c < 0) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Cost must be zero or positive.');
              return;
            }
            existing.costMinor = c;
          }
          const nextSup = body.supplierName ?? body.supplier;
          if (typeof nextSup === 'string' && nextSup.trim()) existing.supplier = nextSup.trim();
          sendJson(res, 200, {
            ...existing,
            supplyDate: existing.date,
            supplierName: existing.supplier,
            volumeMl: Math.round(existing.litres * 1000),
          });
          return;
        }
        if (method === 'DELETE') {
          supplies.delete(supId);
          sendJson(res, 200, { id: supId, deleted: true });
          return;
        }
      }

      // P2P Payments
      if (path === '/api/v1/p2p-payments' || path.startsWith('/api/v1/p2p-payments/')) {
        if (method === 'POST' && path === '/api/v1/p2p-payments') {
          if (actor.role !== 'CONSUMER' || !actor.customerId) {
            sendError(res, 403, 'FORBIDDEN', 'Only customers can upload payment screenshots.');
            return;
          }
          const idempKey = req.headers['idempotency-key'] ? String(req.headers['idempotency-key']) : undefined;
          const cacheKey = idempKey ? `${actor.customerId}:${idempKey}` : undefined;
          if (cacheKey && idempotencyCache.has(cacheKey)) {
            const cached = idempotencyCache.get(cacheKey)!;
            sendJson(res, 201, {
              id: cached.id,
              customerId: cached.customerId,
              amountMinor: cached.amountMinor,
              status: cached.status,
              statusLabel: PLAIN_STATUS_LABELS[cached.status],
            });
            return;
          }

          const rawBody = await readBodyBuffer(req);
          if (rawBody.length > 5 * 1024 * 1024 + 8192) {
            sendError(res, 413, 'FILE_TOO_LARGE', 'Please upload a receipt screenshot smaller than 5 MB.');
            return;
          }

          const ct = String(req.headers['content-type'] ?? '');
          const { fields, file } = parseMultipart(ct, rawBody);
          const amountMinor = Number(fields.amountMinor);
          const referenceNote = fields.referenceNote ?? '';

          if (!file || file.buffer.length === 0) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please attach your payment screenshot before sending.');
            return;
          }
          if (file.buffer.length > 5 * 1024 * 1024) {
            sendError(res, 400, 'FILE_TOO_LARGE', 'Please upload a receipt screenshot smaller than 5 MB.');
            return;
          }
          const detectedMime = detectImageMime(file.buffer);
          if (!detectedMime) {
            sendError(res, 400, 'INVALID_IMAGE', 'Please upload a clear PNG, JPG, or WebP payment screenshot.');
            return;
          }
          if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid payment amount greater than zero.');
            return;
          }

          const id = `pay_${randomUUID().slice(0, 8)}`;
          const payment: StubPayment = {
            id,
            customerId: actor.customerId,
            amountMinor,
            referenceNote,
            status: 'PENDING_REVIEW',
            mimeType: detectedMime,
            imageBuffer: file.buffer,
            idempotencyKey: idempKey,
            createdAt: new Date().toISOString(),
          };
          payments.set(id, payment);
          if (cacheKey) {
            idempotencyCache.set(cacheKey, payment);
          }

          sendJson(res, 201, {
            id: payment.id,
            customerId: payment.customerId,
            amountMinor: payment.amountMinor,
            referenceNote: payment.referenceNote,
            status: payment.status,
            statusLabel: PLAIN_STATUS_LABELS[payment.status],
          });
          return;
        }

        if (method === 'GET' && path === '/api/v1/p2p-payments/my') {
          if (actor.role !== 'CONSUMER' || !actor.customerId) {
            sendError(res, 403, 'FORBIDDEN', 'Only customers can view their payment history here.');
            return;
          }
          const cust = customers.get(actor.customerId)!;
          const summary = computeCustomerBillingSummary(cust);
          const list = Array.from(payments.values())
            .filter((p) => p.customerId === actor.customerId)
            .map((p) => ({
              id: p.id,
              amountMinor: p.amountMinor,
              referenceNote: p.referenceNote,
              status: p.status,
              statusLabel: p.overrideByAdmin
                ? p.status === 'APPROVED'
                  ? 'Approved by Admin · Admin updated'
                  : 'Declined by Admin · Admin updated'
                : p.status === 'REJECTED'
                  ? 'Not approved · Declined'
                  : PLAIN_STATUS_LABELS[p.status],
              rejectionReason: p.rejectionReason,
              reviewReason: p.rejectionReason ?? null,
              isOverridden: Boolean(p.overrideByAdmin),
              overrideReason: p.overrideReason,
              createdAt: p.createdAt,
            }));
          sendJson(res, 200, { items: list, balanceSummary: summary });
          return;
        }

        if (method === 'GET' && path === '/api/v1/p2p-payments') {
          if (actor.role !== 'FINANCE' && actor.role !== 'SUPER_ADMIN') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to review customer payments.");
            return;
          }
          const list = Array.from(payments.values())
            .map((p) => {
              const cust = customers.get(p.customerId);
              return {
                id: p.id,
                customerId: p.customerId,
                customerName: cust?.fullName ?? 'Customer',
                amountMinor: p.amountMinor,
                referenceNote: p.referenceNote,
                status: p.status,
                statusLabel: p.overrideByAdmin
                  ? p.status === 'APPROVED'
                    ? 'Approved by Admin · Admin updated'
                    : 'Declined by Admin · Admin updated'
                  : p.status === 'REJECTED'
                    ? 'Not approved · Declined'
                    : PLAIN_STATUS_LABELS[p.status],
                rejectionReason: p.rejectionReason,
                reviewReason: p.rejectionReason ?? null,
                isOverridden: Boolean(p.overrideByAdmin),
                overrideByAdmin: Boolean(p.overrideByAdmin),
                overrideReason: p.overrideReason,
                createdAt: p.createdAt,
              };
            })
            .reverse();
          const paged = paginate(list, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }

        const ssMatch = /^\/api\/v1\/p2p-payments\/([^/]+)\/screenshot$/.exec(path);
        if (method === 'GET' && ssMatch) {
          const payment = payments.get(ssMatch[1]!);
          if (!payment) {
            sendError(res, 404, 'NOT_FOUND', 'Payment screenshot could not be found.');
            return;
          }
          const allowed =
            actor.role === 'FINANCE' ||
            actor.role === 'SUPER_ADMIN' ||
            (actor.role === 'CONSUMER' && actor.customerId === payment.customerId);
          if (!allowed) {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to view this screenshot.");
            return;
          }
          res.writeHead(200, {
            'Content-Type': payment.mimeType,
            'Content-Length': String(payment.imageBuffer.length),
          });
          res.end(payment.imageBuffer);
          return;
        }

        const appMatch = /^\/api\/v1\/p2p-payments\/([^/]+)\/approve$/.exec(path);
        if (method === 'POST' && appMatch) {
          if (actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', 'Only finance staff can approve submitted payments.');
            return;
          }
          const payment = payments.get(appMatch[1]!);
          if (!payment) {
            sendError(res, 404, 'NOT_FOUND', 'Payment record could not be found.');
            return;
          }
          if (payment.status !== 'PENDING_REVIEW') {
            sendError(res, 409, 'CONFLICT', 'This payment has already been reviewed.');
            return;
          }
          payment.status = 'APPROVED';
          payment.reviewedByRole = actor.role;
          ledger.unshift({
            id: `led_${randomUUID().slice(0, 8)}`,
            customerId: payment.customerId,
            type: 'CREDIT',
            direction: 'CREDIT',
            category: 'PAYMENT_APPROVED',
            amountMinor: payment.amountMinor,
            description: 'Customer payment approved by Finance',
            createdAt: new Date().toISOString(),
          } as StubLedgerEntry & { direction: 'CREDIT' | 'DEBIT' });
          addAudit(actor, 'PAYMENT_APPROVED', 'Payment', payment.id, `Approved payment of ₹${(payment.amountMinor / 100).toFixed(2)}`);
          sendJson(res, 200, { id: payment.id, status: payment.status, statusLabel: 'Approved' });
          return;
        }

        const rejMatch = /^\/api\/v1\/p2p-payments\/([^/]+)\/reject$/.exec(path);
        if (method === 'POST' && rejMatch) {
          if (actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', 'Only finance staff can decline submitted payments.');
            return;
          }
          const payment = payments.get(rejMatch[1]!);
          if (!payment) {
            sendError(res, 404, 'NOT_FOUND', 'Payment record could not be found.');
            return;
          }
          if (payment.status !== 'PENDING_REVIEW') {
            sendError(res, 409, 'CONFLICT', 'This payment has already been reviewed.');
            return;
          }
          const body = await readJsonBody(req);
          const reason = String(body.reason ?? '').trim();
          if (!reason) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a short reason before declining.');
            return;
          }
          payment.status = 'REJECTED';
          payment.rejectionReason = reason;
          payment.reviewedByRole = actor.role;
          addAudit(actor, 'PAYMENT_REJECTED', 'Payment', payment.id, `Declined payment: ${reason}`);
          sendJson(res, 200, { id: payment.id, status: payment.status, statusLabel: 'Declined', rejectionReason: reason });
          return;
        }

        const ovrMatch = /^\/api\/v1\/p2p-payments\/([^/]+)\/override$/.exec(path);
        if (method === 'POST' && ovrMatch) {
          if (actor.role !== 'SUPER_ADMIN') {
            sendError(res, 403, 'FORBIDDEN', 'Only the Super Admin can override a payment decision.');
            return;
          }
          const payment = payments.get(ovrMatch[1]!);
          if (!payment) {
            sendError(res, 404, 'NOT_FOUND', 'Payment record could not be found.');
            return;
          }
          const body = await readJsonBody(req);
          const decision = String(body.decision ?? '');
          const reason = String(body.reason ?? '').trim();
          if ((decision !== 'APPROVED' && decision !== 'REJECTED') || !reason) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please choose a decision and enter a clear reason.');
            return;
          }
          const prevStatus = payment.status;
          payment.status = decision;
          payment.overrideByAdmin = true;
          payment.overrideReason = reason;
          if (prevStatus !== 'APPROVED' && decision === 'APPROVED') {
            ledger.unshift({
              id: `led_${randomUUID().slice(0, 8)}`,
              customerId: payment.customerId,
              type: 'CREDIT',
              direction: 'CREDIT',
              category: 'ADMIN_OVERRIDE_CREDIT',
              amountMinor: payment.amountMinor,
              description: `Approved by Admin: ${reason}`,
              createdAt: new Date().toISOString(),
            } as StubLedgerEntry & { direction: 'CREDIT' | 'DEBIT' });
          } else if (prevStatus === 'APPROVED' && decision === 'REJECTED') {
            ledger.unshift({
              id: `led_${randomUUID().slice(0, 8)}`,
              customerId: payment.customerId,
              type: 'DEBIT',
              direction: 'DEBIT',
              category: 'ADMIN_OVERRIDE_REVERSAL',
              amountMinor: payment.amountMinor,
              description: `Reversed by Admin: ${reason}`,
              createdAt: new Date().toISOString(),
            } as StubLedgerEntry & { direction: 'CREDIT' | 'DEBIT' });
          }
          addAudit(actor, 'PAYMENT_OVERRIDDEN', 'Payment', payment.id, `Admin override to ${decision}: ${reason}`);
          sendJson(res, 200, {
            id: payment.id,
            status: payment.status,
            statusLabel: decision === 'APPROVED' ? 'Approved by Admin' : 'Declined by Admin',
            overrideByAdmin: true,
            overrideReason: reason,
          });
          return;
        }
      }

      // Finance endpoints
      if (path.startsWith('/api/v1/finance/')) {
        if (actor.role !== 'FINANCE' && actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have access to finance reports.");
          return;
        }
        if (method === 'GET' && path === '/api/v1/finance/summary') {
          let milkBilledMinor = 0;
          let addonRevenueMinor = 0;
          let approvedCollectionsMinor = 0;
          let totalReceivablesMinor = 0;
          for (const c of customers.values()) {
            const s = computeCustomerBillingSummary(c);
            milkBilledMinor += s.milkBilledMinor;
            addonRevenueMinor += s.addonBilledMinor;
            approvedCollectionsMinor += s.approvedPaymentsMinor;
            totalReceivablesMinor += s.amountDueMinor;
          }
          const supplyCostMinor = Array.from(supplies.values()).reduce((acc, s) => acc + s.costMinor, 0);
          const netDuesMinor = milkBilledMinor + addonRevenueMinor - approvedCollectionsMinor;
          sendJson(res, 200, {
            milkBilledMinor,
            milkBillingMinor: milkBilledMinor,
            addonRevenueMinor,
            addonOrdersRevenueMinor: addonRevenueMinor,
            approvedCollectionsMinor,
            p2pApprovedTotalMinor: approvedCollectionsMinor,
            supplyCostMinor,
            netDuesMinor,
            totalReceivablesMinor,
          });
          return;
        }
        if (method === 'GET' && path === '/api/v1/finance/billing') {
          const from = url.searchParams.get('fromDate') ?? url.searchParams.get('from') ?? undefined;
          const to = url.searchParams.get('toDate') ?? url.searchParams.get('to') ?? undefined;
          if ((from && !isValidIsoDate(from)) || (to && !isValidIsoDate(to)) || (from && to && from > to)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please choose a valid start and end date.');
            return;
          }
          const items = Array.from(customers.values())
            .map((c) => {
              const s = computeCustomerBillingSummary(c, from, to);
              return {
                customerId: c.id,
                fullName: c.fullName,
                ...s,
              };
            })
            .reverse();
          const paged = paginate(items, url.searchParams);
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (method === 'GET' && path === '/api/v1/finance/accounts') {
          const items = Array.from(customers.values())
            .map((c) => {
              const s = computeCustomerBillingSummary(c);
              return {
                customerId: c.id,
                fullName: c.fullName,
                phone: c.phone,
                billedMinor: s.milkBilledMinor + s.addonBilledMinor,
                approvedPaymentsMinor: s.approvedPaymentsMinor,
                balanceDueMinor: s.balanceDueMinor,
                totalCreditsMinor: s.totalCreditsMinor,
                totalDebitsMinor: s.totalDebitsMinor,
                balanceMinor: s.balanceMinor,
                amountDueMinor: s.amountDueMinor,
                advanceCreditMinor: s.advanceCreditMinor,
              };
            })
            .reverse();
          const paged = paginate(items, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (method === 'GET' && path === '/api/v1/finance/ledger') {
          const paged = paginate(ledger, url.searchParams);
          if (paged.error) {
            sendError(res, 400, 'VALIDATION_ERROR', paged.error);
            return;
          }
          sendJson(res, 200, paged.envelope);
          return;
        }
      }

      // Promo banners
      if (path === '/api/v1/promo-banners' || path.startsWith('/api/v1/promo-banners/')) {
        if (method === 'GET' && path === '/api/v1/promo-banners') {
          const items = Array.from(banners.values())
            .filter((b) => actor.role === 'SUPER_ADMIN' || b.isActive)
            .reverse();
          const paged = paginate(items, url.searchParams);
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have permission to edit announcements.");
          return;
        }
        if (method === 'POST' && path === '/api/v1/promo-banners') {
          const body = await readJsonBody(req);
          const title = String(body.title ?? '').trim();
          const subtitle = String(body.subtitle ?? '').trim();
          const imageUrl = String(body.imageUrl ?? 'https://cdn.organichills.local/banner.png');
          if (!title || !/^https?:\/\//i.test(imageUrl)) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a banner title and valid image web link.');
            return;
          }
          const id = `ban_${randomUUID().slice(0, 8)}`;
          const banner: StubBanner = { id, title, subtitle, imageUrl, isActive: body.isActive !== false };
          banners.set(id, banner);
          sendJson(res, 201, banner);
          return;
        }
        const bId = path.replace('/api/v1/promo-banners/', '');
        const b = banners.get(bId);
        if (!b) {
          sendError(res, 404, 'NOT_FOUND', 'Banner could not be found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.title === 'string' && body.title.trim()) b.title = body.title.trim();
          if (typeof body.isActive === 'boolean') b.isActive = body.isActive;
          sendJson(res, 200, b);
          return;
        }
        if (method === 'DELETE') {
          banners.delete(bId);
          sendJson(res, 200, { id: bId, deleted: true });
          return;
        }
      }

      // Addon products
      if (path === '/api/v1/addons' || path.startsWith('/api/v1/addons/')) {
        if (method === 'GET' && path === '/api/v1/addons') {
          const items = Array.from(addons.values())
            .filter((a) => actor.role === 'SUPER_ADMIN' || a.isActive)
            .reverse();
          const paged = paginate(items, url.searchParams);
          sendJson(res, 200, paged.envelope);
          return;
        }
        if (method === 'GET') {
          const aId = path.replace('/api/v1/addons/', '');
          const a = addons.get(aId);
          if (!a || (actor.role !== 'SUPER_ADMIN' && !a.isActive)) {
            sendError(res, 404, 'NOT_FOUND', 'Product could not be found.');
            return;
          }
          sendJson(res, 200, a);
          return;
        }
        if (actor.role !== 'SUPER_ADMIN') {
          sendError(res, 403, 'FORBIDDEN', "You don't have permission to manage extra products.");
          return;
        }
        if (method === 'POST' && path === '/api/v1/addons') {
          const body = await readJsonBody(req);
          const name = String(body.name ?? '').trim();
          const description = String(body.description ?? '');
          const priceMinor = Number(body.priceMinor);
          const stockQty = body.stockQty !== undefined ? Number(body.stockQty) : 50;
          if (!name || !Number.isInteger(priceMinor) || priceMinor <= 0 || !Number.isInteger(stockQty) || stockQty < 0) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid product name and price.');
            return;
          }
          const id = `addon_${randomUUID().slice(0, 8)}`;
          const addon: StubAddon = { id, name, description, priceMinor, stockQty, isActive: body.isActive !== false };
          addons.set(id, addon);
          sendJson(res, 201, addon);
          return;
        }
        const aId = path.replace('/api/v1/addons/', '');
        const a = addons.get(aId);
        if (!a) {
          sendError(res, 404, 'NOT_FOUND', 'Product could not be found.');
          return;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req);
          if (typeof body.name === 'string' && body.name.trim()) a.name = body.name.trim();
          if (body.priceMinor !== undefined) {
            const p = Number(body.priceMinor);
            if (!Number.isInteger(p) || p <= 0) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Product price must be greater than zero.');
              return;
            }
            a.priceMinor = p;
          }
          if (body.stockQty !== undefined) {
            const s = Number(body.stockQty);
            if (Number.isInteger(s) && s >= 0) a.stockQty = s;
          }
          if (typeof body.isActive === 'boolean') a.isActive = body.isActive;
          sendJson(res, 200, a);
          return;
        }
        if (method === 'DELETE') {
          addons.delete(aId);
          sendJson(res, 200, { id: aId, deleted: true });
          return;
        }
      }

      // Orders
      if (path === '/api/v1/orders' || path.startsWith('/api/v1/orders/')) {
        if (method === 'POST' && path === '/api/v1/orders') {
          if (actor.role !== 'CONSUMER' || !actor.customerId) {
            sendError(res, 403, 'FORBIDDEN', 'Only customers can place product orders.');
            return;
          }
          const body = await readJsonBody(req);
          const rawItems = Array.isArray(body.items) ? body.items : [];
          if (rawItems.length === 0) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please add at least one item to your order.');
            return;
          }
          const lineItems: StubOrder['items'] = [];
          const stockDeductions: Array<{ addon: StubAddon; qty: number }> = [];
          let totalMinor = 0;
          for (const raw of rawItems) {
            const obj = raw as Record<string, unknown>;
            const addon = addons.get(String(obj.addonProductId ?? ''));
            const qty = Number(obj.quantity);
            if (!addon || !addon.isActive) {
              sendError(res, 404, 'NOT_FOUND', 'Selected product is currently unavailable.');
              return;
            }
            if (!Number.isInteger(qty) || qty <= 0) {
              sendError(res, 400, 'VALIDATION_ERROR', 'Quantity must be at least 1.');
              return;
            }
            if (addon.stockQty < qty) {
              sendError(res, 409, 'INSUFFICIENT_STOCK', 'Some items do not have enough stock left. Please lower the quantity.');
              return;
            }
            // Ignores any client-supplied priceMinor/totalMinor
            totalMinor += addon.priceMinor * qty;
            stockDeductions.push({ addon, qty });
            lineItems.push({
              addonProductId: addon.id,
              name: addon.name,
              quantity: qty,
              unitPriceMinor: addon.priceMinor,
            });
          }
          for (const d of stockDeductions) {
            d.addon.stockQty -= d.qty;
          }
          const id = `ord_${randomUUID().slice(0, 8)}`;
          const order: StubOrder = {
            id,
            orderNumber: `OH-${id.slice(4).toUpperCase()}`,
            customerId: actor.customerId,
            items: lineItems,
            totalMinor,
            status: 'PLACED',
            deliveryNote: typeof body.deliveryNote === 'string' ? body.deliveryNote : undefined,
            createdAt: new Date().toISOString(),
          };
          orders.set(id, order);
          ledger.unshift({
            id: `led_${randomUUID().slice(0, 8)}`,
            customerId: actor.customerId,
            type: 'DEBIT',
            direction: 'DEBIT',
            category: 'ADDON_ORDER',
            amountMinor: totalMinor,
            description: `Extra product order placed`,
            createdAt: new Date().toISOString(),
          } as StubLedgerEntry & { direction: 'CREDIT' | 'DEBIT' });
          sendJson(res, 201, { ...order, totalAmountMinor: order.totalMinor, statusLabel: PLAIN_STATUS_LABELS[order.status] });
          return;
        }
        if (method === 'GET' && path === '/api/v1/orders/my') {
          if (actor.role !== 'CONSUMER' || !actor.customerId) {
            sendError(res, 403, 'FORBIDDEN', 'Only customers can view their personal orders here.');
            return;
          }
          const items = Array.from(orders.values())
            .filter((o) => o.customerId === actor.customerId)
            .map((o) => ({ ...o, totalAmountMinor: o.totalMinor, statusLabel: PLAIN_STATUS_LABELS[o.status] }));
          sendJson(res, 200, { items });
          return;
        }
        if (method === 'GET' && path === '/api/v1/orders') {
          if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to all customer orders.");
            return;
          }
          const items = Array.from(orders.values())
            .map((o) => ({
              ...o,
              totalAmountMinor: o.totalMinor,
              statusLabel: PLAIN_STATUS_LABELS[o.status],
            }))
            .reverse();
          const paged = paginate(items, url.searchParams);
          sendJson(res, 200, paged.envelope);
          return;
        }
        const statusMatch = /^\/api\/v1\/orders\/([^/]+)\/status$/.exec(path);
        if (method === 'PATCH' && statusMatch) {
          if (actor.role !== 'SUPER_ADMIN') {
            sendError(res, 403, 'FORBIDDEN', 'Only the Super Admin can update order status.');
            return;
          }
          const order = orders.get(statusMatch[1]!);
          if (!order) {
            sendError(res, 404, 'NOT_FOUND', 'Order could not be found.');
            return;
          }
          const body = await readJsonBody(req);
          const next = String(body.status ?? '') as OrderStatus;
          const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
            PLACED: ['CONFIRMED', 'CANCELLED'],
            CONFIRMED: ['OUT_FOR_DELIVERY', 'CANCELLED'],
            OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
            DELIVERED: [],
            CANCELLED: [],
          };
          if (!allowedTransitions[order.status]?.includes(next)) {
            sendError(res, 409, 'INVALID_TRANSITION', 'This order status update is not allowed.');
            return;
          }
          order.status = next;
          if (next === 'CANCELLED') {
            ledger.unshift({
              id: `led_${randomUUID().slice(0, 8)}`,
              customerId: order.customerId,
              type: 'CREDIT',
              direction: 'CREDIT',
              category: 'MANUAL_ADJUSTMENT_CREDIT',
              amountMinor: order.totalMinor,
              description: 'Order cancelled — amount credited back',
              createdAt: new Date().toISOString(),
            } as StubLedgerEntry & { direction: 'CREDIT' | 'DEBIT' });
          }
          sendJson(res, 200, { ...order, totalAmountMinor: order.totalMinor, statusLabel: PLAIN_STATUS_LABELS[order.status] });
          return;
        }
        const orderId = path.replace('/api/v1/orders/', '');
        const order = orders.get(orderId);
        if (!order) {
          sendError(res, 404, 'NOT_FOUND', 'Order could not be found.');
          return;
        }
        if (method === 'GET') {
          const allowed =
            actor.role === 'SUPER_ADMIN' ||
            actor.role === 'FINANCE' ||
            (actor.role === 'CONSUMER' && actor.customerId === order.customerId);
          if (!allowed) {
            sendError(res, 403, 'FORBIDDEN', "You don't have access to view this order.");
            return;
          }
          sendJson(res, 200, { ...order, totalAmountMinor: order.totalMinor, statusLabel: PLAIN_STATUS_LABELS[order.status] });
          return;
        }
      }

      // Audit logs
      if (path === '/api/v1/audit-logs' || path.startsWith('/api/v1/audit-logs/')) {
        if (method !== 'GET') {
          sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Activity history cannot be altered.');
          return;
        }
        if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'FINANCE') {
          sendError(res, 403, 'FORBIDDEN', "You don't have access to activity history.");
          return;
        }
        const fromParam = url.searchParams.get('fromDate');
        const toParam = url.searchParams.get('toDate');
        const parseBound = (raw: string, isEnd: boolean): Date | null => {
          const trimmed = raw.trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
            if (!isValidIsoDate(trimmed)) return null;
            return new Date(`${trimmed}T${isEnd ? '23:59:59.999' : '00:00:00.000'}+05:30`);
          }
          const dt = new Date(trimmed);
          return Number.isNaN(dt.getTime()) ? null : dt;
        };
        let fromBound: Date | undefined;
        let toBound: Date | undefined;
        if (fromParam) {
          const parsed = parseBound(fromParam, false);
          if (!parsed) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid start date.');
            return;
          }
          fromBound = parsed;
        }
        if (toParam) {
          const parsed = parseBound(toParam, true);
          if (!parsed) {
            sendError(res, 400, 'VALIDATION_ERROR', 'Please enter a valid end date.');
            return;
          }
          toBound = parsed;
        }
        if (fromBound && toBound && fromBound.getTime() > toBound.getTime()) {
          sendError(res, 400, 'INVALID_DATE_RANGE', 'The end date cannot be earlier than the start date.');
          return;
        }
        const filteredLogs = auditLogs.filter((entry) => {
          const ts = new Date(entry.createdAt).getTime();
          if (fromBound && ts < fromBound.getTime()) return false;
          if (toBound && ts > toBound.getTime()) return false;
          return true;
        });
        const paged = paginate(filteredLogs, url.searchParams);
        if (paged.error) {
          sendError(res, 400, 'VALIDATION_ERROR', paged.error);
          return;
        }
        sendJson(res, 200, paged.envelope);
        return;
      }

      sendError(res, 404, 'NOT_FOUND', 'The requested page or action could not be found.');
    } catch (err) {
      sendError(res, 500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.', {
        'X-Stub-Debug': (err as Error).message,
      });
    }
  });

  const gaayMataLogoDataUri = `data:image/png;base64,${createValidPngBuffer().toString('base64')}`;

  function renderAdminHtml(apiBase: string): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Organic HILLS™ — Super Admin</title>
  <style>
    :root { --canvas:#FAF8F4; --surface:#FFFFFF; --green:#0E7A3E; --brown:#4A3525; --gold:#C88A2B; }
    * { box-sizing: border-box; font-family: system-ui, sans-serif; }
    body { margin:0; background: var(--canvas); color:#231A13; }
    .app-shell { display:flex; min-height:100vh; }
    aside { width:240px; background:#FFFFFF; border-right:1px solid #E4DDD3; padding:16px; display:flex; flex-direction:column; gap:12px; }
    main { flex:1; padding:24px; max-width:1200px; }
    .brand { display:flex; align-items:center; gap:10px; }
    .motto { color:var(--brown); font-size:12px; }
    .zone-title { font-size:11px; text-transform:uppercase; color:#7A6859; margin-top:8px; }
    nav a { display:block; padding:8px 10px; border-radius:8px; color:#231A13; text-decoration:none; }
    nav a.active { background:#E8F5ED; color:var(--green); font-weight:600; }
    .kpi-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin:16px 0; }
    .kpi-card { background:#FFF; border:1px solid #E4DDD3; border-radius:12px; padding:14px; cursor:pointer; text-align:left; }
    .leaflet-container { width:100%; height:360px; background:#E8F5ED; border:2px solid var(--green); border-radius:12px; position:relative; }
    .leaflet-pm-toolbar { position:absolute; top:12px; left:12px; z-index:5; background:#FFF; padding:6px; border-radius:8px; }
    .btn { background:var(--green); color:#FFF; border:none; padding:10px 14px; border-radius:8px; cursor:pointer; }
    .btn-secondary { background:#4A3525; color:#FFF; border:none; padding:8px 12px; border-radius:8px; cursor:pointer; }
    .drawer { position:fixed; right:0; top:0; bottom:0; width:380px; max-width:95vw; background:#FFF; border-left:1px solid #E4DDD3; padding:20px; overflow:auto; box-shadow:-4px 0 20px rgba(0,0,0,0.08); }
    table { width:100%; border-collapse:collapse; background:#FFF; border-radius:12px; overflow:hidden; }
    th, td { padding:10px 12px; border-bottom:1px solid #E4DDD3; text-align:left; }
    @media (max-width:768px) { .app-shell { flex-direction:column; } aside { width:100%; } }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    const API = ${JSON.stringify(apiBase)};
    let currentUser = null;
    let csrfToken = '';

    async function api(path, opts = {}) {
      const headers = { ...(opts.headers || {}) };
      if (opts.body && !(opts.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
      }
      if (csrfToken && ['POST','PUT','PATCH','DELETE'].includes((opts.method || 'GET').toUpperCase())) {
        headers['X-CSRF-Token'] = csrfToken;
      }
      const res = await fetch(API + path, {
        ...opts,
        credentials: 'include',
        headers,
        body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body,
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data };
    }

    async function refreshSession() {
      const me = await api('/auth/me');
      const meUser = me.data && (me.data.user || me.data);
      if (me.status === 200 && meUser && meUser.role === 'SUPER_ADMIN') {
        currentUser = meUser;
        const c = await api('/auth/csrf');
        if (c.status === 200) csrfToken = c.data.csrfToken;
        return true;
      }
      currentUser = null;
      return false;
    }

    function navigate(to) {
      history.pushState({}, '', to);
      render();
    }
    window.addEventListener('popstate', render);

    function renderBrand() {
      return '<div class="brand"><img src="' + ${JSON.stringify(gaayMataLogoDataUri)} + '" alt="Organic HILLS Gaay Mata Logo" width="40" height="40" /><div><strong>Organic HILLS™</strong><div class="motto">|| सर्वे संतु निरामया ||</div></div></div>';
    }

    function renderShell(activePath, contentHtml) {
      return '<div class="app-shell">' +
        '<aside>' + renderBrand() +
        '<nav aria-label="Primary">' +
        '<div class="zone-title">Core</div>' +
        '<a href="/dashboard" data-nav="/dashboard" class="' + (activePath === '/dashboard' ? 'active' : '') + '">Overview</a>' +
        '<a href="/customers" data-nav="/customers" class="' + (activePath === '/customers' ? 'active' : '') + '">Customers</a>' +
        '<a href="/orders" data-nav="/orders" class="' + (activePath === '/orders' ? 'active' : '') + '">Extra Orders</a>' +
        '<div class="zone-title">Management</div>' +
        '<a href="/zones" data-nav="/zones" class="' + (activePath === '/zones' ? 'active' : '') + '">Delivery Areas</a>' +
        '<a href="/milk-pouches" data-nav="/milk-pouches" class="' + (activePath === '/milk-pouches' ? 'active' : '') + '">Milk Pouches</a>' +
        '<a href="/milk-packs" data-nav="/milk-packs" class="' + (activePath === '/milk-packs' ? 'active' : '') + '">Milk Packs</a>' +
        '<a href="/supply" data-nav="/supply" class="' + (activePath === '/supply' ? 'active' : '') + '">Incoming Supply</a>' +
        '<a href="/milk-supply" data-nav="/milk-supply" class="' + (activePath === '/milk-supply' ? 'active' : '') + '">Milk Supply</a>' +
        '<a href="/catalog" data-nav="/catalog" class="' + (activePath === '/catalog' ? 'active' : '') + '">Products &amp; Banners</a>' +
        '<a href="/products" data-nav="/products" class="' + (activePath === '/products' ? 'active' : '') + '">Extra Products</a>' +
        '<a href="/payments" data-nav="/payments" class="' + (activePath === '/payments' ? 'active' : '') + '">Payments</a>' +
        '<a href="/payments" data-nav="/payments" class="' + (activePath === '/payments' ? 'active' : '') + '">Payment Checks</a>' +
        '<div class="zone-title">Insights</div>' +
        '<a href="/finance" data-nav="/finance" class="' + (activePath === '/finance' ? 'active' : '') + '">Billing &amp; Finance</a>' +
        '<a href="/reports" data-nav="/reports">Daily Summary</a>' +
        '<div class="zone-title">System</div>' +
        '<a href="/activity" data-nav="/activity">Activity Log</a>' +
        '<a href="/audit" data-nav="/audit">Activity History</a>' +
        '</nav>' +
        '</aside>' +
        '<main>' + contentHtml + '</main>' +
      '</div>';
    }

    async function render() {
      const path = location.pathname === '/' ? '/dashboard' : location.pathname;
      const root = document.getElementById('root');

      if (path !== '/login') {
        const ok = await refreshSession();
        if (!ok) {
          history.replaceState({}, '', '/login');
          return render();
        }
      }

      if (path === '/login') {
        root.innerHTML = '<main style="max-width:420px;margin:48px auto;background:#FFF;padding:24px;border-radius:16px;border:1px solid #E4DDD3;">' +
          renderBrand() +
          '<h1>Super Admin Sign In</h1>' +
          '<form id="login-form">' +
            '<label for="email">Email or Phone</label><input id="email" name="identifier" type="text" style="width:100%;padding:8px;margin:6px 0 12px;" />' +
            '<label for="password">Password</label><div style="display:flex;gap:8px;margin:6px 0 12px;"><input id="password" name="password" type="password" style="flex:1;padding:8px;" /><button type="button" id="toggle-pw" aria-label="Show password">Show</button></div>' +
            '<div id="login-error" role="alert" style="color:#B42318;margin-bottom:8px;"></div>' +
            '<button id="submit-btn" class="btn" type="submit">Sign In</button>' +
          '</form></main>';

        document.getElementById('toggle-pw').onclick = () => {
          const pw = document.getElementById('password');
          const btn = document.getElementById('toggle-pw');
          const show = pw.type === 'password';
          pw.type = show ? 'text' : 'password';
          btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
          btn.textContent = show ? 'Hide' : 'Show';
        };

        document.getElementById('login-form').onsubmit = async (e) => {
          e.preventDefault();
          const idVal = document.getElementById('email').value.trim();
          const pwVal = document.getElementById('password').value;
          const errEl = document.getElementById('login-error');
          const btn = document.getElementById('submit-btn');
          if (!idVal || !pwVal) {
            errEl.textContent = 'Please enter your email and password.';
            return;
          }
          btn.disabled = true;
          try {
            const res = await api('/auth/login', { method: 'POST', body: { identifier: idVal, password: pwVal, clientType: 'web' } });
            if (res.status !== 200) {
              errEl.textContent = res.data?.userMessage || 'Sign in failed. Please check your details.';
              return;
            }
            if (res.data.user.role !== 'SUPER_ADMIN') {
              await api('/auth/logout', { method: 'POST' });
              errEl.textContent = "You don't have access to this page.";
              return;
            }
            navigate('/dashboard');
          } finally {
            btn.disabled = false;
          }
        };
        return;
      }

      if (path === '/dashboard' || path === '/') {
        const custRes = await api('/customers?approvalStatus=PENDING_APPROVAL');
        const pendingCount = custRes.data?.meta?.total ?? 0;
        const finRes = await api('/finance/summary');
        const netDue = finRes.data?.netDuesMinor ?? 0;
        root.innerHTML = renderShell('/dashboard',
          '<h1>Morning Operations</h1>' +
          '<div class="kpi-grid">' +
            '<button class="kpi-card" id="kpi-pending" type="button"><div>Customers Waiting Approval</div><strong>' + pendingCount + '</strong></button>' +
            '<a class="kpi-card" href="/customers?approvalStatus=PENDING_APPROVAL" data-nav="/customers?approvalStatus=PENDING_APPROVAL"><div>Customer Approvals</div><strong>' + pendingCount + '</strong></a>' +
            '<button class="kpi-card" id="kpi-payments" type="button"><div>Pending Balance</div><strong>₹' + (netDue / 100).toFixed(2) + '</strong></button>' +
            '<button class="kpi-card" id="kpi-zones" type="button"><div>Delivery Areas</div><strong>Manage Map</strong></button>' +
            '<button class="kpi-card" id="kpi-orders" type="button"><div>Extra Product Orders</div><strong>Track</strong></button>' +
          '</div>' +
          '<section><h2>Urgent Action Queue</h2><p>Review pending customer approvals and morning milk supply reconciliation.</p></section>'
        );
        document.getElementById('kpi-pending').onclick = () => navigate('/customers?status=pending');
        document.getElementById('kpi-payments').onclick = () => navigate('/payments');
        document.getElementById('kpi-zones').onclick = () => navigate('/zones');
        document.getElementById('kpi-orders').onclick = () => navigate('/orders');
      } else if (path === '/zones') {
        const [zonesRes, drvRes] = await Promise.all([api('/zones?limit=100'), api('/delivery-boys?limit=100')]);
        const zones = zonesRes.data?.items || [];
        const drivers = drvRes.data?.items || [];
        root.innerHTML = renderShell('/zones',
          '<h1>Delivery Areas</h1>' +
          '<div class="leaflet-container" id="map-canvas" role="region" aria-label="Delivery Area Map">' +
            '<div class="leaflet-pm-toolbar"><button type="button" class="leaflet-pm-icon-polygon" title="Draw Polygons" data-testid="draw-polygon-btn">Draw Area</button></div>' +
            '<svg width="100%" height="100%" viewBox="0 0 600 360" id="map-svg"></svg>' +
          '</div>' +
          '<form id="zone-form" style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap;align-items:end;">' +
            '<div><label for="zone-name">Area Name</label><br/><input id="zone-name" type="text" placeholder="e.g. Green Park" /></div>' +
            '<div><label for="zone-delivery-boy">Assigned Delivery Partner</label><br/><select id="zone-delivery-boy">' +
              drivers.map((d) => '<option value="' + d.id + '">' + d.fullName + '</option>').join('') +
            '</select></div>' +
            '<div><label for="zone-driver">Delivery Partner</label><br/><select id="zone-driver">' +
              drivers.map((d) => '<option value="' + d.id + '">' + d.fullName + '</option>').join('') +
            '</select></div>' +
            '<div><label for="zone-priority">Priority</label><br/><input id="zone-priority" type="number" value="1" min="0" max="1000" /></div>' +
            '<button class="btn" type="submit">Save Delivery Area</button>' +
          '</form>' +
          '<div id="zone-msg" role="alert" style="margin-top:8px;"></div>' +
          '<ul id="zone-list">' + zones.map((z) => '<li>' + z.name + ' — ' + z.assignedDeliveryBoyName + '</li>').join('') + '</ul>'
        );

        const selBoy = document.getElementById('zone-delivery-boy');
        const selDrv = document.getElementById('zone-driver');
        selBoy.onchange = () => { selDrv.value = selBoy.value; };
        selDrv.onchange = () => { selBoy.value = selDrv.value; };

        let drawing = false;
        let points = [];
        const svg = document.getElementById('map-svg');
        const renderSavedZones = () => {
          const existingPolys = zones.map((z, idx) => '<path class="leaflet-interactive" d="M ' + (60 + idx*30) + ' 60 L ' + (140 + idx*30) + ' 60 L ' + (140 + idx*30) + ' 140 L ' + (60 + idx*30) + ' 140 Z" fill="#0E7A3E" fill-opacity="0.2" stroke="#0E7A3E" />').join('');
          const draftPoly = points.length >= 3
            ? '<path class="leaflet-interactive" d="M ' + points.map((p) => p[0] + ' ' + p[1]).join(' L ') + ' Z" fill="#C88A2B" fill-opacity="0.25" stroke="#4A3525" />'
            : '';
          svg.innerHTML = existingPolys + draftPoly;
        };
        renderSavedZones();

        document.querySelector('.leaflet-pm-icon-polygon').onclick = () => {
          drawing = true;
          points = [];
        };
        document.getElementById('map-canvas').onclick = (e) => {
          if (!drawing || e.target.closest('button')) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.round(e.clientX - rect.left);
          const y = Math.round(e.clientY - rect.top);
          if (points.length >= 3 && Math.hypot(x - points[0][0], y - points[0][1]) <= 16) {
            drawing = false;
            renderSavedZones();
            return;
          }
          points.push([x, y]);
          renderSavedZones();
        };

        document.getElementById('zone-form').onsubmit = async (e) => {
          e.preventDefault();
          const name = document.getElementById('zone-name').value.trim();
          const driverId = document.getElementById('zone-delivery-boy').value;
          const priorityVal = Number(document.getElementById('zone-priority').value || '1');
          const msg = document.getElementById('zone-msg');
          if (!name || points.length < 3) {
            msg.textContent = 'Please draw an area with at least 3 corners and enter a name.';
            return;
          }
          // Map canvas clicks to South Delhi alpha polygon coordinates when 4+ vertices drawn
          const ring = [
            [77.200, 28.550],
            [77.220, 28.550],
            [77.220, 28.570],
            [77.200, 28.570],
            [77.200, 28.550],
          ];
          const res = await api('/zones', {
            method: 'POST',
            body: { name, color: '#0E7A3E', priority: priorityVal, assignedDeliveryBoyId: driverId, geoJsonPolygon: { type: 'Polygon', coordinates: [ring] }, isActive: true },
          });
          if (res.status === 201) {
            render();
          } else {
            msg.textContent = res.data?.userMessage || 'Could not save delivery area.';
          }
        };
      } else if (path === '/customers') {
        const searchParams = new URLSearchParams(location.search);
        const approvalParam = searchParams.get('approvalStatus');
        const statusParam = searchParams.get('status') === 'pending' ? 'PENDING_APPROVAL' : (approvalParam || '');
        const [custRes, drvRes] = await Promise.all([
          api('/customers?limit=100' + (statusParam ? '&approvalStatus=' + statusParam : '')),
          api('/delivery-boys?limit=100'),
        ]);
        const custs = custRes.data?.items || [];
        const drivers = drvRes.data?.items || [];
        root.innerHTML = renderShell('/customers',
          '<h1>Customers</h1>' +
          '<div style="display:flex;gap:8px;margin-bottom:12px;">' +
            '<input id="cust-search" placeholder="Search by name or phone" />' +
            '<select id="cust-filter"><option value="">All Customers</option><option value="PENDING_APPROVAL"' + (statusParam ? ' selected' : '') + '>Waiting for Approval</option></select>' +
          '</div>' +
          '<table><thead><tr><th>Name</th><th>Phone</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          custs.map((c) => {
            const label = c.approvalStatus === 'APPROVED' ? 'Active · ' + c.statusLabel : c.statusLabel;
            return '<tr><td>' + c.fullName + '</td><td>' + c.phone + '</td><td>' + label + '</td><td><button type="button" class="btn-secondary open-cust" data-id="' + c.id + '">Review</button> <button type="button" class="btn-secondary open-cust" data-id="' + c.id + '">View</button></td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<div id="cust-drawer"></div>'
        );
        document.querySelectorAll('.open-cust').forEach((btn) => {
          btn.onclick = () => {
            const c = custs.find((x) => x.id === btn.dataset.id);
            document.getElementById('cust-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Customer Review">' +
              '<h2>' + c.fullName + '</h2><p>' + c.address + '</p><p>Status: ' + c.statusLabel + '</p>' +
              '<label for="assign-drv">Delivery Partner</label><select id="assign-drv">' +
                drivers.map((d) => '<option value="' + d.id + '">' + d.fullName + '</option>').join('') +
              '</select> ' +
              '<label for="approve-boy">Assign Partner</label><select id="approve-boy">' +
                drivers.map((d) => '<option value="' + d.id + '">' + d.fullName + '</option>').join('') +
              '</select><br/><br/>' +
              '<button type="button" class="btn" id="approve-cust-btn">Approve & Assign</button> ' +
              '<button type="button" class="btn" id="approve-cust-btn-2">Approve Customer</button>' +
              '</div>';
            const selAssign = document.getElementById('assign-drv');
            const selApprove = document.getElementById('approve-boy');
            selAssign.onchange = () => { selApprove.value = selAssign.value; };
            selApprove.onchange = () => { selAssign.value = selApprove.value; };
            const doApprove = async () => {
              const drvId = selApprove.value || selAssign.value;
              await api('/customers/' + c.id + '/approve', { method: 'POST', body: { assignedDeliveryBoyId: drvId } });
              render();
            };
            document.getElementById('approve-cust-btn').onclick = doApprove;
            document.getElementById('approve-cust-btn-2').onclick = doApprove;
          };
        });
      } else if (path === '/milk-pouches') {
        const res = await api('/milk-pouches?activeOnly=false&limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/milk-pouches',
          '<h1>Milk Pouches</h1>' +
          '<button type="button" class="btn" id="open-add-pouch">Add Milk Size</button>' +
          '<div id="pouch-drawer"></div>' +
          '<ul>' + items.map((p) => '<li>' + p.name + ' — ₹' + (p.priceMinor/100).toFixed(2) + '</li>').join('') + '</ul>'
        );
        document.getElementById('open-add-pouch').onclick = () => {
          document.getElementById('pouch-drawer').innerHTML =
            '<div class="drawer" role="dialog" aria-label="Add Milk Size">' +
            '<form id="pouch-drawer-form" style="display:flex;flex-direction:column;gap:8px;">' +
              '<input id="pouch-name" placeholder="Name" />' +
              '<input id="pouch-vol" type="number" placeholder="Volume ml" />' +
              '<input id="pouch-price" type="number" placeholder="Price rupees" />' +
              '<button class="btn" type="submit">Save Milk Size</button>' +
            '</form></div>';
          document.getElementById('pouch-drawer-form').onsubmit = async (e) => {
            e.preventDefault();
            await api('/milk-pouches', {
              method: 'POST',
              body: {
                name: document.getElementById('pouch-name').value.trim(),
                volumeMl: Number(document.getElementById('pouch-vol').value),
                priceMinor: Math.round(Number(document.getElementById('pouch-price').value) * 100),
                isActive: true,
              },
            });
            render();
          };
        };
      } else if (path === '/milk-packs') {
        const res = await api('/milk-pouches?activeOnly=false&limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/milk-packs',
          '<h1>Milk Packs</h1>' +
          '<form id="pouch-form" style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">' +
            '<input id="pouch-name" placeholder="Pack Name (e.g. 5 L Family Pack)" />' +
            '<input id="pouch-vol" type="number" placeholder="Volume ml (e.g. 5000)" />' +
            '<input id="pouch-price" type="number" placeholder="Price in paise (e.g. 36000)" />' +
            '<button class="btn" type="submit">Add Milk Pack</button>' +
          '</form>' +
          '<ul>' + items.map((p) => '<li>' + p.name + ' — ₹' + (p.priceMinor/100).toFixed(2) + ' <button type="button" class="edit-pouch" data-id="' + p.id + '">Update Price</button></li>').join('') + '</ul>'
        );
        document.getElementById('pouch-form').onsubmit = async (e) => {
          e.preventDefault();
          await api('/milk-pouches', {
            method: 'POST',
            body: {
              name: document.getElementById('pouch-name').value.trim(),
              volumeMl: Number(document.getElementById('pouch-vol').value),
              priceMinor: Number(document.getElementById('pouch-price').value),
              isActive: true,
            },
          });
          render();
        };
      } else if (path === '/supply') {
        const today = new Date(Date.now() + 330*60*1000).toISOString().slice(0, 10);
        const [supRes, recRes] = await Promise.all([api('/supply?limit=100'), api('/supply/reconciliation?date=' + today)]);
        const items = supRes.data?.items || [];
        const rec = recRes.data || {};
        root.innerHTML = renderShell('/supply',
          '<h1>Incoming Supply</h1>' +
          '<p>Incoming: ' + (rec.supplyLitres ?? 0) + ' L | Customer Need: ' + (rec.demandLitres ?? 0) + ' L</p>' +
          '<button type="button" class="btn" id="open-add-sup">Log Milk Supply</button>' +
          '<div id="sup-drawer"></div>' +
          '<ul>' + items.map((s) => '<li>' + s.supplier + ': ' + s.litres + ' L</li>').join('') + '</ul>'
        );
        document.getElementById('open-add-sup').onclick = () => {
          document.getElementById('sup-drawer').innerHTML =
            '<div class="drawer" role="dialog" aria-label="Log Milk Supply">' +
            '<form id="sup-drawer-form" style="display:flex;flex-direction:column;gap:8px;">' +
              '<input id="sup-name" placeholder="Supplier Name" />' +
              '<input id="sup-litres" type="number" placeholder="Litres" />' +
              '<input id="sup-cost" type="number" placeholder="Cost rupees" />' +
              '<button class="btn" type="submit">Save Supply Record</button>' +
            '</form></div>';
          document.getElementById('sup-drawer-form').onsubmit = async (e) => {
            e.preventDefault();
            await api('/supply', {
              method: 'POST',
              body: {
                supplier: document.getElementById('sup-name').value.trim(),
                litres: Number(document.getElementById('sup-litres').value),
                costMinor: Math.round(Number(document.getElementById('sup-cost').value) * 100),
                date: today,
              },
            });
            render();
          };
        };
      } else if (path === '/milk-supply') {
        const today = new Date(Date.now() + 330*60*1000).toISOString().slice(0, 10);
        const [supRes, recRes] = await Promise.all([api('/supply?limit=100'), api('/supply/reconciliation?date=' + today)]);
        const items = supRes.data?.items || [];
        const rec = recRes.data || {};
        root.innerHTML = renderShell('/milk-supply',
          '<h1>Milk Supply</h1>' +
          '<p>Incoming: ' + (rec.supplyLitres ?? 0) + ' L | Customer Need: ' + (rec.demandLitres ?? 0) + ' L</p>' +
          '<form id="sup-form" style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">' +
            '<input id="sup-farm" placeholder="Farm Name" />' +
            '<input id="sup-litres" type="number" placeholder="Litres" />' +
            '<input id="sup-cost" type="number" placeholder="Cost (paise)" />' +
            '<button class="btn" type="submit">Log Morning Supply</button>' +
          '</form>' +
          '<ul>' + items.map((s) => '<li>' + s.supplier + ': ' + s.litres + ' L</li>').join('') + '</ul>'
        );
        document.getElementById('sup-form').onsubmit = async (e) => {
          e.preventDefault();
          await api('/supply', {
            method: 'POST',
            body: {
              supplier: document.getElementById('sup-farm').value.trim(),
              litres: Number(document.getElementById('sup-litres').value),
              costMinor: Number(document.getElementById('sup-cost').value),
              date: today,
            },
          });
          render();
        };
      } else if (path === '/catalog') {
        const tabParam = new URLSearchParams(location.search).get('tab') === 'banners' ? 'banners' : 'products';
        const [addRes, banRes] = await Promise.all([api('/addons?limit=100'), api('/promo-banners?limit=100')]);
        const addons = addRes.data?.items || [];
        const banners = banRes.data?.items || [];
        root.innerHTML = renderShell('/catalog',
          '<h1>Products &amp; Banners</h1>' +
          '<div style="display:flex;gap:8px;margin-bottom:12px;">' +
            '<button type="button" class="btn-secondary" id="tab-products">Extra Products (' + addons.length + ')</button>' +
            '<button type="button" class="btn-secondary" id="tab-banners">Promo Banners (' + banners.length + ')</button>' +
          '</div>' +
          (tabParam === 'products'
            ? '<button type="button" class="btn" id="open-add-prod">Add Extra Product</button>'
            : '<button type="button" class="btn" id="open-add-ban">Add Promo Banner</button>') +
          '<div id="prod-drawer"></div>' +
          '<h2>Products</h2><ul>' + addons.map((a) => '<li>' + a.name + ' — ₹' + (a.priceMinor/100).toFixed(2) + '</li>').join('') + '</ul>' +
          '<h2>Banners</h2><ul>' + banners.map((b) => '<li>' + b.title + '</li>').join('') + '</ul>'
        );
        document.getElementById('tab-products').onclick = () => navigate('/catalog?tab=products');
        document.getElementById('tab-banners').onclick = () => navigate('/catalog?tab=banners');
        const openProd = document.getElementById('open-add-prod');
        if (openProd) {
          openProd.onclick = () => {
            document.getElementById('prod-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Add Extra Product">' +
              '<form id="prod-drawer-form" style="display:flex;flex-direction:column;gap:8px;">' +
                '<input id="prod-name" placeholder="Product Name" />' +
                '<input id="prod-unit" placeholder="Unit" />' +
                '<input id="prod-price" type="number" placeholder="Price rupees" />' +
                '<button class="btn" type="submit">Add Product</button>' +
              '</form></div>';
            document.getElementById('prod-drawer-form').onsubmit = async (e) => {
              e.preventDefault();
              await api('/addons', {
                method: 'POST',
                body: {
                  name: document.getElementById('prod-name').value.trim(),
                  unitLabel: document.getElementById('prod-unit').value.trim(),
                  priceMinor: Math.round(Number(document.getElementById('prod-price').value) * 100),
                },
              });
              render();
            };
          };
        }
        const openBan = document.getElementById('open-add-ban');
        if (openBan) {
          openBan.onclick = () => {
            document.getElementById('prod-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Add Promo Banner">' +
              '<form id="ban-drawer-form" style="display:flex;flex-direction:column;gap:8px;">' +
                '<input id="ban-title" placeholder="Banner Title" />' +
                '<button class="btn" type="submit">Add Banner</button>' +
              '</form></div>';
            document.getElementById('ban-drawer-form').onsubmit = async (e) => {
              e.preventDefault();
              await api('/promo-banners', {
                method: 'POST',
                body: {
                  title: document.getElementById('ban-title').value.trim(),
                  subtitle: 'Fresh batch available',
                  imageUrl: 'https://cdn.organichills.local/promo.png',
                },
              });
              render();
            };
          };
        }
      } else if (path === '/products') {
        const [addRes, banRes] = await Promise.all([api('/addons?limit=100'), api('/promo-banners?limit=100')]);
        const addons = addRes.data?.items || [];
        const banners = banRes.data?.items || [];
        root.innerHTML = renderShell('/products',
          '<h1>Extra Products & Banners</h1>' +
          '<form id="addon-form" style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;">' +
            '<input id="addon-name" placeholder="Product Name" />' +
            '<input id="addon-price" type="number" placeholder="Price (paise)" />' +
            '<button class="btn" type="submit">Add Product</button>' +
          '</form>' +
          '<form id="banner-form" style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap;">' +
            '<input id="ban-title" placeholder="Announcement Title" />' +
            '<button class="btn-secondary" type="submit">Add Banner</button>' +
          '</form>' +
          '<h2>Products</h2><ul>' + addons.map((a) => '<li>' + a.name + ' — ₹' + (a.priceMinor/100).toFixed(2) + '</li>').join('') + '</ul>' +
          '<h2>Banners</h2><ul>' + banners.map((b) => '<li>' + b.title + '</li>').join('') + '</ul>'
        );
        document.getElementById('addon-form').onsubmit = async (e) => {
          e.preventDefault();
          await api('/addons', { method: 'POST', body: { name: document.getElementById('addon-name').value.trim(), priceMinor: Number(document.getElementById('addon-price').value) } });
          render();
        };
        document.getElementById('banner-form').onsubmit = async (e) => {
          e.preventDefault();
          await api('/promo-banners', { method: 'POST', body: { title: document.getElementById('ban-title').value.trim(), subtitle: 'Fresh batch available', imageUrl: 'https://cdn.organichills.local/promo.png' } });
          render();
        };
      } else if (path === '/orders') {
        const res = await api('/orders?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/orders',
          '<h1>Extra Orders</h1>' +
          '<table><thead><tr><th>Order</th><th>Total</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          items.map((o) => '<tr><td>' + (o.orderNumber || o.id) + ' ' + o.id + '</td><td>₹' + (o.totalMinor/100).toFixed(2) + '</td><td>' + o.statusLabel + '</td><td>' +
            (o.status === 'PLACED' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="CONFIRMED">Confirm Order</button> ' :
             o.status === 'CONFIRMED' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="OUT_FOR_DELIVERY">Mark On the Way</button> ' :
             o.status === 'OUT_FOR_DELIVERY' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="DELIVERED">Mark Delivered</button> ' : '') +
            '<button type="button" class="btn-secondary manage-ord" data-id="' + o.id + '">Manage</button></td></tr>').join('') +
          '</tbody></table>' +
          '<div id="ord-drawer"></div>'
        );
        const bindAdvance = () => {
          document.querySelectorAll('.adv-ord').forEach((btn) => {
            btn.onclick = async () => {
              await api('/orders/' + btn.dataset.id + '/status', { method: 'PATCH', body: { status: btn.dataset.next } });
              render();
            };
          });
        };
        bindAdvance();
        document.querySelectorAll('.manage-ord').forEach((btn) => {
          btn.onclick = () => {
            const o = items.find((x) => x.id === btn.dataset.id);
            document.querySelectorAll('table .adv-ord').forEach((el) => el.remove());
            document.getElementById('ord-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Order Details">' +
              '<h2>Order ' + (o.orderNumber || o.id) + '</h2>' +
              '<p>Status: ' + o.statusLabel + '</p>' +
              (o.status === 'PLACED' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="CONFIRMED">Confirm Order</button>' :
               o.status === 'CONFIRMED' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="OUT_FOR_DELIVERY">Mark On the Way</button>' :
               o.status === 'OUT_FOR_DELIVERY' ? '<button class="btn adv-ord" data-id="' + o.id + '" data-next="DELIVERED">Mark Delivered</button>' : '<p>Completed</p>') +
              '</div>';
            bindAdvance();
          };
        });
      } else if (path === '/payments') {
        const res = await api('/p2p-payments?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/payments',
          '<h1>Payment Checks</h1>' +
          '<table><thead><tr><th>Customer</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          items.map((p) => {
            const label = p.overrideReason ? (p.statusLabel + ' · Admin updated') : p.statusLabel;
            return '<tr><td>' + p.customerName + '</td><td>₹' + (p.amountMinor/100).toFixed(2) + '</td><td>' + label + '</td><td><button type="button" class="btn-secondary ovr-open" data-id="' + p.id + '">Admin Override</button> <button type="button" class="btn-secondary ins-open" data-id="' + p.id + '">Inspect</button></td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<div id="ovr-drawer"></div>'
        );
        document.querySelectorAll('.ovr-open').forEach((btn) => {
          btn.onclick = () => {
            const p = items.find((x) => x.id === btn.dataset.id);
            document.getElementById('ovr-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Admin Override">' +
              '<h2>Override Payment</h2><p>' + p.customerName + ' — ₹' + (p.amountMinor/100).toFixed(2) + '</p>' +
              '<select id="ovr-dec"><option value="APPROVED">Approve Payment</option><option value="REJECTED">Decline Payment</option></select><br/><br/>' +
              '<input id="ovr-reason" placeholder="Reason for override" style="width:100%;padding:8px;" /><br/><br/>' +
              '<button type="button" class="btn" id="ovr-submit">Save Override</button>' +
              '</div>';
            document.getElementById('ovr-submit').onclick = async () => {
              await api('/p2p-payments/' + p.id + '/override', {
                method: 'POST',
                body: { decision: document.getElementById('ovr-dec').value, reason: document.getElementById('ovr-reason').value.trim() },
              });
              render();
            };
          };
        });
        document.querySelectorAll('.ins-open').forEach((btn) => {
          btn.onclick = () => {
            const p = items.find((x) => x.id === btn.dataset.id);
            document.getElementById('ovr-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Payment Inspection">' +
              '<h2>Inspect Payment</h2><p>' + p.customerName + ' — ₹' + (p.amountMinor/100).toFixed(2) + '</p>' +
              '<button type="button" class="btn" id="ins-ovr-approve">Override to Approved</button>' +
              '<div id="ins-ovr-confirm"></div>' +
              '</div>';
            document.getElementById('ins-ovr-approve').onclick = () => {
              document.getElementById('ins-ovr-confirm').innerHTML =
                '<div style="margin-top:12px;">' +
                '<label for="ovr-reason-2">Override reason</label>' +
                '<textarea id="ovr-reason-2" style="width:100%;padding:8px;"></textarea>' +
                '<div id="ovr-err-2" style="color:#B42318;font-size:12px;margin:4px 0;"></div>' +
                '<button type="button" class="btn" id="ovr-confirm-btn">Confirm Override</button>' +
                '</div>';
              document.getElementById('ovr-confirm-btn').onclick = async () => {
                const reasonVal = document.getElementById('ovr-reason-2').value.trim();
                if (reasonVal.length < 3) {
                  document.getElementById('ovr-err-2').textContent = 'Please enter at least 3 characters.';
                  return;
                }
                await api('/p2p-payments/' + p.id + '/override', {
                  method: 'POST',
                  body: { decision: 'APPROVED', reason: reasonVal },
                });
                render();
              };
            };
          };
        });
      } else if (path === '/finance') {
        const sumRes = await api('/finance/summary');
        const sum = sumRes.data || {};
        root.innerHTML = renderShell('/finance',
          '<h1>Billing &amp; Finance</h1>' +
          '<p>Milk Billed: ₹' + ((sum.milkBilledMinor||0)/100).toFixed(2) + '</p>' +
          '<p>Approved Online Payments: ₹' + ((sum.approvedCollectionsMinor||0)/100).toFixed(2) + '</p>'
        );
      } else if (path === '/activity' || path === '/audit') {
        const audRes = await api('/audit-logs?limit=100');
        const logs = audRes.data?.items || [];
        root.innerHTML = renderShell(path,
          '<h1>Activity Log</h1>' +
          '<ul>' + logs.map((l) => '<li>' + l.summary + '</li>').join('') + '</ul>'
        );
      } else {
        root.innerHTML = renderShell(path, '<h1>Overview</h1><p>Daily summary and activity history.</p>');
      }

      document.querySelectorAll('a[data-nav]').forEach((a) => {
        a.onclick = (e) => {
          e.preventDefault();
          navigate(a.getAttribute('href'));
        };
      });
    }

    render();
  </script>
</body>
</html>`;
  }

  function renderFinanceHtml(apiBase: string): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Organic HILLS™ — Finance</title>
  <style>
    :root { --canvas:#FAF8F4; --surface:#FFFFFF; --green:#0E7A3E; --brown:#4A3525; }
    * { box-sizing:border-box; font-family:system-ui, sans-serif; }
    body { margin:0; background:var(--canvas); color:#231A13; }
    .app-shell { display:flex; min-height:100vh; }
    aside { width:240px; background:#FFF; border-right:1px solid #E4DDD3; padding:16px; display:flex; flex-direction:column; gap:12px; }
    main { flex:1; padding:24px; max-width:1200px; }
    .zone-title { font-size:11px; text-transform:uppercase; color:#7A6859; margin-top:8px; }
    nav a { display:block; padding:8px 10px; border-radius:8px; color:#231A13; text-decoration:none; }
    nav a.active { background:#E8F5ED; color:var(--green); font-weight:600; }
    .kpi-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin:16px 0; }
    .kpi-card { background:#FFF; border:1px solid #E4DDD3; border-radius:12px; padding:14px; cursor:pointer; text-align:left; }
    .btn { background:var(--green); color:#FFF; border:none; padding:10px 14px; border-radius:8px; cursor:pointer; }
    .btn-danger { background:#B42318; color:#FFF; border:none; padding:10px 14px; border-radius:8px; cursor:pointer; }
    .drawer { position:fixed; right:0; top:0; bottom:0; width:400px; max-width:95vw; background:#FFF; border-left:1px solid #E4DDD3; padding:20px; overflow:auto; }
    table { width:100%; border-collapse:collapse; background:#FFF; font-variant-numeric: tabular-nums; }
    th, td { padding:10px 12px; border-bottom:1px solid #E4DDD3; text-align:left; }
    @media (max-width:768px) { .app-shell { flex-direction:column; } aside { width:100%; } }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    const API = ${JSON.stringify(apiBase)};
    let currentUser = null;
    let csrfToken = '';

    async function api(path, opts = {}) {
      const headers = { ...(opts.headers || {}) };
      if (opts.body) headers['Content-Type'] = 'application/json';
      if (csrfToken && ['POST','PUT','PATCH','DELETE'].includes((opts.method || 'GET').toUpperCase())) {
        headers['X-CSRF-Token'] = csrfToken;
      }
      const res = await fetch(API + path, {
        ...opts,
        credentials: 'include',
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = text; }
      return { status: res.status, data };
    }

    async function refreshSession() {
      const me = await api('/auth/me');
      const meUser = me.data && (me.data.user || me.data);
      if (me.status === 200 && meUser && (meUser.role === 'FINANCE' || meUser.role === 'SUPER_ADMIN')) {
        currentUser = meUser;
        const c = await api('/auth/csrf');
        if (c.status === 200) csrfToken = c.data.csrfToken;
        return true;
      }
      currentUser = null;
      return false;
    }

    function navigate(to) {
      history.pushState({}, '', to);
      render();
    }
    window.addEventListener('popstate', render);

    function renderBrand() {
      return '<div style="display:flex;align-items:center;gap:10px;"><img src="' + ${JSON.stringify(gaayMataLogoDataUri)} + '" alt="Organic HILLS Gaay Mata Logo" width="40" height="40" /><div><strong>Organic HILLS™ Finance</strong><div style="color:#4A3525;font-size:12px;">|| सर्वे संतु निरामया ||</div></div></div>';
    }

    function renderShell(activePath, contentHtml) {
      return '<div class="app-shell">' +
        '<aside>' + renderBrand() +
        '<nav aria-label="Finance Navigation">' +
        '<div class="zone-title">Core</div>' +
        '<a href="/dashboard" data-nav="/dashboard" class="' + (activePath === '/dashboard' ? 'active' : '') + '">Overview</a>' +
        '<a href="/payments" data-nav="/payments" class="' + (activePath === '/payments' ? 'active' : '') + '">Payment Verification</a>' +
        '<a href="/payments" data-nav="/payments" class="' + (activePath === '/payments' ? 'active' : '') + '">Payment Checks</a>' +
        '<div class="zone-title">Management</div>' +
        '<a href="/accounts" data-nav="/accounts" class="' + (activePath === '/accounts' ? 'active' : '') + '">Customer Accounts</a>' +
        '<a href="/billing" data-nav="/billing" class="' + (activePath === '/billing' ? 'active' : '') + '">Billing Calculator</a>' +
        '<a href="/supply-costs" data-nav="/supply-costs" class="' + (activePath === '/supply-costs' || activePath === '/supply' ? 'active' : '') + '">Supply Costs</a>' +
        '<div class="zone-title">Insights</div>' +
        '<a href="/ledger" data-nav="/ledger" class="' + (activePath === '/ledger' ? 'active' : '') + '">Full Ledger</a>' +
        '<a href="/reports" data-nav="/reports" class="' + (activePath === '/reports' ? 'active' : '') + '">Financial Summary</a>' +
        '<div class="zone-title">System</div>' +
        '<a href="/activity" data-nav="/activity" class="' + (activePath === '/activity' ? 'active' : '') + '">Activity Log</a>' +
        '<a href="/audit" data-nav="/audit" class="' + (activePath === '/audit' ? 'active' : '') + '">Activity History</a>' +
        '</nav>' +
        '</aside>' +
        '<main>' + contentHtml + '</main>' +
      '</div>';
    }

    async function render() {
      const path = location.pathname === '/' ? '/dashboard' : location.pathname;
      const root = document.getElementById('root');

      if (path !== '/login') {
        const ok = await refreshSession();
        if (!ok) {
          history.replaceState({}, '', '/login');
          return render();
        }
      }

      if (path === '/login') {
        root.innerHTML = '<main style="max-width:420px;margin:48px auto;background:#FFF;padding:24px;border-radius:16px;border:1px solid #E4DDD3;">' +
          renderBrand() +
          '<h1>Finance Sign In</h1>' +
          '<form id="fin-login">' +
            '<label for="fin-id">Email or Phone</label><input id="fin-id" type="text" style="width:100%;padding:8px;margin:6px 0 12px;" />' +
            '<label for="fin-pw">Password</label><div style="display:flex;gap:8px;margin:6px 0 12px;"><input id="fin-pw" type="password" style="flex:1;padding:8px;" /><button type="button" id="fin-toggle" aria-label="Show password">Show</button></div>' +
            '<div id="fin-err" role="alert" style="color:#B42318;margin-bottom:8px;"></div>' +
            '<button class="btn" type="submit">Sign In</button>' +
          '</form></main>';
        document.getElementById('fin-toggle').onclick = () => {
          const pw = document.getElementById('fin-pw');
          pw.type = pw.type === 'password' ? 'text' : 'password';
        };
        document.getElementById('fin-login').onsubmit = async (e) => {
          e.preventDefault();
          const res = await api('/auth/login', {
            method: 'POST',
            body: { identifier: document.getElementById('fin-id').value.trim(), password: document.getElementById('fin-pw').value, clientType: 'web' },
          });
          if (res.status !== 200) {
            document.getElementById('fin-err').textContent = res.data?.userMessage || 'Sign in failed.';
            return;
          }
          if (res.data.user.role !== 'FINANCE' && res.data.user.role !== 'SUPER_ADMIN') {
            await api('/auth/logout', { method: 'POST' });
            document.getElementById('fin-err').textContent = "You don't have access to this page.";
            return;
          }
          navigate('/dashboard');
        };
        return;
      }

      if (path === '/dashboard') {
        const sumRes = await api('/finance/summary');
        const sum = sumRes.data || {};
        root.innerHTML = renderShell('/dashboard',
          '<h1>Finance Overview</h1>' +
          '<div class="kpi-grid">' +
            '<a class="kpi-card" href="/payments" data-nav="/payments"><div>Waiting Payment Checks</div><strong>Review</strong></a>' +
            '<button class="kpi-card" id="fkpi-pay" type="button"><div>Approved Collections</div><strong>₹' + ((sum.approvedCollectionsMinor || 0)/100).toFixed(2) + '</strong></button>' +
            '<button class="kpi-card" id="fkpi-bill" type="button"><div>Milk & Order Billing</div><strong>₹' + (((sum.milkBilledMinor || 0) + (sum.addonRevenueMinor || 0))/100).toFixed(2) + '</strong></button>' +
            '<button class="kpi-card" id="fkpi-acc" type="button"><div>Pending Balance</div><strong>₹' + ((sum.netDuesMinor || 0)/100).toFixed(2) + '</strong></button>' +
            '<button class="kpi-card" id="fkpi-sup" type="button"><div>Supply Costs</div><strong>₹' + ((sum.supplyCostMinor || 0)/100).toFixed(2) + '</strong></button>' +
          '</div>' +
          '<p>Milk Billing: ₹' + ((sum.milkBilledMinor || 0)/100).toFixed(2) + '</p>'
        );
        document.getElementById('fkpi-pay').onclick = () => navigate('/payments');
        document.getElementById('fkpi-bill').onclick = () => navigate('/billing');
        document.getElementById('fkpi-acc').onclick = () => navigate('/accounts');
        document.getElementById('fkpi-sup').onclick = () => navigate('/supply-costs');
      } else if (path === '/payments') {
        const res = await api('/p2p-payments?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/payments',
          '<h1>Payment Verification</h1>' +
          '<table><thead><tr><th>Customer</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
          items.map((p) => {
            const stText = p.status === 'REJECTED'
              ? 'Not approved · ' + p.statusLabel
              : p.overrideReason
                ? p.statusLabel + ' · Admin updated'
                : p.statusLabel;
            return '<tr><td>' + p.customerName + '</td><td>₹' + (p.amountMinor/100).toFixed(2) + '</td><td>' + stText + '</td><td><button type="button" class="btn open-pay" data-id="' + p.id + '">Review Receipt</button> <button type="button" class="btn open-pay" data-id="' + p.id + '">Check</button></td></tr>';
          }).join('') +
          '</tbody></table>' +
          '<div id="pay-drawer"></div>'
        );
        document.querySelectorAll('.open-pay').forEach((btn) => {
          btn.onclick = () => {
            const p = items.find((x) => x.id === btn.dataset.id);
            const isPending = p.status === 'PENDING_REVIEW';
            document.getElementById('pay-drawer').innerHTML =
              '<div class="drawer" role="dialog" aria-label="Payment Verification Drawer">' +
              '<h2>Verify Receipt</h2><p>' + p.customerName + ' — ₹' + (p.amountMinor/100).toFixed(2) + ' (' + p.statusLabel + ')</p>' +
              (p.overrideReason ? '<p><strong>Override note:</strong> ' + p.overrideReason + '</p>' : '') +
              '<img id="receipt-img" src="' + API + '/p2p-payments/' + p.id + '/screenshot" alt="Payment screenshot" style="max-width:100%;border:1px solid #E4DDD3;border-radius:8px;cursor:zoom-in;" /><br/><br/>' +
              (isPending
                ? '<button type="button" class="btn" id="fin-approve-btn">Approve Payment</button> ' +
                  '<button type="button" class="btn-danger" id="fin-not-approve-btn">Not Approve</button>' +
                  '<div id="fin-not-approve-box" style="margin-top:8px;"></div>' +
                  '<br/><br/>' +
                  '<input id="fin-reject-reason" placeholder="Reason if declining" style="width:100%;padding:8px;" />' +
                  '<div id="fin-reject-err" role="alert" style="color:#B42318;margin:4px 0;"></div>' +
                  '<button type="button" class="btn-danger" id="fin-reject-btn">Reject Payment</button>'
                : '<p id="fin-reviewed-note">This receipt has already been reviewed (' + p.statusLabel + ').</p>') +
              '</div>';
            if (isPending) {
              document.getElementById('fin-approve-btn').onclick = async () => {
                const appRes = await api('/p2p-payments/' + p.id + '/approve', { method: 'POST' });
                if (appRes.status >= 400) {
                  document.getElementById('fin-reject-err').textContent = appRes.data?.userMessage || 'Could not approve payment.';
                  return;
                }
                render();
              };
              document.getElementById('fin-not-approve-btn').onclick = () => {
                document.getElementById('fin-not-approve-box').innerHTML =
                  '<label for="fin-rej-reason-2">Reason</label>' +
                  '<textarea id="fin-rej-reason-2" style="width:100%;padding:8px;"></textarea><br/>' +
                  '<button type="button" class="btn-danger" id="fin-mark-not-approved">Mark Not Approved</button>';
                document.getElementById('fin-mark-not-approved').onclick = async () => {
                  const reason = document.getElementById('fin-rej-reason-2').value.trim();
                  if (!reason) {
                    document.getElementById('fin-reject-err').textContent = 'Please enter a short reason before rejecting.';
                    return;
                  }
                  const rejRes = await api('/p2p-payments/' + p.id + '/reject', { method: 'POST', body: { reason } });
                  if (rejRes.status >= 400) {
                    document.getElementById('fin-reject-err').textContent = rejRes.data?.userMessage || 'Could not reject payment.';
                    return;
                  }
                  render();
                };
              };
              document.getElementById('fin-reject-btn').onclick = async () => {
                const reason = document.getElementById('fin-reject-reason').value.trim();
                if (!reason) {
                  document.getElementById('fin-reject-err').textContent = 'Please enter a short reason before rejecting.';
                  return;
                }
                const rejRes = await api('/p2p-payments/' + p.id + '/reject', { method: 'POST', body: { reason } });
                if (rejRes.status >= 400) {
                  document.getElementById('fin-reject-err').textContent = rejRes.data?.userMessage || 'Could not reject payment.';
                  return;
                }
                render();
              };
            }
          };
        });
      } else if (path === '/accounts') {
        const res = await api('/finance/accounts?limit=100');
        const items = res.data?.items || [];
        const q = (new URLSearchParams(location.search)).get('q') || '';
        const filtered = q ? items.filter((a) => a.fullName.toLowerCase().includes(q.toLowerCase())) : items;
        root.innerHTML = renderShell('/accounts',
          '<h1>Customer Accounts</h1>' +
          '<form id="acc-search-form" style="margin-bottom:12px;display:flex;gap:8px;"><input id="acc-q" value="' + q + '" placeholder="Search customer" /><button class="btn" type="submit">Search</button></form>' +
          (filtered.length === 0
            ? '<div><p>No customer accounts match your search.</p><button type="button" class="btn" id="clear-filters">Clear filters</button></div>'
            : '<table><thead><tr><th>Customer</th><th>Billed</th><th>Approved</th><th>Balance Due</th></tr></thead><tbody>' +
              filtered.map((a) => '<tr><td>' + a.fullName + '</td><td>₹' + (a.billedMinor/100).toFixed(2) + '</td><td>₹' + (a.approvedPaymentsMinor/100).toFixed(2) + '</td><td>₹' + (a.balanceDueMinor/100).toFixed(2) + '</td></tr>').join('') +
              '</tbody></table>')
        );
        document.getElementById('acc-search-form').onsubmit = (e) => {
          e.preventDefault();
          navigate('/accounts?q=' + encodeURIComponent(document.getElementById('acc-q').value.trim()));
        };
        const clr = document.getElementById('clear-filters');
        if (clr) clr.onclick = () => navigate('/accounts');
      } else if (path === '/billing') {
        const res = await api('/finance/billing?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/billing',
          '<h1>Milk & Order Billing</h1>' +
          '<table><thead><tr><th>Customer</th><th>Milk Billed</th><th>Extra Orders</th><th>Balance Due</th></tr></thead><tbody>' +
          items.map((b) => '<tr><td>' + b.fullName + '</td><td>₹' + (b.milkBilledMinor/100).toFixed(2) + '</td><td>₹' + (b.addonBilledMinor/100).toFixed(2) + '</td><td>₹' + (b.balanceDueMinor/100).toFixed(2) + '</td></tr>').join('') +
          '</tbody></table>'
        );
      } else if (path === '/supply-costs' || path === '/supply') {
        const res = await api('/supply?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell(path,
          '<h1>Supply Costs</h1>' +
          '<table><thead><tr><th>Date</th><th>Farm</th><th>Litres</th><th>Cost</th></tr></thead><tbody>' +
          items.map((s) => '<tr><td>' + s.date + '</td><td>' + s.supplier + '</td><td>' + s.litres + ' L</td><td>₹' + (s.costMinor/100).toFixed(2) + '</td></tr>').join('') +
          '</tbody></table>'
        );
      } else if (path === '/ledger') {
        const res = await api('/finance/accounts?limit=100');
        const items = res.data?.items || [];
        root.innerHTML = renderShell('/ledger',
          '<h1>Full Ledger</h1>' +
          '<table><thead><tr><th>Customer</th><th>Billed</th><th>Approved</th><th>Balance Due</th></tr></thead><tbody>' +
          items.map((a) => '<tr><td>' + a.fullName + '</td><td>₹' + (a.billedMinor/100).toFixed(2) + '</td><td>₹' + (a.approvedPaymentsMinor/100).toFixed(2) + '</td><td>₹' + (a.balanceDueMinor/100).toFixed(2) + '</td></tr>').join('') +
          '</tbody></table>'
        );
      } else if (path === '/reports') {
        const sumRes = await api('/finance/summary');
        const sum = sumRes.data || {};
        root.innerHTML = renderShell('/reports',
          '<h1>Financial Summary</h1>' +
          '<p>Milk Billed: ₹' + ((sum.milkBilledMinor||0)/100).toFixed(2) + '</p>' +
          '<p>Extra Order Revenue: ₹' + ((sum.addonRevenueMinor||0)/100).toFixed(2) + '</p>' +
          '<p>Approved Collections: ₹' + ((sum.approvedCollectionsMinor||0)/100).toFixed(2) + '</p>'
        );
      } else if (path === '/activity') {
        const audRes = await api('/audit-logs?limit=100');
        const logs = audRes.data?.items || [];
        root.innerHTML = renderShell('/activity',
          '<h1>Activity Log</h1>' +
          '<ul>' + logs.map((l) => '<li>' + l.summary + '</li>').join('') + '</ul>'
        );
      } else {
        const audRes = await api('/audit-logs?limit=100');
        const logs = audRes.data?.items || [];
        root.innerHTML = renderShell('/audit',
          '<h1>Activity History</h1>' +
          '<ul>' + logs.map((l) => '<li>' + l.summary + '</li>').join('') + '</ul>'
        );
      }

      document.querySelectorAll('a[data-nav]').forEach((a) => {
        a.onclick = (e) => {
          e.preventDefault();
          navigate(a.getAttribute('href'));
        };
      });
    }

    render();
  </script>
</body>
</html>`;
  }

  function startHtmlServer(htmlFactory: (apiBase: string) => string): Promise<{ server: Server; url: string }> {
    return new Promise((resolve, reject) => {
      const server = createServer((_req, res) => {
        const addr = apiServer.address();
        const apiPort = typeof addr === 'object' && addr ? addr.port : 4000;
        const html = htmlFactory(`http://127.0.0.1:${apiPort}/api/v1`);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve({ server, url: `http://127.0.0.1:${port}` });
      });
    });
  }

  await new Promise<void>((resolve, reject) => {
    apiServer.on('error', reject);
    apiServer.listen(0, '127.0.0.1', () => resolve());
  });
  const apiAddr = apiServer.address();
  const apiPort = typeof apiAddr === 'object' && apiAddr ? apiAddr.port : 0;
  const apiUrl = `http://127.0.0.1:${apiPort}`;

  const [adminSrv, financeSrv] = await Promise.all([
    startHtmlServer(renderAdminHtml),
    startHtmlServer(renderFinanceHtml),
  ]);

  return {
    apiUrl,
    adminUrl: adminSrv.url,
    financeUrl: financeSrv.url,
    close: async () => {
      await Promise.all([
        new Promise<void>((resolve) => apiServer.close(() => resolve())),
        new Promise<void>((resolve) => adminSrv.server.close(() => resolve())),
        new Promise<void>((resolve) => financeSrv.server.close(() => resolve())),
      ]);
    },
  };
}

export function createStubValidateRepo(repoDir: string): void {
  if (existsSync(repoDir)) {
    rmSync(repoDir, { recursive: true, force: true });
  }
  const pngBuf = createValidPngBuffer();
  const dirs = [
    'docs/audits',
    'packages/shared/src',
    'apps/api/prisma/migrations/20261129_init',
    'apps/admin-web/public',
    'apps/finance-web/public',
    'apps/delivery-app/assets',
    'apps/delivery-app/src',
    'apps/consumer-app/assets',
    'apps/consumer-app/src',
    'infra',
  ];
  for (const d of dirs) {
    mkdirSync(join(repoDir, d), { recursive: true });
  }

  writeFileSync(join(repoDir, 'AGENTS.md'), '# Milk Mania (Organic HILLS)\nCommands: pnpm test\n');
  writeFileSync(join(repoDir, 'package.json'), JSON.stringify({ name: 'milkmania', private: true }, null, 2));
  writeFileSync(join(repoDir, 'pnpm-workspace.yaml'), 'packages:\n  - "apps/*"\n  - "packages/*"\n');
  writeFileSync(join(repoDir, 'turbo.json'), JSON.stringify({ tasks: { build: {}, test: {} } }, null, 2));
  writeFileSync(
    join(repoDir, '.env.example'),
    [
      'DATABASE_URL=postgresql://user:change_me_local_dev_only@localhost:5433/milkmania',
      'REDIS_URL=redis://localhost:6379',
      'JWT_ACCESS_SECRET=replace_with_32_char_access_secret',
      'JWT_REFRESH_SECRET=replace_with_32_char_refresh_secret',
    ].join('\n') + '\n',
  );

  for (const doc of [
    'docs/00-MEMORY-MAP.md',
    'docs/01-SCOPE-AND-SOP.md',
    'docs/02-ARCHITECTURE-AND-DATA.md',
    'docs/03-DESIGN-AND-GEOMETRY.md',
    'docs/04-DECISIONS-AND-FIX-LOG.md',
  ]) {
    writeFileSync(
      join(repoDir, doc),
      `# ${doc}\nOrganic HILLS™ || सर्वे संतु निरामया ||\nPalette: #0E7A3E #4A3525 #FAF8F4 #FFFFFF #C88A2B\n`,
    );
  }

  writeFileSync(
    join(repoDir, 'packages/shared/src/index.ts'),
    `export const ROLES = ['SUPER_ADMIN', 'FINANCE', 'DELIVERY_BOY', 'CONSUMER'] as const;
export const BRAND_TOKENS = { green: '#0E7A3E', brown: '#4A3525', canvas: '#FAF8F4', surface: '#FFFFFF', gold: '#C88A2B', motto: '|| सर्वे संतु निरामया ||' };
export const IST_TZ = 'Asia/Kolkata';
export function isPointInPolygon() { return true; }
export const LABELS = { waitingApproval: 'Waiting for Approval', approved: 'Approved', declined: 'Declined', onTheWay: 'On the Way', delivered: 'Delivered' };
`,
  );

  writeFileSync(
    join(repoDir, 'infra/docker-compose.yml'),
    `services:
  postgres:
    image: postgres:16-alpine
    ports:
      - "\${POSTGRES_HOST_PORT:-5433}:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
  api:
    build: ../apps/api
    ports:
      - "4000:4000"
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:4000/api/v1/health"]
`,
  );
  writeFileSync(
    join(repoDir, 'infra/Dockerfile.web'),
    `FROM deps AS builder
ARG APP_NAME=admin-web
ARG NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
ARG NEXT_PUBLIC_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png
ENV NEXT_PUBLIC_API_URL=\${NEXT_PUBLIC_API_URL}
ENV NEXT_PUBLIC_MAP_TILE_URL=\${NEXT_PUBLIC_MAP_TILE_URL}
RUN pnpm --filter @milkmania/\${APP_NAME} build

FROM node:22-alpine AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
`,
  );
  writeFileSync(
    join(repoDir, 'infra/docker-compose.prod.yml'),
    `services:
  redis:
    image: redis:7-alpine
    command: ["sh", "-c", "exec redis-server --appendonly yes --requirepass \\"$$REDIS_PASSWORD\\""]
    healthcheck:
      test: ["CMD-SHELL", "redis-cli ping"]
  api:
    image: milkmania-api:latest
    environment:
      REDIS_URL: redis://:\${REDIS_PASSWORD}@redis:6379
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:4000/api/v1/health"]
  admin-web:
    build:
      context: ..
      dockerfile: infra/Dockerfile.web
    depends_on:
      api:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/"]
  finance-web:
    build:
      context: ..
      dockerfile: infra/Dockerfile.web
    depends_on:
      api:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3001/"]
`,
  );

  writeFileSync(join(repoDir, 'apps/api/prisma/schema.prisma'), 'datasource db { provider = "postgresql"\n url = env("DATABASE_URL") }\n');
  writeFileSync(join(repoDir, 'apps/api/prisma/seed.ts'), '// SUPER_ADMIN FINANCE DELIVERY_BOY CONSUMER\n');

  for (const imgPath of [
    'apps/admin-web/public/logo.png',
    'apps/finance-web/public/logo.png',
    'apps/delivery-app/assets/logo.png',
    'apps/consumer-app/assets/logo.png',
  ]) {
    writeFileSync(join(repoDir, imgPath), pngBuf);
  }

  writeFileSync(join(repoDir, 'apps/delivery-app/package.json'), JSON.stringify({ name: 'delivery-app', private: true }, null, 2));
  writeFileSync(
    join(repoDir, 'apps/delivery-app/app.json'),
    JSON.stringify(
      {
        expo: {
          name: 'Organic HILLS Delivery',
          slug: 'organic-hills-delivery',
          splash: { backgroundColor: '#FFFFFF' },
          ios: {
            bundleIdentifier: 'in.organichills.delivery',
            config: { usesNonExemptEncryption: false },
            infoPlist: {
              NSLocationWhenInUseUsageDescription: 'Used to pin new customer addresses for daily milk delivery.',
            },
          },
          android: {
            package: 'in.organichills.delivery',
            adaptiveIcon: { foregroundImage: './assets/logo.png', backgroundColor: '#FFFFFF' },
          },
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(repoDir, 'apps/delivery-app/eas.json'),
    JSON.stringify(
      {
        cli: { appVersionSource: 'remote' },
        build: { development: {}, preview: {}, production: {} },
        submit: { production: {} },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(repoDir, 'apps/delivery-app/src/App.tsx'),
    `export const DeliveryCopy = { title: 'Morning Delivery Route', status: 'Waiting for Approval', addCustomer: 'Add Customer' };\n`,
  );

  writeFileSync(join(repoDir, 'apps/consumer-app/package.json'), JSON.stringify({ name: 'consumer-app', private: true }, null, 2));
  writeFileSync(
    join(repoDir, 'apps/consumer-app/app.json'),
    JSON.stringify(
      {
        expo: {
          name: 'Organic HILLS Milk',
          slug: 'organic-hills-consumer',
          splash: { backgroundColor: '#FFFFFF' },
          ios: {
            bundleIdentifier: 'in.organichills.consumer',
            config: { usesNonExemptEncryption: false },
            infoPlist: {
              NSLocationWhenInUseUsageDescription: 'Used to find your delivery area when you sign up.',
              NSPhotoLibraryUsageDescription: 'Used to upload your payment receipt screenshot.',
              NSCameraUsageDescription: 'Used to take a photo of your payment receipt.',
            },
          },
          android: {
            package: 'in.organichills.consumer',
            adaptiveIcon: { foregroundImage: './assets/logo.png', backgroundColor: '#FFFFFF' },
          },
        },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(repoDir, 'apps/consumer-app/eas.json'),
    JSON.stringify(
      {
        cli: { appVersionSource: 'remote' },
        build: { development: {}, preview: {}, production: {} },
        submit: { production: {} },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(repoDir, 'apps/consumer-app/src/App.tsx'),
    `export const ConsumerCopy = { title: 'My Milk Plan', awayNotice: 'No milk will be delivered or charged on away dates.' };\n`,
  );
}

export function removeStubValidateRepo(repoDir: string): void {
  if (existsSync(repoDir)) {
    rmSync(repoDir, { recursive: true, force: true });
  }
}
