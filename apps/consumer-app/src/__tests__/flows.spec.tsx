import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  AddonOrderStatus,
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  UserRole,
} from '@milkmania/shared';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { AuthProvider } from '../lib/auth-context';
import {
  ApiClientError,
  clearSessionTokens,
  setSessionTokens,
} from '../lib/api-client';
import { consumerApi } from '../lib/consumer-api';
import { getTodayIst } from '../lib/format';
import { CalendarScreen } from '../screens/CalendarScreen';
import { ExtrasScreen } from '../screens/ExtrasScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { PaymentsScreen } from '../screens/PaymentsScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { mockNavigate, mockRouteParams } from '../../jest.setup';

const todayIst = getTodayIst();
const [todayYear, todayMonth] = todayIst.split('-').map(Number);

describe('consumer-app F16 user flows', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    mockRouteParams.value = {};
  });

  it('registers consumer with GPS pin on RegisterScreen and displays matched area on HomeScreen', async () => {
    const registeredUser = {
      id: 'usr_reg_1',
      role: UserRole.CONSUMER,
      fullName: 'Priya Nair',
      email: 'priya@example.com',
      phone: '+919876543210',
      isActive: true,
      lastLoginAt: null,
      createdAt: '2026-11-29T00:00:00.000Z',
      deliveryBoyProfile: null,
      customerProfile: {
        id: 'cust_reg_1',
        addressLine: 'Flat 12, Green Park',
        landmark: 'Near Temple',
        latitude: 18.525,
        longitude: 73.855,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        zoneId: 'zone_1',
        assignedDeliveryBoyId: 'db_boy_01',
        balanceMinor: 0,
      },
    };

    const fetchMock = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/register')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            accessToken: 'acc_reg_1',
            refreshToken: 'ref_reg_1',
            user: registeredUser,
          }),
        } as unknown as Response;
      }
      if (url.endsWith('/auth/me')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: registeredUser }),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({}),
      } as unknown as Response;
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const regView = await render(
      <AuthProvider>
        <RegisterScreen />
      </AuthProvider>,
    );

    await fireEvent.press(regView.getByTestId('register-pin-location'));
    await waitFor(() => {
      expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
      expect(regView.getByTestId('register-lat-input').props.value).toBe(
        '18.525000',
      );
    });

    await fireEvent.changeText(
      regView.getByTestId('register-name-input'),
      'Priya Nair',
    );
    await fireEvent.changeText(
      regView.getByTestId('register-phone-input'),
      '9876543210',
    );
    await fireEvent.changeText(
      regView.getByTestId('register-password-input'),
      'StrongPass@123',
    );
    await fireEvent.changeText(
      regView.getByTestId('register-address-input'),
      'Flat 12, Green Park',
    );
    await fireEvent.press(regView.getByTestId('register-submit-button'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/auth/register'),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    jest.spyOn(consumerApi, 'getPromoBanners').mockResolvedValue({
      items: [
        {
          id: 'banner_1',
          title: 'Pure A2 Desi Ghee',
          subtitle: 'Hand-churned bilona ghee',
          imageUrl: null,
          targetProductId: 'addon_ghee_1',
          targetProduct: {
            id: 'addon_ghee_1',
            name: 'Organic Desi Ghee',
            unitLabel: '500 ml jar',
            description: 'Pure bilona ghee',
            priceMinor: 85000,
            priceFormatted: '₹850.00',
            stockQty: 12,
            imageUrl: null,
            isActive: true,
            sortOrder: 1,
          },
          isActive: true,
          displayOrder: 1,
        },
      ],
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });
    jest.spyOn(consumerApi, 'getCalendarMonth').mockResolvedValue({
      customerId: 'cust_reg_1',
      customerName: 'Priya Nair',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      year: todayYear ?? 2026,
      month: todayMonth ?? 11,
      startDate: `${todayIst.slice(0, 7)}-01`,
      endDate: `${todayIst.slice(0, 7)}-30`,
      daysInMonth: 30,
      defaultPlan: [],
      leaves: [],
      days: [
        {
          date: todayIst,
          isDeliverable: true,
          onLeave: false,
          leaveRangeId: null,
          leaveReason: null,
          source: 'DEFAULT_PLAN',
          items: [],
          totalPouches: 1,
          totalLitresMl: 1000,
          estimatedAmountMinor: 7500,
        },
      ],
      summary: {
        totalLitresMl: 1000,
        totalEstimatedAmountMinor: 7500,
        activeDeliveryDays: 1,
        leaveDaysCount: 0,
        overrideDaysCount: 0,
      },
    });
    jest.spyOn(consumerApi, 'getMyPayments').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 1, total: 0, totalPages: 0 },
      balanceSummary: {
        balanceMinor: -25000,
        balanceFormatted: '-₹250.00',
        amountDueMinor: 25000,
        amountDueFormatted: '₹250.00',
        advanceCreditMinor: 0,
        advanceCreditFormatted: '₹0.00',
      },
    });

    const homeView = await render(
      <AuthProvider>
        <HomeScreen />
      </AuthProvider>,
    );

    expect(await homeView.findByText('Area & Partner Matched')).toBeTruthy();
    expect(await homeView.findByText('Due ₹250.00')).toBeTruthy();
    expect(await homeView.findByText('Pure A2 Desi Ghee')).toBeTruthy();

    await fireEvent.press(homeView.getByTestId('promo-order-btn-banner_1'));
    expect(mockNavigate).toHaveBeenCalledWith('Extras', {
      preselectProductId: 'addon_ghee_1',
    });
  });

  it('updates daily milk plan, sets day override, validates leave range, and creates/cancels leave on CalendarScreen', async () => {
    jest.spyOn(consumerApi, 'getMilkPouches').mockResolvedValue({
      items: [
        {
          id: 'pouch_1l',
          name: '1 Litre Pouch',
          volumeMl: 1000,
          priceMinor: 7500,
          priceFormatted: '₹75.00',
          description: null,
          isActive: true,
          sortOrder: 1,
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    jest.spyOn(consumerApi, 'getMyPlan').mockResolvedValue({
      customerId: 'cust_1',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      items: [
        {
          id: 'pi_1',
          milkPouchId: 'pouch_1l',
          pouchName: '1 Litre Pouch',
          volumeMl: 1000,
          priceMinor: 7500,
          priceFormatted: '₹75.00',
          quantity: 1,
          totalVolumeMl: 1000,
        },
      ],
      totalPouches: 1,
      totalLitresMl: 1000,
    });
    jest.spyOn(consumerApi, 'getCalendarMonth').mockResolvedValue({
      customerId: 'cust_1',
      customerName: 'Anita Sharma',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      year: 2026,
      month: 12,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      daysInMonth: 31,
      defaultPlan: [],
      leaves: [],
      days: [
        {
          date: '2026-12-10',
          isDeliverable: true,
          onLeave: false,
          leaveRangeId: null,
          leaveReason: null,
          source: 'DEFAULT_PLAN',
          items: [
            {
              milkPouchId: 'pouch_1l',
              pouchName: '1 Litre Pouch',
              volumeMl: 1000,
              priceMinor: 7500,
              quantity: 1,
              totalVolumeMl: 1000,
              lineAmountMinor: 7500,
            },
          ],
          totalPouches: 1,
          totalLitresMl: 1000,
          estimatedAmountMinor: 7500,
        },
      ],
      summary: {
        totalLitresMl: 31000,
        totalEstimatedAmountMinor: 232500,
        activeDeliveryDays: 31,
        leaveDaysCount: 0,
        overrideDaysCount: 0,
      },
    });
    jest.spyOn(consumerApi, 'getLeaves').mockResolvedValue({
      items: [
        {
          id: 'leave_existing_1',
          customerId: 'cust_1',
          startDate: '2026-12-03',
          endDate: '2026-12-07',
          reason: 'Out of town',
          isCancelled: false,
        },
      ],
    });
    const updatePlanSpy = jest
      .spyOn(consumerApi, 'updateMyPlan')
      .mockResolvedValue({
        customerId: 'cust_1',
        approvalStatus: CustomerApprovalStatus.APPROVED,
        items: [],
        totalPouches: 2,
        totalLitresMl: 2000,
      });
    const overrideSpy = jest
      .spyOn(consumerApi, 'upsertOverride')
      .mockResolvedValue({
        customerId: 'cust_1',
        date: '2026-12-10',
        isDeliverable: true,
        onLeave: false,
        leaveRangeId: null,
        leaveReason: null,
        source: 'OVERRIDE',
        items: [],
        totalPouches: 0,
        totalLitresMl: 0,
        estimatedAmountMinor: 0,
      });
    const createLeaveSpy = jest
      .spyOn(consumerApi, 'createLeave')
      .mockResolvedValue({
        id: 'leave_new_1',
        customerId: 'cust_1',
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Trip',
        isCancelled: false,
      });
    const deleteLeaveSpy = jest
      .spyOn(consumerApi, 'deleteLeave')
      .mockResolvedValue({
        id: 'leave_existing_1',
        isCancelled: true,
        message: 'Leave dates cancelled.',
      });

    const view = await render(<CalendarScreen />);

    expect(await view.findByText('1 Litre Pouch')).toBeTruthy();

    await fireEvent.press(view.getByTestId('plan-inc-pouch_1l'));
    await fireEvent.press(view.getByTestId('save-daily-plan-button'));
    await waitFor(() => {
      expect(updatePlanSpy).toHaveBeenCalledWith([
        { milkPouchId: 'pouch_1l', quantity: 2 },
      ]);
    });

    await fireEvent.press(view.getByTestId('calendar-day-2026-12-10'));
    await fireEvent.press(await view.findByTestId('skip-day-override-button'));
    await waitFor(() => {
      expect(overrideSpy).toHaveBeenCalledWith('2026-12-10', [
        { milkPouchId: 'pouch_1l', quantity: 0 },
      ]);
    });

    await fireEvent.changeText(
      view.getByTestId('leave-start-input'),
      '2026-12-07',
    );
    await fireEvent.changeText(
      view.getByTestId('leave-end-input'),
      '2026-12-03',
    );
    await fireEvent.press(view.getByTestId('create-leave-button'));
    expect(
      await view.findByText(/end date cannot be earlier/i),
    ).toBeTruthy();
    expect(createLeaveSpy).not.toHaveBeenCalled();

    await fireEvent.changeText(
      view.getByTestId('leave-start-input'),
      '2026-12-03',
    );
    await fireEvent.changeText(
      view.getByTestId('leave-end-input'),
      '2026-12-07',
    );
    await fireEvent.changeText(view.getByTestId('leave-reason-input'), 'Trip');
    await fireEvent.press(view.getByTestId('create-leave-button'));
    await waitFor(() => {
      expect(createLeaveSpy).toHaveBeenCalledWith({
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Trip',
      });
    });

    await fireEvent.press(view.getByTestId('cancel-leave-leave_existing_1'));
    await waitFor(() => {
      expect(deleteLeaveSpy).toHaveBeenCalledWith('leave_existing_1');
    });
  });

  it('places add-on order with double-submit lock and displays order tracking timeline on ExtrasScreen', async () => {
    jest.spyOn(consumerApi, 'getAddons').mockResolvedValue({
      items: [
        {
          id: 'addon_ghee_1',
          name: 'Organic Desi Ghee',
          unitLabel: '500 ml jar',
          description: 'Traditional bilona ghee',
          priceMinor: 85000,
          priceFormatted: '₹850.00',
          stockQty: 10,
          imageUrl: null,
          isActive: true,
          sortOrder: 1,
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    jest.spyOn(consumerApi, 'getMyOrders').mockResolvedValue({
      items: [
        {
          id: 'ord_1',
          orderNumber: 'ORD-2026-0001',
          customerId: 'cust_1',
          totalAmountMinor: 85000,
          totalAmountFormatted: '₹850.00',
          deliveryAddress: 'Flat 204',
          deliveryNote: null,
          status: AddonOrderStatus.OUT_FOR_DELIVERY,
          statusLabel: 'On the way',
          items: [
            {
              id: 'oi_1',
              addonProductId: 'addon_ghee_1',
              productNameSnapshot: 'Organic Desi Ghee',
              unitLabelSnapshot: '500 ml jar',
              quantity: 1,
              unitPriceMinor: 85000,
              unitPriceFormatted: '₹850.00',
              lineTotalMinor: 85000,
              lineTotalFormatted: '₹850.00',
            },
          ],
          createdAt: '2026-11-29T08:00:00.000Z',
          updatedAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
    });
    let resolveOrder!: (val: Awaited<ReturnType<typeof consumerApi.placeOrder>>) => void;
    const orderSpy = jest
      .spyOn(consumerApi, 'placeOrder')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveOrder = resolve;
          }),
      );

    const view = await render(<ExtrasScreen />);

    expect(await view.findByText('Organic Desi Ghee')).toBeTruthy();
    await fireEvent.press(view.getByTestId('addon-inc-addon_ghee_1'));
    await fireEvent.changeText(
      view.getByTestId('order-note-input'),
      'Leave at door',
    );

    const placeBtn = view.getByTestId('place-order-button');
    await fireEvent.press(placeBtn);
    await fireEvent.press(view.getByTestId('place-order-button'));
    expect(orderSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveOrder({
        id: 'ord_2',
        orderNumber: 'ORD-2026-0002',
        customerId: 'cust_1',
        totalAmountMinor: 85000,
        totalAmountFormatted: '₹850.00',
        deliveryAddress: 'Flat 204',
        deliveryNote: 'Leave at door',
        status: AddonOrderStatus.PLACED,
        statusLabel: 'Order placed',
        items: [],
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z',
      });
    });

    expect(await view.findByText(/Order ORD-2026-0002 placed/i)).toBeTruthy();
    expect(await view.findByText('ORD-2026-0001')).toBeTruthy();
    expect(await view.findAllByText('On the way')).toBeTruthy();
  });

  it('picks receipt image, uploads online payment FormData, and renders payment history + statement on PaymentsScreen', async () => {
    jest.spyOn(consumerApi, 'getMyPayments').mockResolvedValue({
      items: [
        {
          id: 'pay_1',
          customerId: 'cust_1',
          amountMinor: 50000,
          amountFormatted: '₹500.00',
          referenceNote: 'UPI Nov',
          screenshotUrl: '/api/v1/p2p-payments/pay_1/screenshot',
          screenshotMimeType: 'image/png',
          status: P2pPaymentStatus.PENDING_REVIEW,
          statusLabel: 'Waiting for check',
          reviewedByUserId: null,
          reviewedByUser: null,
          reviewedAt: null,
          reviewReason: null,
          isOverridden: false,
          originalStatus: null,
          originalStatusLabel: null,
          overriddenByUserId: null,
          overriddenByUser: null,
          overriddenAt: null,
          overrideReason: null,
          createdAt: '2026-11-29T09:00:00.000Z',
          updatedAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
      balanceSummary: {
        balanceMinor: -50000,
        balanceFormatted: '-₹500.00',
        amountDueMinor: 50000,
        amountDueFormatted: '₹500.00',
        advanceCreditMinor: 0,
        advanceCreditFormatted: '₹0.00',
      },
    });
    jest.spyOn(consumerApi, 'getMyLedger').mockResolvedValue({
      items: [
        {
          id: 'led_1',
          customerId: 'cust_1',
          customerName: 'Anita Sharma',
          customerPhone: '+919000000004',
          entryType: LedgerEntryType.MILK_CHARGE,
          entryTypeLabel: 'Daily milk bill',
          direction: LedgerDirection.DEBIT,
          amountMinor: 7500,
          amountFormatted: '₹75.00',
          balanceAfterMinor: -50000,
          balanceAfterFormatted: '-₹500.00',
          description: '1 Litre Pouch',
          referenceDate: '2026-11-29',
          p2pPaymentId: null,
          addonOrderId: null,
          dailyDeliveryRecordId: 'del_1',
          createdAt: '2026-11-29T06:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
      balanceSummary: {
        balanceMinor: -50000,
        balanceFormatted: '-₹500.00',
        amountDueMinor: 50000,
        amountDueFormatted: '₹500.00',
        advanceCreditMinor: 0,
        advanceCreditFormatted: '₹0.00',
      },
    });
    const submitPaymentSpy = jest
      .spyOn(consumerApi, 'submitPayment')
      .mockResolvedValue({
        id: 'pay_2',
        customerId: 'cust_1',
        amountMinor: 50000,
        amountFormatted: '₹500.00',
        referenceNote: 'Paid by UPI',
        screenshotUrl: '/api/v1/p2p-payments/pay_2/screenshot',
        screenshotMimeType: 'image/png',
        status: P2pPaymentStatus.PENDING_REVIEW,
        statusLabel: 'Waiting for check',
        reviewedByUserId: null,
        reviewedByUser: null,
        reviewedAt: null,
        reviewReason: null,
        isOverridden: false,
        originalStatus: null,
        originalStatusLabel: null,
        overriddenByUserId: null,
        overriddenByUser: null,
        overriddenAt: null,
        overrideReason: null,
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z',
      });

    const view = await render(<PaymentsScreen />);

    expect(await view.findByText('Due ₹500.00')).toBeTruthy();
    expect(await view.findByText('Waiting for check')).toBeTruthy();

    await fireEvent.changeText(
      view.getByTestId('payment-amount-input'),
      '500',
    );
    await fireEvent.changeText(
      view.getByTestId('payment-note-input'),
      'Paid by UPI',
    );
    await fireEvent.press(view.getByTestId('pick-screenshot-button'));
    await waitFor(() => {
      expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled();
    });

    await fireEvent.press(view.getByTestId('submit-payment-button'));
    await waitFor(() => {
      expect(submitPaymentSpy).toHaveBeenCalledTimes(1);
    });
    const [submittedFormData, idempKey] = submitPaymentSpy.mock.calls[0]!;
    expect(submittedFormData).toBeInstanceOf(FormData);
    expect(idempKey).toMatch(/^pay_/);
    expect(
      await view.findByText(/Payment screenshot uploaded/i),
    ).toBeTruthy();

    await fireEvent.press(view.getByTestId('payments-tab-statement'));
    expect(await view.findByText('Daily milk bill')).toBeTruthy();
  });

  it('refreshes session once on receipt <Image> onError and rotates idempotency keys on input change or 409 conflict', async () => {
    await clearSessionTokens();
    await setSessionTokens({
      accessToken: 'expired_img_token',
      refreshToken: 'valid_img_refresh',
    });

    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accessToken: 'fresh_img_token',
            refreshToken: 'fresh_img_refresh',
            user: {
              id: 'usr_c1',
              role: UserRole.CONSUMER,
              fullName: 'Anita Sharma',
              email: 'anita@organichills.in',
              phone: '+919000000004',
              isActive: true,
              lastLoginAt: null,
              createdAt: '2026-11-29T00:00:00.000Z',
              deliveryBoyProfile: null,
              customerProfile: null,
            },
          }),
        } as unknown as Response;
      }
      if (url.endsWith('/auth/me')) {
        const authHeader = (init?.headers as Record<string, string>)?.Authorization;
        if (authHeader === 'Bearer expired_img_token') {
          return {
            ok: false,
            status: 401,
            json: async () => ({ statusCode: 401, code: 'UNAUTHORIZED' }),
          } as unknown as Response;
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ user: { id: 'usr_c1', role: UserRole.CONSUMER } }),
        } as unknown as Response;
      }
      return { ok: true, status: 200, json: async () => ({}) } as unknown as Response;
    }) as unknown as typeof fetch;

    jest.spyOn(consumerApi, 'getMyPayments').mockResolvedValue({
      items: [
        {
          id: 'pay_img_1',
          customerId: 'cust_1',
          amountMinor: 50000,
          amountFormatted: '₹500.00',
          referenceNote: 'UPI',
          screenshotUrl: '/api/v1/p2p-payments/pay_img_1/screenshot',
          screenshotMimeType: 'image/png',
          status: P2pPaymentStatus.PENDING_REVIEW,
          statusLabel: 'Waiting for check',
          reviewedByUserId: null,
          reviewedByUser: null,
          reviewedAt: null,
          reviewReason: null,
          isOverridden: false,
          originalStatus: null,
          originalStatusLabel: null,
          overriddenByUserId: null,
          overriddenByUser: null,
          overriddenAt: null,
          overrideReason: null,
          createdAt: '2026-11-29T09:00:00.000Z',
          updatedAt: '2026-11-29T09:00:00.000Z',
        },
      ],
      meta: { page: 1, limit: 25, total: 1, totalPages: 1 },
      balanceSummary: {
        balanceMinor: 0,
        balanceFormatted: '₹0.00',
        amountDueMinor: 0,
        amountDueFormatted: '₹0.00',
        advanceCreditMinor: 0,
        advanceCreditFormatted: '₹0.00',
      },
    });
    jest.spyOn(consumerApi, 'getMyLedger').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 25, total: 0, totalPages: 0 },
      balanceSummary: {
        balanceMinor: 0,
        balanceFormatted: '₹0.00',
        amountDueMinor: 0,
        amountDueFormatted: '₹0.00',
        advanceCreditMinor: 0,
        advanceCreditFormatted: '₹0.00',
      },
    });

    const payView = await render(<PaymentsScreen />);
    await fireEvent.press(await payView.findByTestId('view-receipt-pay_img_1'));
    const img = await payView.findByTestId('receipt-modal-image');
    expect(img.props.source.headers).toEqual({
      Authorization: 'Bearer expired_img_token',
    });

    await fireEvent(img, 'error');
    await waitFor(() => {
      expect(
        payView.getByTestId('receipt-modal-image').props.source.headers,
      ).toEqual({ Authorization: 'Bearer fresh_img_token' });
    });

    jest.spyOn(consumerApi, 'getAddons').mockResolvedValue({
      items: [
        {
          id: 'addon_1',
          name: 'Organic Butter',
          unitLabel: '250 g',
          description: null,
          priceMinor: 25000,
          priceFormatted: '₹250.00',
          stockQty: 5,
          imageUrl: null,
          isActive: true,
          sortOrder: 1,
        },
      ],
      meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    jest.spyOn(consumerApi, 'getMyOrders').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 25, total: 0, totalPages: 0 },
    });
    const placeOrderSpy = jest
      .spyOn(consumerApi, 'placeOrder')
      .mockRejectedValueOnce(
        new ApiClientError({
          statusCode: 503,
          code: 'SERVICE_UNAVAILABLE',
          userMessage: 'Please try again in a moment.',
        }),
      )
      .mockRejectedValueOnce(
        new ApiClientError({
          statusCode: 409,
          code: 'DUPLICATE_REQUEST_CONFLICT',
          userMessage: 'Already submitted.',
        }),
      )
      .mockResolvedValueOnce({
        id: 'ord_99',
        orderNumber: 'ORD-2026-0099',
        customerId: 'cust_1',
        totalAmountMinor: 50000,
        totalAmountFormatted: '₹500.00',
        deliveryAddress: 'Flat 204',
        deliveryNote: null,
        status: AddonOrderStatus.PLACED,
        statusLabel: 'Order placed',
        items: [],
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z',
      });

    const extrasView = await render(<ExtrasScreen />);
    await fireEvent.press(await extrasView.findByTestId('addon-inc-addon_1'));
    await fireEvent.press(extrasView.getByTestId('place-order-button'));
    await waitFor(() => expect(placeOrderSpy).toHaveBeenCalledTimes(1));
    const key1 = placeOrderSpy.mock.calls[0]![1];

    // Identical retry after 503 preserves the same key
    await fireEvent.press(extrasView.getByTestId('place-order-button'));
    await waitFor(() => expect(placeOrderSpy).toHaveBeenCalledTimes(2));
    const key2 = placeOrderSpy.mock.calls[1]![1];
    expect(key2).toBe(key1);

    // 409 DUPLICATE_REQUEST_CONFLICT + cart change rotates key
    await fireEvent.press(extrasView.getByTestId('addon-inc-addon_1'));
    await fireEvent.press(extrasView.getByTestId('place-order-button'));
    await waitFor(() => expect(placeOrderSpy).toHaveBeenCalledTimes(3));
    const key3 = placeOrderSpy.mock.calls[2]![1];
    expect(key3).not.toBe(key1);
  });

  it('disables day-override save and skip buttons on CalendarScreen when zero active pouches exist', async () => {
    jest.spyOn(consumerApi, 'getMilkPouches').mockResolvedValue({
      items: [],
      meta: { page: 1, limit: 50, total: 0, totalPages: 0 },
    });
    jest.spyOn(consumerApi, 'getMyPlan').mockResolvedValue({
      customerId: 'cust_1',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      items: [],
      totalPouches: 0,
      totalLitresMl: 0,
    });
    jest.spyOn(consumerApi, 'getCalendarMonth').mockResolvedValue({
      customerId: 'cust_1',
      customerName: 'Anita Sharma',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      year: 2026,
      month: 12,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      daysInMonth: 31,
      defaultPlan: [],
      leaves: [],
      days: [
        {
          date: '2026-12-10',
          isDeliverable: true,
          onLeave: false,
          leaveRangeId: null,
          leaveReason: null,
          source: 'DEFAULT_PLAN',
          items: [],
          totalPouches: 0,
          totalLitresMl: 0,
          estimatedAmountMinor: 0,
        },
      ],
      summary: {
        totalLitresMl: 0,
        totalEstimatedAmountMinor: 0,
        activeDeliveryDays: 31,
        leaveDaysCount: 0,
        overrideDaysCount: 0,
      },
    });
    jest.spyOn(consumerApi, 'getLeaves').mockResolvedValue({ items: [] });

    const calView = await render(<CalendarScreen />);
    await fireEvent.press(await calView.findByTestId('calendar-day-2026-12-10'));

    const saveDayBtn = await calView.findByTestId('save-day-override-button');
    const skipDayBtn = await calView.findByTestId('skip-day-override-button');
    expect(saveDayBtn.props.accessibilityState.disabled).toBe(true);
    expect(skipDayBtn.props.accessibilityState.disabled).toBe(true);
  });
});
