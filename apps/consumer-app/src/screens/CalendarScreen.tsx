import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CustomerApprovalStatus } from '@milkmania/shared';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  PrimaryButton,
  StateView,
  StatusPill,
  StepperControl,
} from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { consumerApi } from '../lib/consumer-api';
import { CONSUMER_COPY, sanitizePlainText } from '../lib/copy';
import { resolveApiMediaUrl } from '../lib/env';
import {
  compareIstDates,
  formatInrFromMinor,
  formatIstDateLabel,
  formatLitresFromMl,
  getIstMonthLabel,
  getTodayIst,
  isValidIstDateString,
} from '../lib/format';
import type {
  CalendarMonthResponse,
  EffectiveCalendarDay,
  LeaveRange,
  MilkPouch,
} from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

export function CalendarScreen() {
  const todayIst = useMemo(() => getTodayIst(), []);
  const [initialYear, initialMonth] = useMemo(() => {
    const parts = todayIst.split('-');
    return [Number(parts[0] ?? 2026), Number(parts[1] ?? 11)];
  }, [todayIst]);

  const [year, setYear] = useState(initialYear);
  const [month, setMonth] = useState(initialMonth);
  const [pouches, setPouches] = useState<MilkPouch[]>([]);
  const [planQty, setPlanQty] = useState<Record<string, number>>({});
  const [frequency, setFrequency] = useState<
    'DAILY' | 'ALTERNATE_DAYS' | 'WEEKDAYS' | 'EVERY_N_DAYS'
  >('DAILY');
  const [monthData, setMonthData] = useState<CalendarMonthResponse | null>(null);
  const [leaves, setLeaves] = useState<LeaveRange[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [savingPlan, setSavingPlan] = useState(false);
  const planLockRef = useRef(false);

  const [selectedDay, setSelectedDay] = useState<EffectiveCalendarDay | null>(
    null,
  );
  const [dayQty, setDayQty] = useState<Record<string, number>>({});
  const [savingDay, setSavingDay] = useState(false);
  const dayLockRef = useRef(false);

  const [leaveStart, setLeaveStart] = useState(todayIst);
  const [leaveEnd, setLeaveEnd] = useState(todayIst);
  const [leaveReason, setLeaveReason] = useState('');
  const [savingLeave, setSavingLeave] = useState(false);
  const leaveLockRef = useRef(false);

  const loadCalendar = useCallback(
    async (y: number, m: number, isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [pouchRes, planRes, monthRes, leaveRes] = await Promise.all([
          consumerApi.getMilkPouches(),
          consumerApi.getMyPlan(),
          consumerApi.getCalendarMonth(y, m),
          consumerApi.getLeaves(),
        ]);
        setPouches(pouchRes.items);
        const nextPlan: Record<string, number> = {};
        for (const p of pouchRes.items) {
          nextPlan[p.id] = 0;
        }
        for (const item of planRes.items) {
          nextPlan[item.milkPouchId] = item.quantity;
        }
        setPlanQty(nextPlan);
        setMonthData(monthRes);
        setLeaves(leaveRes.items);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? sanitizePlainText(err.userMessage)
            : 'Could not load your milk schedule right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadCalendar(year, month);
  }, [loadCalendar, month, year]);

  const shiftMonth = (delta: number) => {
    setNotice(null);
    let nextMonth = month + delta;
    let nextYear = year;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setYear(nextYear);
    setMonth(nextMonth);
  };

  const handleSaveDefaultPlan = async () => {
    if (planLockRef.current) return;
    planLockRef.current = true;
    setSavingPlan(true);
    setError(null);
    setNotice(null);
    try {
      const items = pouches
        .map((p) => ({
          milkPouchId: p.id,
          quantity: planQty[p.id] ?? 0,
        }))
        .filter((item) => item.quantity > 0);
      await consumerApi.updateMyPlan(
        items,
        frequency,
        frequency === 'EVERY_N_DAYS'
          ? { intervalDays: 3, anchorDate: todayIst }
          : frequency === 'ALTERNATE_DAYS'
            ? { anchorDate: todayIst }
            : frequency === 'WEEKDAYS'
              ? { weekdays: [1, 2, 3, 4, 5] }
              : null,
      );
      setNotice('Milk subscription plan saved.');
      await loadCalendar(year, month, true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not update your daily milk plan.',
      );
    } finally {
      planLockRef.current = false;
      setSavingPlan(false);
    }
  };

  const openDayModal = (day: EffectiveCalendarDay) => {
    const map: Record<string, number> = {};
    for (const p of pouches) {
      map[p.id] = 0;
    }
    for (const item of day.items) {
      map[item.milkPouchId] = item.quantity;
    }
    setDayQty(map);
    setSelectedDay(day);
  };

  const handleSaveDayOverride = async (mode: 'save' | 'skip' | 'reset') => {
    if (!selectedDay || dayLockRef.current) return;
    if ((mode === 'save' || mode === 'skip') && pouches.length === 0) {
      setError('No active milk sizes are available right now.');
      return;
    }
    dayLockRef.current = true;
    setSavingDay(true);
    setError(null);
    setNotice(null);

    try {
      let items: Array<{ milkPouchId: string; quantity: number }> = [];
      if (mode === 'save') {
        const nonZero = pouches
          .map((p) => ({
            milkPouchId: p.id,
            quantity: dayQty[p.id] ?? 0,
          }))
          .filter((entry) => entry.quantity > 0);
        if (nonZero.length > 0) {
          items = nonZero;
        } else if (pouches[0]) {
          items = [{ milkPouchId: pouches[0].id, quantity: 0 }];
        }
      } else if (mode === 'skip') {
        if (pouches[0]) {
          items = [{ milkPouchId: pouches[0].id, quantity: 0 }];
        }
      } else {
        items = [];
      }

      await consumerApi.upsertOverride(selectedDay.date, items);
      setSelectedDay(null);
      setNotice(
        mode === 'reset'
          ? 'Day changed back to your regular daily plan.'
          : mode === 'skip'
            ? 'Milk delivery skipped for that day.'
            : 'Milk quantity updated for that day.',
      );
      await loadCalendar(year, month, true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not update this date right now.',
      );
    } finally {
      dayLockRef.current = false;
      setSavingDay(false);
    }
  };

  const handleCreateLeave = async () => {
    if (leaveLockRef.current) return;
    setError(null);
    setNotice(null);

    const startTrim = leaveStart.trim();
    const endTrim = leaveEnd.trim();
    if (!isValidIstDateString(startTrim) || !isValidIstDateString(endTrim)) {
      setError('Please enter valid dates in YYYY-MM-DD format.');
      return;
    }
    if (compareIstDates(startTrim, endTrim) > 0) {
      setError('The end date cannot be earlier than the start date.');
      return;
    }

    leaveLockRef.current = true;
    setSavingLeave(true);
    try {
      await consumerApi.createLeave({
        startDate: startTrim,
        endDate: endTrim,
        reason: leaveReason.trim() || null,
      });
      setLeaveReason('');
      setNotice(
        `Away dates saved (${formatIstDateLabel(startTrim)} to ${formatIstDateLabel(endTrim)}). ${CONSUMER_COPY.awayRuleNotice}`,
      );
      await loadCalendar(year, month, true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not save your away dates right now.',
      );
    } finally {
      leaveLockRef.current = false;
      setSavingLeave(false);
    }
  };

  const handleCancelLeave = async (leaveId: string) => {
    if (leaveLockRef.current) return;
    leaveLockRef.current = true;
    setSavingLeave(true);
    setError(null);
    setNotice(null);
    try {
      await consumerApi.deleteLeave(leaveId);
      setNotice('Away dates cancelled.');
      await loadCalendar(year, month, true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not cancel away dates right now.',
      );
    } finally {
      leaveLockRef.current = false;
      setSavingLeave(false);
    }
  };

  const isApproved =
    monthData?.approvalStatus === CustomerApprovalStatus.APPROVED;

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadCalendar(year, month, true)}
            tintColor={colors.primary}
          />
        }
      >
        <View>
          <Text style={commonStyles.title}>Milk Plan &amp; Calendar</Text>
          <Text style={commonStyles.subtitle}>
            Set your daily milk pouches, adjust specific dates, or mark away
            days.
          </Text>
        </View>

        {error ? (
          <View style={commonStyles.errorBanner}>
            <Text style={commonStyles.errorBannerText}>{error}</Text>
          </View>
        ) : null}

        {notice ? (
          <View style={commonStyles.successBanner}>
            <Text style={commonStyles.successBannerText}>{notice}</Text>
          </View>
        ) : null}

        {loading && !monthData ? (
          <StateView
            mode="loading"
            title="Loading calendar"
            message="Fetching your milk pouches, daily plan, and away dates..."
          />
        ) : (
          <>
            {monthData && !isApproved ? (
              <View style={commonStyles.warningBanner}>
                <Text style={commonStyles.warningBannerText}>
                  {CONSUMER_COPY.pendingApprovalNotice}
                </Text>
              </View>
            ) : null}

            <View style={commonStyles.card}>
              <Text style={commonStyles.sectionTitle}>Milk Subscription Plan</Text>
              <Text style={[commonStyles.subtitle, styles.subSpacing]}>
                Choose your delivery frequency and pouch quantities.
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {(
                  [
                    { key: 'DAILY', label: 'Daily' },
                    { key: 'ALTERNATE_DAYS', label: 'Alternate Days' },
                    { key: 'WEEKDAYS', label: 'Mon–Fri' },
                    { key: 'EVERY_N_DAYS', label: 'Every 3 Days' },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.key}
                    onPress={() => setFrequency(opt.key)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: radii.pill,
                      borderWidth: 1,
                      borderColor: frequency === opt.key ? colors.primary : colors.border,
                      backgroundColor: frequency === opt.key ? colors.primary : colors.canvas,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: frequency === opt.key ? '#fff' : colors.textPrimary,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {pouches.length === 0 ? (
                <Text style={commonStyles.muted}>
                  No active milk sizes available right now.
                </Text>
              ) : (
                <View style={styles.pouchList}>
                  {pouches.map((pouch) => (
                    <View key={pouch.id} style={styles.pouchRow}>
                      {pouch.imageUrl ? (
                        <Image
                          source={{ uri: resolveApiMediaUrl(pouch.imageUrl) }}
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: radii.md,
                            marginRight: 10,
                            backgroundColor: colors.canvas,
                          }}
                          resizeMode="cover"
                        />
                      ) : null}
                      <View style={styles.pouchInfo}>
                        <Text style={styles.pouchTitle}>{pouch.name}</Text>
                        <Text style={commonStyles.muted}>
                          {formatLitresFromMl(pouch.volumeMl)} •{' '}
                          {pouch.priceFormatted}
                        </Text>
                      </View>
                      <StepperControl
                        value={planQty[pouch.id] ?? 0}
                        decrementTestID={`plan-dec-${pouch.id}`}
                        incrementTestID={`plan-inc-${pouch.id}`}
                        valueTestID={`plan-qty-${pouch.id}`}
                        onDecrement={() =>
                          setPlanQty((prev) => ({
                            ...prev,
                            [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                          }))
                        }
                        onIncrement={() =>
                          setPlanQty((prev) => ({
                            ...prev,
                            [pouch.id]: Math.min(
                              100,
                              (prev[pouch.id] ?? 0) + 1,
                            ),
                          }))
                        }
                      />
                    </View>
                  ))}
                </View>
              )}

              <View style={styles.btnGap}>
                <PrimaryButton
                  testID="save-daily-plan-button"
                  label={savingPlan ? 'Saving...' : 'Save Daily Plan'}
                  loading={savingPlan}
                  disabled={!isApproved}
                  onPress={handleSaveDefaultPlan}
                />
              </View>
            </View>

            {monthData ? (
              <View style={commonStyles.card}>
                <View style={styles.monthHeader}>
                  <Pressable
                    testID="calendar-prev-month"
                    style={styles.monthNavBtn}
                    onPress={() => shiftMonth(-1)}
                  >
                    <Text style={styles.monthNavText}>Prev</Text>
                  </Pressable>
                  <Text style={commonStyles.sectionTitle}>
                    {getIstMonthLabel(monthData.year, monthData.month)}
                  </Text>
                  <Pressable
                    testID="calendar-next-month"
                    style={styles.monthNavBtn}
                    onPress={() => shiftMonth(1)}
                  >
                    <Text style={styles.monthNavText}>Next</Text>
                  </Pressable>
                </View>

                <View style={styles.monthStats}>
                  <View style={styles.statBox}>
                    <Text style={commonStyles.muted}>Monthly Milk</Text>
                    <Text style={styles.statVal}>
                      {formatLitresFromMl(monthData.summary.totalLitresMl)}
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={commonStyles.muted}>Est. Bill</Text>
                    <Text style={styles.statVal}>
                      {formatInrFromMinor(
                        monthData.summary.totalEstimatedAmountMinor,
                      )}
                    </Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={commonStyles.muted}>Away Days</Text>
                    <Text style={styles.statVal}>
                      {monthData.summary.leaveDaysCount}
                    </Text>
                  </View>
                </View>

                <Text style={[commonStyles.muted, styles.tapHint]}>
                  Tap any day to change milk quantity or skip delivery for that
                  day.
                </Text>

                <View style={styles.dayGrid}>
                  {monthData.days.map((day) => {
                    const dayNum = day.date.slice(8, 10);
                    const isOverride = day.source === 'OVERRIDE';
                    const isLeave = day.onLeave;
                    return (
                      <Pressable
                        key={day.date}
                        testID={`calendar-day-${day.date}`}
                        disabled={!isApproved || isLeave}
                        onPress={() => openDayModal(day)}
                        style={[
                          styles.dayCell,
                          isLeave && styles.dayCellLeave,
                          isOverride && styles.dayCellOverride,
                        ]}
                      >
                        <Text style={styles.dayNum}>{dayNum}</Text>
                        <Text style={styles.dayLitres}>
                          {isLeave
                            ? 'Away'
                            : formatLitresFromMl(day.totalLitresMl)}
                        </Text>
                        {isOverride ? (
                          <Text style={styles.dayTag}>Changed</Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View style={commonStyles.card}>
              <Text style={commonStyles.sectionTitle}>
                Away / Out-of-Town Dates
              </Text>
              <Text style={[commonStyles.subtitle, styles.subSpacing]}>
                {CONSUMER_COPY.awayRuleNotice}
              </Text>

              <View style={styles.dateInputsRow}>
                <View style={styles.flex}>
                  <Text style={commonStyles.label}>Start Date</Text>
                  <TextInput
                    testID="leave-start-input"
                    value={leaveStart}
                    onChangeText={setLeaveStart}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={commonStyles.input}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={commonStyles.label}>End Date</Text>
                  <TextInput
                    testID="leave-end-input"
                    value={leaveEnd}
                    onChangeText={setLeaveEnd}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    style={commonStyles.input}
                  />
                </View>
              </View>

              <View style={styles.reasonGap}>
                <Text style={commonStyles.label}>Note (Optional)</Text>
                <TextInput
                  testID="leave-reason-input"
                  value={leaveReason}
                  onChangeText={setLeaveReason}
                  placeholder="e.g. Family trip"
                  placeholderTextColor={colors.textMuted}
                  style={commonStyles.input}
                />
              </View>

              <PrimaryButton
                testID="create-leave-button"
                label={savingLeave ? 'Saving...' : 'Mark Away Dates'}
                loading={savingLeave}
                disabled={!isApproved}
                onPress={handleCreateLeave}
              />

              <View style={styles.leavesList}>
                {leaves.filter((l) => !l.isCancelled).length === 0 ? (
                  <Text style={commonStyles.muted}>
                    No upcoming away dates marked.
                  </Text>
                ) : (
                  leaves
                    .filter((l) => !l.isCancelled)
                    .map((leave) => (
                      <View
                        key={leave.id}
                        testID={`leave-card-${leave.id}`}
                        style={styles.leaveCard}
                      >
                        <View style={styles.leaveInfo}>
                          <Text style={styles.leaveDates}>
                            {formatIstDateLabel(leave.startDate)} to{' '}
                            {formatIstDateLabel(leave.endDate)}
                          </Text>
                          {leave.reason ? (
                            <Text style={commonStyles.muted}>
                              {sanitizePlainText(leave.reason)}
                            </Text>
                          ) : null}
                        </View>
                        <StatusPill label="Away" tone="warning" />
                        <Pressable
                          testID={`cancel-leave-${leave.id}`}
                          onPress={() => void handleCancelLeave(leave.id)}
                          style={styles.cancelLeaveBtn}
                        >
                          <Text style={styles.cancelLeaveText}>Cancel</Text>
                        </Pressable>
                      </View>
                    ))
                )}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(selectedDay)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedDay(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={commonStyles.title}>
              {selectedDay
                ? formatIstDateLabel(selectedDay.date)
                : 'Adjust Day'}
            </Text>
            <Text style={commonStyles.subtitle}>
              Change milk pouches for this date only.
            </Text>

            {pouches.length === 0 ? (
              <Text style={commonStyles.muted}>
                No active milk sizes are available right now.
              </Text>
            ) : (
              <View style={styles.pouchList}>
                {pouches.map((pouch) => (
                  <View key={pouch.id} style={styles.pouchRow}>
                    <View style={styles.pouchInfo}>
                      <Text style={styles.pouchTitle}>{pouch.name}</Text>
                      <Text style={commonStyles.muted}>
                        {pouch.priceFormatted}
                      </Text>
                    </View>
                    <StepperControl
                      value={dayQty[pouch.id] ?? 0}
                      decrementTestID={`override-dec-${pouch.id}`}
                      incrementTestID={`override-inc-${pouch.id}`}
                      valueTestID={`override-qty-${pouch.id}`}
                      onDecrement={() =>
                        setDayQty((prev) => ({
                          ...prev,
                          [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                        }))
                      }
                      onIncrement={() =>
                        setDayQty((prev) => ({
                          ...prev,
                          [pouch.id]: Math.min(100, (prev[pouch.id] ?? 0) + 1),
                        }))
                      }
                    />
                  </View>
                ))}
              </View>
            )}

            <PrimaryButton
              testID="save-day-override-button"
              label={savingDay ? 'Saving...' : 'Save Day Change'}
              loading={savingDay}
              disabled={pouches.length === 0}
              onPress={() => void handleSaveDayOverride('save')}
            />
            <PrimaryButton
              testID="skip-day-override-button"
              label="Skip This Day (0 Milk)"
              variant="secondary"
              disabled={savingDay || pouches.length === 0}
              onPress={() => void handleSaveDayOverride('skip')}
            />
            <PrimaryButton
              testID="reset-day-override-button"
              label="Use Regular Daily Plan"
              variant="outline"
              disabled={savingDay}
              onPress={() => void handleSaveDayOverride('reset')}
            />
            <PrimaryButton
              label="Close"
              variant="outline"
              disabled={savingDay}
              onPress={() => setSelectedDay(null)}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  subSpacing: {
    marginTop: 4,
    marginBottom: 10,
  },
  pouchList: {
    gap: 10,
  },
  pouchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
    gap: 8,
  },
  pouchInfo: {
    flex: 1,
    gap: 2,
  },
  pouchTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  btnGap: {
    marginTop: 14,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  monthNavBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.subtle,
  },
  monthNavText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  monthStats: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  statBox: {
    flex: 1,
    backgroundColor: colors.canvas,
    borderRadius: radii.md,
    padding: 10,
    gap: 2,
  },
  statVal: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.primary,
  },
  tapHint: {
    marginBottom: 10,
  },
  dayGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  dayCell: {
    width: '18.5%',
    minWidth: 54,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
  },
  dayCellLeave: {
    backgroundColor: colors.warningSoft,
    borderColor: '#FDE68A',
  },
  dayCellOverride: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  dayNum: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  dayLitres: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  dayTag: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.primary,
  },
  dateInputsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  reasonGap: {
    marginBottom: 12,
  },
  leavesList: {
    marginTop: 14,
    gap: 8,
  },
  leaveCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.border,
  },
  leaveInfo: {
    flex: 1,
    gap: 2,
  },
  leaveDates: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cancelLeaveBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
    backgroundColor: colors.dangerSoft,
  },
  cancelLeaveText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 26, 19, 0.45)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: 10,
  },
});
