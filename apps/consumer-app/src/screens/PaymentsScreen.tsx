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
import * as ImagePicker from 'expo-image-picker';
import { P2pPaymentStatus } from '@milkmania/shared';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton, StateView, StatusPill } from '../components/ui';
import {
  ApiClientError,
  ensureValidSession,
  generateIdempotencyKey,
  getAuthorizationHeader,
} from '../lib/api-client';
import { consumerApi } from '../lib/consumer-api';
import {
  CONSUMER_COPY,
  getLedgerTypeLabel,
  getPaymentStatusLabel,
  sanitizePlainText,
} from '../lib/copy';
import { resolveApiMediaUrl } from '../lib/env';
import {
  formatBalanceLabel,
  formatIstDateTime,
  rupeesToPaise,
} from '../lib/format';
import type {
  BalanceSummary,
  LedgerEntry,
  OnlinePaymentSubmission,
} from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface PickedImage {
  uri: string;
  name: string;
  type: string;
  fileSize?: number;
}

function inferImageMimeType(asset: ImagePicker.ImagePickerAsset): string {
  if (asset.mimeType && ALLOWED_MIME_TYPES.has(asset.mimeType)) {
    return asset.mimeType;
  }
  const lower = (asset.fileName ?? asset.uri).toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export function PaymentsScreen() {
  const [tab, setTab] = useState<'payments' | 'statement'>('payments');
  const [balance, setBalance] = useState<BalanceSummary | null>(null);
  const [payments, setPayments] = useState<OnlinePaymentSubmission[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [amountInput, setAmountInput] = useState('');
  const [referenceNote, setReferenceNote] = useState('');
  const [pickedImage, setPickedImage] = useState<PickedImage | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [receiptUrlModal, setReceiptUrlModal] = useState<string | null>(null);
  const [receiptHeaders, setReceiptHeaders] = useState<Record<string, string>>(
    () => getAuthorizationHeader(),
  );
  const [receiptImageKey, setReceiptImageKey] = useState(0);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const submitLockRef = useRef(false);
  const receiptRetryRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey('pay'));

  const paymentPayloadSignature = useMemo(
    () =>
      JSON.stringify({
        amount: amountInput.trim(),
        note: referenceNote.trim(),
        imageUri: pickedImage?.uri ?? null,
        imageName: pickedImage?.name ?? null,
        imageType: pickedImage?.type ?? null,
      }),
    [amountInput, pickedImage, referenceNote],
  );
  const lastPaymentSignatureRef = useRef(paymentPayloadSignature);

  useEffect(() => {
    if (lastPaymentSignatureRef.current !== paymentPayloadSignature) {
      lastPaymentSignatureRef.current = paymentPayloadSignature;
      idempotencyKeyRef.current = generateIdempotencyKey('pay');
    }
  }, [paymentPayloadSignature]);

  const loadFinance = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [payRes, ledgerRes] = await Promise.all([
        consumerApi.getMyPayments({ page: 1, limit: 25 }),
        consumerApi.getMyLedger({ page: 1, limit: 25 }),
      ]);
      setPayments(payRes.items);
      setBalance(payRes.balanceSummary ?? ledgerRes.balanceSummary);
      setLedger(ledgerRes.items);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not load your payment history right now.',
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const handleAssetSelection = (result: ImagePicker.ImagePickerResult) => {
    if (result.canceled || !result.assets?.[0]) {
      return;
    }
    const asset = result.assets[0];
    if (asset.fileSize && asset.fileSize > MAX_RECEIPT_BYTES) {
      setError('This photo is too large. Please pick one under 5 MB.');
      return;
    }
    const mime = inferImageMimeType(asset);
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      setError('Please upload a valid JPG, PNG, or WebP photo.');
      return;
    }
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    setError(null);
    setPickedImage({
      uri: asset.uri,
      name: asset.fileName ?? `payment-screenshot.${ext}`,
      type: mime,
      fileSize: asset.fileSize,
    });
  };

  const handlePickFromLibrary = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setError('Please allow photo library access to pick your payment screenshot.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      handleAssetSelection(res);
    } catch {
      setError('Could not open your photo library right now.');
    }
  };

  const handleTakePhoto = async () => {
    setError(null);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setError('Please allow camera access to take a receipt photo.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      handleAssetSelection(res);
    } catch {
      setError('Could not open your camera right now.');
    }
  };

  const handleSubmitPayment = async () => {
    if (submitLockRef.current) return;
    setError(null);
    setNotice(null);

    let amountMinor: number;
    try {
      amountMinor = rupeesToPaise(amountInput);
    } catch {
      setError('Please enter a valid payment amount in rupees.');
      return;
    }
    if (amountMinor <= 0) {
      setError('Payment amount must be greater than zero.');
      return;
    }
    if (!pickedImage) {
      setError('Please attach a payment screenshot photo.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('amountMinor', String(amountMinor));
      if (referenceNote.trim()) {
        formData.append('referenceNote', referenceNote.trim());
      }
      formData.append('screenshot', {
        uri: pickedImage.uri,
        name: pickedImage.name,
        type: pickedImage.type,
      } as unknown as Blob);

      await consumerApi.submitPayment(formData, idempotencyKeyRef.current);
      idempotencyKeyRef.current = generateIdempotencyKey('pay');
      setAmountInput('');
      setReferenceNote('');
      setPickedImage(null);
      setNotice(
        'Payment screenshot uploaded. Our finance team will review it shortly.',
      );
      setTab('payments');
      await loadFinance(true);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.code === 'DUPLICATE_REQUEST_CONFLICT'
      ) {
        idempotencyKeyRef.current = generateIdempotencyKey('pay');
      }
      setError(
        err instanceof ApiClientError
          ? sanitizePlainText(err.userMessage)
          : 'Could not upload payment screenshot right now. Please try again.',
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const openReceiptModal = (screenshotUrl: string) => {
    receiptRetryRef.current = false;
    setReceiptError(null);
    setReceiptHeaders(getAuthorizationHeader());
    setReceiptImageKey((prev) => prev + 1);
    setReceiptUrlModal(resolveApiMediaUrl(screenshotUrl));
  };

  const handleReceiptImageError = async () => {
    if (receiptRetryRef.current) {
      setReceiptError('Could not load the payment screenshot right now.');
      return;
    }
    receiptRetryRef.current = true;
    const valid = await ensureValidSession();
    if (valid) {
      setReceiptHeaders(getAuthorizationHeader());
      setReceiptImageKey((prev) => prev + 1);
      return;
    }
    setReceiptError('Could not load the payment screenshot right now.');
  };

  const balanceInfo = formatBalanceLabel(balance?.balanceMinor ?? 0);

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadFinance(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View>
          <Text style={commonStyles.title}>
            {CONSUMER_COPY.paymentScreenTitle}
          </Text>
          <Text style={commonStyles.subtitle}>
            {CONSUMER_COPY.paymentScreenSubtitle}
          </Text>
        </View>

        <View style={commonStyles.card}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={commonStyles.muted}>Current Balance</Text>
              <Text testID="payments-balance-label" style={styles.balanceValue}>
                {balanceInfo.label}
              </Text>
            </View>
            <StatusPill
              label={
                balanceInfo.tone === 'due'
                  ? 'Due'
                  : balanceInfo.tone === 'credit'
                    ? 'Credit'
                    : 'Settled'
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

        <View style={commonStyles.card}>
          <Text style={commonStyles.sectionTitle}>Upload Payment Screenshot</Text>
          <View style={styles.fieldGap}>
            <Text style={commonStyles.label}>Amount Paid (₹) *</Text>
            <TextInput
              testID="payment-amount-input"
              value={amountInput}
              onChangeText={setAmountInput}
              placeholder="e.g. 750"
              placeholderTextColor={colors.textMuted}
              keyboardType="decimal-pad"
              style={commonStyles.input}
            />
          </View>

          <View style={styles.fieldGap}>
            <Text style={commonStyles.label}>Reference Note (Optional)</Text>
            <TextInput
              testID="payment-note-input"
              value={referenceNote}
              onChangeText={setReferenceNote}
              placeholder="e.g. Paid via UPI for November milk"
              placeholderTextColor={colors.textMuted}
              style={commonStyles.input}
            />
          </View>

          <View style={styles.pickerActions}>
            <View style={styles.flex}>
              <PrimaryButton
                testID="pick-screenshot-button"
                label="Choose Screenshot"
                variant="outline"
                onPress={() => void handlePickFromLibrary()}
              />
            </View>
            <View style={styles.flex}>
              <PrimaryButton
                testID="take-photo-button"
                label="Take Photo"
                variant="outline"
                onPress={() => void handleTakePhoto()}
              />
            </View>
          </View>

          {pickedImage ? (
            <View style={styles.previewWrap}>
              <Image
                source={{ uri: pickedImage.uri }}
                style={styles.previewImg}
                resizeMode="cover"
                accessibilityLabel="Selected payment screenshot"
              />
              <View style={styles.previewMeta}>
                <Text style={styles.previewName}>{pickedImage.name}</Text>
                <Pressable onPress={() => setPickedImage(null)}>
                  <Text style={styles.removeLink}>Remove</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={styles.submitGap}>
            <PrimaryButton
              testID="submit-payment-button"
              label={submitting ? 'Uploading...' : 'Submit Payment'}
              loading={submitting}
              onPress={() => void handleSubmitPayment()}
            />
          </View>
        </View>

        <View style={styles.segmentRow}>
          <Pressable
            testID="payments-tab-history"
            style={[
              styles.segmentBtn,
              tab === 'payments' && styles.segmentActive,
            ]}
            onPress={() => setTab('payments')}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'payments' && styles.segmentTextActive,
              ]}
            >
              Payment History ({payments.length})
            </Text>
          </Pressable>
          <Pressable
            testID="payments-tab-statement"
            style={[
              styles.segmentBtn,
              tab === 'statement' && styles.segmentActive,
            ]}
            onPress={() => setTab('statement')}
          >
            <Text
              style={[
                styles.segmentText,
                tab === 'statement' && styles.segmentTextActive,
              ]}
            >
              Statement ({ledger.length})
            </Text>
          </Pressable>
        </View>

        {loading && payments.length === 0 && ledger.length === 0 ? (
          <StateView
            mode="loading"
            title="Loading payments"
            message="Fetching your payment checks and account statement..."
          />
        ) : tab === 'payments' ? (
          payments.length === 0 ? (
            <StateView
              mode="empty"
              title="No payment uploads yet"
              message="Upload a screenshot above whenever you make an online payment."
            />
          ) : (
            payments.map((payment) => {
              const statusLabel = sanitizePlainText(
                payment.statusLabel || getPaymentStatusLabel(payment.status),
              );
              const tone =
                payment.status === P2pPaymentStatus.APPROVED
                  ? 'success'
                  : payment.status === P2pPaymentStatus.REJECTED
                    ? 'danger'
                    : 'warning';
              return (
                <View
                  key={payment.id}
                  testID={`payment-card-${payment.id}`}
                  style={commonStyles.card}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.paymentAmount}>
                      {payment.amountFormatted}
                    </Text>
                    <StatusPill label={statusLabel} tone={tone} />
                  </View>
                  <Text style={commonStyles.muted}>
                    Uploaded: {formatIstDateTime(payment.createdAt)}
                  </Text>
                  {payment.referenceNote ? (
                    <Text style={styles.noteLine}>
                      {sanitizePlainText(payment.referenceNote)}
                    </Text>
                  ) : null}
                  {payment.reviewReason ? (
                    <Text style={styles.reviewNote}>
                      Finance note: {sanitizePlainText(payment.reviewReason)}
                    </Text>
                  ) : null}
                  {payment.isOverridden && payment.overrideReason ? (
                    <Text style={styles.reviewNote}>
                      Updated by Admin:{' '}
                      {sanitizePlainText(payment.overrideReason)}
                    </Text>
                  ) : null}
                  <View style={styles.receiptBtnWrap}>
                    <PrimaryButton
                      testID={`view-receipt-${payment.id}`}
                      label="View Receipt"
                      variant="outline"
                      onPress={() => openReceiptModal(payment.screenshotUrl)}
                    />
                  </View>
                </View>
              );
            })
          )
        ) : ledger.length === 0 ? (
          <StateView
            mode="empty"
            title="No statement entries yet"
            message="Daily milk charges and approved payments will appear here."
          />
        ) : (
          ledger.map((entry) => (
            <View
              key={entry.id}
              testID={`ledger-card-${entry.id}`}
              style={commonStyles.card}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.entryTitle}>
                  {sanitizePlainText(
                    entry.entryTypeLabel || getLedgerTypeLabel(entry.entryType),
                  )}
                </Text>
                <StatusPill
                  label={
                    entry.direction === 'CREDIT'
                      ? `+${entry.amountFormatted}`
                      : `-${entry.amountFormatted}`
                  }
                  tone={entry.direction === 'CREDIT' ? 'success' : 'warning'}
                />
              </View>
              {entry.description ? (
                <Text style={styles.noteLine}>
                  {sanitizePlainText(entry.description)}
                </Text>
              ) : null}
              <Text style={commonStyles.muted}>
                Balance after: {entry.balanceAfterFormatted} •{' '}
                {formatIstDateTime(entry.createdAt)}
              </Text>
            </View>
          ))
        )}
      </ScrollView>

      <Modal
        visible={Boolean(receiptUrlModal)}
        transparent
        animationType="fade"
        onRequestClose={() => setReceiptUrlModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={commonStyles.sectionTitle}>Payment Screenshot</Text>
            {receiptError ? (
              <View style={commonStyles.errorBanner}>
                <Text style={commonStyles.errorBannerText}>{receiptError}</Text>
              </View>
            ) : null}
            {receiptUrlModal ? (
              <Image
                key={receiptImageKey}
                testID="receipt-modal-image"
                source={{
                  uri: receiptUrlModal,
                  headers: receiptHeaders,
                }}
                onError={() => void handleReceiptImageError()}
                style={styles.receiptFullImg}
                resizeMode="contain"
                accessibilityLabel="Uploaded payment screenshot"
              />
            ) : null}
            <PrimaryButton
              label="Close"
              onPress={() => setReceiptUrlModal(null)}
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  balanceValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.brown,
    marginTop: 2,
  },
  fieldGap: {
    marginTop: 12,
  },
  pickerActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  previewWrap: {
    marginTop: 12,
    padding: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.canvas,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewImg: {
    width: 60,
    height: 60,
    borderRadius: radii.sm,
  },
  previewMeta: {
    flex: 1,
    gap: 4,
  },
  previewName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  removeLink: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
  },
  submitGap: {
    marginTop: 14,
  },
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
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  paymentAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  noteLine: {
    marginTop: 6,
    fontSize: 13,
    color: colors.textSecondary,
  },
  reviewNote: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: colors.brown,
  },
  receiptBtnWrap: {
    marginTop: 10,
  },
  entryTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(35, 26, 19, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    gap: 12,
  },
  receiptFullImg: {
    width: '100%',
    height: 320,
    backgroundColor: colors.canvas,
    borderRadius: radii.md,
  },
});
