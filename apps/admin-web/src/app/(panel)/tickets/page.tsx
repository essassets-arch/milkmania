'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { LifeBuoy, RefreshCw, Send } from 'lucide-react';
import { TICKET_STATUS_LABELS } from '@milkmania/shared';
import { ticketsApi, type SupportTicketDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function TicketsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<SupportTicketDto[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadTickets()} /> : null}

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No support tickets found"
          description="Customer issues raised from the website or mobile app appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((t) => (
            <div key={t.id} className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <LifeBuoy className="h-4 w-4 text-hills-green" />
                    <span className="text-xs font-bold text-hills-muted">{t.ticketNumber}</span>
                    <StatusBadge
                      label={t.statusLabel}
                      tone={t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'green' : 'amber'}
                    />
                  </div>
                  <h2 className="mt-1 text-base font-bold text-hills-text">{t.subject}</h2>
                  <p className="text-xs text-hills-secondary">
                    {t.customerName} ({t.customerPhone}) · {formatIstDateTime(t.createdAt)}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {(['IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void handleStatus(t.id, st)}
                      className="rounded-lg border border-hills-border bg-white px-2.5 py-1 text-xs font-medium hover:bg-hills-subtle"
                    >
                      {st === 'IN_PROGRESS' ? 'In Progress' : st === 'RESOLVED' ? 'Resolve' : 'Close'}
                    </button>
                  ))}
                </div>
              </div>

              <p className="rounded-xl bg-hills-canvas/70 p-3 text-sm text-hills-text">
                {t.description}
              </p>

              {t.messages.length > 0 ? (
                <div className="space-y-2 border-l-2 border-hills-green-soft pl-3">
                  {t.messages.map((m) => (
                    <div key={m.id} className="text-xs">
                      <span className="font-semibold text-hills-text">{m.senderName}:</span>{' '}
                      <span className="text-hills-secondary">{m.message}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyDrafts[t.id] ?? ''}
                  onChange={(e) =>
                    setReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))
                  }
                  placeholder="Write a reply to customer..."
                  className="flex-1 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void handleReply(t.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                >
                  <Send className="h-3.5 w-3.5" />
                  Reply
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
