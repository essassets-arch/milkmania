import { AddonOrderStatus, ProductCategory } from '@prisma/client';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AuditService } from '../audit/audit.service';
import type { CashfreeGatewayAdapter } from '../payments-gateway/payment-gateway.adapter';
import { OrdersService } from './orders.service';

describe('OrdersService product demand & product filter', () => {
  it('filters listAll by productId using items.some.addonProductId', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);

    const mockPrisma = {
      addonOrder: { findMany, count },
    } as unknown as PrismaService;

    const service = new OrdersService(
      mockPrisma,
      {} as AuditService,
      {} as CashfreeGatewayAdapter,
    );

    const result = await service.listAll({
      page: 1,
      limit: 25,
      sortOrder: 'desc',
      productId: 'cprodghee12345678901234',
      status: AddonOrderStatus.CONFIRMED,
    });

    expect(result.items).toEqual([]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: AddonOrderStatus.CONFIRMED,
          items: { some: { addonProductId: 'cprodghee12345678901234' } },
        }),
      }),
    );
  });

  it('aggregates product-wise demand across orders, flags stock shortfall, excludes cancelled from active demand, and preserves full dropdown list when one product is selected', async () => {
    const mockPrisma = {
      addonProduct: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'prod_ghee',
            name: 'Pure A2 Gir Cow Ghee',
            unitLabel: '500 ml',
            category: ProductCategory.DAIRY,
            stockQty: 3,
            priceMinor: 85000,
            isActive: true,
          },
          {
            id: 'prod_honey',
            name: 'Raw Forest Honey',
            unitLabel: '500 g',
            category: ProductCategory.SEASONAL,
            stockQty: 10,
            priceMinor: 45000,
            isActive: true,
          },
          {
            id: 'prod_paneer',
            name: 'Fresh Malai Paneer',
            unitLabel: '250 g',
            category: ProductCategory.DAIRY,
            stockQty: 8,
            priceMinor: 12000,
            isActive: true,
          },
        ]),
      },
      addonOrderItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            addonOrderId: 'ord_1',
            addonProductId: 'prod_ghee',
            productNameSnapshot: 'Pure A2 Gir Cow Ghee',
            unitLabelSnapshot: '500 ml',
            quantity: 2,
            lineTotalMinor: 170000,
            addonOrder: { status: AddonOrderStatus.PLACED },
          },
          {
            addonOrderId: 'ord_2',
            addonProductId: 'prod_ghee',
            productNameSnapshot: 'Pure A2 Gir Cow Ghee',
            unitLabelSnapshot: '500 ml',
            quantity: 3,
            lineTotalMinor: 255000,
            addonOrder: { status: AddonOrderStatus.CONFIRMED },
          },
          {
            addonOrderId: 'ord_3',
            addonProductId: 'prod_ghee',
            productNameSnapshot: 'Pure A2 Gir Cow Ghee',
            unitLabelSnapshot: '500 ml',
            quantity: 1,
            lineTotalMinor: 85000,
            addonOrder: { status: AddonOrderStatus.DELIVERED },
          },
          {
            addonOrderId: 'ord_4',
            addonProductId: 'prod_ghee',
            productNameSnapshot: 'Pure A2 Gir Cow Ghee',
            unitLabelSnapshot: '500 ml',
            quantity: 4,
            lineTotalMinor: 340000,
            addonOrder: { status: AddonOrderStatus.CANCELLED },
          },
          {
            addonOrderId: 'ord_2',
            addonProductId: 'prod_honey',
            productNameSnapshot: 'Raw Forest Honey',
            unitLabelSnapshot: '500 g',
            quantity: 2,
            lineTotalMinor: 90000,
            addonOrder: { status: AddonOrderStatus.CONFIRMED },
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new OrdersService(
      mockPrisma,
      {} as AuditService,
      {} as CashfreeGatewayAdapter,
    );

    const res = await service.getProductDemand({ productId: 'prod_ghee' });

    // All 3 catalog products stay in dropdown list (sorted by demand desc)
    expect(res.products).toHaveLength(3);
    expect(res.products[0]?.addonProductId).toBe('prod_ghee');
    expect(res.products[1]?.addonProductId).toBe('prod_honey');
    expect(res.products[2]?.addonProductId).toBe('prod_paneer');
    expect(res.products[2]?.totalDemandQty).toBe(0);

    // Selected product aggregates PLACED (2) + CONFIRMED (3) + DELIVERED (1) = 6 active demand, 5 pending, stock 3 -> short by 2
    expect(res.selectedProduct).toMatchObject({
      addonProductId: 'prod_ghee',
      productName: 'Pure A2 Gir Cow Ghee',
      categoryLabel: 'Dairy & Ghee',
      totalDemandQty: 6,
      pendingToDeliverQty: 5,
      placedQty: 2,
      confirmedQty: 3,
      outForDeliveryQty: 0,
      deliveredQty: 1,
      cancelledQty: 4,
      orderCount: 3,
      cancelledOrderCount: 1,
      totalValueMinor: 510000,
      totalValueFormatted: '₹5,100.00',
      currentStockQty: 3,
      stockShortfallQty: 2,
    });

    // Scoped summary matches selected product
    expect(res.summary).toMatchObject({
      productsWithDemandCount: 2,
      totalCatalogProducts: 3,
      totalOrdersCount: 3,
      totalUnitsDemanded: 6,
      pendingUnitsToDeliver: 5,
      deliveredUnits: 1,
      cancelledUnits: 4,
      totalValueMinor: 510000,
      totalValueFormatted: '₹5,100.00',
    });
  });

  it('reports cancelled units as totalDemandQty when explicitly viewing the CANCELLED status tab', async () => {
    const mockPrisma = {
      addonProduct: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'prod_ghee',
            name: 'Pure A2 Gir Cow Ghee',
            unitLabel: '500 ml',
            category: ProductCategory.DAIRY,
            stockQty: 5,
            priceMinor: 85000,
            isActive: true,
          },
        ]),
      },
      addonOrderItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            addonOrderId: 'ord_cancel_1',
            addonProductId: 'prod_ghee',
            productNameSnapshot: 'Pure A2 Gir Cow Ghee',
            unitLabelSnapshot: '500 ml',
            quantity: 2,
            lineTotalMinor: 170000,
            addonOrder: { status: AddonOrderStatus.CANCELLED },
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new OrdersService(
      mockPrisma,
      {} as AuditService,
      {} as CashfreeGatewayAdapter,
    );

    const res = await service.getProductDemand({
      status: AddonOrderStatus.CANCELLED,
    });

    expect(res.products[0]).toMatchObject({
      totalDemandQty: 2,
      cancelledQty: 2,
      orderCount: 1,
      totalValueMinor: 170000,
      totalValueFormatted: '₹1,700.00',
      stockShortfallQty: 0,
    });
  });
});
