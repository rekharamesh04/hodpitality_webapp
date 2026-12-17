/**
 * The browser's side of the HttpOnly session (see lib/session-cookies.ts).
 *
 * The page never stores the refresh token. It receives it once, in the login response, hands it
 * to /api/auth/session and drops it. Refreshing and signing out go through same-site routes that
 * read it from the cookie. The ID token lives in memory only (store/auth-store.ts) and comes back
 * after a page reload from /api/auth/refresh.
 */
import { SESSION_HEADER } from '@/lib/session-cookies';

const HEADERS = { 'Content-Type': 'application/json', [SESSION_HEADER]: '1' } as const;

/** Keeps a new login's tokens in HttpOnly cookies. Throws when it could not, so the login can say so. */
export async function establishSession(token: string, refreshToken?: string | null): Promise<void> {
  const response = await fetch('/api/auth/session', {
    method: 'POST',
    headers: HEADERS,
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ token, ...(refreshToken ? { refreshToken } : {}) }),
  });
  if (!response.ok) throw new Error(`Could not start the session (${response.status})`);
}

export type RefreshResult =
  | { ok: true; token: string }
  /** status 0: the route could not be reached at all. */
  | { ok: false; status: number; error?: string };

/**
 * A new ID token from the cookie's refresh token. Never throws.
 *
 * `reuse`: a page restoring its session after a reload may get the still-valid ID token from the
 * HttpOnly cookie instead, without a call to the API (see app/api/auth/refresh/route.ts). Renewing
 * ahead of expiry, or after the API refused the token, must not reuse.
 */
export async function refreshSession(options: { reuse?: boolean } = {}): Promise<RefreshResult> {
  try {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST', headers: HEADERS, credentials: 'same-origin', cache: 'no-store',
      body: JSON.stringify(options.reuse ? { reuse: true } : {}),
    });
    const data = (await response.json().catch(() => ({}))) as { token?: string; error?: string };
    if (response.ok && typeof data.token === 'string' && data.token) return { ok: true, token: data.token };
    return { ok: false, status: response.status, error: data.error };
  } catch {
    return { ok: false, status: 0 };
  }
}

/**
 * Revokes the session and clears the cookies. Never throws. `keepalive` lets it finish even when
 * the page navigates away straight after.
 */
export async function endSession(idToken?: string | null): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: idToken ? { ...HEADERS, Authorization: `Bearer ${idToken}` } : HEADERS,
      credentials: 'same-origin',
      cache: 'no-store',
      keepalive: true,
      body: '{}',
    });
  } catch {
    // Signing out locally still happens; middleware clears the cookies on /login?signedOut=1.
  }
}

/** The page a sign-out lands on. The marker tells middleware to clear the cookies too. */
export const SIGNED_OUT_PATH = '/login?signedOut=1';
