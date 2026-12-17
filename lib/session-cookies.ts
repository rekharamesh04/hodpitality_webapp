/**
 * The session cookies, and the rules for the same-site routes that set them.
 *
 * WHY THESE EXIST
 * ---------------
 * The Cognito refresh token mints new sessions for five days. It used to sit in localStorage,
 * where any script running on the page could read it, so one injected script was a five-day
 * account takeover. It now lives only in an HttpOnly cookie that page scripts cannot read:
 *
 *   entryflow_refresh  the refresh token. HttpOnly, Secure, SameSite=Strict, and sent only to
 *                      /api/auth/* — the same-site routes that refresh and end the session.
 *   auth_token         the ID token, read by middleware.ts to decide which pages to show.
 *                      HttpOnly too; the page keeps its own copy in memory for API calls.
 *
 * The API (execute-api.amazonaws.com) is a different site from this one, so it cannot set a
 * cookie the browser would send back to it (Safari refuses third-party cookies). These routes
 * are on this site, so their cookies are first-party.
 *
 * Login itself still goes from the browser straight to the API: an organisation that limits
 * desk staff to its clinics checks the address the API sees, and a relay would hide it.
 *
 * No Node-only APIs here: middleware.ts runs on the edge runtime and imports this module.
 */

export const ID_COOKIE = 'auth_token';
export const REFRESH_COOKIE = 'entryflow_refresh';
/** The refresh token is only ever sent to the routes that use it. */
export const REFRESH_COOKIE_PATH = '/api/auth';
/** Matches the Cognito app client's RefreshTokenValidity (5 days). */
export const SESSION_MAX_AGE_S = 5 * 24 * 60 * 60;

/**
 * A header a cross-site page cannot send. Setting a custom header makes the browser ask the
 * server first (a CORS preflight), and these routes never approve one, so another site can
 * neither plant its own session here nor refresh or end someone else's.
 */
export const SESSION_HEADER = 'x-entryflow-session';

/** Longest values accepted. Cognito ID and refresh tokens are well under 2 KB each. */
export const MAX_ID_TOKEN_LENGTH = 4000;
export const MAX_REFRESH_TOKEN_LENGTH = 4000;

/** Secure everywhere but a development server on http://localhost. */
export function secureCookies(): boolean {
  return process.env.NODE_ENV === 'production';
}

export interface CookieSpec {
  name: string;
  value: string;
  httpOnly: true;
  secure: boolean;
  sameSite: 'strict' | 'lax';
  path: string;
  maxAge: number;
}

export function idCookie(token: string): CookieSpec {
  // Lax, as before: a link from an email into the portal still opens signed in.
  return { name: ID_COOKIE, value: token, httpOnly: true, secure: secureCookies(), sameSite: 'lax', path: '/', maxAge: SESSION_MAX_AGE_S };
}

export function refreshCookie(token: string): CookieSpec {
  return {
    name: REFRESH_COOKIE, value: token, httpOnly: true, secure: secureCookies(), sameSite: 'strict',
    path: REFRESH_COOKIE_PATH, maxAge: SESSION_MAX_AGE_S,
  };
}

/** Both cookies, expired. A cookie is only removed by naming the path it was set with. */
export function clearedCookies(): CookieSpec[] {
  return [
    { ...idCookie(''), maxAge: 0 },
    { ...refreshCookie(''), maxAge: 0 },
  ];
}

/** Three base64url sections, as every JWT is. Not a signature check: the API Gateway authorizer does that. */
export function looksLikeJwt(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= MAX_ID_TOKEN_LENGTH
    && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(value);
}

export function looksLikeRefreshToken(value: unknown): value is string {
  return typeof value === 'string'
    && value.length >= 20
    && value.length <= MAX_REFRESH_TOKEN_LENGTH
    && /^[A-Za-z0-9_.-]+$/.test(value);
}

/**
 * Why a request to a session route must be refused, or null when it came from this site's own
 * pages. Two checks, either one enough on its own:
 *   - the custom header, which a cross-site page cannot send without a preflight we never pass;
 *   - Sec-Fetch-Site, which every current browser sets and a page cannot change.
 */
export function crossSiteRefusal(headers: Headers): string | null {
  if (headers.get(SESSION_HEADER) !== '1') return 'missing session header';
  const site = headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return `request from ${site}`;
  return null;
}
