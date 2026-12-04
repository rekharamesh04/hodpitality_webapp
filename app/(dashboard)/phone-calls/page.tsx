'use client';

/**
 * Phone AI calls — TEMPORARY test feature (see lib/phone-ai.ts).
 *
 * Every call to the Phone AI line and what the assistant did with it, including
 * calls that booked nothing. Administrators of the Zocdoc Test Clinic only; the
 * API enforces the same (GET /phone-calls is admin-only and organisation-scoped).
 */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, Globe, MessageSquareText, Phone, PhoneCall, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { useAuthStore } from '@/store';
import { useActingTenant } from '@/store/platform-scope-store';
import { isOrgAdmin } from '@/constants/roles';
import { usePhoneCalls, useReviewPhoneCall } from '@/hooks/usePhoneCalls';
import {
  OUTCOME_FILTERS, callClock, callerLabel, formatCallback, intentLabel, outcomeView, phoneAiCallAvailable, stepLabel,
  type PhoneCall as Call,
} from '@/lib/phone-ai';
import { cn, getFriendlyErrorMessage } from '@/lib/utils';

const RANGES = [
  { value: 'today', label: 'Today', days: 0 },
  { value: '7d', label: '7 days', days: 7 },
  { value: '30d', label: '30 days', days: 30 },
  { value: 'all', label: 'All', days: -1 },
] as const;

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function when(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const CHANNEL_ICON = { phone: Phone, web: Globe, text: MessageSquareText } as const;

export default function PhoneCallsPage() {
  const tenant = useActingTenant();
  const role = useAuthStore((s) => s.user?.role);
  const allowed = phoneAiCallAvailable(tenant) && isOrgAdmin(role);
  const [range, setRange] = useState<(typeof RANGES)[number]['value']>('7d');
  const [outcome, setOutcome] = useState('');

  const filters = useMemo(() => {
    const r = RANGES.find((x) => x.value === range)!;
    return { from: r.days >= 0 ? isoDaysAgo(r.days) : undefined, outcome: outcome || undefined };
  }, [range, outcome]);
  const { data, isLoading, isError, error, refetch, isFetching } = usePhoneCalls(filters, allowed);
  const review = useReviewPhoneCall();

  if (!allowed) {
    return (
      <EmptyState
        icon={PhoneCall}
        title="Phone AI calls"
        description="The Phone AI call log is available to administrators of the Zocdoc Test Clinic while the line is being tested."
        className="py-16"
      />
    );
  }

  const s = data?.summary;
  const calls = data?.data ?? [];
  const tiles = [
    { label: 'Calls', value: s?.total, onClick: () => setOutcome('') },
    { label: 'Booked', value: s?.booked, onClick: () => setOutcome('booked'), tone: 'text-success' },
    { label: 'Needs review', value: s?.needsReview, onClick: () => setOutcome('needs_review'), tone: 'text-warning' },
    { label: 'Call-backs', value: s?.callbacks, onClick: () => setOutcome('callback_requested') },
    { label: 'Refills', value: s?.refills, onClick: () => setOutcome('refill_requested'), tone: 'text-warning' },
    { label: 'Not booked', value: s?.notBooked, onClick: () => setOutcome('') },
    { label: 'Emergencies', value: s?.emergencies, onClick: () => setOutcome('emergency'), tone: 'text-destructive' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Phone AI calls</h1>
          <p className="text-sm text-muted-foreground">
            Every call to the AI receptionist test line and what it did. No recordings or transcripts are kept.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={cn('mr-2 h-4 w-4', isFetching && 'animate-spin')} /> Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={t.onClick} className="text-left">
            <Card className="transition-colors hover:bg-muted/50">
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">{t.label}</p>
                <p className={cn('mt-1 text-2xl font-semibold tabular-nums', (t.value ?? 0) > 0 && t.tone)}>
                  {isLoading ? <Skeleton className="h-7 w-10" /> : t.value ?? 0}
                </p>
              </CardContent>
            </Card>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button
              key={r.value}
              type="button"
              onClick={() => setRange(r.value)}
              className={cn('rounded px-3 py-1 text-sm', range === r.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
            >
              {r.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Result"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          className="h-9 rounded-md border bg-background px-2 text-sm"
        >
          {OUTCOME_FILTERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      {isError ? (
        <ErrorState title="Couldn't load the call log" message={getFriendlyErrorMessage(error)} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : calls.length === 0 ? (
        <EmptyState icon={PhoneCall} title="No calls here yet" description="Calls to the test line show up here within seconds." className="py-12" />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Time</th>
                  <th className="px-4 py-2 font-medium">Caller</th>
                  <th className="px-4 py-2 font-medium">Wanted</th>
                  <th className="px-4 py-2 font-medium">Result</th>
                  <th className="px-4 py-2 font-medium">Details</th>
                  <th className="px-4 py-2 font-medium">Length</th>
                  <th className="px-4 py-2 font-medium">Reviewed</th>
                </tr>
              </thead>
              <tbody>
                {calls.map((c) => <CallRow key={c.id} call={c} onReview={(reviewed) => review.mutate({ id: c.id, reviewed })} busy={review.isPending} />)}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function CallRow({ call, onReview, busy }: { call: Call; onReview: (reviewed: boolean) => void; busy: boolean }) {
  const view = outcomeView(call);
  const Icon = CHANNEL_ICON[call.channel ?? 'phone'] ?? Phone;
  const details: React.ReactNode[] = [];
  if (call.patientName && call.guestId) {
    details.push(<Link key="p" href={`/guests/${call.guestId}`} className="font-medium underline-offset-2 hover:underline">{call.patientName}</Link>);
  }
  if (call.outcome === 'callback_requested') {
    details.push(
      <span key="cb">
        Call <a href={`tel:${call.callbackNumber}`} className="font-medium underline">{formatCallback(call.callbackNumber)}</a>
        {call.callbackName ? ` (${call.callbackName})` : ''}{call.callbackNote ? ` — “${call.callbackNote}”` : ''}
      </span>,
    );
  }
  if (call.outcome === 'refill_requested') {
    // Passed on by the line for a doctor to review; nothing was prescribed.
    details.push(
      <span key="rx">
        Refill: <span className="font-medium">{call.refillMedicine || 'medicine not given'}</span>
        {call.refillPharmacy ? ` → ${call.refillPharmacy}` : ''}
        {call.callbackNumber ? <> · call <a href={`tel:${call.callbackNumber}`} className="underline">{formatCallback(call.callbackNumber)}</a></> : null}
      </span>,
    );
  }
  if (['hung_up', 'in_progress'].includes(call.outcome) && call.lastStep) {
    details.push(<span key="st" className="text-muted-foreground">Stopped at: {stepLabel(call.lastStep)}</span>);
  }
  return (
    <tr className={cn('border-b last:border-0', call.needsReview && !call.reviewed && 'bg-warning/5')}>
      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{when(call.startedAt)}</td>
      <td className="whitespace-nowrap px-4 py-3">
        <span className="flex items-center gap-1.5"><Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />{callerLabel(call)}</span>
      </td>
      <td className="px-4 py-3">{intentLabel(call.intent)}</td>
      <td className="px-4 py-3"><Badge variant={view.tone}>{view.label}</Badge></td>
      <td className="max-w-[320px] px-4 py-3"><div className="flex flex-col gap-0.5">{details.length ? details : <span className="text-muted-foreground">—</span>}</div></td>
      <td className="whitespace-nowrap px-4 py-3 tabular-nums text-muted-foreground">
        {call.durationSeconds != null ? callClock(call.durationSeconds) : '—'}
      </td>
      <td className="px-4 py-3">
        {call.needsReview ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onReview(!call.reviewed)}
            title={call.reviewed ? `Checked by ${call.reviewedBy ?? 'staff'} — click to undo` : 'Mark as checked'}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            {call.reviewed ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Circle className="h-4 w-4" />}
            {call.reviewed ? 'Checked' : 'Mark checked'}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </td>
    </tr>
  );
}
