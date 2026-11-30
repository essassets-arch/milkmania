import * as fs from 'node:fs';
import * as path from 'node:path';
import * as argon2 from 'argon2';
import { PrismaClient, UserRole } from '@prisma/client';

const rootEnvPath = path.resolve(__dirname, '../../../.env');
if (!process.env.DATABASE_URL && fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

const prisma = new PrismaClient();

const SEED_IDS = {
  adminUser: 'usr_super_admin_01',
  financeUser: 'usr_finance_01',
  deliveryUser: 'usr_delivery_01',
  deliveryUser2: 'usr_delivery_02',
  consumerUser: 'usr_consumer_01',
  deliveryProfile: 'db_boy_01',
  deliveryProfile2: 'db_boy_02',
  zoneGreenValley: 'zone_green_valley_01',
  zoneNorthHills: 'zone_north_01',
  zoneSouthValley: 'zone_south_01',
  consumerProfile: 'cust_profile_01',
  pouch1L: 'pouch_1l',
  pouch2L: 'pouch_2l',
  pouch5L: 'pouch_5l',
  addonGhee: 'addon_ghee_01',
  promoGhee: 'promo_ghee_01',
} as const;

async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

async function upsertSeedUser(params: {
  id: string;
  role: UserRole;
  fullName: string;
  email: string;
  phone: string;
  password: string;
}) {
  const passwordHash = await hashPassword(params.password);
  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { id: params.id },
        { phone: params.phone, deletedAt: null },
        { email: params.email, deletedAt: null },
      ],
    },
  });

  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        role: params.role,
        fullName: params.fullName,
        email: params.email,
        phone: params.phone,
        passwordHash,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        deletedAt: null,
      },
    });
  }

  return prisma.user.create({
    data: {
      id: params.id,
      role: params.role,
      fullName: params.fullName,
      email: params.email,
      phone: params.phone,
      passwordHash,
      isActive: true,
    },
  });
}

async function main() {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.ALLOW_PROD_SEED !== 'true'
  ) {
    throw new Error('Refusing to run dev/test seed in NODE_ENV=production without ALLOW_PROD_SEED=true.');
  }

  const adminUser = await upsertSeedUser({
    id: SEED_IDS.adminUser,
    role: UserRole.SUPER_ADMIN,
    fullName: 'Organic HILLS Admin',
    email: process.env.SEED_ADMIN_EMAIL || 'admin@organichills.in',
    phone: '+919000000001',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
  });

  await upsertSeedUser({
    id: SEED_IDS.financeUser,
    role: UserRole.FINANCE,
    fullName: 'Organic HILLS Finance',
    email: process.env.SEED_FINANCE_EMAIL || 'finance@organichills.in',
    phone: '+919000000002',
    password: process.env.SEED_FINANCE_PASSWORD || 'Finance@12345',
  });

  const deliveryUser = await upsertSeedUser({
    id: SEED_IDS.deliveryUser,
    role: UserRole.DELIVERY_BOY,
    fullName: 'Ramesh Patil',
    email: process.env.SEED_DELIVERY_EMAIL || 'ramesh@organichills.in',
    phone: '+919000000003',
    password: process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
  });

  const rameshProfile = await prisma.deliveryBoyProfile.upsert({
    where: { userId: deliveryUser.id },
    update: {
      employeeCode: 'DB-001',
      vehicleType: 'Two-Wheeler',
      vehicleNumber: 'MH-12-MM-1001',
      isActive: true,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.deliveryProfile,
      userId: deliveryUser.id,
      employeeCode: 'DB-001',
      vehicleType: 'Two-Wheeler',
      vehicleNumber: 'MH-12-MM-1001',
      notes: 'Primary Green Valley delivery partner',
      isActive: true,
    },
  });

  const greenValleyPolygon = {
    type: 'Polygon',
    coordinates: [
      [
        [73.84, 18.51],
        [73.87, 18.51],
        [73.87, 18.54],
        [73.84, 18.54],
        [73.84, 18.51],
      ],
    ],
  };

  const greenValleyZone = await prisma.deliveryZone.upsert({
    where: { id: SEED_IDS.zoneGreenValley },
    update: {
      name: 'Green Valley Zone',
      color: '#0E7A3E',
      geoJsonPolygon: greenValleyPolygon,
      minLat: 18.51,
      maxLat: 18.54,
      minLng: 73.84,
      maxLng: 73.87,
      assignedDeliveryBoyId: rameshProfile.id,
      isActive: true,
      priority: 1,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.zoneGreenValley,
      name: 'Green Valley Zone',
      color: '#0E7A3E',
      geoJsonPolygon: greenValleyPolygon,
      minLat: 18.51,
      maxLat: 18.54,
      minLng: 73.84,
      maxLng: 73.87,
      assignedDeliveryBoyId: rameshProfile.id,
      isActive: true,
      priority: 1,
    },
  });

  const deliveryUser2 = await upsertSeedUser({
    id: SEED_IDS.deliveryUser2,
    role: UserRole.DELIVERY_BOY,
    fullName: 'Vikram Deshmukh',
    email: 'vikram@organichills.in',
    phone: '+919000000010',
    password: process.env.SEED_DELIVERY_PASSWORD || 'Delivery@12345',
  });

  const vikramProfile = await prisma.deliveryBoyProfile.upsert({
    where: { userId: deliveryUser2.id },
    update: {
      employeeCode: 'DB-002',
      vehicleType: 'Two-Wheeler',
      vehicleNumber: 'MH-12-MM-1002',
      isActive: true,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.deliveryProfile2,
      userId: deliveryUser2.id,
      employeeCode: 'DB-002',
      vehicleType: 'Two-Wheeler',
      vehicleNumber: 'MH-12-MM-1002',
      notes: 'Primary South Valley delivery partner',
      isActive: true,
    },
  });

  const northHillsPolygon = {
    type: 'Polygon',
    coordinates: [
      [
        [72.55, 23.03],
        [72.59, 23.03],
        [72.59, 23.06],
        [72.55, 23.06],
        [72.55, 23.03],
      ],
    ],
  };

  await prisma.deliveryZone.upsert({
    where: { id: SEED_IDS.zoneNorthHills },
    update: {
      name: 'North Hills',
      color: '#4A3525',
      geoJsonPolygon: northHillsPolygon,
      minLat: 23.03,
      maxLat: 23.06,
      minLng: 72.55,
      maxLng: 72.59,
      assignedDeliveryBoyId: rameshProfile.id,
      isActive: true,
      priority: 1,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.zoneNorthHills,
      name: 'North Hills',
      color: '#4A3525',
      geoJsonPolygon: northHillsPolygon,
      minLat: 23.03,
      maxLat: 23.06,
      minLng: 72.55,
      maxLng: 72.59,
      assignedDeliveryBoyId: rameshProfile.id,
      isActive: true,
      priority: 1,
    },
  });

  const southValleyPolygon = {
    type: 'Polygon',
    coordinates: [
      [
        [72.55, 22.99],
        [72.59, 22.99],
        [72.59, 23.02],
        [72.55, 23.02],
        [72.55, 22.99],
      ],
    ],
  };

  await prisma.deliveryZone.upsert({
    where: { id: SEED_IDS.zoneSouthValley },
    update: {
      name: 'South Valley',
      color: '#C88A2B',
      geoJsonPolygon: southValleyPolygon,
      minLat: 22.99,
      maxLat: 23.02,
      minLng: 72.55,
      maxLng: 72.59,
      assignedDeliveryBoyId: vikramProfile.id,
      isActive: true,
      priority: 1,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.zoneSouthValley,
      name: 'South Valley',
      color: '#C88A2B',
      geoJsonPolygon: southValleyPolygon,
      minLat: 22.99,
      maxLat: 23.02,
      minLng: 72.55,
      maxLng: 72.59,
      assignedDeliveryBoyId: vikramProfile.id,
      isActive: true,
      priority: 1,
    },
  });

  const pouches = [
    {
      id: SEED_IDS.pouch1L,
      name: '1 Litre Pouch',
      volumeMl: 1000,
      priceMinor: 7500,
      description: 'Fresh organic farm milk — 1 Litre family pouch',
      sortOrder: 1,
    },
    {
      id: SEED_IDS.pouch2L,
      name: '2 Litre Pouch',
      volumeMl: 2000,
      priceMinor: 14500,
      description: 'Fresh organic farm milk — 2 Litre value pouch',
      sortOrder: 2,
    },
    {
      id: SEED_IDS.pouch5L,
      name: '5 Litre Farm Can',
      volumeMl: 5000,
      priceMinor: 35000,
      description: 'Fresh organic farm milk — 5 Litre bulk farm can',
      sortOrder: 3,
    },
  ];

  for (const pouch of pouches) {
    await prisma.milkPouch.upsert({
      where: { id: pouch.id },
      update: {
        name: pouch.name,
        volumeMl: pouch.volumeMl,
        priceMinor: pouch.priceMinor,
        description: pouch.description,
        isActive: true,
        sortOrder: pouch.sortOrder,
        deletedAt: null,
      },
      create: {
        id: pouch.id,
        name: pouch.name,
        volumeMl: pouch.volumeMl,
        priceMinor: pouch.priceMinor,
        description: pouch.description,
        isActive: true,
        sortOrder: pouch.sortOrder,
      },
    });

    await prisma.milkPouchPriceHistory.deleteMany({
      where: { milkPouchId: pouch.id },
    });
    await prisma.milkPouchPriceHistory.create({
      data: {
        milkPouchId: pouch.id,
        effectiveFromDate: new Date('2026-01-01T00:00:00.000Z'),
        priceMinor: pouch.priceMinor,
      },
    });
  }

  const anitaUser = await upsertSeedUser({
    id: SEED_IDS.consumerUser,
    role: UserRole.CONSUMER,
    fullName: 'Anita Sharma',
    email: process.env.SEED_CONSUMER_EMAIL || 'anita@organichills.in',
    phone: '+919000000004',
    password: process.env.SEED_CONSUMER_PASSWORD || 'Consumer@12345',
  });

  const anitaProfile = await prisma.customerProfile.upsert({
    where: { userId: anitaUser.id },
    update: {
      addressLine: 'Flat 204, Green Valley Apartments',
      landmark: 'Near Banyan Park',
      latitude: 18.525,
      longitude: 73.855,
      approvalStatus: 'APPROVED',
      submissionSource: 'SELF_REGISTERED',
      approvedByUserId: adminUser.id,
      zoneId: greenValleyZone.id,
      assignedDeliveryBoyId: rameshProfile.id,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.consumerProfile,
      userId: anitaUser.id,
      addressLine: 'Flat 204, Green Valley Apartments',
      landmark: 'Near Banyan Park',
      latitude: 18.525,
      longitude: 73.855,
      approvalStatus: 'APPROVED',
      submissionSource: 'SELF_REGISTERED',
      approvedByUserId: adminUser.id,
      approvedAt: new Date(),
      zoneId: greenValleyZone.id,
      assignedDeliveryBoyId: rameshProfile.id,
    },
  });

  await prisma.customerMilkPlan.upsert({
    where: {
      customerId_milkPouchId: {
        customerId: anitaProfile.id,
        milkPouchId: SEED_IDS.pouch1L,
      },
    },
    update: { quantity: 1 },
    create: {
      customerId: anitaProfile.id,
      milkPouchId: SEED_IDS.pouch1L,
      quantity: 1,
    },
  });

  const ghee = await prisma.addonProduct.upsert({
    where: { id: SEED_IDS.addonGhee },
    update: {
      name: 'Pure A2 Desi Cow Ghee',
      unitLabel: '500 ml Glass Jar',
      description: 'Traditional bilona hand-churned A2 Gir cow ghee',
      priceMinor: 85000,
      stockQty: 50,
      isActive: true,
      sortOrder: 1,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.addonGhee,
      name: 'Pure A2 Desi Cow Ghee',
      unitLabel: '500 ml Glass Jar',
      description: 'Traditional bilona hand-churned A2 Gir cow ghee',
      priceMinor: 85000,
      stockQty: 50,
      isActive: true,
      sortOrder: 1,
    },
  });

  await prisma.promoBanner.upsert({
    where: { id: SEED_IDS.promoGhee },
    update: {
      title: 'Pure A2 Desi Cow Ghee',
      subtitle: 'Hand-churned bilona ghee from grass-fed Gir cows',
      targetProductId: ghee.id,
      isActive: true,
      displayOrder: 1,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.promoGhee,
      title: 'Pure A2 Desi Cow Ghee',
      subtitle: 'Hand-churned bilona ghee from grass-fed Gir cows',
      targetProductId: ghee.id,
      isActive: true,
      displayOrder: 1,
    },
  });

  console.log('Seed completed cleanly for Organic HILLS (Milk Mania).');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
