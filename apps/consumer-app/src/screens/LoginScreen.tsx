import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BrandHeader,
  BrandHorizonFooter,
  PasswordInput,
  PrimaryButton,
} from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { useAuth } from '../lib/auth-context';
import { authApi } from '../lib/consumer-api';
import { sanitizePlainText } from '../lib/copy';
import { colors, commonStyles, radii, spacing } from '../theme';

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LoginScreen() {
  const navigation = useNavigation<any>();
  const { login, loginWithOtp } = useAuth();
  const [mode, setMode] = useState<'OTP' | 'PASSWORD'>('OTP');

  // OTP flow state
  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otpInfo, setOtpInfo] = useState<string | null>(null);

  // Password flow state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (lockedUntilMs <= Date.now()) {
      setLockSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((lockedUntilMs - Date.now()) / 1000);
      if (left <= 0) {
        setLockSecondsLeft(0);
        setLockedUntilMs(0);
        setError(null);
      } else {
        setLockSecondsLeft(left);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [lockedUntilMs]);

  const handleApiError = (err: unknown, fallback: string) => {
    if (err instanceof ApiClientError) {
      setError(sanitizePlainText(err.userMessage));
      if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        const until = err.lockedUntil
          ? Date.parse(err.lockedUntil)
          : Date.now() + err.retryAfterSeconds * 1000;
        if (Number.isFinite(until) && until > Date.now()) {
          setLockedUntilMs(until);
          setLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
        }
      }
    } else if (err instanceof Error) {
      setError(sanitizePlainText(err.message));
    } else {
      setError(fallback);
    }
  };

  const handleSendOtp = async () => {
    if (submitLockRef.current || lockSecondsLeft > 0) return;
    const digits = otpPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setError('Please enter your 10-digit mobile number.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    setOtpInfo(null);
    setDevOtpHint(null);
    try {
      const res = await authApi.requestOtp(otpPhone.trim());
      setOtpSent(true);
      setOtpInfo(`Verification code sent to ${res.phone}.`);
      if (res.devOtp) {
        setDevOtpHint(res.devOtp);
        setOtpCode(res.devOtp);
      }
    } catch (err) {
      handleApiError(err, 'Could not send OTP right now. Please try again.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (submitLockRef.current || lockSecondsLeft > 0) return;
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length < 4) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await loginWithOtp(otpPhone.trim(), cleanCode);
    } catch (err) {
      handleApiError(err, 'Could not verify code right now. Please try again.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (submitLockRef.current || lockSecondsLeft > 0) return;
    const trimmedId = identifier.trim();
    if (!trimmedId) {
      setError('Please enter your phone number or email.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await login(trimmedId, password);
    } catch (err) {
      handleApiError(err, 'Could not sign in right now. Please try again.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.screen}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <BrandHeader title="Organic HILLS" />

          <View style={commonStyles.card}>
            <Text style={commonStyles.title}>Customer Sign In</Text>
            <Text style={[commonStyles.subtitle, styles.cardSub]}>
              Manage your daily milk schedule, away dates, extra products, and
              online payments.
            </Text>

            {/* Sign-in Mode Toggle */}
            <View style={styles.modeToggle}>
              <Pressable
                testID="login-mode-otp"
                onPress={() => {
                  setMode('OTP');
                  setError(null);
                }}
                style={[styles.modeBtn, mode === 'OTP' && styles.modeBtnActive]}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    mode === 'OTP' && styles.modeBtnTextActive,
                  ]}
                >
                  Mobile OTP
                </Text>
              </Pressable>
              <Pressable
                testID="login-mode-password"
                onPress={() => {
                  setMode('PASSWORD');
                  setError(null);
                }}
                style={[
                  styles.modeBtn,
                  mode === 'PASSWORD' && styles.modeBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    mode === 'PASSWORD' && styles.modeBtnTextActive,
                  ]}
                >
                  Password
                </Text>
              </Pressable>
            </View>

            {lockSecondsLeft > 0 ? (
              <View style={[commonStyles.errorBanner, styles.bannerGap]}>
                <Text style={commonStyles.errorBannerText}>
                  Login paused ({formatCountdown(lockSecondsLeft)} remaining).{' '}
                  {error ?? 'Please wait before trying again.'}
                </Text>
              </View>
            ) : error ? (
              <View style={[commonStyles.errorBanner, styles.bannerGap]}>
                <Text style={commonStyles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            {mode === 'OTP' ? (
              <>
                <View style={styles.fieldGap}>
                  <Text style={commonStyles.label}>Mobile Number</Text>
                  <TextInput
                    testID="login-otp-phone-input"
                    value={otpPhone}
                    onChangeText={(txt) => {
                      setOtpPhone(txt);
                      if (otpSent) {
                        setOtpSent(false);
                        setOtpCode('');
                        setOtpInfo(null);
                        setDevOtpHint(null);
                      }
                    }}
                    placeholder="e.g. 9876543210"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    returnKeyType="done"
                    style={commonStyles.input}
                  />
                </View>

                {otpSent ? (
                  <>
                    {otpInfo ? (
                      <View style={styles.infoBanner}>
                        <Text style={styles.infoBannerText}>
                          {otpInfo}
                          {devOtpHint ? ` (Code: ${devOtpHint})` : ''}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.fieldGap}>
                      <Text style={commonStyles.label}>6-Digit Code</Text>
                      <TextInput
                        testID="login-otp-code-input"
                        value={otpCode}
                        onChangeText={setOtpCode}
                        placeholder="Enter 6-digit code"
                        placeholderTextColor={colors.textMuted}
                        keyboardType="number-pad"
                        maxLength={6}
                        returnKeyType="done"
                        onSubmitEditing={() => void handleVerifyOtp()}
                        style={commonStyles.input}
                      />
                    </View>

                    <View style={styles.submitGap}>
                      <PrimaryButton
                        testID="login-otp-verify-button"
                        label={
                          lockSecondsLeft > 0
                            ? `Try again in ${formatCountdown(lockSecondsLeft)}`
                            : submitting
                              ? 'Verifying...'
                              : 'Verify & Sign In'
                        }
                        loading={submitting}
                        disabled={lockSecondsLeft > 0}
                        onPress={() => void handleVerifyOtp()}
                      />
                    </View>

                    <View style={styles.registerGap}>
                      <PrimaryButton
                        label="Resend Code"
                        variant="outline"
                        disabled={submitting || lockSecondsLeft > 0}
                        onPress={() => void handleSendOtp()}
                      />
                    </View>
                  </>
                ) : (
                  <View style={styles.submitGap}>
                    <PrimaryButton
                      testID="login-otp-send-button"
                      label={
                        lockSecondsLeft > 0
                          ? `Try again in ${formatCountdown(lockSecondsLeft)}`
                          : submitting
                            ? 'Sending Code...'
                            : 'Send Verification Code'
                      }
                      loading={submitting}
                      disabled={lockSecondsLeft > 0}
                      onPress={() => void handleSendOtp()}
                    />
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={styles.fieldGap}>
                  <Text style={commonStyles.label}>Phone Number or Email</Text>
                  <TextInput
                    testID="login-identifier-input"
                    value={identifier}
                    onChangeText={setIdentifier}
                    placeholder="e.g. 9000000004 or anita@organichills.in"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    returnKeyType="next"
                    style={commonStyles.input}
                  />
                </View>

                <View style={styles.fieldGap}>
                  <PasswordInput
                    testID="login-password-input"
                    value={password}
                    onChangeText={setPassword}
                    returnKeyType="done"
                    onSubmitEditing={() => void handlePasswordSubmit()}
                  />
                </View>

                <View style={styles.submitGap}>
                  <PrimaryButton
                    testID="login-submit-button"
                    label={
                      lockSecondsLeft > 0
                        ? `Try again in ${formatCountdown(lockSecondsLeft)}`
                        : submitting
                          ? 'Signing in...'
                          : 'Sign In'
                    }
                    loading={submitting}
                    disabled={lockSecondsLeft > 0}
                    onPress={() => void handlePasswordSubmit()}
                  />
                </View>
              </>
            )}

            <View style={styles.registerGap}>
              <PrimaryButton
                testID="go-to-register-button"
                label="New Customer? Create Account"
                variant="outline"
                onPress={() => navigation.navigate('Register')}
              />
            </View>
          </View>

          <BrandHorizonFooter />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  cardSub: {
    marginTop: 4,
    marginBottom: spacing.md,
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: colors.canvas,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
    marginBottom: spacing.sm,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: radii.sm,
  },
  modeBtnActive: {
    backgroundColor: colors.primary,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  infoBanner: {
    marginTop: spacing.sm,
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderWidth: 1,
    borderRadius: radii.sm,
    padding: spacing.sm,
  },
  infoBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
  bannerGap: {
    marginBottom: spacing.sm,
  },
  fieldGap: {
    marginTop: spacing.sm,
  },
  submitGap: {
    marginTop: spacing.lg,
  },
  registerGap: {
    marginTop: spacing.sm,
  },
});
