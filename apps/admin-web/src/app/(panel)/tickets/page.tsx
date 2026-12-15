'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LifeBuoy, MessageSquare, RefreshCw, Send } from 'lucide-react';
import { TICKET_STATUS_LABELS } from '@milkmania/shared';
import { ticketsApi, type SupportTicketDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

function ticketTone(status: string): 'green' | 'amber' | 'neutral' {
  if (status === 'RESOLVED' || status === 'CLOSED') return 'green';
  if (status === 'OPEN' || status === 'IN_PROGRESS') return 'amber';
  return 'neutral';
}

export default function TicketsPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit } = useAuthority();
  const canReplyTicket = canWrite('admin_tickets');
  const canEditTicket = canEdit('admin_tickets');
  const [items, setItems] = useState<SupportTicketDto[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadTickets = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await ticketsApi.list(statusFilter || undefined, signal);
        setItems(res.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Could not load tickets.');
      } finally {
        setLoading(false);
      }
    },
    [statusFilter],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadTickets(c.signal);
    return () => c.abort();
  }, [loadTickets]);

  const selectedTicket = useMemo(
    () => (selectedId ? items.find((t) => t.id === selectedId) ?? null : null),
    [items, selectedId],
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (t) =>
        t.ticketNumber.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.customerPhone.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [items, searchQuery]);

  const handleReply = async (id: string) => {
    const msg = (replyDrafts[id] ?? '').trim();
    if (!msg || busyId) return;
    setBusyId(id);
    try {
      await ticketsApi.reply(id, msg);
      setReplyDrafts((prev) => ({ ...prev, [id]: '' }));
      showToast('Reply sent to customer.');
      await loadTickets();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.userMessage : 'Could not send reply.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatus = async (id: string, status: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await ticketsApi.updateStatus(id, status);
      const label = TICKET_STATUS_LABELS[status] ?? 'Updated';
      showToast(`Ticket status updated to ${label}.`);
      await loadTickets();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.userMessage : 'Could not update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const columns: TableColumn<SupportTicketDto>[] = [
    {
      key: 'ticket',
      header: 'Ticket #',
      sortValue: (t) => t.ticketNumber,
      render: (t) => (
        <div className="inline-flex items-center gap-1.5 font-semibold text-hills-text">
          <LifeBuoy className="h-3.5 w-3.5 shrink-0 text-hills-green" />
          <span className="tabular-nums">{t.ticketNumber}</span>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (t) => t.customerName,
      render: (t) => (
        <div>
          <p className="font-semibold text-hills-text">{t.customerName}</p>
          <p className="text-xs text-hills-secondary">{t.customerPhone}</p>
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Subject & Issue',
      sortValue: (t) => t.subject,
      render: (t) => (
        <div className="max-w-md">
          <p className="font-semibold text-hills-text">{t.subject}</p>
          <p className="line-clamp-2 text-xs text-hills-secondary">{t.description}</p>
        </div>
      ),
    },
    {
      key: 'replies',
      header: 'Replies',
      align: 'right',
      sortValue: (t) => t.messages.length,
      render: (t) => (
        <span className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-hills-secondary">
          <MessageSquare className="h-3.5 w-3.5 text-hills-muted" />
          {t.messages.length}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (t) => t.statusLabel,
      render: (t) => <StatusBadge label={t.statusLabel} tone={ticketTone(t.status)} />,
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (t) => new Date(t.createdAt).getTime(),
      render: (t) => (
        <span className="text-xs text-hills-muted whitespace-nowrap">
          {formatIstDateTime(t.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (t) => (
        <div
          className="inline-flex flex-wrap items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setSelectedId(t.id)}
            className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
          >
            <Send className="h-3 w-3" />
            {canReplyTicket ? 'Reply' : 'View'}
          </button>
          {canEditTicket && t.status !== 'RESOLVED' && t.status !== 'CLOSED' ? (
            <button
              type="button"
              disabled={busyId === t.id}
              onClick={() => void handleStatus(t.id, 'RESOLVED')}
              className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
            >
              Resolve
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Customer Support Tickets
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Track, reply to, and resolve customer delivery or product issues
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Filter tickets by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
          <button
            type="button"
            onClick={() => void loadTickets()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by ticket number, customer name, phone, or issue..."
        onClearAll={
          searchQuery || statusFilter
            ? () => {
                setSearchQuery('');
                setStatusFilter('');
              }
            : undefined
        }
      />

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadTickets()} /> : null}

      {loading && items.length === 0 ? (
        <TableSkeleton rows={5} cols={7} />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title="No support tickets found"
          description="Customer issues raised from the website or mobile app appear here."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={filteredItems}
          rowKey={(t) => t.id}
          onRowClick={(t) => setSelectedId(t.id)}
          defaultSort={{ key: 'created', order: 'desc' }}
          clientPagination
        />
      )}

      <SlideOverDrawer
        open={Boolean(selectedTicket)}
        onClose={() => setSelectedId(null)}
        title={
          selectedTicket
            ? `Ticket ${selectedTicket.ticketNumber} — ${selectedTicket.subject}`
            : 'Support Ticket'
        }
        subtitle={
          selectedTicket
            ? `${selectedTicket.customerName} (${selectedTicket.customerPhone}) · ${formatIstDateTime(selectedTicket.createdAt)}`
            : undefined
        }
      >
        {selectedTicket ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/60 p-4">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-hills-secondary">Current Status:</span>
                <StatusBadge
                  label={selectedTicket.statusLabel}
                  tone={ticketTone(selectedTicket.status)}
                />
              </div>
              {canEditTicket ? (
                <div className="flex flex-wrap gap-1.5">
                  {(['IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={busyId === selectedTicket.id || selectedTicket.status === st}
                      onClick={() => void handleStatus(selectedTicket.id, st)}
                      className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
                    >
                      {st === 'IN_PROGRESS' ? 'Mark In Progress' : st === 'RESOLVED' ? 'Mark Resolved' : 'Close Ticket'}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="rounded-xl border border-hills-border bg-white p-4 space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                Customer Message
              </p>
              <p className="text-sm leading-relaxed text-hills-text whitespace-pre-wrap">
                {selectedTicket.description}
              </p>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                Conversation History ({selectedTicket.messages.length})
              </p>
              {selectedTicket.messages.length === 0 ? (
                <p className="rounded-xl border border-dashed border-hills-border bg-hills-canvas/40 p-4 text-xs text-hills-muted">
                  No replies sent yet. Write a reply below to notify the customer.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedTicket.messages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-hills-text">{m.senderName}</span>
                        {m.createdAt ? (
                          <span className="text-hills-muted">{formatIstDateTime(m.createdAt)}</span>
                        ) : null}
                      </div>
                      <p className="mt-1 text-hills-secondary whitespace-pre-wrap">{m.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canReplyTicket ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleReply(selectedTicket.id);
                }}
                className="space-y-2.5 rounded-xl border border-hills-border bg-white p-4"
              >
                <label
                  htmlFor="ticket-reply-input"
                  className="block text-xs font-semibold uppercase tracking-wide text-hills-muted"
                >
                  Reply to Customer
                </label>
                <textarea
                  id="ticket-reply-input"
                  rows={3}
                  value={replyDrafts[selectedTicket.id] ?? ''}
                  onChange={(e) =>
                    setReplyDrafts((prev) => ({ ...prev, [selectedTicket.id]: e.target.value }))
                  }
                  placeholder="Write a helpful response for the customer..."
                  className="w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busyId === selectedTicket.id || !(replyDrafts[selectedTicket.id] ?? '').trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {busyId === selectedTicket.id ? 'Sending...' : 'Send Reply'}
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
