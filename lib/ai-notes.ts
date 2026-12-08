/**
 * AI notes — Amazon Connect Health drafts a consultation note from a recording.
 *
 * The doctor records in the Consultation room; the audio goes straight to a private bucket through
 * a one-file link, Connect Health writes a draft note, a summary for the patient and billing codes,
 * and the doctor reviews it before anything reaches the consultation notes. Offered only where the
 * API says so (test organisations, or every hospital once switched on) and only to doctors and
 * administrators.
 * See app/ai_notes.py in the API.
 */

export type AiNoteStatus = 'recording' | 'processing' | 'ready' | 'failed' | 'used';

export interface AiNoteSection { section: string; lines: string[] }

export interface AiCode {
  system: string;
  code: string;
  description: string;
  /** 0..1 */
  confidence: number;
  evidence: string[];
}

export interface AiNote {
  id: string;
  appointmentId: string;
  template: string;
  status: AiNoteStatus;
  createdAt?: string;
  createdBy?: string;
  uploadedAt?: string;
  finishedAt?: string;
  note?: AiNoteSection[];
  summary?: string[];
  codes?: AiCode[];
  warnings?: string[];
  error?: string;
  audioSeconds?: number;
  usedAt?: string;
  usedBy?: string;
}

export interface AiNotesList {
  enabled: boolean;
  /** A test organisation: made-up patients only. Missing (older API) counts as true. */
  testOnly?: boolean;
  /** Billing codes have their own switch. Missing (older API) counts as true. */
  codesEnabled?: boolean;
  templates?: { value: string; label: string }[];
  maxSeconds?: number;
  data: AiNote[];
}

export interface AiCodesResult { jobId: string; status: 'processing' | 'ready' | 'failed'; codes?: AiCode[]; error?: string }

/** Connect Health takes 16 kHz, 16-bit, mono PCM. */
export const TARGET_RATE = 16000;
export const DEFAULT_MAX_SECONDS = 15 * 60;
/** Below this the AI has too little to work with. */
export const SHORT_RECORDING_SECONDS = 15;

export const isPending = (status: AiNoteStatus) => status === 'recording' || status === 'processing';

/** Average the input down to `toRate` (browsers record at 44.1 or 48 kHz). */
export function downsample(input: Float32Array, fromRate: number, toRate = TARGET_RATE): Float32Array {
  if (fromRate === toRate) return input;
  if (fromRate < toRate) throw new Error(`Cannot record below ${toRate} Hz`);
  const ratio = fromRate / toRate;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = end > start ? sum / (end - start) : 0;
  }
  return out;
}

/** -1..1 floats → 16-bit integers (little-endian in every browser). */
export function floatTo16BitPcm(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out;
}

/** Root-mean-square loudness 0..1, for the level meter. */
export function level(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.min(1, Math.sqrt(sum / samples.length) * 4);
}

/** "HISTORY_OF_PRESENT_ILLNESS" → "History of present illness". */
export function sectionTitle(name: string): string {
  const words = String(name ?? '').trim().toLowerCase().replace(/_/g, ' ');
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

/** A line that is itself a heading, like "REVIEW_OF_SYSTEMS". */
const isSubheading = (line: string) => /^[A-Z][A-Z_]{3,}$/.test(line.trim());

/** The draft as plain text for the consultation notes box. */
export function noteToText(note: AiNoteSection[] = []): string {
  return note
    .map((s) => {
      const body = s.lines.map((l) => (isSubheading(l) ? `${sectionTitle(l)}:` : l)).join('\n');
      return `${sectionTitle(s.section)}:\n${body}`;
    })
    .join('\n\n')
    .trim();
}

export const confidencePct = (c: AiCode) => Math.round((c.confidence ?? 0) * 100);
export const isLowConfidence = (c: AiCode) => (c.confidence ?? 0) < 0.5;

/** 65 → "1:05" */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const SECTION_LINE_IS_HEADING = isSubheading;
