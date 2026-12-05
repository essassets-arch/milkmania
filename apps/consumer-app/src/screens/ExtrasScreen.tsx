import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { AddonOrderStatus } from '@milkmania/shared';
import { useRoute } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  PrimaryButton,
  StateView,
  StatusPill,
  StepperControl,
} from '../components/ui';
import { ApiClientError, generateIdempotencyKey } from '../lib/api-client';
import { consumerApi } from '../lib/consumer-api';
import { getOrderStatusLabel, sanitizePlainText } from '../lib/copy';
import { resolveApiMediaUrl } from '../lib/env';
import { formatInrFromMinor, formatIstDateTime } from '../lib/format';
import type { AddonOrder, AddonProduct } from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

const TRACKING_STEPS: AddonOrderStatus[] = [
  AddonOrderStatus.PLACED,
  AddonOrderStatus.CONFIRMED,
  AddonOrderStatus.OUT_FOR_DELIVERY,
  AddonOrderStatus.DELIVERED,
];

export function ExtrasScreen() {
  const route = useRoute<any>();
  const preselectProductId = route.params?.preselectProductId as
    | string
    | undefined;

  const [tab, setTab] = useState<'shop' | 'orders'>('shop');
  const [products, setProducts] = useState<AddonProduct[]>([]);
  const [orders, setOrders] = useState<AddonOrder[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [deliveryNote, setDeliveryNote] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'CASHFREE_ONLINE' | 'PARTIAL_COD'>('COD');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [placingOrder, setPlacingOrder] = useState(false);

  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey('ord'));

  const orderPayloadSignature = useMemo(() => {
    const sortedCart = Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify({ cart: sortedCart, note: deliveryNote.trim() });
  }, [cart, deliveryNote]);
  const lastOrderSignatureRef = useRef(orderPayloadSignature);

  useEffect(() => {
    if (lastOrderSignatureRef.current !== orderPayloadSignature) {
      lastOrderSignatureRef.current = orderPayloadSignature;
      idempotencyKeyRef.current = generateIdempotencyKey('ord');
    }
  }, [orderPayloadSignature]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [addonsRes, ordersRes] = await Promise.all([
        consumerApi.getAddons(),
        consumerApi.getMyOrders({ page: 1, limit: 25 }),
      ]);
      setProducts(addonsRes.items);
      setOrders(ordersRes.items);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not load extra products right now.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!preselectProductId) return;
    setTab('shop');
    setCart((prev) =>
      (prev[preselectProductId] ?? 0) > 0
        ? prev
        : { ...prev, [preselectProductId]: 1 },
    );
  }, [preselectProductId]);

  const cartSummary = useMemo(() => {
    let totalItems = 0;
    let totalMinor = 0;
    const selected: Array<{ addonProductId: string; quantity: number }> = [];
    for (const product of products) {
      const qty = cart[product.id] ?? 0;
      if (qty > 0) {
        totalItems += qty;
        totalMinor += product.priceMinor * qty;
        selected.push({ addonProductId: product.id, quantity: qty });
      }
    }
    return { totalItems, totalMinor, selected };
  }, [cart, products]);

  const handlePlaceOrder = async () => {
    if (submitLockRef.current) return;
    if (cartSummary.selected.length === 0) {
      setError('Please add at least one item before placing your order.');
      return;
    }

    submitLockRef.current = true;
    setPlacingOrder(true);
    setError(null);
    setNotice(null);

    try {
      const created = await consumerApi.placeOrder(
        {
          items: cartSummary.selected,
          deliveryNote: deliveryNote.trim() || null,
          ...(paymentMethod !== 'COD' ? { paymentMethod } : {}),
          ...(couponCode.trim() ? { couponCode: couponCode.trim().toUpperCase() } : {}),
        },
        idempotencyKeyRef.current,
      );
      idempotencyKeyRef.current = generateIdempotencyKey('ord');
      setCart({});
      setDeliveryNote('');
      setCouponCode('');
      setNotice(`Order ${created.orderNumber} placed.`);
      setTab('orders');
      await loadData(true);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.code === 'DUPLICATE_REQUEST_CONFLICT'
      ) {
        idempotencyKeyRef.current = generateIdempotencyKey('ord');
      }
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not place your order right now. Please try again.',
      );
    } finally {
      submitLockRef.current = false;
      setPlacingOrder(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View>
          <Text style={commonStyles.title}>Farm Extras &amp; Orders</Text>
          <Text style={commonStyles.subtitle}>
            Order desi ghee and dairy extras, and track delivery progress.
          </Text>
        </View>

        <View style={styles.segmentRow}>
          <Pressable
            testID="extras-tab-shop"
            style={[styles.segmentBtn, tab === 'shop' && styles.segmentActive]}
            onPress={() => setTab('shop')}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'shop' && styles.segmentTextActive,
              ]}
            >
              Shop Extras
            </Text>
          </Pressable>
          <Pressable
            testID="extras-tab-orders"
            style={[
              styles.segmentBtn,
              tab === 'orders' && styles.segmentActive,
            ]}
            onPress={() => setTab('orders')}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'orders' && styles.segmentTextActive,
              ]}
            >
              My Orders ({orders.length})
            </Text>
          </Pressable>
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

        {loading && products.length === 0 && orders.length === 0 ? (
          <StateView
            mode="loading"
            title="Loading extras"
            message="Fetching fresh dairy products and your recent orders..."
          />
        ) : tab === 'shop' ? (
          <>
            {products.length === 0 ? (
              <StateView
                mode="empty"
                title="No extra products available"
                message="Please check back soon for farm ghee and dairy extras."
              />
            ) : (
              products.map((product) => {
                const qty = cart[product.id] ?? 0;
                const highlighted = preselectProductId === product.id;
                return (
                  <View
                    key={product.id}
                    testID={`addon-card-${product.id}`}
                    style={[
                      commonStyles.card,
                      highlighted && styles.highlightedCard,
                    ]}
                  >
                    <View style={styles.productHeader}>
                      {product.imageUrl ? (
                        <Image
                          source={{ uri: resolveApiMediaUrl(product.imageUrl) }}
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: radii.md,
                            marginRight: 10,
                            backgroundColor: colors.canvas,
                          }}
                          resizeMode="cover"
                        />
                      ) : null}
                      <View style={styles.productInfo}>
                        <Text style={styles.productName}>
                          {sanitizePlainText(product.name)}
                        </Text>
                        <Text style={commonStyles.subtitle}>
                          {product.unitLabel} • {product.priceFormatted}
                        </Text>
                      </View>
                      <StatusPill
                        label={
                          product.stockQty > 0
                            ? `${product.stockQty} left`
                            : 'Out of stock'
                        }
                        tone={product.stockQty > 0 ? 'success' : 'danger'}
                      />
                    </View>
                    {product.description ? (
                      <Text style={[commonStyles.muted, styles.descGap]}>
                        {sanitizePlainText(product.description)}
                      </Text>
                    ) : null}
                    <View style={styles.stepperRow}>
                      <Text style={commonStyles.label}>Quantity</Text>
                      <StepperControl
                        value={qty}
                        max={Math.min(100, product.stockQty)}
                        decrementTestID={`addon-dec-${product.id}`}
                        incrementTestID={`addon-inc-${product.id}`}
                        valueTestID={`addon-qty-${product.id}`}
                        onDecrement={() =>
                          setCart((prev) => ({
                            ...prev,
                            [product.id]: Math.max(
                              0,
                              (prev[product.id] ?? 0) - 1,
                            ),
                          }))
                        }
                        onIncrement={() =>
                          setCart((prev) => ({
                            ...prev,
                            [product.id]: Math.min(
                              Math.min(100, product.stockQty),
                              (prev[product.id] ?? 0) + 1,
                            ),
                          }))
                        }
                      />
                    </View>
                  </View>
                );
              })
            )}

            <View style={commonStyles.card}>
              <Text style={commonStyles.label}>Coupon Code (Optional)</Text>
              <TextInput
                testID="order-coupon-input"
                value={couponCode}
                onChangeText={(t) => setCouponCode(t.toUpperCase())}
                autoCapitalize="characters"
                placeholder="e.g. FRESH10"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
              <Text style={[commonStyles.label, { marginTop: 8 }]}>Payment Method</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                {(
                  [
                    { id: 'CASHFREE_ONLINE', label: 'Online' },
                    { id: 'PARTIAL_COD', label: 'Partial COD' },
                    { id: 'COD', label: 'Cash (COD)' },
                  ] as const
                ).map((opt) => (
                  <Pressable
                    key={opt.id}
                    testID={`pay-method-${opt.id}`}
                    style={[
                      styles.segmentBtn,
                      { borderWidth: 1, borderColor: colors.border, borderRadius: radii.md },
                      paymentMethod === opt.id && styles.segmentActive,
                    ]}
                    onPress={() => setPaymentMethod(opt.id)}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        paymentMethod === opt.id && styles.segmentTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text style={commonStyles.label}>Delivery Note (Optional)</Text>
              <TextInput
                testID="order-note-input"
                value={deliveryNote}
                onChangeText={setDeliveryNote}
                placeholder="e.g. Ring bell twice"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
              <View style={styles.checkoutRow}>
                <View>
                  <Text style={commonStyles.muted}>
                    {cartSummary.totalItems} item(s) selected
                  </Text>
                  <Text testID="order-total-text" style={styles.totalAmount}>
                    {formatInrFromMinor(cartSummary.totalMinor)}
                  </Text>
                </View>
                <View style={styles.checkoutBtnWrap}>
                  <PrimaryButton
                    testID="place-order-button"
                    label={placingOrder ? 'Placing...' : 'Place Order'}
                    loading={placingOrder}
                    disabled={cartSummary.totalItems === 0}
                    onPress={() => void handlePlaceOrder()}
                  />
                </View>
              </View>
            </View>
          </>
        ) : orders.length === 0 ? (
          <StateView
            mode="empty"
            title="No orders yet"
            message="Order pure farm ghee or butter from the Shop Extras tab."
            actionLabel="Browse Extras"
            onAction={() => setTab('shop')}
          />
        ) : (
          orders.map((order) => {
            const plainStatus = sanitizePlainText(
              order.statusLabel || getOrderStatusLabel(order.status),
            );
            const isCancelled = order.status === AddonOrderStatus.CANCELLED;
            const currentStepIdx = TRACKING_STEPS.indexOf(order.status);

            return (
              <View
                key={order.id}
                testID={`order-card-${order.id}`}
                style={commonStyles.card}
              >
                <View style={styles.orderHeader}>
                  <View>
                    <Text style={styles.orderNumber}>{order.orderNumber}</Text>
                    <Text style={commonStyles.muted}>
                      {formatIstDateTime(order.createdAt)}
                    </Text>
                  </View>
                  <StatusPill
                    label={plainStatus}
                    tone={
                      isCancelled
                        ? 'danger'
                        : order.status === AddonOrderStatus.DELIVERED
                          ? 'success'
                          : 'info'
                    }
                  />
                </View>

                <View style={styles.orderItemsList}>
                  {order.items.map((item) => (
                    <Text key={item.id} style={styles.orderItemText}>
                      {item.productNameSnapshot} ({item.unitLabelSnapshot}) ×{' '}
                      {item.quantity} — {item.lineTotalFormatted}
                    </Text>
                  ))}
                </View>

                <Text style={styles.orderTotal}>
                  Total: {order.totalAmountFormatted}
                </Text>

                {!isCancelled ? (
                  <View style={styles.timeline}>
                    {TRACKING_STEPS.map((step, idx) => {
                      const reached = currentStepIdx >= idx;
                      return (
                        <View key={step} style={styles.timelineStep}>
                          <View
                            style={[
                              styles.timelineDot,
                              reached && styles.timelineDotActive,
                            ]}
                          />
                          <Text
                            style={[
                              styles.timelineLabel,
                              reached && styles.timelineLabelActive,
                            ]}
                          >
                            {getOrderStatusLabel(step)}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.subtle,
    borderRadius: radii.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radii.sm,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: colors.surface,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  highlightedCard: {
    borderColor: colors.primary,
    borderWidth: 2,
  },
  productHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  productInfo: {
    flex: 1,
    gap: 2,
  },
  productName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  descGap: {
    marginTop: 6,
  },
  stepperRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  checkoutRow: {
    marginTop: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  totalAmount: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
  },
  checkoutBtnWrap: {
    flex: 1,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  orderNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.brown,
  },
  orderItemsList: {
    marginTop: 10,
    gap: 4,
  },
  orderItemText: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  orderTotal: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  timeline: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.subtle,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 4,
  },
  timelineStep: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.border,
  },
  timelineDotActive: {
    backgroundColor: colors.primary,
  },
  timelineLabel: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
  },
  timelineLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },
});
