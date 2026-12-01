import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatInrFromMinor } from '@milkmania/shared';
import {
  BrandHeader,
  BrandHorizonFooter,
  ConfirmModal,
  PrimaryButton,
  StatusPill,
} from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { deliveryApi } from '../lib/delivery-api';
import type { MyCodCashResponse, MyEarningsResponse } from '../lib/types';
import { colors, commonStyles } from '../theme';

export function AccountScreen() {
  const { user, logout } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [earnings, setEarnings] = useState<MyEarningsResponse | null>(null);
  const [codCash, setCodCash] = useState<MyCodCashResponse | null>(null);
  const logoutLockRef = useRef(false);

  const profile = user?.deliveryBoyProfile;

  useEffect(() => {
    let mounted = true;
    Promise.all([
      deliveryApi.getMyEarnings().catch(() => null),
      deliveryApi.getMyCodCash().catch(() => null),
    ]).then(([eRes, cRes]) => {
      if (!mounted) return;
      if (eRes) setEarnings(eRes);
      if (cRes) setCodCash(cRes);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const handleConfirmLogout = async () => {
    if (logoutLockRef.current) return;
    logoutLockRef.current = true;
    setSigningOut(true);
    try {
      await logout();
    } finally {
      logoutLockRef.current = false;
      setSigningOut(false);
      setConfirmOpen(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={commonStyles.content}>
        <BrandHeader title={user?.fullName ?? 'Delivery Partner'} compact />

        {/* Live Salary & COD Cash Meter */}
        <View style={styles.meterRow}>
          <View style={[commonStyles.card, styles.meterCard]}>
            <Text style={commonStyles.muted}>This Month Salary</Text>
            <Text testID="account-salary-meter" style={styles.meterValue}>
              {formatInrFromMinor(earnings?.earnings?.grossSalaryMinor ?? 0)}
            </Text>
            <Text style={commonStyles.subtitle}>
              {earnings?.earnings?.totalLitres ?? 0} L delivered
            </Text>
          </View>
          <View style={[commonStyles.card, styles.meterCard]}>
            <Text style={commonStyles.muted}>COD Cash in Hand</Text>
            <Text testID="account-cod-cash" style={styles.meterValueAmber}>
              {formatInrFromMinor(codCash?.summary?.cashInHandMinor ?? 0)}
            </Text>
            <Text style={commonStyles.subtitle}>To hand over to office</Text>
          </View>
        </View>

        {/* Earnings Breakdown */}
        {earnings?.earnings ? (
          <View style={commonStyles.card}>
            <View style={styles.headerRow}>
              <Text style={commonStyles.sectionTitle}>Earnings Breakdown</Text>
              <StatusPill
                label={
                  earnings.earnings.payPlanType === 'SALARIED'
                    ? 'Salaried Plan'
                    : earnings.earnings.salaryMode === 'PERCENTAGE'
                      ? `${(earnings.earnings.commissionBps / 100).toFixed(1)}% Commission`
                      : `${formatInrFromMinor(earnings.earnings.ratePerLitreMinor)}/L`
                }
                tone="info"
              />
            </View>
            <View style={styles.row}>
              <Text style={commonStyles.muted}>Own Route Litres</Text>
              <Text style={styles.value}>
                {(earnings.earnings.ownVolumeMl / 1000).toFixed(2)} L
              </Text>
            </View>
            <View style={styles.row}>
              <Text style={commonStyles.muted}>Leave Cover Litres</Text>
              <Text style={styles.value}>
                {(earnings.earnings.substituteVolumeMl / 1000).toFixed(2)} L
              </Text>
            </View>
            {earnings.earnings.payPlanType === 'SALARIED' ? (
              <View style={styles.row}>
                <Text style={commonStyles.muted}>Payable Days</Text>
                <Text style={styles.value}>
                  {earnings.earnings.payableDays ?? 26} / {earnings.earnings.workingDays ?? 26} days
                </Text>
              </View>
            ) : null}
            <View style={styles.row}>
              <Text style={commonStyles.muted}>Statement Status</Text>
              <Text style={styles.value}>
                {earnings.earnings.statementStatus === 'PAID'
                  ? 'Paid'
                  : earnings.earnings.statementStatus === 'APPROVED'
                    ? 'Approved'
                    : 'Running Estimate'}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={commonStyles.card}>
          <View style={styles.headerRow}>
            <Text style={commonStyles.sectionTitle}>Partner Details</Text>
            <StatusPill
              label={user?.isActive ? 'Active' : 'Inactive'}
              tone={user?.isActive ? 'success' : 'warning'}
            />
          </View>

          <View style={styles.row}>
            <Text style={commonStyles.muted}>Phone</Text>
            <Text style={styles.value}>{user?.phone ?? '—'}</Text>
          </View>

          <View style={styles.row}>
            <Text style={commonStyles.muted}>Email</Text>
            <Text style={styles.value}>{user?.email ?? '—'}</Text>
          </View>

          <View style={styles.row}>
            <Text style={commonStyles.muted}>Partner Code</Text>
            <Text style={styles.value}>
              {profile?.employeeCode ?? 'Not assigned'}
            </Text>
          </View>

          <View style={styles.row}>
            <Text style={commonStyles.muted}>Vehicle</Text>
            <Text style={styles.value}>
              {[profile?.vehicleType, profile?.vehicleNumber]
                .filter(Boolean)
                .join(' • ') || 'Not listed'}
            </Text>
          </View>
        </View>

        <PrimaryButton
          testID="account-sign-out-button"
          label="Sign Out"
          variant="danger"
          onPress={() => setConfirmOpen(true)}
        />

        <BrandHorizonFooter />
      </ScrollView>

      <ConfirmModal
        visible={confirmOpen}
        title="Sign Out"
        message="Are you sure you want to sign out of Organic HILLS Delivery?"
        confirmLabel="Sign Out"
        variant="danger"
        loading={signingOut}
        onConfirm={() => void handleConfirmLogout()}
        onCancel={() => {
          if (!logoutLockRef.current) setConfirmOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  meterRow: {
    flexDirection: 'row',
    gap: 10,
  },
  meterCard: {
    flex: 1,
    gap: 4,
  },
  meterValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
  },
  meterValueAmber: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.brown,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  row: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
    gap: 2,
  },
  value: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
});
