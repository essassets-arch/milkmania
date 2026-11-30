import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  UserRole,
} from '@milkmania/shared';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { AuthProvider } from '../lib/auth-context';
import { clearSessionTokens, setSessionTokens } from '../lib/api-client';
import { deliveryApi } from '../lib/delivery-api';
import { getTomorrowIst } from '../lib/format';
import { AccountScreen } from '../screens/AccountScreen';
import { AddCustomerScreen } from '../screens/AddCustomerScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { MySubmissionsScreen } from '../screens/MySubmissionsScreen';
import { TodayRouteScreen } from '../screens/TodayRouteScreen';
import { mockNavigate } from '../../jest.setup';

describe('delivery-app F15 user flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('toggles password visibility and rejects non-delivery roles on LoginScreen', async () => {
    globalThis.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/login')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            accessToken: 'acc_1',
            refreshToken: 'ref_1',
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
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as unknown as Response;
    }) as unknown as typeof fetch;

    const { getByTestId, findByText } = await render(
      <AuthProvider>
        <LoginScreen />
      </AuthProvider>,
    );

    const pwdInput = await waitFor(() => getByTestId('login-password-input'));
    expect(pwdInput.props.secureTextEntry).toBe(true);
    await fireEvent.press(getByTestId('password-visibility-toggle'));
    expect(getByTestId('login-password-input').props.secureTextEntry).toBe(
      false,
    );

    await fireEvent.changeText(
      getByTestId('login-identifier-input'),
      'anita@organichills.in',
    );
    await fireEvent.changeText(
      getByTestId('login-password-input'),
      'Consumer@12345',
    );
    await fireEvent.press(getByTestId('login-submit-button'));

    expect(
      await findByText(/only for Delivery Partners/i),
    ).toBeTruthy();
  });

  it('renders TodayRouteScreen milk totals, pouch breakdown, override badge, and date switch', async () => {
    const todaySpy = jest
      .spyOn(deliveryApi, 'getTodayRoute')
      .mockResolvedValue({
        date: '2026-11-29',
        deliveryBoyId: 'db_boy_01',
        deliveries: [
          {
            customerId: 'cust_1',
            userId: 'usr_1',
            fullName: 'Anita Sharma',
            phone: '+919000000004',
            addressLine: 'Flat 204, Green Valley',
            landmark: 'Near Park',
            latitude: 18.525,
            longitude: 73.855,
            zone: { id: 'zone_1', name: 'Green Valley', color: '#0E7A3E' },
            source: 'OVERRIDE',
            items: [
              {
                milkPouchId: 'p1',
                pouchName: '1 Litre Pouch',
                volumeMl: 1000,
                priceMinor: 7500,
                quantity: 2,
                totalVolumeMl: 2000,
                lineAmountMinor: 15000,
              },
            ],
            totalPouches: 2,
            totalLitresMl: 2000,
          },
        ],
        customers: [],
        totalsByPouch: [
          {
            milkPouchId: 'p1',
            name: '1 Litre Pouch',
            volumeMl: 1000,
            totalQuantity: 2,
            totalVolumeMl: 2000,
          },
        ],
        totalPouches: 2,
        totalLitresMl: 2000,
        activeCustomerCount: 1,
        skippedOnLeaveCount: 2,
      });

    const routeSpy = jest
      .spyOn(deliveryApi, 'getRouteByDate')
      .mockResolvedValue({
        date: getTomorrowIst(),
        deliveryBoyId: 'db_boy_01',
        deliveries: [],
        customers: [],
        totalsByPouch: [],
        totalPouches: 0,
        totalLitresMl: 0,
        activeCustomerCount: 0,
        skippedOnLeaveCount: 1,
      });

    const { getByTestId, findByText } = await render(<TodayRouteScreen />);

    expect(await findByText('Anita Sharma')).toBeTruthy();
    expect(getByTestId('route-total-litres').props.children).toBe('2 L');
    expect(await findByText('Changed for today')).toBeTruthy();
    expect(await findByText('2 away on leave')).toBeTruthy();

    await fireEvent.press(getByTestId('route-tomorrow-day'));
    await waitFor(() => {
      expect(routeSpy).toHaveBeenCalledWith(getTomorrowIst());
    });
    expect(todaySpy).toHaveBeenCalledTimes(1);
  });

  it('pins GPS location, prevents double-submit, and submits new customer on AddCustomerScreen', async () => {
    let resolveSubmit!: (val: Awaited<ReturnType<typeof deliveryApi.submitCustomer>>) => void;
    const submitSpy = jest
      .spyOn(deliveryApi, 'submitCustomer')
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSubmit = resolve;
          }),
      );

    const { getByTestId, findByText } = await render(<AddCustomerScreen />);

    await fireEvent.press(getByTestId('pin-location-button'));
    await waitFor(() => {
      expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
      expect(getByTestId('add-customer-lat').props.value).toBe('18.525000');
    });

    await fireEvent.changeText(getByTestId('add-customer-name'), 'Suresh Kale');
    await fireEvent.changeText(getByTestId('add-customer-phone'), '9822001122');
    await fireEvent.changeText(
      getByTestId('add-customer-address'),
      'Plot 9, Hill Road',
    );

    const submitBtn = getByTestId('submit-customer-button');
    await fireEvent.press(submitBtn);
    await fireEvent.press(getByTestId('submit-customer-button'));
    expect(submitSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSubmit({
        id: 'cust_new_1',
        userId: 'usr_new_1',
        fullName: 'Suresh Kale',
        phone: '+919822001122',
        email: null,
        addressLine: 'Plot 9, Hill Road',
        landmark: null,
        latitude: 18.525,
        longitude: 73.855,
        approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
        approvalStatusLabel: 'Waiting for approval',
        submissionSource: CustomerSubmissionSource.DELIVERY_BOY,
        rejectionReason: null,
        zoneId: null,
        zone: null,
        assignedDeliveryBoyId: null,
        assignedDeliveryBoy: null,
        notes: null,
        isActive: false,
        createdAt: '2026-11-29T10:00:00.000Z',
        updatedAt: '2026-11-29T10:00:00.000Z',
      });
    });

    expect(
      await findByText(/Suresh Kale has been sent for approval/i),
    ).toBeTruthy();

    await fireEvent.press(await findByText('View My Requests'));
    expect(mockNavigate).toHaveBeenCalledWith('MyRequests');
  });

  it('renders and filters submitted customer requests in MySubmissionsScreen', async () => {
    const listSpy = jest
      .spyOn(deliveryApi, 'listMySubmissions')
      .mockResolvedValue({
        items: [
          {
            id: 'cust_sub_1',
            userId: 'usr_sub_1',
            fullName: 'Suresh Kale',
            phone: '+919822001122',
            email: null,
            addressLine: 'Plot 9, Hill Road',
            landmark: null,
            latitude: null,
            longitude: null,
            approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
            approvalStatusLabel: 'Waiting for approval',
            submissionSource: CustomerSubmissionSource.DELIVERY_BOY,
            rejectionReason: null,
            zoneId: null,
            zone: null,
            assignedDeliveryBoyId: null,
            assignedDeliveryBoy: null,
            notes: null,
            isActive: false,
            createdAt: '2026-11-29T10:00:00.000Z',
            updatedAt: '2026-11-29T10:00:00.000Z',
          },
        ],
        meta: { page: 1, limit: 50, total: 1, totalPages: 1 },
      });

    const { getByTestId, findByText, findAllByText } = await render(
      <MySubmissionsScreen />,
    );

    expect(await findByText('Suresh Kale')).toBeTruthy();
    expect((await findAllByText('Waiting for approval')).length).toBeGreaterThanOrEqual(2);

    await fireEvent.press(getByTestId('filter-chip-REJECTED'));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          approvalStatus: CustomerApprovalStatus.REJECTED,
        }),
      );
    });
  });

  it('prevents duplicate logout calls with synchronous useRef lock on AccountScreen', async () => {
    await clearSessionTokens();
    await setSessionTokens({
      accessToken: 'acc_db_1',
      refreshToken: 'ref_db_1',
    });

    let resolveLogout!: (val: Response) => void;
    let logoutCalls = 0;
    globalThis.fetch = jest.fn((url: string) => {
      if (url.endsWith('/auth/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            user: {
              id: 'usr_db_1',
              role: UserRole.DELIVERY_BOY,
              fullName: 'Ramesh Patil',
              email: 'ramesh@organichills.in',
              phone: '+919000000003',
              isActive: true,
              lastLoginAt: null,
              createdAt: '2026-11-29T00:00:00.000Z',
              deliveryBoyProfile: {
                id: 'db_boy_01',
                employeeCode: 'DB-001',
                vehicleType: 'Two-Wheeler',
                vehicleNumber: 'MH-12-MM-1001',
                isActive: true,
              },
              customerProfile: null,
            },
          }),
        } as unknown as Response);
      }
      if (url.endsWith('/auth/logout')) {
        logoutCalls += 1;
        return new Promise<Response>((resolve) => {
          resolveLogout = resolve;
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({}),
      } as unknown as Response);
    }) as unknown as typeof fetch;

    const view = await render(
      <AuthProvider>
        <AccountScreen />
      </AuthProvider>,
    );

    await fireEvent.press(await view.findByTestId('account-sign-out-button'));
    const signOutButtons = await view.findAllByText('Sign Out');
    const confirmBtn = signOutButtons[signOutButtons.length - 1]!;
    await fireEvent.press(confirmBtn);
    await fireEvent.press(confirmBtn);

    expect(logoutCalls).toBe(1);

    await act(async () => {
      resolveLogout({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      } as unknown as Response);
    });
  });

  it('supports 1-tap Mark Delivered, straight-line sequence reorder, and live camera-only leakage proof', async () => {
    const sampleStops = [
      {
        customerId: 'cust_1',
        userId: 'usr_1',
        fullName: 'Anita Sharma',
        phone: '+919000000004',
        addressLine: 'Flat 204, Green Valley',
        landmark: null,
        latitude: 18.525,
        longitude: 73.855,
        zone: { id: 'zone_1', name: 'Green Valley', color: '#0E7A3E' },
        societyGroup: null,
        routeSequenceOrder: 1,
        deliveryStatus: 'SCHEDULED' as const,
        source: 'DEFAULT_PLAN' as const,
        items: [
          {
            milkPouchId: 'p1',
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
      },
      {
        customerId: 'cust_2',
        userId: 'usr_2',
        fullName: 'Vikram Joshi',
        phone: '+919000000005',
        addressLine: 'Flat 205, Green Valley',
        landmark: null,
        latitude: 18.526,
        longitude: 73.856,
        zone: { id: 'zone_1', name: 'Green Valley', color: '#0E7A3E' },
        societyGroup: null,
        routeSequenceOrder: 2,
        deliveryStatus: 'SCHEDULED' as const,
        source: 'DEFAULT_PLAN' as const,
        items: [
          {
            milkPouchId: 'p1',
            pouchName: '1 Litre Pouch',
            volumeMl: 1000,
            priceMinor: 7500,
            quantity: 2,
            totalVolumeMl: 2000,
            lineAmountMinor: 15000,
          },
        ],
        totalPouches: 2,
        totalLitresMl: 2000,
      },
    ];

    jest.spyOn(deliveryApi, 'getTodayRoute').mockResolvedValue({
      date: '2026-11-30',
      deliveryBoyId: 'db_boy_01',
      deliveries: sampleStops,
      customers: sampleStops,
      totalsByPouch: [],
      totalPouches: 3,
      totalLitresMl: 3000,
      activeCustomerCount: 2,
      skippedOnLeaveCount: 0,
      societyGroups: [{ id: 'grp_1', name: 'Green Valley Tower A', sortOrder: 1 }],
    });

    const markSpy = jest
      .spyOn(deliveryApi, 'markDelivered')
      .mockResolvedValue({ ok: true, deliveryStatus: 'DELIVERED' });
    const seqSpy = jest
      .spyOn(deliveryApi, 'updateSequence')
      .mockResolvedValue({ ok: true });
    const leakSpy = jest
      .spyOn(deliveryApi, 'submitLeakageClaim')
      .mockResolvedValue({ id: 'lk_1', status: 'PENDING_REVIEW' });

    const { getByTestId, findByText } = await render(<TodayRouteScreen />);
    expect(await findByText('Anita Sharma')).toBeTruthy();

    // 1-tap Mark Delivered
    await fireEvent.press(getByTestId('mark-delivered-cust_1'));
    await waitFor(() => {
      expect(markSpy).toHaveBeenCalledWith(
        expect.objectContaining({ customerId: 'cust_1' }),
      );
    });

    // Reorder route sequence
    await fireEvent.press(getByTestId('route-toggle-reorder'));
    await fireEvent.press(getByTestId('move-up-cust_2'));
    await fireEvent.press(getByTestId('save-sequence-button'));
    await waitFor(() => {
      expect(seqSpy).toHaveBeenCalledWith({
        customerOrders: [
          { customerId: 'cust_2', societyGroupId: null, routeSequenceOrder: 1 },
          { customerId: 'cust_1', societyGroupId: null, routeSequenceOrder: 2 },
        ],
      });
    });

    // Camera-only leakage proof
    await fireEvent.press(getByTestId('route-report-leakage'));
    await fireEvent.changeText(getByTestId('leakage-count-input'), '2');
    await fireEvent.press(getByTestId('leakage-open-camera'));
    await waitFor(() => {
      expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    });
    await fireEvent.press(getByTestId('leakage-submit-button'));
    await waitFor(() => {
      expect(leakSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          wastedPouches: 2,
          photoUri: expect.stringMatching(/^file:\/\/\/mock\//),
        }),
      );
    });
  });
});
