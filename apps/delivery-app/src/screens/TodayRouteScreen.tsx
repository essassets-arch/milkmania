import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { hasAuthority } from '@milkmania/shared';
import { PrimaryButton, StateView, StatusPill } from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { useOptionalAuth } from '../lib/auth-context';
import { sanitizePlainText } from '../lib/copy';
import { deliveryApi } from '../lib/delivery-api';
import {
  addDaysIst,
  formatIstDateLabel,
  formatLitresFromMl,
  getTodayIst,
  getTomorrowIst,
} from '../lib/format';
import type { DeliveryRouteResponse, DeliveryStop } from '../lib/types';
import { colors, commonStyles, radii } from '../theme';

export function TodayRouteScreen() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const canMarkDelivered = hasAuthority(user?.effectiveAuthority, 'delivery_route', 'EDIT', user?.role);
  const canReportLeakage = hasAuthority(user?.effectiveAuthority, 'delivery_route', 'WRITE', user?.role);
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIst);
  const [route, setRoute] = useState<DeliveryRouteResponse | null>(null);
  const [orderedStops, setOrderedStops] = useState<DeliveryStop[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Straight-line reorder & apartment/society grouping state
  const [reorderMode, setReorderMode] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [newSocietyName, setNewSocietyName] = useState('');
  const [creatingSociety, setCreatingSociety] = useState(false);

  // 1-tap delivered + optional COD cash collection
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [codInputs, setCodInputs] = useState<Record<string, string>>({});
  const [codOpenFor, setCodOpenFor] = useState<string | null>(null);

  // Camera-only leakage claim modal
  const [leakageOpen, setLeakageOpen] = useState(false);
  const [wastedPouches, setWastedPouches] = useState('1');
  const [leakageNotes, setLeakageNotes] = useState('');
  const [capturedPhoto, setCapturedPhoto] = useState<{
    uri: string;
    mimeType?: string;
    fileName?: string;
  } | null>(null);
  const [submittingLeakage, setSubmittingLeakage] = useState(false);
  const [leakageError, setLeakageError] = useState<string | null>(null);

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
        setOrderedStops(data.deliveries ?? []);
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
    const stops = reorderMode ? orderedStops : (route?.deliveries ?? []);
    const q = search.trim().toLowerCase();
    if (!q) return stops;
    return stops.filter((stop) => {
      return (
        stop.fullName.toLowerCase().includes(q) ||
        stop.addressLine.toLowerCase().includes(q) ||
        (stop.zone?.name.toLowerCase().includes(q) ?? false) ||
        (stop.societyGroup?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [route, orderedStops, reorderMode, search]);

  const openGoogleMapsNavigation = (stop: DeliveryStop) => {
    if (stop.latitude != null && stop.longitude != null) {
      const url = `https://www.google.com/maps/dir/?api=1&destination=${stop.latitude},${stop.longitude}&travelmode=driving`;
      void Linking.openURL(url);
    } else {
      const query = encodeURIComponent(stop.addressLine);
      void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
    }
  };

  const computeDistanceMeters = (
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
  };

  const submitMarkDelivered = async (
    stop: DeliveryStop,
    coords?: { latitude: number; longitude: number },
  ) => {
    setMarkingId(stop.customerId);
    setBannerMsg(null);
    try {
      const codRs = Number(codInputs[stop.customerId] ?? '0') || 0;
      const codCollectedMinor = codRs > 0 ? Math.round(codRs * 100) : undefined;
      const res = await deliveryApi.markDelivered({
        customerId: stop.customerId,
        date: selectedDate,
        codCollectedMinor,
        deliveryLatitude: coords?.latitude,
        deliveryLongitude: coords?.longitude,
      });
      setCodOpenFor(null);
      setCodInputs((prev) => ({ ...prev, [stop.customerId]: '' }));
      const distNote =
        res.tooFarWarning && res.distanceMeters != null
          ? ` (Note: ${res.distanceMeters}m from pinned address)`
          : '';
      setBannerMsg(
        codCollectedMinor
          ? `Delivered to ${stop.fullName} (₹${codRs} cash recorded).${distNote}`
          : `Delivered to ${stop.fullName}.${distNote}`,
      );
      await loadRoute(selectedDate, true);
    } catch (err) {
      setBannerMsg(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not mark delivery right now.',
      );
    } finally {
      setMarkingId(null);
    }
  };

  const handleMarkDelivered = async (stop: DeliveryStop) => {
    if (markingId) return;
    let currentCoords: { latitude: number; longitude: number } | undefined;
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        currentCoords = {
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        };
      }
    } catch {
      currentCoords = undefined;
    }

    if (
      currentCoords &&
      stop.latitude != null &&
      stop.longitude != null
    ) {
      const dist = computeDistanceMeters(
        currentCoords.latitude,
        currentCoords.longitude,
        stop.latitude,
        stop.longitude,
      );
      if (dist > 200) {
        Alert.alert(
          'Far From Customer Address',
          `You appear to be ${dist}m away from ${stop.fullName}'s pinned location. Mark as delivered anyway?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Mark Delivered',
              onPress: () => void submitMarkDelivered(stop, currentCoords),
            },
          ],
        );
        return;
      }
    }

    await submitMarkDelivered(stop, currentCoords);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= orderedStops.length) return;
    const next = [...orderedStops];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    setOrderedStops(next);
  };

  const assignStopSociety = (customerId: string, groupId: string | null) => {
    const groupObj =
      (route?.societyGroups ?? []).find((g) => g.id === groupId) ?? null;
    setOrderedStops((prev) =>
      prev.map((s) =>
        s.customerId === customerId ? { ...s, societyGroup: groupObj } : s,
      ),
    );
  };

  const handleCreateSociety = async () => {
    const trimmed = newSocietyName.trim();
    if (trimmed.length < 2 || creatingSociety) return;
    setCreatingSociety(true);
    try {
      await deliveryApi.createSocietyGroup(
        trimmed,
        (route?.societyGroups?.length ?? 0) + 1,
      );
      setNewSocietyName('');
      setBannerMsg(`Created society group "${trimmed}".`);
      await loadRoute(selectedDate, true);
    } catch (err) {
      setBannerMsg(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not create society group.',
      );
    } finally {
      setCreatingSociety(false);
    }
  };

  const handleSaveSequence = async () => {
    if (savingOrder) return;
    setSavingOrder(true);
    setBannerMsg(null);
    try {
      await deliveryApi.updateSequence({
        customerOrders: orderedStops.map((s, idx) => ({
          customerId: s.customerId,
          societyGroupId: s.societyGroup?.id ?? null,
          routeSequenceOrder: idx + 1,
        })),
      });
      setReorderMode(false);
      setBannerMsg('Straight-line delivery sequence saved.');
      await loadRoute(selectedDate, true);
    } catch (err) {
      setBannerMsg(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not save route order.',
      );
    } finally {
      setSavingOrder(false);
    }
  };

  const handleCaptureCameraProof = async () => {
    setLeakageError(null);
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setLeakageError(
        'Camera permission is required. Leakage proof must be taken live with your camera.',
      );
      return;
    }
    // Live camera ONLY — gallery selection is intentionally disabled for 0-0 authenticity
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      const asset = result.assets[0];
      setCapturedPhoto({
        uri: asset.uri,
        mimeType: asset.mimeType ?? 'image/jpeg',
        fileName: asset.fileName ?? 'leakage-camera.jpg',
      });
    }
  };

  const handleSubmitLeakage = async () => {
    if (submittingLeakage) return;
    const count = Math.floor(Number(wastedPouches) || 0);
    if (count < 1) {
      setLeakageError('Enter at least 1 damaged/leaked pouch.');
      return;
    }
    if (!capturedPhoto) {
      setLeakageError('Take a live camera photo of the leaked pouch(es) first.');
      return;
    }
    setSubmittingLeakage(true);
    setLeakageError(null);
    try {
      await deliveryApi.submitLeakageClaim({
        date: selectedDate,
        wastedPouches: count,
        photoUri: capturedPhoto.uri,
        photoMimeType: capturedPhoto.mimeType,
        photoFileName: capturedPhoto.fileName,
        notes: leakageNotes,
      });
      setLeakageOpen(false);
      setCapturedPhoto(null);
      setWastedPouches('1');
      setLeakageNotes('');
      setBannerMsg(
        `Leakage proof for ${count} pouch(es) sent to Vendor & Admin for 0-0 approval.`,
      );
      await loadRoute(selectedDate, true);
    } catch (err) {
      setLeakageError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not submit leakage claim.',
      );
    } finally {
      setSubmittingLeakage(false);
    }
  };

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
          <StatusPill
            label={
              route?.substitutedOut
                ? 'On Leave'
                : (route?.coveringBoyCount ?? 0) > 0
                  ? 'Covering Leave'
                  : 'Active Route'
            }
            tone={
              route?.substitutedOut
                ? 'warning'
                : (route?.coveringBoyCount ?? 0) > 0
                  ? 'info'
                  : 'success'
            }
          />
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

        {bannerMsg ? (
          <View style={styles.feedbackBanner}>
            <Text style={styles.feedbackText}>{bannerMsg}</Text>
          </View>
        ) : null}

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
                {(route.deliveredCustomersCount ?? 0) > 0 ? (
                  <Text style={commonStyles.muted}>
                    {route.deliveredCustomersCount} delivered
                  </Text>
                ) : null}
              </View>
            </View>

            {/* Quick Action Bar: Straight-line Reorder + Live Camera Leakage Proof */}
            {canMarkDelivered || canReportLeakage ? (
              <View style={styles.actionRow}>
                {canMarkDelivered ? (
                  <Pressable
                    testID="route-toggle-reorder"
                    style={[
                      styles.actionButton,
                      reorderMode && styles.actionButtonActive,
                    ]}
                    onPress={() => {
                      setOrderedStops(route.deliveries ?? []);
                      setReorderMode((v) => !v);
                    }}
                  >
                    <Text
                      style={[
                        styles.actionButtonText,
                        reorderMode && styles.actionButtonTextActive,
                      ]}
                    >
                      {reorderMode ? 'Cancel Reorder' : 'Arrange Sequence'}
                    </Text>
                  </Pressable>
                ) : null}

                {canReportLeakage ? (
                  <Pressable
                    testID="route-report-leakage"
                    style={styles.leakageButton}
                    onPress={() => {
                      setLeakageError(null);
                      setLeakageOpen(true);
                    }}
                  >
                    <Text style={styles.leakageButtonText}>Report Leakage (Camera)</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {reorderMode ? (
              <View style={[commonStyles.card, styles.reorderPanel]}>
                <Text style={commonStyles.sectionTitle}>
                  Straight-Line Order & Apartment Groups
                </Text>
                <Text style={commonStyles.subtitle}>
                  Group customers by apartment/society and move stops up or down so morning deliveries flow straight in one line.
                </Text>
                <View style={styles.newSocietyRow}>
                  <TextInput
                    testID="new-society-input"
                    value={newSocietyName}
                    onChangeText={setNewSocietyName}
                    placeholder="New apartment / society name"
                    placeholderTextColor={colors.textMuted}
                    style={[commonStyles.input, styles.newSocietyInput]}
                  />
                  <Pressable
                    testID="create-society-button"
                    style={styles.smallPrimaryBtn}
                    disabled={creatingSociety}
                    onPress={() => void handleCreateSociety()}
                  >
                    <Text style={styles.smallPrimaryBtnText}>
                      {creatingSociety ? '...' : '+ Group'}
                    </Text>
                  </Pressable>
                </View>
                <PrimaryButton
                  testID="save-sequence-button"
                  label={savingOrder ? 'Saving Sequence...' : 'Save Straight-Line Sequence'}
                  loading={savingOrder}
                  onPress={() => void handleSaveSequence()}
                />
              </View>
            ) : null}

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
              placeholder="Search customer, society, or area"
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
              filteredDeliveries.map((stop, idx) => {
                const isDelivered = stop.deliveryStatus === 'DELIVERED';
                return (
                  <View
                    key={stop.customerId}
                    testID={`delivery-stop-${stop.customerId}`}
                    style={[
                      commonStyles.card,
                      isDelivered && styles.deliveredCard,
                    ]}
                  >
                    <View style={styles.stopHeader}>
                      <View style={styles.stopTitleWrap}>
                        <Text style={commonStyles.muted}>Stop #{idx + 1}</Text>
                        <Text style={styles.stopName}>{stop.fullName}</Text>
                      </View>
                      <View style={styles.stopPills}>
                        {stop.societyGroup ? (
                          <StatusPill label={stop.societyGroup.name} tone="info" />
                        ) : null}
                        {stop.isSubstituteStop ? (
                          <StatusPill
                            label={
                              stop.originalDeliveryBoyName
                                ? `Cover: ${stop.originalDeliveryBoyName}`
                                : 'Leave Cover'
                            }
                            tone="warning"
                          />
                        ) : null}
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

                    {reorderMode ? (
                      <View style={styles.reorderStopControls}>
                        <View style={styles.moveBtns}>
                          <Pressable
                            testID={`move-up-${stop.customerId}`}
                            style={styles.moveBtn}
                            disabled={idx === 0}
                            onPress={() => moveStop(idx, -1)}
                          >
                            <Text style={styles.moveBtnText}>▲ Up</Text>
                          </Pressable>
                          <Pressable
                            testID={`move-down-${stop.customerId}`}
                            style={styles.moveBtn}
                            disabled={idx === orderedStops.length - 1}
                            onPress={() => moveStop(idx, 1)}
                          >
                            <Text style={styles.moveBtnText}>▼ Down</Text>
                          </Pressable>
                        </View>
                        {(route.societyGroups ?? []).length > 0 ? (
                          <View style={styles.societyChips}>
                            <Pressable
                              style={[
                                styles.societyChip,
                                !stop.societyGroup && styles.societyChipActive,
                              ]}
                              onPress={() => assignStopSociety(stop.customerId, null)}
                            >
                              <Text style={styles.societyChipText}>No Group</Text>
                            </Pressable>
                            {(route.societyGroups ?? []).map((g) => (
                              <Pressable
                                key={g.id}
                                style={[
                                  styles.societyChip,
                                  stop.societyGroup?.id === g.id &&
                                    styles.societyChipActive,
                                ]}
                                onPress={() => assignStopSociety(stop.customerId, g.id)}
                              >
                                <Text style={styles.societyChipText}>{g.name}</Text>
                              </Pressable>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.deliverActionRow}>
                        <Pressable
                          testID={`navigate-stop-${stop.customerId}`}
                          style={styles.moveBtn}
                          onPress={() => openGoogleMapsNavigation(stop)}
                        >
                          <Text style={styles.moveBtnText}>Maps</Text>
                        </Pressable>
                        {isDelivered ? (
                          <StatusPill label="✓ Delivered" tone="success" />
                        ) : canMarkDelivered ? (
                          <>
                            <Pressable
                              testID={`mark-delivered-${stop.customerId}`}
                              disabled={markingId === stop.customerId}
                              style={styles.deliverBtn}
                              onPress={() => void handleMarkDelivered(stop)}
                            >
                              <Text style={styles.deliverBtnText}>
                                {markingId === stop.customerId
                                  ? 'Marking...'
                                  : '✓ Mark Delivered'}
                              </Text>
                            </Pressable>
                            <Pressable
                              style={styles.codToggleBtn}
                              onPress={() =>
                                setCodOpenFor((curr) =>
                                  curr === stop.customerId ? null : stop.customerId,
                                )
                              }
                            >
                              <Text style={styles.codToggleText}>+ Cash (COD)</Text>
                            </Pressable>
                          </>
                        ) : (
                          <StatusPill label="View Only" tone="info" />
                        )}
                      </View>
                    )}

                    {codOpenFor === stop.customerId && !isDelivered ? (
                      <View style={styles.codInputRow}>
                        <TextInput
                          value={codInputs[stop.customerId] ?? ''}
                          onChangeText={(txt) =>
                            setCodInputs((prev) => ({ ...prev, [stop.customerId]: txt }))
                          }
                          keyboardType="numeric"
                          placeholder="Cash collected in ₹ (optional)"
                          placeholderTextColor={colors.textMuted}
                          style={[commonStyles.input, styles.codInput]}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Camera-Only Leakage Proof Modal */}
      <Modal
        visible={leakageOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setLeakageOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={commonStyles.sectionTitle}>
              Report Leaked / Damaged Pouches
            </Text>
            <Text style={commonStyles.subtitle}>
              Live camera photo is required so the Vendor & Admin can approve your 0-0 daily sheet without deducting your salary.
            </Text>

            <Text style={styles.fieldLabel}>Wasted Pouches Count</Text>
            <TextInput
              testID="leakage-count-input"
              value={wastedPouches}
              onChangeText={setWastedPouches}
              keyboardType="number-pad"
              placeholder="e.g. 2"
              placeholderTextColor={colors.textMuted}
              style={commonStyles.input}
            />

            <Text style={styles.fieldLabel}>Short Note (optional)</Text>
            <TextInput
              testID="leakage-notes-input"
              value={leakageNotes}
              onChangeText={setLeakageNotes}
              placeholder="e.g. Corner seal tore during crate loading"
              placeholderTextColor={colors.textMuted}
              style={commonStyles.input}
            />

            <Pressable
              testID="leakage-open-camera"
              style={styles.cameraBtn}
              onPress={() => void handleCaptureCameraProof()}
            >
              <Text style={styles.cameraBtnText}>
                {capturedPhoto
                  ? '✓ Live Photo Captured (Retake with Camera)'
                  : '📷 Open Live Camera (No Gallery)'}
              </Text>
            </Pressable>

            {leakageError ? (
              <Text style={styles.errorText}>{leakageError}</Text>
            ) : null}

            <View style={styles.modalFooter}>
              <Pressable
                style={styles.modalCancelBtn}
                onPress={() => setLeakageOpen(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="leakage-submit-button"
                style={styles.modalSubmitBtn}
                disabled={submittingLeakage}
                onPress={() => void handleSubmitLeakage()}
              >
                <Text style={styles.modalSubmitText}>
                  {submittingLeakage ? 'Uploading...' : 'Submit Proof'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  feedbackBanner: {
    backgroundColor: colors.primarySoft,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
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
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  actionButtonActive: {
    backgroundColor: colors.brown,
    borderColor: colors.brown,
  },
  actionButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  actionButtonTextActive: {
    color: '#FFFFFF',
  },
  leakageButton: {
    flex: 1,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: radii.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  leakageButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  reorderPanel: {
    gap: 10,
  },
  newSocietyRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  newSocietyInput: {
    flex: 1,
  },
  smallPrimaryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  smallPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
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
  deliveredCard: {
    borderColor: '#86EFAC',
    backgroundColor: '#F0FDF4',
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
  deliverActionRow: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deliverBtn: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  deliverBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  codToggleBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  codToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brown,
  },
  codInputRow: {
    marginTop: 8,
  },
  codInput: {
    backgroundColor: '#FFFFFF',
  },
  reorderStopControls: {
    marginTop: 10,
    gap: 8,
  },
  moveBtns: {
    flexDirection: 'row',
    gap: 8,
  },
  moveBtn: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingVertical: 8,
    alignItems: 'center',
  },
  moveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  societyChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  societyChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.surface,
  },
  societyChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  societyChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: radii.lg,
    padding: 18,
    gap: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginTop: 4,
  },
  cameraBtn: {
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radii.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  cameraBtnText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 6,
  },
  modalCancelBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  modalCancelText: {
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modalSubmitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radii.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  modalSubmitText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
