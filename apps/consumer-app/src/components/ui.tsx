import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CONSUMER_COPY } from '../lib/copy';
import { colors, commonStyles, radii, spacing } from '../theme';

const brandBanner = require('../../assets/brand-banner.png');
const brandHorizon = require('../../assets/brand-horizon.png');

export function BrandHeader({
  title,
  subtitle = CONSUMER_COPY.appSubtitle,
  compact = false,
}: {
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <View style={[styles.brandWrap, compact && styles.brandWrapCompact]}>
      <Image
        source={brandBanner}
        style={compact ? styles.brandBannerCompact : styles.brandBanner}
        resizeMode="contain"
        accessibilityLabel="Organic HILLS emblem"
      />
      {title ? <Text style={styles.brandTitle}>{title}</Text> : null}
      <Text style={styles.brandSubtitle}>{subtitle}</Text>
      {!compact ? (
        <Text style={styles.brandMotto}>{CONSUMER_COPY.motto}</Text>
      ) : null}
    </View>
  );
}

export function BrandHorizonFooter() {
  return (
    <View style={styles.horizonWrap}>
      <Image
        source={brandHorizon}
        style={styles.horizonImage}
        resizeMode="contain"
        accessibilityLabel="Organic HILLS rolling hills"
      />
      <Text style={styles.brandMotto}>{CONSUMER_COPY.motto}</Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  testID,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'outline';
  testID?: string;
}) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={isDisabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.btnBase,
        variant === 'primary' && styles.btnPrimary,
        variant === 'secondary' && styles.btnSecondary,
        variant === 'danger' && styles.btnDanger,
        variant === 'outline' && styles.btnOutline,
        pressed && !isDisabled && styles.btnPressed,
        isDisabled && styles.btnDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'outline' ? colors.primary : '#FFFFFF'}
        />
      ) : null}
      <Text
        style={[
          styles.btnText,
          variant === 'outline' && styles.btnOutlineText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function PasswordInput({
  label = 'Password',
  value,
  onChangeText,
  placeholder = 'Enter your password',
  testID,
  toggleTestID,
  ...rest
}: {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  testID?: string;
  toggleTestID?: string;
} & Omit<TextInputProps, 'value' | 'onChangeText' | 'secureTextEntry'>) {
  const [visible, setVisible] = useState(false);

  return (
    <View>
      <Text style={commonStyles.label}>{label}</Text>
      <View style={styles.passwordWrap}>
        <TextInput
          {...rest}
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={!visible}
          autoCapitalize="none"
          autoCorrect={false}
          style={[commonStyles.input, styles.passwordField]}
        />
        <Pressable
          testID={toggleTestID ?? 'password-visibility-toggle'}
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible((prev) => !prev)}
          style={styles.eyeButton}
        >
          <Ionicons
            name={visible ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color={colors.textSecondary}
          />
        </Pressable>
      </View>
    </View>
  );
}

export function StatusPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  const palette =
    tone === 'success'
      ? { bg: colors.successSoft, text: colors.success }
      : tone === 'warning'
        ? { bg: colors.warningSoft, text: colors.warning }
        : tone === 'danger'
          ? { bg: colors.dangerSoft, text: colors.danger }
          : tone === 'info'
            ? { bg: colors.infoSoft, text: colors.info }
            : { bg: colors.subtle, text: colors.textSecondary };

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.pillText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function StepperControl({
  value,
  onDecrement,
  onIncrement,
  min = 0,
  max = 100,
  decrementTestID,
  incrementTestID,
  valueTestID,
}: {
  value: number;
  onDecrement: () => void;
  onIncrement: () => void;
  min?: number;
  max?: number;
  decrementTestID?: string;
  incrementTestID?: string;
  valueTestID?: string;
}) {
  return (
    <View style={styles.stepperWrap}>
      <Pressable
        testID={decrementTestID}
        accessibilityRole="button"
        accessibilityLabel="Decrease quantity"
        onPress={value > min ? onDecrement : undefined}
        style={[styles.stepperBtn, value <= min && styles.stepperDisabled]}
      >
        <Text style={styles.stepperBtnText}>-</Text>
      </Pressable>
      <Text testID={valueTestID} style={styles.stepperVal}>
        {value}
      </Text>
      <Pressable
        testID={incrementTestID}
        accessibilityRole="button"
        accessibilityLabel="Increase quantity"
        onPress={value < max ? onIncrement : undefined}
        style={[styles.stepperBtn, value >= max && styles.stepperDisabled]}
      >
        <Text style={styles.stepperBtnText}>+</Text>
      </Pressable>
    </View>
  );
}

export function StateView({
  mode,
  title,
  message,
  actionLabel,
  onAction,
}: {
  mode: 'loading' | 'empty' | 'error';
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.stateBox}>
      {mode === 'loading' ? (
        <ActivityIndicator size="large" color={colors.primary} />
      ) : (
        <Ionicons
          name={mode === 'error' ? 'alert-circle-outline' : 'leaf-outline'}
          size={34}
          color={mode === 'error' ? colors.danger : colors.primary}
        />
      )}
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateMessage}>{message}</Text>
      {actionLabel && onAction ? (
        <View style={styles.stateAction}>
          <PrimaryButton
            label={actionLabel}
            onPress={onAction}
            variant={mode === 'error' ? 'primary' : 'outline'}
          />
        </View>
      ) : null}
    </View>
  );
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={commonStyles.title}>{title}</Text>
          <Text style={styles.modalMessage}>{message}</Text>
          <View style={styles.modalActions}>
            <View style={styles.modalBtnWrap}>
              <PrimaryButton
                label={cancelLabel}
                variant="outline"
                onPress={onCancel}
                disabled={loading}
              />
            </View>
            <View style={styles.modalBtnWrap}>
              <PrimaryButton
                label={confirmLabel}
                variant={variant}
                onPress={onConfirm}
                loading={loading}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  brandWrap: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
    gap: 4,
  },
  brandWrapCompact: {
    paddingVertical: 4,
  },
  brandBanner: {
    width: 190,
    height: 112,
  },
  brandBannerCompact: {
    width: 120,
    height: 64,
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.brown,
  },
  brandSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  brandMotto: {
    fontSize: 12,
    color: colors.brown,
    fontWeight: '500',
  },
  horizonWrap: {
    alignItems: 'center',
    paddingTop: spacing.md,
    gap: 4,
  },
  horizonImage: {
    width: 220,
    height: 52,
    opacity: 0.9,
  },
  btnBase: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: radii.md,
    minHeight: 46,
  },
  btnPrimary: {
    backgroundColor: colors.primary,
  },
  btnSecondary: {
    backgroundColor: colors.brown,
  },
  btnDanger: {
    backgroundColor: colors.danger,
  },
  btnOutline: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  btnPressed: {
    opacity: 0.86,
  },
  btnDisabled: {
    opacity: 0.55,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  btnOutlineText: {
    color: colors.primary,
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordField: {
    paddingRight: 46,
  },
  eyeButton: {
    position: 'absolute',
    right: 8,
    padding: 8,
  },
  pill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperDisabled: {
    opacity: 0.4,
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  stepperVal: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  stateBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 8,
  },
  stateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  stateMessage: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  stateAction: {
    marginTop: 6,
    width: '100%',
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
    gap: 12,
  },
  modalMessage: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalBtnWrap: {
    flex: 1,
  },
});
