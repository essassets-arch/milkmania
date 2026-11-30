import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BrandHeader,
  BrandHorizonFooter,
  ConfirmModal,
  PrimaryButton,
  StatusPill,
} from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { colors, commonStyles } from '../theme';

export function AccountScreen() {
  const { user, logout } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const logoutLockRef = useRef(false);

  const profile = user?.deliveryBoyProfile;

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
