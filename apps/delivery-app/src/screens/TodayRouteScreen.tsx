import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StateView, StatusPill } from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { sanitizePlainText } from '../lib/copy';
import { deliveryApi } from '../lib/delivery-api';
import {
  addDaysIst,
  formatIstDateLabel,
  formatLitresFromMl,
  getTodayIst,
  getTomorrowIst,
} from '../lib/format';
import type { DeliveryRouteResponse } from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

export function TodayRouteScreen() {
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIst);
  const [route, setRoute] = useState<DeliveryRouteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadRoute = useCallback(
    async (dateStr: string, isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data =
          dateStr === todayIst
            ? await deliveryApi.getTodayRoute()
            : await deliveryApi.getRouteByDate(dateStr);
        setRoute(data);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? sanitizePlainText(err.userMessage)
            : 'Could not load your delivery route right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [todayIst],
  );

  useEffect(() => {
    void loadRoute(selectedDate);
  }, [loadRoute, selectedDate]);

  const filteredDeliveries = useMemo(() => {
    const stops = route?.deliveries ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return stops;
    return stops.filter((stop) => {
      return (
        stop.fullName.toLowerCase().includes(q) ||
        stop.phone.toLowerCase().includes(q) ||
        stop.addressLine.toLowerCase().includes(q) ||
        (stop.zone?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [route, search]);

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadRoute(selectedDate, true)}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={commonStyles.title}>Delivery Route</Text>
            <Text style={commonStyles.subtitle}>
              {formatIstDateLabel(selectedDate)}
              {selectedDate === todayIst
                ? ' • Today'
                : selectedDate === tomorrowIst
                  ? ' • Tomorrow'
                  : ''}
            </Text>
          </View>
          <StatusPill label="Active Route" tone="success" />
        </View>

        <View style={styles.dateBar}>
          <Pressable
            testID="route-prev-day"
            style={styles.dateChip}
            onPress={() => setSelectedDate((prev) => addDaysIst(prev, -1))}
          >
            <Text style={styles.dateChipText}>Previous</Text>
          </Pressable>
          <Pressable
            testID="route-today-day"
            style={[
              styles.dateChip,
              selectedDate === todayIst && styles.dateChipActive,
            ]}
            onPress={() => setSelectedDate(todayIst)}
          >
            <Text
              style={[
                styles.dateChipText,
                selectedDate === todayIst && styles.dateChipTextActive,
              ]}
            >
              Today
            </Text>
          </Pressable>
          <Pressable
            testID="route-tomorrow-day"
            style={[
              styles.dateChip,
              selectedDate === tomorrowIst && styles.dateChipActive,
            ]}
            onPress={() => setSelectedDate(tomorrowIst)}
          >
            <Text
              style={[
                styles.dateChipText,
                selectedDate === tomorrowIst && styles.dateChipTextActive,
              ]}
            >
              Tomorrow
            </Text>
          </Pressable>
          <Pressable
            testID="route-next-day"
            style={styles.dateChip}
            onPress={() => setSelectedDate((prev) => addDaysIst(prev, 1))}
          >
            <Text style={styles.dateChipText}>Next</Text>
          </Pressable>
        </View>

        {loading && !route ? (
          <StateView
            mode="loading"
            title="Loading route"
            message="Fetching today's customer quantities and milk totals..."
          />
        ) : error && !route ? (
          <StateView
            mode="error"
            title="Could not load route"
            message={error}
            actionLabel="Try Again"
            onAction={() => void loadRoute(selectedDate)}
          />
        ) : route ? (
          <>
            <View style={styles.summaryGrid}>
              <View style={[commonStyles.card, styles.summaryCard]}>
                <Text style={commonStyles.muted}>Total Milk Needed</Text>
                <Text testID="route-total-litres" style={styles.summaryValue}>
                  {formatLitresFromMl(route.totalLitresMl)}
                </Text>
                <Text style={commonStyles.subtitle}>
                  {route.totalPouches} pouches total
                </Text>
              </View>

              <View style={[commonStyles.card, styles.summaryCard]}>
                <Text style={commonStyles.muted}>Customer Stops</Text>
                <Text testID="route-active-count" style={styles.summaryValue}>
                  {route.activeCustomerCount}
                </Text>
                <Text style={commonStyles.subtitle}>
                  {route.skippedOnLeaveCount} away on leave
                </Text>
              </View>
            </View>

            <View style={commonStyles.card}>
              <Text style={commonStyles.sectionTitle}>Milk Pouch Summary</Text>
              {route.totalsByPouch.length === 0 ? (
                <Text style={[commonStyles.subtitle, styles.emptyPouchText]}>
                  No milk pouches scheduled for this date.
                </Text>
              ) : (
                <View style={styles.pouchSummaryList}>
                  {route.totalsByPouch.map((pouch) => (
                    <View key={pouch.milkPouchId} style={styles.pouchRow}>
                      <View>
                        <Text style={styles.pouchName}>{pouch.name}</Text>
                        <Text style={commonStyles.muted}>
                          {formatLitresFromMl(pouch.volumeMl)} per pouch
                        </Text>
                      </View>
                      <View style={styles.pouchRight}>
                        <Text style={styles.pouchQty}>
                          {pouch.totalQuantity} pouches
                        </Text>
                        <Text style={commonStyles.muted}>
                          {formatLitresFromMl(pouch.totalVolumeMl)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <TextInput
              testID="route-search-input"
              value={search}
              onChangeText={setSearch}
              placeholder="Search customer, phone, or area"
              placeholderTextColor={colors.textMuted}
              style={commonStyles.input}
            />

            {filteredDeliveries.length === 0 ? (
              <StateView
                mode="empty"
                title="No deliveries to show"
                message={
                  search.trim()
                    ? 'No customer stops matched your search.'
                    : 'All assigned customers are either away on leave or have zero milk scheduled for this date.'
                }
              />
            ) : (
              filteredDeliveries.map((stop) => (
                <View
                  key={stop.customerId}
                  testID={`delivery-stop-${stop.customerId}`}
                  style={commonStyles.card}
                >
                  <View style={styles.stopHeader}>
                    <View style={styles.stopTitleWrap}>
                      <Text style={styles.stopName}>{stop.fullName}</Text>
                      <Text style={commonStyles.subtitle}>{stop.phone}</Text>
                    </View>
                    <View style={styles.stopPills}>
                      {stop.source === 'OVERRIDE' ? (
                        <StatusPill label="Changed for today" tone="warning" />
                      ) : null}
                      {stop.zone ? (
                        <StatusPill label={stop.zone.name} tone="info" />
                      ) : null}
                    </View>
                  </View>

                  <Text style={styles.stopAddress}>{stop.addressLine}</Text>
                  {stop.landmark ? (
                    <Text style={commonStyles.muted}>
                      Landmark: {stop.landmark}
                    </Text>
                  ) : null}

                  <View style={styles.stopItemsWrap}>
                    {stop.items.map((item) => (
                      <View
                        key={item.milkPouchId}
                        style={styles.stopItemBadge}
                      >
                        <Text style={styles.stopItemText}>
                          {item.pouchName} × {item.quantity}
                        </Text>
                      </View>
                    ))}
                    <Text style={styles.stopTotalLitres}>
                      Total: {formatLitresFromMl(stop.totalLitresMl)}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateBar: {
    flexDirection: 'row',
    gap: 8,
  },
  dateChip: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 9,
    alignItems: 'center',
  },
  dateChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  dateChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  dateChipTextActive: {
    color: '#FFFFFF',
  },
  summaryGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryCard: {
    flex: 1,
    gap: 4,
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primary,
  },
  emptyPouchText: {
    marginTop: 8,
  },
  pouchSummaryList: {
    marginTop: 10,
    gap: 10,
  },
  pouchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
  },
  pouchName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  pouchRight: {
    alignItems: 'flex-end',
  },
  pouchQty: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.brown,
  },
  stopHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  stopTitleWrap: {
    flex: 1,
    gap: 2,
  },
  stopName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  stopPills: {
    alignItems: 'flex-end',
    gap: 4,
  },
  stopAddress: {
    marginTop: 8,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  stopItemsWrap: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  stopItemBadge: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  stopItemText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  stopTotalLitres: {
    marginLeft: 'auto',
    fontSize: 13,
    fontWeight: '700',
    color: colors.brown,
  },
});
