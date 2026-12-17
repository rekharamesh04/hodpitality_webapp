import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isKnownRole } from '@/constants/roles';
import { ID_COOKIE, clearedCookies } from '@/lib/session-cookies';
import { contentSecurityPolicy, makeNonce } from '@/lib/csp';

/**
 * Lets a page request through with this response's Content-Security-Policy. The nonce is made
 * fresh per request; Next.js reads it from the policy on the request and stamps it on the
 * scripts it renders, and app/layout.tsx passes it to the one inline script of our own
 * (next-themes). See lib/csp.ts.
 */
function pageResponse(request: NextRequest): NextResponse {
  const nonce = makeNonce();
  const policy = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

// Routes that don't require authentication
const publicRoutes = ['/login', '/forgot-password', '/reset-password', '/verify-otp'];

// Pages anyone may read, signed in or not: the public biometric policy that the kiosk and the
// enrolment notice point patients to, and the page a patient's reminder link opens (the link's
// token is checked by the API). Unlike the login pages, a signed-in user is not redirected.
const openRoutes = ['/biometric-policy', '/visit'];

/**
 * Reads the Cognito ID token's payload (no signature check — the API Gateway authorizer does
 * that on every request). Used only to turn away cookies that are not a real staff session:
 * leftover mock tokens, garbage, or a login whose role the backend would refuse anyway.
 */
function readSession(token: string | undefined): { valid: boolean; expired: boolean } {
  if (!token) return { valid: false, expired: false };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, expired: false };
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as Record<string, unknown>;
    if (!isKnownRole(payload['custom:role'])) return { valid: false, expired: false };
    const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : 0;
    return { valid: true, expired: exp <= Date.now() };
  } catch {
    return { valid: false, expired: false };
  }
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  
  // Skip middleware for static files and API routes
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/api/') ||
    pathname.includes('.') ||
    pathname.startsWith('/images/') ||
    // The generated iOS home-screen icon has no file extension, so it needs naming here; without
    // it a signed-out visitor's phone is sent to /login instead of the icon.
    pathname === '/apple-icon'
  ) {
    return NextResponse.next();
  }
  
  if (openRoutes.some((route) => pathname === route || pathname.startsWith(`${route}/`))) {
    return pageResponse(request);
  }

  // Check if the route is public
  const isPublicRoute = publicRoutes.some(route => pathname.startsWith(route));

  // Where a sign-out lands (lib/session-client.ts SIGNED_OUT_PATH). The session cookies are
  // HttpOnly, so the page that signed out could not delete them; clear them here, and show the
  // login page rather than treating the old cookie as a live session and bouncing back.
  if (pathname === '/login' && request.nextUrl.searchParams.has('signedOut')) {
    const response = pageResponse(request);
    for (const cookie of clearedCookies()) {
      const { name, value, ...options } = cookie;
      response.cookies.set(name, value, options);
    }
    return response;
  }

  // Get auth token from cookie
  const token = request.cookies.get(ID_COOKIE)?.value;
  const session = readSession(token);

  // Already signed in with a live session → skip the login page. An expired one stays on the
  // login page so the user is never bounced between /login and /dashboard.
  if (isPublicRoute && session.valid && !session.expired) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  // Protected pages need a real staff session. An expired-but-valid token is let through: the
  // app silently refreshes it on load (lib/axios.ts), and logs out if the refresh fails.
  if (!isPublicRoute && !session.valid && pathname !== '/') {
    const response = NextResponse.redirect(new URL('/login', request.url));
    if (token) response.cookies.delete(ID_COOKIE);
    return response;
  }

  return pageResponse(request);
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * 1. /api routes
     * 2. /_next (Next.js internals)
     * 3. /_static (inside /public)
     * 4. all root files inside /public (e.g. /favicon.ico)
     */
    '/((?!api/|_next/|_static/|_vercel|[\\w-]+\\.\\w+).*)',
  ],
};
