/**
 * The page a patient's reminder link opens: confirm, change or cancel one visit, with no sign-in.
 * Rules and the meaning of the token: app/visit_links.py in the API.
 *
 * Plain fetch, not lib/axios: that client adds a signed-in staff member's token and redirects to
 * the login page, and neither belongs here.
 */
import { BASE_URL } from '@/lib/axios';

export interface Visit {
  organisation: string;
  phone: string;
  /** "appointment", "booking"… in the organisation's words. */
  visit: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, or empty */
  time: string;
  state: 'open' | 'confirmed' | 'cancelled' | 'past';
  canChange: boolean;
}

export interface OpenDay { date: string; times: string[] }

export class VisitLinkError extends Error {
  constructor(message: string, readonly code: string) { super(message); }
}

export async function visitLink<T = Visit>(
  token: string, action: 'view' | 'confirm' | 'cancel' | 'times' | 'change', extra: { date?: string; time?: string } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/visit-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, action, ...extra }),
    });
  } catch {
    throw new VisitLinkError('We could not connect. Check your internet and try again.', 'NETWORK');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new VisitLinkError(body.error || 'Something went wrong. Please try again.', body.code || 'ERROR');
  return body as T;
}

/** "2026-12-09" → "Wednesday, December 9". A calendar date, so the viewer's timezone cannot shift it. */
export function longDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
}

/** "14:30" → "2:30 PM" */
export function clock12(hhmm: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h % 24 < 12 ? 'AM' : 'PM'}`;
}
