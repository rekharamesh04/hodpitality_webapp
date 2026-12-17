/**
 * POST /api/auth/session — keep a new login's tokens in HttpOnly cookies.
 *
 * The page signs in with the API directly (so the API sees the clinic's own address), then hands
 * the tokens here at once and forgets the refresh token. From then on page scripts cannot read
 * it. Body: { token, refreshToken? }. Answers 204.
 */
import type { NextRequest } from 'next/server';
import { idCookie, looksLikeJwt, looksLikeRefreshToken, refreshCookie, type CookieSpec } from '@/lib/session-cookies';
import { json, refuseCrossSite } from '@/lib/session-route';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const refused = refuseCrossSite(request);
  if (refused) return refused;

  const body = (await request.json().catch(() => null)) as { token?: unknown; refreshToken?: unknown } | null;
  const token = body?.token;
  const refreshToken = body?.refreshToken;
  // The ID token may be absent only when an older browser session is being moved over: the
  // refresh that follows mints a new one.
  if (token !== undefined && token !== '' && !looksLikeJwt(token)) {
    return json(400, { error: 'That is not a session token.', code: 'BAD_TOKEN' });
  }
  if (refreshToken !== undefined && !looksLikeRefreshToken(refreshToken)) {
    return json(400, { error: 'That is not a refresh token.', code: 'BAD_TOKEN' });
  }
  if (!token && !refreshToken) {
    return json(400, { error: 'No session to keep.', code: 'BAD_TOKEN' });
  }

  const cookies: CookieSpec[] = [];
  if (typeof token === 'string' && token) cookies.push(idCookie(token));
  if (typeof refreshToken === 'string') cookies.push(refreshCookie(refreshToken));
  return json(204, null, cookies);
}
