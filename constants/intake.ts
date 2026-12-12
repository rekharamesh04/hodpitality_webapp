/**
 * Patient intake at check-in: a government ID, the insurance card (or "I do not have insurance"),
 * and a short medical questionnaire.
 *
 * The keys and limits mirror the API's app/intake.py — the API checks everything again, so a
 * difference here shows up as a clear 400, never as bad data. The wording lives only here.
 *
 *   * ID: asked when none is on file or it has expired. A scan is "pending" until a member of
 *     staff compares it with the person and marks it verified (ID type and expiry date).
 *   * Insurance: nothing on file → scan the card, or "I do not have insurance" (self-pay).
 *     Something on file → "Has your insurance changed?", once a day.
 *   * Questionnaire: every visit. Allergies the patient reports are added to the allergy notes the
 *     doctor's screens show; a patient answering "no" never removes what staff recorded.
 */

export type IntakeStep = 'id' | 'insurance' | 'insurance_confirm' | 'questionnaire';
export type IdStatus = 'missing' | 'expired' | 'pending' | 'verified';
export type InsuranceStatus = 'missing' | 'card' | 'none';
export type IntakeSource = 'kiosk' | 'desk';
export type CardSide = 'front' | 'back';

export const ID_TYPES = [
  { value: 'drivers_license', label: "Driver's license" },
  { value: 'state_id', label: 'State ID card' },
  { value: 'passport', label: 'Passport' },
  { value: 'military_id', label: 'Military ID' },
  { value: 'other', label: 'Other government ID' },
] as const;
export type IdType = (typeof ID_TYPES)[number]['value'];

export const ID_STATUS_LABEL: Record<IdStatus, string> = {
  missing: 'Not on file',
  expired: 'Expired — ask for a valid ID',
  pending: 'Scanned — waiting for staff to verify',
  verified: 'Verified',
};

export const INSURANCE_STATUS_LABEL: Record<InsuranceStatus, string> = {
  missing: 'No card on file',
  card: 'Card on file',
  none: 'No insurance (self-pay)',
};

/** The document categories intake files are stored under, with how the Reports list names them. */
export const INTAKE_DOCUMENT_LABELS: Record<string, string> = {
  government_id: 'Government ID',
  insurance_card: 'Insurance card',
  // A hotel guest's signed registration card (constants/hotel-checkin.ts). Kept with the guest.
  signature: 'Signed registration card',
};

export function isIntakeDocument(category?: string): boolean {
  return !!category && Object.prototype.hasOwnProperty.call(INTAKE_DOCUMENT_LABELS, category);
}

// ── The questionnaire ───────────────────────────────────────────────────────

export const REASON_MAX = 500;
export const DETAILS_MAX = 1000;

export type YesNoKey = 'symptoms' | 'conditions' | 'medications' | 'allergies';

/** Asked in this order. `detailsLabel` is what "yes" asks for next. */
export const YES_NO_QUESTIONS: { key: YesNoKey; question: string; detailsLabel: string; placeholder: string }[] = [
  {
    key: 'symptoms',
    question: 'Do you currently have any symptoms?',
    detailsLabel: 'What symptoms, and since when?',
    placeholder: 'e.g. fever and cough since Monday',
  },
  {
    key: 'conditions',
    question: 'Do you have any existing medical conditions?',
    detailsLabel: 'Which conditions?',
    placeholder: 'e.g. diabetes, high blood pressure, asthma',
  },
  {
    key: 'medications',
    question: 'Are you currently taking any medications?',
    detailsLabel: 'Which medications, and how much?',
    placeholder: 'e.g. metformin 500 mg twice a day',
  },
  {
    key: 'allergies',
    question: 'Do you have any allergies?',
    detailsLabel: 'What are you allergic to?',
    placeholder: 'e.g. penicillin, peanuts, latex',
  },
];

export const REASON_QUESTION = 'What is the reason for your visit today?';

/** Symptoms that need someone to look now, not when the patient's turn comes. */
export const URGENT_SYMPTOMS = [
  { value: 'chest_pain', label: 'Chest pain or pressure' },
  { value: 'breathing', label: 'Trouble breathing' },
  { value: 'bleeding', label: 'Heavy bleeding' },
  { value: 'stroke', label: 'Sudden weakness, numbness, face drooping or trouble speaking' },
  { value: 'fainting', label: 'Fainting, or feeling confused' },
  { value: 'severe_pain', label: 'Severe pain' },
] as const;
export type UrgentSymptom = (typeof URGENT_SYMPTOMS)[number]['value'];

export function urgentLabel(value: string): string {
  return URGENT_SYMPTOMS.find((u) => u.value === value)?.label ?? value;
}

export interface YesNoAnswer {
  has: boolean;
  details?: string;
}

/**
 * What is sent to the API. Complete except when an urgent symptom was reported at the kiosk: then
 * the patient is sent straight to the desk and the rest is not asked.
 */
export interface QuestionnaireAnswers {
  reason?: string;
  symptoms?: YesNoAnswer;
  conditions?: YesNoAnswer;
  medications?: YesNoAnswer;
  allergies?: YesNoAnswer;
  urgent: UrgentSymptom[];
}

/** While it is being filled in, a yes/no question may not be answered yet. */
export interface QuestionnaireDraft {
  reason: string;
  answers: Record<YesNoKey, { has: boolean | null; details: string }>;
  urgent: UrgentSymptom[];
}

export function emptyDraft(): QuestionnaireDraft {
  return {
    reason: '',
    answers: {
      symptoms: { has: null, details: '' },
      conditions: { has: null, details: '' },
      medications: { has: null, details: '' },
      allergies: { has: null, details: '' },
    },
    urgent: [],
  };
}

/** The problem with the reason, or null. */
export function reasonProblem(reason: string): string | null {
  const text = reason.trim();
  if (!text) return 'Please tell us the reason for your visit.';
  if (text.length > REASON_MAX) return `Please keep this under ${REASON_MAX} characters.`;
  return null;
}

/** The problem with one yes/no answer, or null. */
export function answerProblem(answer: { has: boolean | null; details: string }): string | null {
  if (answer.has === null) return 'Please answer yes or no.';
  if (!answer.has) return null;
  const text = answer.details.trim();
  if (!text) return 'Please tell us a little more.';
  if (text.length > DETAILS_MAX) return `Please keep this under ${DETAILS_MAX} characters.`;
  return null;
}

/** The answers to send, or the first problem to fix. */
export function toAnswers(draft: QuestionnaireDraft): { answers?: QuestionnaireAnswers; problem?: string } {
  const reason = reasonProblem(draft.reason);
  if (reason) return { problem: reason };
  const out: Partial<QuestionnaireAnswers> = { reason: draft.reason.trim() };
  for (const q of YES_NO_QUESTIONS) {
    const answer = draft.answers[q.key];
    const problem = answerProblem(answer);
    if (problem) return { problem: `${q.question} ${problem}` };
    out[q.key] = answer.has ? { has: true, details: answer.details.trim() } : { has: false };
  }
  out.urgent = URGENT_SYMPTOMS.map((u) => u.value).filter((v) => draft.urgent.includes(v));
  return { answers: out as QuestionnaireAnswers };
}

// ── Dates ───────────────────────────────────────────────────────────────────

/** "2028-03-01" → "1 Mar 2028", without the timezone shift `new Date("2028-03-01")` would add. */
export function formatPlainDate(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
