import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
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
import { sanitizePlainText } from '../lib/copy';
import { colors, commonStyles, spacing } from '../theme';

export function LoginScreen() {
  const navigation = useNavigation<any>();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);

  const handleSubmit = async () => {
    if (submitLockRef.current) return;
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
      if (err instanceof ApiClientError) {
        setError(sanitizePlainText(err.userMessage));
      } else if (err instanceof Error) {
        setError(sanitizePlainText(err.message));
      } else {
        setError('Could not sign in right now. Please try again.');
      }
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

            {error ? (
              <View style={[commonStyles.errorBanner, styles.bannerGap]}>
                <Text style={commonStyles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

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
                onSubmitEditing={() => void handleSubmit()}
              />
            </View>

            <View style={styles.submitGap}>
              <PrimaryButton
                testID="login-submit-button"
                label={submitting ? 'Signing in...' : 'Sign In'}
                loading={submitting}
                onPress={() => void handleSubmit()}
              />
            </View>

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
    marginBottom: 14,
  },
  bannerGap: {
    marginBottom: 12,
  },
  fieldGap: {
    marginBottom: 14,
  },
  submitGap: {
    marginTop: 4,
  },
  registerGap: {
    marginTop: 10,
  },
});
