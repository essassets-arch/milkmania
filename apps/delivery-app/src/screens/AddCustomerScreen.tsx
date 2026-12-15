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
import { hasAuthority } from '@milkmania/shared';
import { PrimaryButton } from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { useOptionalAuth } from '../lib/auth-context';
import { DELIVERY_COPY, sanitizePlainText } from '../lib/copy';
import { deliveryApi } from '../lib/delivery-api';
import { colors, commonStyles, spacing } from '../theme';

const PHONE_REGEX = /^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,18}$/;

export function AddCustomerScreen() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const canSubmitCustomer = hasAuthority(
    user?.effectiveAuthority,
    'delivery_add_customer',
    'WRITE',
    user?.role,
  );
  const navigation = useNavigation<any>();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [landmark, setLandmark] = useState('');
  const [notes, setNotes] = useState('');
  const [latitudeText, setLatitudeText] = useState('');
  const [longitudeText, setLongitudeText] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const handlePinLocation = async () => {
    setError(null);
    setPinLoading(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setError(
          'Location access was not allowed. You can still enter coordinates manually or submit without a pin.',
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
        'Could not read GPS location right now. You can enter coordinates manually or submit without a pin.',
      );
    } finally {
      setPinLoading(false);
    }
  };

  const handleClearPin = () => {
    setLatitudeText('');
    setLongitudeText('');
  };

  const handleSubmit = async () => {
    if (submitLockRef.current) return;
    setError(null);
    setSuccessMessage(null);

    const nameTrimmed = fullName.trim();
    const phoneTrimmed = phone.trim();
    const emailTrimmed = email.trim();
    const addressTrimmed = addressLine.trim();
    const latTrimmed = latitudeText.trim();
    const lngTrimmed = longitudeText.trim();

    if (nameTrimmed.length < 2) {
      setError('Please enter the customer full name (at least 2 letters).');
      return;
    }
    if (!PHONE_REGEX.test(phoneTrimmed)) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }
    if (addressTrimmed.length < 5) {
      setError('Please enter the full delivery address.');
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
        setError('Please check the pinned location coordinates.');
        return;
      }
      latitude = parsedLat;
      longitude = parsedLng;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const created = await deliveryApi.submitCustomer({
        fullName: nameTrimmed,
        phone: phoneTrimmed,
        email: emailTrimmed || null,
        addressLine: addressTrimmed,
        landmark: landmark.trim() || null,
        latitude,
        longitude,
        notes: notes.trim() || null,
      });

      setFullName('');
      setPhone('');
      setEmail('');
      setAddressLine('');
      setLandmark('');
      setNotes('');
      setLatitudeText('');
      setLongitudeText('');
      setSuccessMessage(
        `${created.fullName} has been sent for approval. ${DELIVERY_COPY.submissionPendingNotice}`,
      );
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(sanitizePlainText(err.userMessage));
      } else {
        setError('Could not submit customer details right now. Please try again.');
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={commonStyles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View>
            <Text style={commonStyles.title}>Add New Customer</Text>
            <Text style={commonStyles.subtitle}>
              Submitted customers are reviewed by the office team before joining
              your active route.
            </Text>
          </View>

          {error ? (
            <View style={commonStyles.errorBanner}>
              <Text style={commonStyles.errorBannerText}>{error}</Text>
            </View>
          ) : null}

          {successMessage ? (
            <View style={[commonStyles.successBanner, styles.successBox]}>
              <Text style={commonStyles.successBannerText}>
                {successMessage}
              </Text>
              <PrimaryButton
                label="View My Requests"
                variant="outline"
                onPress={() => navigation.navigate('MyRequests')}
              />
            </View>
          ) : null}

          <View style={commonStyles.card}>
            <View style={styles.field}>
              <Text style={commonStyles.label}>Customer Full Name *</Text>
              <TextInput
                testID="add-customer-name"
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Suresh Kale"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Phone Number *</Text>
              <TextInput
                testID="add-customer-phone"
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 9822001122"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Email (Optional)</Text>
              <TextInput
                testID="add-customer-email"
                value={email}
                onChangeText={setEmail}
                placeholder="customer@example.com"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Delivery Address *</Text>
              <TextInput
                testID="add-customer-address"
                value={addressLine}
                onChangeText={setAddressLine}
                placeholder="House no., building, street"
                placeholderTextColor={colors.textMuted}
                multiline
                style={[commonStyles.input, styles.multiline]}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Landmark (Optional)</Text>
              <TextInput
                testID="add-customer-landmark"
                value={landmark}
                onChangeText={setLandmark}
                placeholder="Near temple, gate, or main road"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={commonStyles.label}>Location Pin (Optional)</Text>
              <View style={styles.pinActions}>
                <View style={styles.flex}>
                  <PrimaryButton
                    testID="pin-location-button"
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
                    onPress={handleClearPin}
                  />
                ) : null}
              </View>

              <View style={styles.coordsRow}>
                <View style={styles.flex}>
                  <Text style={commonStyles.muted}>Latitude</Text>
                  <TextInput
                    testID="add-customer-lat"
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
                    testID="add-customer-lng"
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

            <View style={styles.field}>
              <Text style={commonStyles.label}>Delivery Notes (Optional)</Text>
              <TextInput
                testID="add-customer-notes"
                value={notes}
                onChangeText={setNotes}
                placeholder="Morning gate instructions or milk preference"
                placeholderTextColor={colors.textMuted}
                style={commonStyles.input}
              />
            </View>

            {canSubmitCustomer ? (
              <PrimaryButton
                testID="submit-customer-button"
                label={submitting ? 'Submitting...' : 'Submit for Approval'}
                loading={submitting}
                onPress={() => void handleSubmit()}
              />
            ) : (
              <View style={commonStyles.errorBanner}>
                <Text style={commonStyles.errorBannerText}>
                  Adding new customers is currently turned off by your Super Admin.
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: {
    marginBottom: 14,
  },
  multiline: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  pinActions: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  coordsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  successBox: {
    gap: 10,
  },
});
