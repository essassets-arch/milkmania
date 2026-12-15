import * as fs from 'node:fs';
import * as path from 'node:path';
import * as argon2 from 'argon2';
import { AuthorityPanel, PrismaClient, UserRole } from '@prisma/client';
import { AUTHORITY_SECTIONS } from '@milkmania/shared';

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
  vendorUser: 'usr_vendor_01',
  vendorProfile: 'vendor_profile_01',
  societyTowerA: 'soc_green_valley_a',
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

  // Phase 1 Core Ops seed: default 7:00 PM IST cutoff rule, main Vendor, and society group
  await prisma.operationalRule.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      cutoffHourIst: 19,
      cutoffMinuteIst: 0,
      cutoffEnabled: true,
    },
  });

  const vendorUser = await upsertSeedUser({
    id: SEED_IDS.vendorUser,
    role: UserRole.VENDOR,
    fullName: 'Organic HILLS Dairy Vendor',
    email: process.env.SEED_VENDOR_EMAIL || 'vendor@organichills.in',
    phone: '+919000000005',
    password: process.env.SEED_VENDOR_PASSWORD || 'Vendor@12345',
  });

  await prisma.vendorProfile.upsert({
    where: { userId: vendorUser.id },
    update: {
      companyName: 'Organic HILLS Gir Dairy Farm',
      contactPhone: '+919000000005',
      ratePerLitreMinor: 5500,
      isActive: true,
      deletedAt: null,
    },
    create: {
      id: SEED_IDS.vendorProfile,
      userId: vendorUser.id,
      companyName: 'Organic HILLS Gir Dairy Farm',
      contactPhone: '+919000000005',
      ratePerLitreMinor: 5500,
      notes: 'Primary farm milk supplier',
      isActive: true,
    },
  });

  const towerA = await prisma.customerSocietyGroup.upsert({
    where: { id: SEED_IDS.societyTowerA },
    update: {
      deliveryBoyId: rameshProfile.id,
      zoneId: greenValleyZone.id,
      name: 'Green Valley Apartments',
      sortOrder: 1,
    },
    create: {
      id: SEED_IDS.societyTowerA,
      deliveryBoyId: rameshProfile.id,
      zoneId: greenValleyZone.id,
      name: 'Green Valley Apartments',
      sortOrder: 1,
    },
  });

  await prisma.customerProfile.update({
    where: { id: anitaProfile.id },
    data: {
      societyGroupId: towerA.id,
      routeSequenceOrder: 1,
    },
  });

  // Phase 2 default coupon & seasonal product examples
  await prisma.coupon.upsert({
    where: { code: 'FRESH10' },
    update: {
      description: '10% off on orders above ₹500 (max ₹150 discount)',
      type: 'PERCENTAGE',
      value: 10,
      minOrderMinor: 50000,
      maxDiscountMinor: 15000,
      usageLimit: 500,
      isActive: true,
    },
    create: {
      code: 'FRESH10',
      description: '10% off on orders above ₹500 (max ₹150 discount)',
      type: 'PERCENTAGE',
      value: 10,
      minOrderMinor: 50000,
      maxDiscountMinor: 15000,
      usageLimit: 500,
      isActive: true,
    },
  });

  // Phase 3 default StaffRole & Policy Documents (T&C / Delivery Rules / Refund Policy)
  await prisma.staffRole.upsert({
    where: { name: 'Operations Manager' },
    update: {
      description: 'Manages daily customers, extra orders, tickets, and reviews',
      permissions: ['MANAGE_CUSTOMERS', 'MANAGE_ORDERS', 'MANAGE_TICKETS', 'MANAGE_REVIEWS'],
      isActive: true,
    },
    create: {
      name: 'Operations Manager',
      description: 'Manages daily customers, extra orders, tickets, and reviews',
      permissions: ['MANAGE_CUSTOMERS', 'MANAGE_ORDERS', 'MANAGE_TICKETS', 'MANAGE_REVIEWS'],
      isActive: true,
    },
  });

  const defaultPolicies = [
    {
      key: 'TERMS_AND_CONDITIONS',
      title: 'Terms & Conditions',
      contentMarkdown:
        '1. Daily milk delivery quantities must be updated before 7:00 PM IST for the next morning.\n2. Monthly postpaid milk bills are generated on the 1st of every month and payable via Online Payment or Cash on Delivery.\n3. Organic HILLS reserves the right to adjust seasonal produce availability based on farm harvest.',
    },
    {
      key: 'DELIVERY_RULES',
      title: 'Daily Milk & Produce Delivery Rules',
      contentMarkdown:
        '• Morning deliveries run between 5:30 AM and 8:00 AM.\n• Please mark out-of-town leave dates before 7:00 PM the previous evening.\n• Keep a clean insulated bag or basket outside your door for contactless drop-off.',
    },
    {
      key: 'REFUND_POLICY',
      title: 'Freshness & Replacement Policy',
      contentMarkdown:
        'If any milk pouch is leaked or damaged upon delivery, please raise a Support Ticket within 4 hours of delivery. Verified issues are credited directly to your monthly account.',
    },
  ];

  for (const pol of defaultPolicies) {
    await prisma.policyDocument.upsert({
      where: { key: pol.key },
      update: { title: pol.title, contentMarkdown: pol.contentMarkdown },
      create: {
        key: pol.key,
        title: pol.title,
        contentMarkdown: pol.contentMarkdown,
        updatedByUserId: adminUser.id,
      },
    });
  }

  // v3.0 Prepaid Milk Saver Packs (e.g., 30L @ ₹150 = ₹4,500 -> Offer ₹4,200, Save ₹300!)
  const defaultPrepaidPacks = [
    {
      id: 'pack_30l_monthly_saver',
      title: '30 Litre Monthly Saver Pack',
      subtitle: 'Pre-book 30 Litres of fresh organic milk — pay ₹4,200 instead of ₹4,500',
      badgeText: 'Most Popular',
      litresIncluded: 30,
      unitPriceMinor: 15000,
      regularPriceMinor: 450000,
      offerPriceMinor: 420000,
      savingsMinor: 30000,
      validityDays: 45,
      sortOrder: 1,
    },
    {
      id: 'pack_15l_mini_saver',
      title: '15 Litre Fortnight Saver Pack',
      subtitle: '15 Litres fresh farm milk — pay ₹2,150 instead of ₹2,250',
      badgeText: 'Starter Deal',
      litresIncluded: 15,
      unitPriceMinor: 15000,
      regularPriceMinor: 225000,
      offerPriceMinor: 215000,
      savingsMinor: 10000,
      validityDays: 25,
      sortOrder: 2,
    },
  ];

  for (const pack of defaultPrepaidPacks) {
    await prisma.prepaidPackOffer.upsert({
      where: { id: pack.id },
      update: {
        title: pack.title,
        subtitle: pack.subtitle,
        badgeText: pack.badgeText,
        litresIncluded: pack.litresIncluded,
        unitPriceMinor: pack.unitPriceMinor,
        regularPriceMinor: pack.regularPriceMinor,
        offerPriceMinor: pack.offerPriceMinor,
        savingsMinor: pack.savingsMinor,
        validityDays: pack.validityDays,
        sortOrder: pack.sortOrder,
        isActive: true,
        deletedAt: null,
      },
      create: pack,
    });
  }

  // v3.0 Default Serviceable Pincodes
  const defaultPincodes = [
    { pincode: '380001', city: 'Ahmedabad', areaName: 'Navrangpura / Central' },
    { pincode: '380015', city: 'Ahmedabad', areaName: 'Satellite / Prahlad Nagar' },
    { pincode: '380054', city: 'Ahmedabad', areaName: 'Bodakdev / Thaltej' },
    { pincode: '411001', city: 'Pune', areaName: 'Green Valley / Camp' },
    { pincode: '411004', city: 'Pune', areaName: 'Deccan / Prabhat Road' },
  ];
  for (const pc of defaultPincodes) {
    await prisma.serviceablePincode.upsert({
      where: { pincode: pc.pincode },
      update: { city: pc.city, areaName: pc.areaName, isActive: true },
      create: pc,
    });
  }

  // v3.0 Default Searchable FAQs
  const defaultFaqs = [
    {
      id: 'faq_prepaid_pack',
      category: 'Prepaid Packs',
      question: 'How do Prepaid Milk Saver Packs work?',
      answer:
        'When you buy a 30 Litre Monthly Saver Pack for ₹4,200 (regular value ₹4,500), the full ₹4,500 value is credited to your wallet immediately — saving you ₹300 right away!',
      sortOrder: 1,
    },
    {
      id: 'faq_cutoff_7pm',
      category: 'Daily Milk',
      question: 'By what time can I pause or change tomorrow’s milk?',
      answer:
        'You can pause milk or change tomorrow’s litres anytime before 7:00 PM IST on your Daily Milk Calendar. Changes sync immediately to your delivery partner.',
      sortOrder: 2,
    },
    {
      id: 'faq_delivery_fee',
      category: 'Delivery & Charges',
      question: 'Is there any delivery charge on daily milk subscriptions?',
      answer:
        'No! Delivery charges and minimum order limits are always waived on daily milk subscriptions, and extra orders above ₹500 also enjoy free delivery.',
      sortOrder: 3,
    },
    {
      id: 'faq_issue_refund',
      category: 'Support & Refunds',
      question: 'What if a pouch is damaged or an item is missing?',
      answer:
        'Raise an issue within 24 hours from Help & Bills with a photo. Once verified, your refund is credited instantly to your Organic HILLS wallet or original payment source.',
      sortOrder: 4,
    },
  ];
  for (const faq of defaultFaqs) {
    await prisma.faqItem.upsert({
      where: { id: faq.id },
      update: {
        category: faq.category,
        question: faq.question,
        answer: faq.answer,
        sortOrder: faq.sortOrder,
        isActive: true,
      },
      create: faq,
    });
  }

  // Enrich seeded Ghee product with MRP, Cost Price, Nutrition, Shelf Life & Home Section
  await prisma.addonProduct.update({
    where: { id: SEED_IDS.addonGhee },
    data: {
      sku: 'OH-GHEE-500',
      mrpMinor: 95000,
      costPriceMinor: 62000,
      nutritionInfo: '100% Pure A2 Gir Cow Milk Fat · Bilona Hand-Churned · Zero Preservatives',
      shelfLifeDays: 180,
      isSubscriptionEligible: true,
      homeSection: 'BEST_SELLERS',
    },
  });

  // Multi-Panel Authority baseline policies (preserves any existing Super Admin customizations)
  for (const section of AUTHORITY_SECTIONS) {
    await prisma.panelAuthorityPolicy.upsert({
      where: {
        panel_sectionKey: {
          panel: section.panel as AuthorityPanel,
          sectionKey: section.key,
        },
      },
      update: {},
      create: {
        panel: section.panel as AuthorityPanel,
        sectionKey: section.key,
        canRead: section.defaultGrant.read,
        canWrite: section.defaultGrant.write,
        canEdit: section.defaultGrant.edit,
        canDelete: section.defaultGrant.delete,
        updatedByUserId: adminUser.id,
      },
    });
  }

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
