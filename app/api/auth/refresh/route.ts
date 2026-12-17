/**
 * POST /api/auth/refresh — a new ID token from the refresh token in the HttpOnly cookie.
 *
 * Answers 200 { token, expiresIn, user } and updates the auth_token cookie. The refresh token
 * itself is never returned: Cognito keeps the original valid, so the cookie stays as it is.
 *
 * 401 means the session is over (no cookie, or the API refused the token) and clears both
 * cookies. A 5xx or 503 means the API could not answer this time; the cookies are kept so the
 * next try can succeed, and the page does not sign anyone out for it.
 *
 * { reuse: true } (a page restoring its session after a reload) answers with the ID token
 * already in the HttpOnly cookie while it has REUSE_MIN_REMAINING_MS left, without asking the
 * API. These calls reach the API from this server, so every user shares its address, and the
 * API's firewall allows 100 sign-in calls per address per 5 minutes: renewing on every reload
 * would spend that for everyone. The API still checks the reused token on every call; one it
 * refuses makes the page renew without reuse, which ends a revoked session.
 */
import type { NextRequest } from 'next/server';
import { getJwtExpiryMs } from '@/lib/jwt';
import { ID_COOKIE, idCookie, looksLikeJwt, REFRESH_COOKIE } from '@/lib/session-cookies';
import { json, postToApi, refuseCrossSite, signedOut } from '@/lib/session-route';

export const dynamic = 'force-dynamic';

/** A reused ID token has at least this long left: more than the page's renew-ahead margin (1 minute). */
const REUSE_MIN_REMAINING_MS = 5 * 60_000;

/** The cookie's ID token, when the caller may reuse it and it has long enough left. */
function reusableIdToken(request: NextRequest, body: unknown): string | null {
  if ((body as { reuse?: unknown } | null)?.reuse !== true) return null;
  const token = request.cookies.get(ID_COOKIE)?.value;
  if (!token || !looksLikeJwt(token)) return null;
  const expiresAt = getJwtExpiryMs(token);
  if (expiresAt == null || expiresAt - Date.now() < REUSE_MIN_REMAINING_MS) return null;
  return token;
}

export async function POST(request: NextRequest) {
  const refused = refuseCrossSite(request);
  if (refused) return refused;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    return signedOut(401, 'Your session has ended. Please sign in again.', 'NO_SESSION');
  }

  const body: unknown = await request.json().catch(() => null);
  const reusable = reusableIdToken(request, body);
  if (reusable) return json(200, { token: reusable });

  const { status, data } = await postToApi('/auth/refresh', { refreshToken });
  if (status === 0) {
    return json(503, { error: 'Could not reach the server. Please try again.', code: 'API_UNREACHABLE' });
  }
  // The API answers 401 for an expired or revoked refresh token, 400 for a malformed one.
  if (status === 400 || status === 401) {
    const error = typeof data.error === 'string' ? data.error : 'Session expired. Please sign in again.';
    return signedOut(401, error, 'SESSION_EXPIRED');
  }
  if (status !== 200 || !looksLikeJwt(data.token)) {
    return json(502, { error: 'The server could not renew your session. Please try again.', code: 'REFRESH_FAILED' });
  }
  return json(200, { token: data.token, expiresIn: data.expiresIn, user: data.user }, [idCookie(data.token)]);
}
