import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { STORE_TRANSLATIONS, type StoreLocale } from '@milkmania/shared';
import {
  BrandHeader,
  BrandHorizonFooter,
  ConfirmModal,
  PrimaryButton,
  StatusPill,
} from '../components/ui';
import { useAuth } from '../lib/auth-context';
import { consumerApi } from '../lib/consumer-api';
import { getApprovalStatusLabel } from '../lib/copy';
import { colors, commonStyles, radii } from '../theme';

export function AccountScreen() {
  const { user, logout } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [locale, setLocale] = useState<StoreLocale>('en');
  const [darkMode, setDarkMode] = useState(false);
  const [faqs, setFaqs] = useState<Array<{ id: string; category: string; question: string; answer: string }>>([]);
  const [faqQuery, setFaqQuery] = useState('');
  const logoutLockRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    consumerApi
      .getPublicFaqs()
      .then((res) => {
        if (mounted) setFaqs(res.items ?? []);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const filteredFaqs = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    if (!q) return faqs.slice(0, 6);
    return faqs.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q),
    );
  }, [faqs, faqQuery]);

  const t = STORE_TRANSLATIONS[locale];

  const profile = user?.customerProfile;
  const approvalLabel = profile
    ? getApprovalStatusLabel(profile.approvalStatus)
    : 'Active';
  const isAssigned =
    Boolean(profile?.zoneId) && Boolean(profile?.assignedDeliveryBoyId);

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
        <BrandHeader title={user?.fullName ?? 'My Account'} compact />

        <View style={commonStyles.card}>
          <View style={styles.headerRow}>
            <Text style={commonStyles.sectionTitle}>Profile Details</Text>
            <StatusPill
              label={approvalLabel}
              tone={
                profile?.approvalStatus === 'APPROVED'
                  ? 'success'
                  : profile?.approvalStatus === 'REJECTED'
                    ? 'danger'
                    : 'warning'
              }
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
            <Text style={commonStyles.muted}>Delivery Address</Text>
            <Text style={styles.value}>{profile?.addressLine ?? '—'}</Text>
          </View>

          {profile?.landmark ? (
            <View style={styles.row}>
              <Text style={commonStyles.muted}>Landmark</Text>
              <Text style={styles.value}>{profile.landmark}</Text>
            </View>
          ) : null}

          <View style={styles.row}>
            <Text style={commonStyles.muted}>Delivery Area Assignment</Text>
            <Text style={styles.value}>
              {isAssigned
                ? 'Assigned to active delivery area'
                : 'Area assignment pending'}
            </Text>
          </View>
        </View>

        {/* Preferences: Language (EN/GU/HI) & Light/Dark Theme */}
        <View style={[commonStyles.card, darkMode && styles.darkCard]}>
          <Text style={[commonStyles.sectionTitle, darkMode && styles.darkText]}>
            App Preferences
          </Text>
          <View style={styles.prefRow}>
            <Text style={[commonStyles.muted, darkMode && styles.darkMuted]}>
              Language
            </Text>
            <View style={styles.chipRow}>
              {(
                [
                  { code: 'en', label: 'English' },
                  { code: 'gu', label: 'ગુજરાતી' },
                  { code: 'hi', label: 'हिन्दी' },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.code}
                  style={[styles.chip, locale === item.code && styles.chipActive]}
                  onPress={() => setLocale(item.code)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      locale === item.code && styles.chipTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={styles.prefRow}>
            <Text style={[commonStyles.muted, darkMode && styles.darkMuted]}>
              Theme
            </Text>
            <View style={styles.chipRow}>
              <Pressable
                style={[styles.chip, !darkMode && styles.chipActive]}
                onPress={() => setDarkMode(false)}
              >
                <Text style={[styles.chipText, !darkMode && styles.chipTextActive]}>
                  Light
                </Text>
              </Pressable>
              <Pressable
                style={[styles.chip, darkMode && styles.chipActive]}
                onPress={() => setDarkMode(true)}
              >
                <Text style={[styles.chipText, darkMode && styles.chipTextActive]}>
                  Dark
                </Text>
              </Pressable>
            </View>
          </View>
          <Text style={[commonStyles.muted, darkMode && styles.darkMuted]}>
            {t.farmStore} • {t.milkCalendar} • {t.billsHelp}
          </Text>
        </View>

        {/* Searchable Help Centre / FAQs */}
        <View style={[commonStyles.card, darkMode && styles.darkCard]}>
          <Text style={[commonStyles.sectionTitle, darkMode && styles.darkText]}>
            Help Centre &amp; FAQs
          </Text>
          <TextInput
            value={faqQuery}
            onChangeText={setFaqQuery}
            placeholder="Search milk delivery, billing, or pause FAQs..."
            placeholderTextColor={colors.textMuted}
            style={[commonStyles.input, { marginTop: 8, marginBottom: 8 }]}
          />
          {filteredFaqs.length === 0 ? (
            <Text style={[commonStyles.muted, darkMode && styles.darkMuted]}>
              No matching help articles found.
            </Text>
          ) : (
            filteredFaqs.map((faq) => (
              <View key={faq.id} style={styles.row}>
                <Text style={[styles.value, darkMode && styles.darkText]}>
                  {faq.question}
                </Text>
                <Text style={[commonStyles.muted, darkMode && styles.darkMuted]}>
                  {faq.answer}
                </Text>
              </View>
            ))
          )}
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
        message="Are you sure you want to sign out of Organic HILLS?"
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
  prefRow: {
    marginTop: 10,
    gap: 6,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  chipTextActive: {
    color: '#ffffff',
  },
  darkCard: {
    backgroundColor: '#1E2421',
    borderColor: '#313B35',
  },
  darkText: {
    color: '#F3F6F4',
  },
  darkMuted: {
    color: '#A9B7AE',
  },
});
