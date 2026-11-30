import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CustomerApprovalStatus } from '@milkmania/shared';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BrandHeader,
  PrimaryButton,
  StateView,
  StatusPill,
} from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { useAuth } from '../lib/auth-context';
import { consumerApi } from '../lib/consumer-api';
import { CONSUMER_COPY, sanitizePlainText } from '../lib/copy';
import {
  formatBalanceLabel,
  formatInrFromMinor,
  formatIstDateLabel,
  formatLitresFromMl,
  getTodayIst,
} from '../lib/format';
import type {
  BalanceSummary,
  CalendarMonthResponse,
  PromoBanner,
} from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

export function HomeScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const todayIst = useMemo(() => getTodayIst(), []);
  const [yearNum, monthNum] = useMemo(() => {
    const parts = todayIst.split('-');
    return [Number(parts[0] ?? 2026), Number(parts[1] ?? 11)];
  }, [todayIst]);

  const [banners, setBanners] = useState<PromoBanner[]>([]);
  const [monthData, setMonthData] = useState<CalendarMonthResponse | null>(null);
  const [balanceSummary, setBalanceSummary] = useState<BalanceSummary | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHome = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [bannerRes, calRes, payRes] = await Promise.all([
          consumerApi.getPromoBanners(),
          consumerApi.getCalendarMonth(yearNum, monthNum),
          consumerApi.getMyPayments({ page: 1, limit: 1 }),
        ]);
        setBanners(bannerRes.items);
        setMonthData(calRes);
        setBalanceSummary(payRes.balanceSummary);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? sanitizePlainText(err.userMessage)
            : 'Could not load your home summary right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [monthNum, yearNum],
  );

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  const profile = user?.customerProfile;
  const todayEntry = useMemo(
    () => monthData?.days.find((d) => d.date === todayIst) ?? null,
    [monthData, todayIst],
  );
  const balanceInfo = formatBalanceLabel(
    balanceSummary?.balanceMinor ?? profile?.balanceMinor ?? 0,
  );
  const isAssigned =
    Boolean(profile?.zoneId) && Boolean(profile?.assignedDeliveryBoyId);

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadHome(true)}
            tintColor={colors.primary}
          />
        }
      >
        <BrandHeader
          title={`Namaste, ${user?.fullName ?? 'Customer'}`}
          compact
        />

        {profile?.approvalStatus === CustomerApprovalStatus.PENDING_APPROVAL ? (
          <View style={commonStyles.warningBanner}>
            <Text style={commonStyles.warningBannerText}>
              {CONSUMER_COPY.pendingApprovalNotice}
            </Text>
          </View>
        ) : profile?.approvalStatus === CustomerApprovalStatus.REJECTED ? (
          <View style={commonStyles.errorBanner}>
            <Text style={commonStyles.errorBannerText}>
              {CONSUMER_COPY.rejectedNotice}
            </Text>
          </View>
        ) : null}

        <View style={commonStyles.card}>
          <View style={styles.rowBetween}>
            <Text style={commonStyles.sectionTitle}>Delivery Coverage</Text>
            <StatusPill
              label={isAssigned ? 'Area & Partner Matched' : 'Area Pending'}
              tone={isAssigned ? 'success' : 'warning'}
            />
          </View>
          <Text style={[commonStyles.subtitle, styles.subTop]}>
            {isAssigned
              ? 'Your address is inside an active delivery area and matched with a delivery partner.'
              : 'Our team will confirm your delivery area and partner for your address shortly.'}
          </Text>
        </View>

        {loading && !monthData ? (
          <StateView
            mode="loading"
            title="Loading your dairy home"
            message="Checking today's milk, account balance, and offers..."
          />
        ) : error && !monthData ? (
          <StateView
            mode="error"
            title="Could not load home"
            message={error}
            actionLabel="Try Again"
            onAction={() => void loadHome()}
          />
        ) : (
          <>
            <View style={commonStyles.card}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={commonStyles.muted}>Account Balance</Text>
                  <Text testID="home-balance-label" style={styles.balanceText}>
                    {balanceInfo.label}
                  </Text>
                </View>
                <StatusPill
                  label={
                    balanceInfo.tone === 'due'
                      ? 'Payment due'
                      : balanceInfo.tone === 'credit'
                        ? 'Advance credit'
                        : 'All clear'
                  }
                  tone={
                    balanceInfo.tone === 'due'
                      ? 'warning'
                      : balanceInfo.tone === 'credit'
                        ? 'success'
                        : 'neutral'
                  }
                />
              </View>
              <View style={styles.actionGap}>
                <PrimaryButton
                  testID="home-pay-now-button"
                  label="Pay Now / Upload Screenshot"
                  onPress={() => navigation.navigate('Payments')}
                />
              </View>
            </View>

            <View style={commonStyles.card}>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={commonStyles.muted}>
                    Today&apos;s Milk • {formatIstDateLabel(todayIst)}
                  </Text>
                  <Text testID="home-today-milk" style={styles.milkValue}>
                    {todayEntry?.onLeave
                      ? 'Away today (0 L)'
                      : formatLitresFromMl(todayEntry?.totalLitresMl ?? 0)}
                  </Text>
                </View>
                <StatusPill
                  label={
                    todayEntry?.onLeave
                      ? 'On leave'
                      : todayEntry?.source === 'OVERRIDE'
                        ? 'Adjusted'
                        : 'Scheduled'
                  }
                  tone={
                    todayEntry?.onLeave
                      ? 'warning'
                      : todayEntry?.source === 'OVERRIDE'
                        ? 'info'
                        : 'success'
                  }
                />
              </View>

              {todayEntry && todayEntry.items.length > 0 ? (
                <View style={styles.pouchChips}>
                  {todayEntry.items.map((item) => (
                    <View key={item.milkPouchId} style={styles.pouchChip}>
                      <Text style={styles.pouchChipText}>
                        {item.pouchName} × {item.quantity}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}

              <View style={styles.actionGap}>
                <PrimaryButton
                  testID="home-adjust-milk-button"
                  label="Open Milk Plan & Calendar"
                  variant="outline"
                  onPress={() => navigation.navigate('MilkPlan')}
                />
              </View>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={commonStyles.sectionTitle}>
                Fresh Farm Specials
              </Text>
              <Text style={commonStyles.muted}>
                Ghee, butter, and seasonal extras
              </Text>
            </View>

            {banners.length === 0 ? (
              <View style={commonStyles.card}>
                <Text style={commonStyles.subtitle}>
                  Explore pure farm ghee and dairy extras in the Extras tab.
                </Text>
                <View style={styles.actionGap}>
                  <PrimaryButton
                    label="Browse Extras"
                    variant="outline"
                    onPress={() => navigation.navigate('Extras')}
                  />
                </View>
              </View>
            ) : (
              banners.map((banner) => (
                <View
                  key={banner.id}
                  testID={`promo-banner-${banner.id}`}
                  style={[commonStyles.card, styles.bannerCard]}
                >
                  <StatusPill label="Special Offer" tone="info" />
                  <Text style={styles.bannerTitle}>
                    {sanitizePlainText(banner.title)}
                  </Text>
                  {banner.subtitle ? (
                    <Text style={commonStyles.subtitle}>
                      {sanitizePlainText(banner.subtitle)}
                    </Text>
                  ) : null}
                  {banner.targetProduct ? (
                    <Text style={styles.bannerPrice}>
                      {banner.targetProduct.name} •{' '}
                      {banner.targetProduct.unitLabel} •{' '}
                      {formatInrFromMinor(banner.targetProduct.priceMinor)}
                    </Text>
                  ) : null}
                  <PrimaryButton
                    testID={`promo-order-btn-${banner.id}`}
                    label="Order Now"
                    onPress={() =>
                      navigation.navigate('Extras', {
                        preselectProductId: banner.targetProductId ?? undefined,
                      })
                    }
                  />
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  subTop: {
    marginTop: 8,
    lineHeight: 18,
  },
  balanceText: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.brown,
    marginTop: 2,
  },
  milkValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primary,
    marginTop: 2,
  },
  pouchChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  pouchChip: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  pouchChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  actionGap: {
    marginTop: 12,
  },
  sectionHeader: {
    marginTop: 4,
    gap: 2,
  },
  bannerCard: {
    backgroundColor: colors.brownSoft,
    borderColor: '#E8D8C8',
    gap: 8,
  },
  bannerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.brown,
  },
  bannerPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
});
