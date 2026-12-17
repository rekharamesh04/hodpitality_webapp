/**
 * POST /api/auth/logout — revoke the refresh token and clear both session cookies.
 *
 * The API's /auth/logout needs the caller's ID token (Authorization header, passed on from the
 * page) and the refresh token (from the cookie, which the page cannot read). If the ID token has
 * already expired, a fresh one is minted from the refresh token first, so signing out after a
 * long idle spell still revokes the session instead of leaving it valid for days.
 *
 * Always answers 200 and always clears the cookies: signing out must never fail.
 */
import type { NextRequest } from 'next/server';
import { REFRESH_COOKIE, clearedCookies, looksLikeJwt } from '@/lib/session-cookies';
import { json, postToApi, refuseCrossSite } from '@/lib/session-route';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const refused = refuseCrossSite(request);
  if (refused) return refused;

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (refreshToken) {
    let authorization = request.headers.get('authorization');
    let { status } = authorization
      ? await postToApi('/auth/logout', { refreshToken }, authorization)
      : { status: 401 };
    if (status === 401) {
      const renewed = await postToApi('/auth/refresh', { refreshToken });
      if (renewed.status === 200 && looksLikeJwt(renewed.data.token)) {
        authorization = `Bearer ${renewed.data.token}`;
        ({ status } = await postToApi('/auth/logout', { refreshToken }, authorization));
      }
    }
    if (status !== 200) console.warn(`[session] refresh token not revoked (last status ${status})`);
  }
  return json(200, { success: true }, clearedCookies());
}
