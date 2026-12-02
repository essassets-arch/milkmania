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
import * as Location from 'expo-location';
import { useNavigation } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandHeader, PasswordInput, PrimaryButton } from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { useAuth } from '../lib/auth-context';
import { sanitizePlainText } from '../lib/copy';
import { colors, commonStyles, spacing } from '../theme';

const PHONE_REGEX = /^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,18}$/;

export function RegisterScreen() {
  const navigation = useNavigation<any>();
  const { register } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitudeText, setLatitudeText] = useState('');
  const [longitudeText, setLongitudeText] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const handlePinLocation = async () => {
    setError(null);
    setPinLoading(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError(
          'Location access was not allowed. You can enter coordinates manually or sign up without a pin.',
        );
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      setLatitudeText(pos.coords.latitude.toFixed(6));
      setLongitudeText(pos.coords.longitude.toFixed(6));
    } catch {
      setError(
        'Could not read your GPS location right now. You can enter coordinates manually or sign up without a pin.',
      );
    } finally {
      setPinLoading(false);
    }
  };

  const handleRegister = async () => {
    if (submitLockRef.current) return;
    setError(null);

    const nameTrimmed = fullName.trim();
    const phoneTrimmed = phone.trim();
    const emailTrimmed = email.trim();
    const addressTrimmed = addressLine.trim();
    const pincodeTrimmed = pincode.replace(/\D/g, '').slice(0, 6);
    const latTrimmed = latitudeText.trim();
    const lngTrimmed = longitudeText.trim();

    if (nameTrimmed.length < 2) {
      setError('Please enter your full name (at least 2 letters).');
      return;
    }
    if (!PHONE_REGEX.test(phoneTrimmed)) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (password.length < 10 || !/\S/.test(password)) {
      setError('Please choose a password of at least 10 characters.');
      return;
    }
    if (addressTrimmed.length < 5) {
      setError('Please enter your full delivery address.');
      return;
    }
    if (pincodeTrimmed.length > 0 && pincodeTrimmed.length !== 6) {
      setError('Please enter a valid 6-digit Indian pincode.');
      return;
    }
    if ((latTrimmed && !lngTrimmed) || (!latTrimmed && lngTrimmed)) {
      setError('Please provide both latitude and longitude, or clear the pin.');
      return;
    }

    let latitude: number | null = null;
    let longitude: number | null = null;
    if (latTrimmed && lngTrimmed) {
      const parsedLat = Number(latTrimmed);
      const parsedLng = Number(lngTrimmed);
      if (
        !Number.isFinite(parsedLat) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        !Number.isFinite(parsedLng) ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        setError('Please check your location coordinates.');
        return;
      }
      latitude = parsedLat;
      longitude = parsedLng;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await register({
        fullName: nameTrimmed,
        phone: phoneTrimmed,
        email: emailTrimmed || undefined,
        password,
        addressLine: addressTrimmed,
        landmark: landmark.trim() || undefined,
        pincode: pincodeTrimmed || undefined,
        latitude,
        longitude,
      });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(sanitizePlainText(err.userMessage));
      } else {
        setError('Could not create your account right now. Please try again.');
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
          contentContainerStyle={commonStyles.content}
          keyboardShouldPersistTaps="handled"
        >
          <BrandHeader title="Create Account" compact />

          <View style={commonStyles.card}>
            <Text style={commonStyles.subtitle}>
              Pin your location so we can match your delivery area and partner
              automatically.
            </Text>

            {error ? (
              <View style={[commonStyles.errorBanner, styles.bannerGap]}>
                <Text style={commonStyles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={commonStyles.label}>Full Name *</Text>
              <TextInput
                testID="register-name-input"
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Priya Nair"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Phone Number *</Text>
              <TextInput
                testID="register-phone-input"
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 9876543210"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Email (Optional)</Text>
              <TextInput
                testID="register-email-input"
                value={email}
                onChangeText={setEmail}
                placeholder="priya@example.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <PasswordInput
                testID="register-password-input"
                toggleTestID="register-password-toggle"
                value={password}
                onChangeText={setPassword}
                placeholder="At least 10 characters"
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Delivery Address *</Text>
              <TextInput
                testID="register-address-input"
                value={addressLine}
                onChangeText={setAddressLine}
                placeholder="Flat no., building, street"
                placeholderTextColor={colors.textMuted}
                multiline
                style={[commonStyles.input, styles.multiline]}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Landmark (Optional)</Text>
              <TextInput
                testID="register-landmark-input"
                value={landmark}
                onChangeText={setLandmark}
                placeholder="Near temple or park"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Area Pincode (Optional — Auto-Matches Delivery Area)</Text>
              <TextInput
                testID="register-pincode-input"
                value={pincode}
                onChangeText={(v) => setPincode(v.replace(/\D/g, '').slice(0, 6))}
                placeholder="e.g. 380009"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Delivery Area Pin</Text>
              <View style={styles.pinActions}>
                <View style={styles.flex}>
                  <PrimaryButton
                    testID="register-pin-location"
                    label={
                      pinLoading ? 'Finding location...' : 'Use Current Location'
                    }
                    variant="outline"
                    loading={pinLoading}
                    onPress={() => void handlePinLocation()}
                  />
                </View>
                {latitudeText || longitudeText ? (
                  <PrimaryButton
                    label="Clear"
                    variant="secondary"
                    onPress={() => {
                      setLatitudeText('');
                      setLongitudeText('');
                    }}
                  />
                ) : null}
              </View>
              <View style={styles.coordsRow}>
                <View style={styles.flex}>
                  <Text style={commonStyles.muted}>Latitude</Text>
                  <TextInput
                    testID="register-lat-input"
                    value={latitudeText}
                    onChangeText={setLatitudeText}
                    placeholder="e.g. 18.5251"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                    style={commonStyles.input}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={commonStyles.muted}>Longitude</Text>
                  <TextInput
                    testID="register-lng-input"
                    value={longitudeText}
                    onChangeText={setLongitudeText}
                    placeholder="e.g. 73.8551"
                    placeholderTextColor={colors.textMuted}
                    keyboardType="numeric"
                    style={commonStyles.input}
                  />
                </View>
              </View>
            </View>

            <PrimaryButton
              testID="register-submit-button"
              label={submitting ? 'Creating account...' : 'Create Account'}
              loading={submitting}
              onPress={() => void handleRegister()}
            />

            <View style={styles.backBtn}>
              <PrimaryButton
                label="Already have an account? Sign In"
                variant="outline"
                onPress={() => navigation.goBack()}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bannerGap: {
    marginTop: 10,
    marginBottom: 6,
  },
  field: {
    marginTop: 12,
    marginBottom: 4,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  pinActions: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  backBtn: {
    marginTop: 10,
  },
});
