import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
import { resolveApiMediaUrl } from '../lib/env';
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
  const [prepaidPacks, setPrepaidPacks] = useState<
    Array<{
      id: string;
      title: string;
      subtitle?: string | null;
      badgeText?: string | null;
      litresIncluded: number;
      offerPriceFormatted: string;
      savingsFormatted: string;
    }>
  >([]);
  const [pincodeInput, setPincodeInput] = useState('');
  const [pincodeResult, setPincodeResult] = useState<{
    serviceable: boolean;
    message: string;
  } | null>(null);
  const [checkingPin, setCheckingPin] = useState(false);
  const [waitlistMsg, setWaitlistMsg] = useState<string | null>(null);
  const [buyingPackId, setBuyingPackId] = useState<string | null>(null);
  const [packMsg, setPackMsg] = useState<string | null>(null);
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
        const [bannerRes, calRes, payRes, packsRes] = await Promise.all([
          consumerApi.getPromoBanners(),
          consumerApi.getCalendarMonth(yearNum, monthNum),
          consumerApi.getMyPayments({ page: 1, limit: 1 }),
          consumerApi.getPrepaidPacks().catch(() => ({ items: [] })),
        ]);
        setBanners(bannerRes.items);
        setPrepaidPacks(packsRes.items ?? []);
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

  const handleCheckPincode = async () => {
    const pin = pincodeInput.trim();
    if (!/^\d{6}$/.test(pin)) {
      setPincodeResult({ serviceable: false, message: 'Enter a valid 6-digit pincode.' });
      return;
    }
    setCheckingPin(true);
    setWaitlistMsg(null);
    try {
      const res = await consumerApi.checkPincode(pin);
      setPincodeResult({
        serviceable: res.serviceable,
        message: res.serviceable
          ? `Available in ${res.areaName ? `${res.areaName}, ` : ''}${res.city ?? pin}!`
          : (res.message ?? 'Not available yet in this pincode. Join the waitlist below!'),
      });
    } catch {
      setPincodeResult({ serviceable: false, message: 'Could not check pincode right now.' });
    } finally {
      setCheckingPin(false);
    }
  };

  const handleJoinWaitlist = async () => {
    const pin = pincodeInput.trim();
    const phone = user?.phone ?? '';
    if (!/^\d{6}$/.test(pin) || !phone) return;
    try {
      await consumerApi.joinWaitlist({ pincode: pin, phone, fullName: user?.fullName });
      setWaitlistMsg('Added to waitlist! We will notify you once delivery opens in your area.');
    } catch {
      setWaitlistMsg('Could not join waitlist right now.');
    }
  };

  const handleBuyPrepaidPack = async (packId: string, title: string) => {
    if (buyingPackId) return;
    setBuyingPackId(packId);
    setPackMsg(null);
    try {
      await consumerApi.purchasePrepaidPack(packId, `app_pack_${packId}_${Date.now()}`);
      setPackMsg(`Activated "${title}"! Wallet credited.`);
      await loadHome(true);
    } catch (err) {
      setPackMsg(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not activate prepaid pack right now.',
      );
    } finally {
      setBuyingPackId(null);
    }
  };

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
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TextInput
              value={pincodeInput}
              onChangeText={setPincodeInput}
              placeholder="Check 6-digit pincode"
              placeholderTextColor={colors.textMuted}
              keyboardType="number-pad"
              maxLength={6}
              style={[commonStyles.input, { flex: 1 }]}
            />
            <Pressable
              onPress={() => void handleCheckPincode()}
              disabled={checkingPin}
              style={{
                backgroundColor: colors.primary,
                borderRadius: radii.md,
                paddingHorizontal: 14,
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
                {checkingPin ? '...' : 'Check'}
              </Text>
            </Pressable>
          </View>
          {pincodeResult ? (
            <View style={{ marginTop: 8, gap: 6 }}>
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: pincodeResult.serviceable ? colors.primary : colors.danger,
                }}
              >
                {pincodeResult.message}
              </Text>
              {!pincodeResult.serviceable && /^\d{6}$/.test(pincodeInput.trim()) ? (
                <Pressable
                  onPress={() => void handleJoinWaitlist()}
                  style={{
                    alignSelf: 'flex-start',
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    borderRadius: radii.pill,
                    borderWidth: 1,
                    borderColor: colors.primary,
                  }}
                >
                  <Text style={{ color: colors.primary, fontWeight: '700', fontSize: 12 }}>
                    Notify Me When Available
                  </Text>
                </Pressable>
              ) : null}
              {waitlistMsg ? <Text style={commonStyles.muted}>{waitlistMsg}</Text> : null}
            </View>
          ) : null}
        </View>

        {prepaidPacks.length > 0 ? (
          <View style={commonStyles.card}>
            <Text style={commonStyles.sectionTitle}>Prepaid Milk Saver Packs</Text>
            <Text style={[commonStyles.subtitle, styles.subTop]}>
              Lock in lower per-litre rates and credit your wallet instantly.
            </Text>
            {packMsg ? (
              <Text style={{ marginTop: 6, fontSize: 13, fontWeight: '600', color: colors.primary }}>
                {packMsg}
              </Text>
            ) : null}
            <View style={{ marginTop: 10, gap: 8 }}>
              {prepaidPacks.map((pack) => (
                <View
                  key={pack.id}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: radii.md,
                    padding: 12,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', fontSize: 14, color: colors.textPrimary }}>
                      {pack.title}
                    </Text>
                    <Text style={commonStyles.muted}>
                      {pack.litresIncluded}L • {pack.offerPriceFormatted} (Save {pack.savingsFormatted})
                    </Text>
                  </View>
                  <Pressable
                    disabled={buyingPackId === pack.id}
                    onPress={() => void handleBuyPrepaidPack(pack.id, pack.title)}
                    style={{
                      backgroundColor: colors.primary,
                      borderRadius: radii.pill,
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>
                      {buyingPackId === pack.id ? '...' : 'Buy Pack'}
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          </View>
        ) : null}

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
                  {banner.imageUrl ? (
                    <Image
                      source={{ uri: resolveApiMediaUrl(banner.imageUrl) }}
                      style={styles.bannerImage}
                      resizeMode="cover"
                    />
                  ) : null}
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
  bannerImage: {
    width: '100%',
    height: 130,
    borderRadius: radii.md,
    backgroundColor: colors.canvas,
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
