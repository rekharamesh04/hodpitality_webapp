/**
 * Phone AI test line — TEMPORARY, for testing only.
 *
 * A browser call into the same Amazon Connect flow as the toll-free test number:
 * the AI asks for the caller's details and books into the Zocdoc Test Clinic. The
 * button is shown only while working in that clinic; the server checks again
 * (Zocdoc Test Clinic users and super admins only).
 *
 * To remove: delete this file, components/phone-ai/, the <PhoneAiCallButton />
 * line in app/(dashboard)/layout.tsx, the Chime/Lambda entries in next.config.ts
 * (CSP connect-src and the microphone permission), and the amazon-chime-sdk-js
 * dependency.
 */

/** The only organisation the test line books into. */
export const PHONE_AI_TEST_TENANT = 'tenant-b61d8f62-8ec4-4459-9468-24f9c1e4a325';

/** Starts a browser call (Lambda in us-west-2). Not a secret: it requires a signed-in user. */
export const PHONE_AI_CALL_URL = 'https://rwozyffk7amlc7jnljviowupuq0zoysg.lambda-url.us-west-2.on.aws/';

/** Whether to show the "Connect to call service" button for the organisation being worked in. */
export function phoneAiCallAvailable(actingTenant: string | null | undefined): boolean {
  return actingTenant === PHONE_AI_TEST_TENANT;
}

// ── Call log (GET /phone-calls) ──────────────────────────────

export type CallOutcome =
  | 'in_progress' | 'booked' | 'cancelled' | 'rescheduled' | 'callback_requested' | 'refill_requested' | 'declined'
  | 'not_verified' | 'not_found' | 'no_upcoming' | 'limit_reached' | 'emergency' | 'info'
  | 'not_understood' | 'no_openings' | 'no_doctor' | 'error' | 'hung_up';

export interface PhoneCall {
  id: string;
  channel?: 'phone' | 'web' | 'text';
  intent?: string;
  outcome: CallOutcome;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
  callerLast4?: string;
  callbackNumber?: string;
  callbackName?: string;
  callbackNote?: string;
  /** A refill request, as the caller said it: passed on for a doctor to review, never approved by the line. */
  refillMedicine?: string;
  refillPharmacy?: string;
  lastStep?: string;
  guestId?: string;
  patientName?: string;
  appointmentId?: string;
  needsReview?: boolean;
  reviewed?: boolean;
  reviewedBy?: string;
}

export interface PhoneCallSummary {
  total: number; booked: number; notBooked: number; needsReview: number;
  callbacks: number; refills?: number; emergencies: number; hungUp: number;
}

type Tone = 'success' | 'warning' | 'destructive' | 'info' | 'muted';

const OUTCOMES: Record<CallOutcome, { label: string; tone: Tone }> = {
  booked:             { label: 'Booked',                tone: 'success' },
  rescheduled:        { label: 'Rescheduled',           tone: 'success' },
  cancelled:          { label: 'Cancelled a visit',     tone: 'info' },
  callback_requested: { label: 'Wants a call back',     tone: 'warning' },
  refill_requested:   { label: 'Wants a refill',        tone: 'warning' },
  emergency:          { label: 'Emergency — told 911',  tone: 'destructive' },
  declined:           { label: 'Caller said no',        tone: 'muted' },
  not_verified:       { label: "Details didn't match",  tone: 'warning' },
  not_found:          { label: 'No patient record',     tone: 'muted' },
  no_upcoming:        { label: 'No upcoming visit',     tone: 'muted' },
  limit_reached:      { label: 'Daily limit reached',   tone: 'warning' },
  info:               { label: 'Asked a question',      tone: 'muted' },
  not_understood:     { label: "AI didn't understand",  tone: 'warning' },
  no_openings:        { label: 'No openings',           tone: 'warning' },
  no_doctor:          { label: 'No doctor available',   tone: 'warning' },
  error:              { label: 'System problem',        tone: 'destructive' },
  hung_up:            { label: 'Hung up',               tone: 'muted' },
  in_progress:        { label: 'In progress',           tone: 'info' },
};

const INTENTS: Record<string, string> = {
  book: 'Book', cancel: 'Cancel', reschedule: 'Reschedule', callback: 'Call back', refill: 'Refill',
  info: 'Question', emergency: 'Emergency', other: '—',
};

const STEPS: Record<string, string> = {
  FirstName: 'first name', LastName: 'last name', DateOfBirth: 'date of birth', Email: 'email',
  EmailOK: 'email check', Phone: 'phone', UseCallerNumber: 'phone', Address: 'address', Reason: 'reason',
  VisitDate: 'day', VisitTime: 'time', Confirm: 'final yes/no', ChangeField: 'making a change',
  Which: 'choosing a visit', CallbackOk: 'call-back offer', CallbackPhone: 'call-back number',
  CallbackName: 'name', CallbackNote: 'topic', Medicine: 'medicine', Pharmacy: 'pharmacy',
};

/** A call still "in progress" after this long ended without the line hearing about it. */
const ABANDONED_AFTER_MS = 30 * 60 * 1000;

export function outcomeView(call: Pick<PhoneCall, 'outcome' | 'startedAt'>, now: number = Date.now()): { label: string; tone: Tone } {
  if (call.outcome === 'in_progress' && call.startedAt && now - Date.parse(call.startedAt) > ABANDONED_AFTER_MS) {
    return { label: 'Abandoned', tone: 'muted' };
  }
  return OUTCOMES[call.outcome] ?? { label: call.outcome, tone: 'muted' };
}

export function intentLabel(intent: string | undefined): string {
  return INTENTS[intent ?? ''] ?? '—';
}

export function stepLabel(step: string | undefined): string {
  return step ? STEPS[step] ?? step : '';
}

export function callerLabel(call: Pick<PhoneCall, 'channel' | 'callerLast4'>): string {
  if (call.channel === 'web') return 'Browser test';
  if (call.channel === 'text') return 'Text test';
  return call.callerLast4 ? `••• ${call.callerLast4}` : 'Hidden number';
}

export const OUTCOME_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All results' },
  { value: 'needs_review', label: 'Needs review' },
  ...(['booked', 'rescheduled', 'cancelled', 'callback_requested', 'refill_requested', 'emergency', 'declined', 'not_verified',
       'not_understood', 'hung_up', 'error'] as CallOutcome[]).map((o) => ({ value: o, label: OUTCOMES[o].label })),
];

/** "+14698186579" → "+1 469-818-6579"; anything else unchanged. */
export function formatCallback(number: string | undefined): string {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(number ?? '');
  return m ? `+1 ${m[1]}-${m[2]}-${m[3]}` : number ?? '';
}

/** The Phone AI line writes this at the start of every appointment note it creates. */
export function bookedByPhoneAi(notes: unknown): boolean {
  return typeof notes === 'string' && notes.startsWith('Booked by Phone AI');
}

/** 65 → "1:05" */
export function callClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
