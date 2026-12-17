/**
 * The HttpOnly session: the cookie rules, the three same-site routes, and the middleware's
 * signed-out landing. The API is a stubbed fetch; nothing leaves the process.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ID_COOKIE, REFRESH_COOKIE, REFRESH_COOKIE_PATH, SESSION_HEADER, SESSION_MAX_AGE_S,
  crossSiteRefusal, idCookie, looksLikeJwt, looksLikeRefreshToken, refreshCookie,
} from '@/lib/session-cookies';
import { POST as sessionPOST } from '@/app/api/auth/session/route';
import { POST as refreshPOST } from '@/app/api/auth/refresh/route';
import { POST as logoutPOST } from '@/app/api/auth/logout/route';
import { middleware } from '@/middleware';

const ORIGIN = 'https://portal.example';
const jwt = (payload: Record<string, unknown> = { 'custom:role': 'company_admin', exp: 4102444800 }) =>
  `eyJhbGciOiJSUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.c2lnbmF0dXJl`;
const ID_TOKEN = jwt();
const NEW_ID_TOKEN = jwt({ 'custom:role': 'company_admin', exp: 4102448400 });
const REFRESH = 'eyJjdHkiOiJKV1QifQ.aaaa.bbbb.cccc.dddd-refresh_token_value';

function sessionRequest(path: string, init: { body?: unknown; cookies?: Record<string, string>; headers?: Record<string, string> } = {}) {
  const headers = new Headers({ 'content-type': 'application/json', [SESSION_HEADER]: '1', 'sec-fetch-site': 'same-origin', ...init.headers });
  if (init.cookies) headers.set('cookie', Object.entries(init.cookies).map(([k, v]) => `${k}=${v}`).join('; '));
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST', headers, body: init.body === undefined ? '{}' : JSON.stringify(init.body),
  });
}

/** Set-Cookie headers by cookie name. */
function setCookies(response: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of response.headers.getSetCookie()) out[line.split('=')[0]] = line;
  return out;
}

const apiCalls: { url: string; body: any; authorization: string | null }[] = [];
function stubApi(answer: (path: string, body: any, authorization: string | null) => { status: number; body?: unknown } | 'unreachable') {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.replace(/^\/dev/, '');
    const body = JSON.parse(String(init.body ?? '{}'));
    const authorization = new Headers(init.headers).get('authorization');
    apiCalls.push({ url: path, body, authorization });
    const result = answer(path, body, authorization);
    if (result === 'unreachable') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(result.body ?? {}), { status: result.status, headers: { 'content-type': 'application/json' } });
  }));
}

beforeEach(() => { apiCalls.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('session cookies', () => {
  it('keeps the refresh token where page scripts and other routes cannot reach it', () => {
    const cookie = refreshCookie(REFRESH);
    expect(cookie).toMatchObject({ name: REFRESH_COOKIE, httpOnly: true, sameSite: 'strict', path: REFRESH_COOKIE_PATH, maxAge: SESSION_MAX_AGE_S });
  });

  it('keeps the ID token cookie HttpOnly too, readable by middleware on every page', () => {
    expect(idCookie(ID_TOKEN)).toMatchObject({ name: ID_COOKIE, httpOnly: true, sameSite: 'lax', path: '/' });
  });

  it('lasts as long as the Cognito refresh token (5 days)', () => {
    expect(SESSION_MAX_AGE_S).toBe(5 * 24 * 60 * 60);
  });

  it('recognises tokens and refuses anything else', () => {
    expect(looksLikeJwt(ID_TOKEN)).toBe(true);
    expect(looksLikeJwt('not a token')).toBe(false);
    expect(looksLikeJwt('a.b.c; Path=/')).toBe(false);
    expect(looksLikeRefreshToken(REFRESH)).toBe(true);
    expect(looksLikeRefreshToken('short')).toBe(false);
    expect(looksLikeRefreshToken(`${REFRESH}; Domain=evil`)).toBe(false);
  });

  it('refuses requests another site could make', () => {
    const own = new Headers({ [SESSION_HEADER]: '1', 'sec-fetch-site': 'same-origin' });
    expect(crossSiteRefusal(own)).toBeNull();
    // An older browser without Fetch Metadata still needs the header, which forces a preflight.
    expect(crossSiteRefusal(new Headers({ [SESSION_HEADER]: '1' }))).toBeNull();
    expect(crossSiteRefusal(new Headers({ 'sec-fetch-site': 'same-origin' }))).not.toBeNull();
    expect(crossSiteRefusal(new Headers({ [SESSION_HEADER]: '1', 'sec-fetch-site': 'cross-site' }))).not.toBeNull();
    expect(crossSiteRefusal(new Headers({ [SESSION_HEADER]: '1', 'sec-fetch-site': 'same-site' }))).not.toBeNull();
  });
});

describe('POST /api/auth/session', () => {
  it('stores both tokens in HttpOnly cookies and returns neither', async () => {
    const response = await sessionPOST(sessionRequest('/api/auth/session', { body: { token: ID_TOKEN, refreshToken: REFRESH } }));
    expect(response.status).toBe(204);
    const cookies = setCookies(response);
    expect(cookies[REFRESH_COOKIE]).toContain('HttpOnly');
    expect(cookies[REFRESH_COOKIE]).toContain(`Path=${REFRESH_COOKIE_PATH}`);
    expect(cookies[REFRESH_COOKIE].toLowerCase()).toContain('samesite=strict');
    expect(cookies[ID_COOKIE]).toContain('HttpOnly');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses a cross-site request, so no other site can plant its own session here', async () => {
    const response = await sessionPOST(sessionRequest('/api/auth/session', {
      body: { token: ID_TOKEN, refreshToken: REFRESH }, headers: { 'sec-fetch-site': 'cross-site' },
    }));
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('refuses values that are not tokens', async () => {
    for (const body of [{ token: 'x' }, { token: ID_TOKEN, refreshToken: 'bad value!' }, {}]) {
      const response = await sessionPOST(sessionRequest('/api/auth/session', { body }));
      expect(response.status).toBe(400);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });
});

describe('POST /api/auth/refresh', () => {
  it('sends the cookie’s refresh token to the API and returns only the new ID token', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN, expiresIn: 3600, user: { email: 'a@b.c' } } }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', { cookies: { [REFRESH_COOKIE]: REFRESH } }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.token).toBe(NEW_ID_TOKEN);
    expect(JSON.stringify(body)).not.toContain(REFRESH);
    expect(apiCalls).toEqual([{ url: '/auth/refresh', body: { refreshToken: REFRESH }, authorization: null }]);
    expect(setCookies(response)[ID_COOKIE]).toContain(NEW_ID_TOKEN);
    // The refresh cookie keeps its original lifetime: it is not reissued.
    expect(setCookies(response)[REFRESH_COOKIE]).toBeUndefined();
  });

  it('without a session cookie answers 401 and never calls the API', async () => {
    stubApi(() => ({ status: 200 }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh'));
    expect(response.status).toBe(401);
    expect(apiCalls).toEqual([]);
  });

  it('an expired or revoked refresh token ends the session and clears both cookies', async () => {
    stubApi(() => ({ status: 401, body: { error: 'Session expired. Please sign in again.' } }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', { cookies: { [REFRESH_COOKIE]: REFRESH } }));
    expect(response.status).toBe(401);
    const cookies = setCookies(response);
    expect(cookies[REFRESH_COOKIE]).toContain('Max-Age=0');
    expect(cookies[ID_COOKIE]).toContain('Max-Age=0');
  });

  it('a server error or an unreachable API keeps the session for the next try', async () => {
    for (const answer of [{ status: 500 }, 'unreachable' as const]) {
      stubApi(() => answer);
      const response = await refreshPOST(sessionRequest('/api/auth/refresh', { cookies: { [REFRESH_COOKIE]: REFRESH } }));
      expect(response.status).toBeGreaterThanOrEqual(500);
      expect(response.headers.getSetCookie()).toEqual([]);
    }
  });

  // A reload restores the session from here. These calls reach the API from this server, so
  // every user shares its address and the API firewall's sign-in limit: reloads must not renew.
  it('a page restoring after a reload gets the still-valid ID token from the cookie, without the API', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN } }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', {
      body: { reuse: true }, cookies: { [REFRESH_COOKIE]: REFRESH, [ID_COOKIE]: ID_TOKEN },
    }));
    expect(response.status).toBe(200);
    expect((await response.json()).token).toBe(ID_TOKEN);
    expect(apiCalls).toEqual([]);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it('renews with the API when the cookie’s ID token is about to expire, even on a restore', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN } }));
    const nearlyExpired = jwt({ 'custom:role': 'company_admin', exp: Math.floor(Date.now() / 1000) + 120 });
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', {
      body: { reuse: true }, cookies: { [REFRESH_COOKIE]: REFRESH, [ID_COOKIE]: nearlyExpired },
    }));
    expect((await response.json()).token).toBe(NEW_ID_TOKEN);
    expect(apiCalls).toHaveLength(1);
  });

  it('renews with the API when reuse is not asked for (ahead of expiry, or after the API refused the token)', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN } }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', {
      cookies: { [REFRESH_COOKIE]: REFRESH, [ID_COOKIE]: ID_TOKEN },
    }));
    expect((await response.json()).token).toBe(NEW_ID_TOKEN);
    expect(apiCalls).toHaveLength(1);
  });

  it('never reuses an ID token without the refresh cookie, or one that is not a token', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN } }));
    const noSession = await refreshPOST(sessionRequest('/api/auth/refresh', {
      body: { reuse: true }, cookies: { [ID_COOKIE]: ID_TOKEN },
    }));
    expect(noSession.status).toBe(401);
    const junk = await refreshPOST(sessionRequest('/api/auth/refresh', {
      body: { reuse: true }, cookies: { [REFRESH_COOKIE]: REFRESH, [ID_COOKIE]: 'not-a-token' },
    }));
    expect((await junk.json()).token).toBe(NEW_ID_TOKEN);
    expect(apiCalls).toHaveLength(1);
  });

  it('refuses a cross-site request', async () => {
    stubApi(() => ({ status: 200, body: { token: NEW_ID_TOKEN } }));
    const response = await refreshPOST(sessionRequest('/api/auth/refresh', {
      cookies: { [REFRESH_COOKIE]: REFRESH }, headers: { [SESSION_HEADER]: '' },
    }));
    expect(response.status).toBe(403);
    expect(apiCalls).toEqual([]);
  });
});

describe('POST /api/auth/logout', () => {
  it('revokes the refresh token with the caller’s ID token and clears both cookies', async () => {
    stubApi(() => ({ status: 200, body: { success: true } }));
    const response = await logoutPOST(sessionRequest('/api/auth/logout', {
      cookies: { [REFRESH_COOKIE]: REFRESH }, headers: { authorization: `Bearer ${ID_TOKEN}` },
    }));
    expect(response.status).toBe(200);
    expect(apiCalls).toEqual([{ url: '/auth/logout', body: { refreshToken: REFRESH }, authorization: `Bearer ${ID_TOKEN}` }]);
    const cookies = setCookies(response);
    expect(cookies[REFRESH_COOKIE]).toContain('Max-Age=0');
    expect(cookies[ID_COOKIE]).toContain('Max-Age=0');
  });

  it('after a long idle spell, renews the expired ID token so the revoke still happens', async () => {
    let logouts = 0;
    stubApi((path, _body, authorization) => {
      if (path === '/auth/refresh') return { status: 200, body: { token: NEW_ID_TOKEN } };
      logouts += 1;
      return authorization === `Bearer ${NEW_ID_TOKEN}` ? { status: 200 } : { status: 401 };
    });
    const response = await logoutPOST(sessionRequest('/api/auth/logout', {
      cookies: { [REFRESH_COOKIE]: REFRESH }, headers: { authorization: `Bearer ${ID_TOKEN}` },
    }));
    expect(response.status).toBe(200);
    expect(logouts).toBe(2);
    expect(apiCalls.map((c) => c.url)).toEqual(['/auth/logout', '/auth/refresh', '/auth/logout']);
  });

  it('still signs out and clears the cookies when the API cannot be reached', async () => {
    stubApi(() => 'unreachable');
    const response = await logoutPOST(sessionRequest('/api/auth/logout', { cookies: { [REFRESH_COOKIE]: REFRESH } }));
    expect(response.status).toBe(200);
    expect(setCookies(response)[REFRESH_COOKIE]).toContain('Max-Age=0');
  });
});

describe('middleware', () => {
  const page = (path: string, cookie?: string) =>
    new NextRequest(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} });

  it('the signed-out login page clears the HttpOnly cookies instead of bouncing to the dashboard', () => {
    const response = middleware(page('/login?signedOut=1', `${ID_COOKIE}=${ID_TOKEN}`));
    expect(response.headers.get('location')).toBeNull();
    const cookies = setCookies(response);
    expect(cookies[ID_COOKIE]).toContain('Max-Age=0');
    expect(cookies[REFRESH_COOKIE]).toContain('Max-Age=0');
    expect(cookies[REFRESH_COOKIE]).toContain(`Path=${REFRESH_COOKIE_PATH}`);
  });

  it('a live session on the plain login page still goes to the dashboard, as before', () => {
    const response = middleware(page('/login', `${ID_COOKIE}=${ID_TOKEN}`));
    expect(response.headers.get('location')).toBe(`${ORIGIN}/dashboard`);
  });

  it('a portal page without a session still goes to the login page, as before', () => {
    const response = middleware(page('/guests'));
    expect(response.headers.get('location')).toBe(`${ORIGIN}/login`);
  });

  it('a portal page with the session cookie opens', () => {
    const response = middleware(page('/guests', `${ID_COOKIE}=${ID_TOKEN}`));
    expect(response.headers.get('location')).toBeNull();
  });
});
