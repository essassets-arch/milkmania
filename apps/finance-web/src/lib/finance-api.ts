import type {
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
} from '@milkmania/shared';
import {
  apiFetchBlob,
  apiRequest,
  buildQueryString,
  generateIdempotencyKey,
  setCsrfToken,
} from './api-client';
import { istDateBoundsToIso } from './format';
import type {
  AuditLogDto,
  AuthUser,
  CodCashBalancesResponseDto,
  CustomerCalendarMonthDto,
  CustomerDto,
  FinanceAccountDto,
  FinanceBillingResponseDto,
  FinanceSummaryDto,
  LedgerEntryDto,
  P2pPaymentDto,
  PaginatedResponse,
  PartnerCashEntriesResponseDto,
  PartnerCashEntryDto,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  SalarySummaryResponseDto,
  SupplyReconciliationDto,
  SupplyRecordDto,
} from './types';

export const authApi = {
  async login(
    identifier: string,
    password: string,
    totpCode?: string,
  ): Promise<{ user: AuthUser; csrfToken: string }> {
    const res = await apiRequest<{ user: AuthUser; csrfToken: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: {
          identifier,
          password,
          clientType: 'web',
          ...(totpCode ? { totpCode } : {}),
        },
        skipCsrf: true,
        skipAutoRefresh: true,
      },
    );
    setCsrfToken(res.csrfToken);
    return res;
  },
  async me(): Promise<{ user: AuthUser }> {
    return apiRequest<{ user: AuthUser }>('/auth/me');
  },
  async logout(): Promise<void> {
    try {
      await apiRequest<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
        body: {},
        skipAutoRefresh: true,
      });
    } finally {
      setCsrfToken(null);
    }
  },
};

export const p2pApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: P2pPaymentStatus | '';
      customerId?: string;
      isOverridden?: 'true' | 'false' | '';
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'amountMinor' | 'status';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<P2pPaymentDto>>(
      `/p2p-payments${buildQueryString(params)}`,
      { signal },
    );
  },
  getById(id: string, signal?: AbortSignal) {
    return apiRequest<P2pPaymentDto>(`/p2p-payments/${id}`, { signal });
  },
  getScreenshotBlob(id: string, signal?: AbortSignal) {
    return apiFetchBlob(`/p2p-payments/${id}/screenshot`, signal);
  },
  approve(id: string, reason?: string | null, idempotencyKey?: string) {
    return apiRequest<P2pPaymentDto & { ledgerEntryId: string }>(
      `/p2p-payments/${id}/approve`,
      {
        method: 'POST',
        body: { reason: reason || undefined },
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey('fin_app'),
      },
    );
  },
  reject(id: string, reason: string) {
    return apiRequest<P2pPaymentDto>(`/p2p-payments/${id}/reject`, {
      method: 'POST',
      body: { reason },
    });
  },
};

export const financeApi = {
  getSummary(
    params: { fromDate?: string; toDate?: string } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<FinanceSummaryDto>(
      `/finance/summary${buildQueryString({
        fromDate: params.fromDate,
        toDate: params.toDate,
      })}`,
      { signal },
    );
  },
  getBilling(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      fromDate?: string;
      toDate?: string;
      year?: number;
      month?: number;
      customerId?: string;
      sortBy?:
        | 'fullName'
        | 'milkAmountMinor'
        | 'addonAmountMinor'
        | 'totalBilledMinor'
        | 'currentBalanceMinor';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<FinanceBillingResponseDto>(
      `/finance/billing${buildQueryString(params)}`,
      { signal },
    );
  },
  getAccounts(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      balanceFilter?: 'ALL' | 'DUE' | 'CREDIT' | 'SETTLED';
      approvalStatus?: CustomerApprovalStatus | '';
      sortBy?: 'balanceMinor' | 'fullName' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<FinanceAccountDto>>(
      `/finance/accounts${buildQueryString(params)}`,
      { signal },
    );
  },
  getLedger(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      customerId?: string;
      entryType?: LedgerEntryType | '';
      direction?: LedgerDirection | '';
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'amountMinor';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<LedgerEntryDto>>(
      `/finance/ledger${buildQueryString(params)}`,
      { signal },
    );
  },
};

export const customersApi = {
  getById(id: string, signal?: AbortSignal) {
    return apiRequest<CustomerDto>(`/customers/${id}`, { signal });
  },
  getCalendar(id: string, year: number, month: number, signal?: AbortSignal) {
    return apiRequest<CustomerCalendarMonthDto>(
      `/customers/${id}/calendar${buildQueryString({ year, month })}`,
      { signal },
    );
  },
};

export const supplyApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: 'supplyDate' | 'volumeMl' | 'costMinor' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<SupplyRecordDto>>(
      `/supply${buildQueryString(params)}`,
      { signal },
    );
  },
  getReconciliation(date: string, signal?: AbortSignal) {
    return apiRequest<SupplyReconciliationDto>(
      `/supply/reconciliation${buildQueryString({ date })}`,
      { signal },
    );
  },
};

export const auditApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      entityType?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'action' | 'entityType';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    const isoBounds = istDateBoundsToIso(params.fromDate, params.toDate);
    return apiRequest<PaginatedResponse<AuditLogDto>>(
      `/audit-logs${buildQueryString({
        ...params,
        fromDate: isoBounds.fromDate,
        toDate: isoBounds.toDate,
      })}`,
      { signal },
    );
  },
};

export const salaryApi = {
  getSummary(month?: string, signal?: AbortSignal) {
    return apiRequest<SalarySummaryResponseDto>(
      `/salary/summary${buildQueryString({ month })}`,
      { signal },
    );
  },
  generateStatements(month?: string) {
    return apiRequest('/salary/generate', { method: 'POST', body: { month } });
  },
  markPaid(statementId: string, notes?: string) {
    return apiRequest(`/salary/${statementId}/mark-paid`, {
      method: 'POST',
      body: { notes },
      idempotencyKey: generateIdempotencyKey('fin_sal'),
    });
  },
  adjustStatement(
    statementId: string,
    body: {
      payableDays?: number;
      workingDays?: number;
      bonusMinor?: number;
      advanceRecoveryMinor?: number;
      shortageDeductionMinor?: number;
    },
  ) {
    return apiRequest(`/salary/${statementId}/adjust`, {
      method: 'PATCH',
      body,
    });
  },
  listCashEntries(
    params: {
      deliveryBoyId?: string;
      entryType?: PartnerCashEntryType | '';
      fromDate?: string;
      toDate?: string;
      search?: string;
      page?: number;
      limit?: number;
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PartnerCashEntriesResponseDto>(
      `/salary/cash-entries${buildQueryString(params)}`,
      { signal },
    );
  },
  createCashEntry(
    body: {
      deliveryBoyId: string;
      entryType: Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>;
      paymentMode?: Exclude<PartnerCashPaymentMode, 'SALARY_DEDUCTION'>;
      amountMinor: number;
      entryDate?: string;
      referenceNo?: string;
      notes: string;
    },
    idempotencyKey?: string,
  ) {
    return apiRequest<{
      entry: PartnerCashEntryDto;
      outstandingAdvanceMinor: number;
      outstandingAdvanceFormatted: string;
    }>('/salary/cash-entries', {
      method: 'POST',
      body,
      idempotencyKey: idempotencyKey ?? generateIdempotencyKey('fin_pcash'),
    });
  },
  updateCashEntryNote(id: string, body: { notes: string; referenceNo?: string | null }) {
    return apiRequest<PartnerCashEntryDto>(`/salary/cash-entries/${id}/note`, {
      method: 'PATCH',
      body,
    });
  },
};

export const codCashApi = {
  getBalances(signal?: AbortSignal) {
    return apiRequest<CodCashBalancesResponseDto>('/cod-cash/balances', { signal });
  },
  confirmHandover(body: {
    deliveryBoyId: string;
    amountMinor: number;
    declaredMinor?: number;
    verifiedMinor?: number;
    notes?: string;
  }) {
    return apiRequest('/cod-cash/handovers', {
      method: 'POST',
      body,
      idempotencyKey: generateIdempotencyKey('fin_cod'),
    });
  },
};

export interface RefundRecordDto {
  id: string;
  customerId: string;
  orderId: string | null;
  ticketId: string | null;
  amountMinor: number;
  amountFormatted: string;
  destination: string;
  reason: string;
  createdAt: string;
}

export interface FinanceAnalyticsDto {
  paymentMethodMix: Array<{
    method: string;
    count: number;
    totalMinor: number;
    totalFormatted: string;
  }>;
  refundSummary: { count: number; totalMinor: number; totalFormatted: string };
  prepaidSummary: {
    packsSold: number;
    collectedMinor: number;
    collectedFormatted: string;
    customerSavingsMinor: number;
    customerSavingsFormatted: string;
    totalLitresBooked: number;
  };
  codVarianceByRider: Array<{
    deliveryBoyId: string;
    riderName: string;
    totalVarianceMinor: number;
    totalVarianceFormatted: string;
    handovers: number;
  }>;
}

export const v3FinanceApi = {
  adjustWallet(body: {
    customerId: string;
    direction: 'CREDIT' | 'DEBIT';
    amountMinor: number;
    reason: string;
  }) {
    return apiRequest<{ newBalanceFormatted: string }>('/finance/wallet/adjust', {
      method: 'POST',
      body,
    });
  },
  listRefunds(signal?: AbortSignal) {
    return apiRequest<{ items: RefundRecordDto[] }>('/finance/refunds', { signal });
  },
  createRefund(body: {
    customerId: string;
    orderId?: string;
    ticketId?: string;
    amountMinor: number;
    destination: 'WALLET' | 'ORIGINAL_SOURCE';
    reason: string;
  }) {
    return apiRequest<RefundRecordDto>('/finance/refunds', {
      method: 'POST',
      body,
      idempotencyKey: generateIdempotencyKey('fin_ref'),
    });
  },
  getAnalytics(signal?: AbortSignal) {
    return apiRequest<FinanceAnalyticsDto>('/finance/reports/analytics', { signal });
  },
};
