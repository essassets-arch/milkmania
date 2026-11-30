import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { StateView, StatusPill } from '../components/ui';
import { ApiClientError } from '../lib/api-client';
import { getApprovalStatusLabel, sanitizePlainText } from '../lib/copy';
import { deliveryApi } from '../lib/delivery-api';
import { formatIstDateTime } from '../lib/format';
import type { SubmittedCustomer } from '../lib/types';
import { colors, commonStyles, radii, spacing } from '../theme';

type FilterOption = 'ALL' | CustomerApprovalStatus;

const FILTERS: Array<{ key: FilterOption; label: string }> = [
  { key: 'ALL', label: 'All' },
  {
    key: CustomerApprovalStatus.PENDING_APPROVAL,
    label: 'Waiting for approval',
  },
  { key: CustomerApprovalStatus.APPROVED, label: 'Active' },
  { key: CustomerApprovalStatus.REJECTED, label: 'Not approved' },
];

export function MySubmissionsScreen() {
  const [filter, setFilter] = useState<FilterOption>('ALL');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<SubmittedCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSubmissions = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const res = await deliveryApi.listMySubmissions({
          page: 1,
          limit: 50,
          search: search.trim() || undefined,
          approvalStatus: filter === 'ALL' ? undefined : filter,
        });
        setItems(res.items);
      } catch (err) {
        setError(
          err instanceof ApiClientError
            ? sanitizePlainText(err.userMessage)
            : 'Could not load your submitted customers right now.',
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter, search],
  );

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  return (
    <SafeAreaView style={commonStyles.screen} edges={['top']}>
      <ScrollView
        contentContainerStyle={commonStyles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadSubmissions(true)}
            tintColor={colors.primary}
          />
        }
      >
        <View>
          <Text style={commonStyles.title}>My Customer Requests</Text>
          <Text style={commonStyles.subtitle}>
            Track customers you submitted for office approval.
          </Text>
        </View>

        <TextInput
          testID="submissions-search-input"
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, phone, or address"
          placeholderTextColor={colors.textMuted}
          style={commonStyles.input}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((opt) => {
            const active = filter === opt.key;
            return (
              <Pressable
                key={opt.key}
                testID={`filter-chip-${opt.key}`}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setFilter(opt.key)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {loading && items.length === 0 ? (
          <StateView
            mode="loading"
            title="Loading requests"
            message="Checking your submitted customer requests..."
          />
        ) : error && items.length === 0 ? (
          <StateView
            mode="error"
            title="Could not load requests"
            message={error}
            actionLabel="Try Again"
            onAction={() => void loadSubmissions()}
          />
        ) : items.length === 0 ? (
          <StateView
            mode="empty"
            title="No customer requests found"
            message="Use Add Customer to send a new customer request for approval."
          />
        ) : (
          items.map((item) => {
            const tone =
              item.approvalStatus === CustomerApprovalStatus.APPROVED
                ? 'success'
                : item.approvalStatus === CustomerApprovalStatus.REJECTED
                  ? 'danger'
                  : 'warning';
            const statusText = sanitizePlainText(
              item.approvalStatusLabel ||
                getApprovalStatusLabel(item.approvalStatus),
            );

            return (
              <View
                key={item.id}
                testID={`submission-card-${item.id}`}
                style={commonStyles.card}
              >
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitleWrap}>
                    <Text style={styles.customerName}>{item.fullName}</Text>
                    <Text style={commonStyles.subtitle}>{item.phone}</Text>
                  </View>
                  <StatusPill label={statusText} tone={tone} />
                </View>

                <Text style={styles.addressText}>{item.addressLine}</Text>
                {item.landmark ? (
                  <Text style={commonStyles.muted}>
                    Landmark: {item.landmark}
                  </Text>
                ) : null}

                {item.zone ? (
                  <Text style={styles.metaLine}>
                    Delivery area: {item.zone.name}
                  </Text>
                ) : null}

                {item.rejectionReason ? (
                  <View style={[commonStyles.errorBanner, styles.reasonBox]}>
                    <Text style={commonStyles.errorBannerText}>
                      Note: {sanitizePlainText(item.rejectionReason)}
                    </Text>
                  </View>
                ) : null}

                <Text style={[commonStyles.muted, styles.dateLine]}>
                  Submitted: {formatIstDateTime(item.createdAt)}
                </Text>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  customerName: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  addressText: {
    marginTop: 8,
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 20,
  },
  metaLine: {
    marginTop: 6,
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  reasonBox: {
    marginTop: 8,
  },
  dateLine: {
    marginTop: 8,
  },
});
