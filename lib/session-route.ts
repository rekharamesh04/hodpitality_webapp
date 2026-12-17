/**
 * Helpers for the same-site session routes in app/api/auth/*. Server-side only.
 * See lib/session-cookies.ts for what the cookies are and why.
 */
import { NextResponse } from 'next/server';
import { API_KEY, BASE_URL } from '@/lib/api-base';
import { clearedCookies, crossSiteRefusal, type CookieSpec } from '@/lib/session-cookies';

/** How long a call to the API may take before the route gives up. */
const API_TIMEOUT_MS = 15_000;

export function json(status: number, body: unknown, cookies: CookieSpec[] = []): NextResponse {
  const response = status === 204
    ? new NextResponse(null, { status })
    : NextResponse.json(body, { status });
  // Tokens pass through these responses: never cache them anywhere.
  response.headers.set('Cache-Control', 'no-store');
  for (const cookie of cookies) {
    const { name, value, ...options } = cookie;
    response.cookies.set(name, value, options);
  }
  return response;
}

/** 403 for a request that did not come from this site's own pages, or null. */
export function refuseCrossSite(request: Request): NextResponse | null {
  const reason = crossSiteRefusal(request.headers);
  if (!reason) return null;
  console.warn(`[session] refused ${new URL(request.url).pathname}: ${reason}`);
  return json(403, { error: 'Not allowed.', code: 'CROSS_SITE' });
}

export function signedOut(status: number, error: string, code: string): NextResponse {
  return json(status, { error, code }, clearedCookies());
}

export interface ApiResult {
  /** 0 when the API could not be reached at all. */
  status: number;
  data: Record<string, unknown>;
}

/** POST to the EntryFlow API from the server. Never throws. */
export async function postToApi(path: string, body: unknown, authorization?: string | null): Promise<ApiResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (API_KEY) headers['x-api-key'] = API_KEY;
  if (authorization) headers.Authorization = authorization;
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, data: data && typeof data === 'object' ? data : {} };
  } catch (err) {
    console.error(`[session] ${path} unreachable: ${(err as Error)?.name ?? 'error'}`);
    return { status: 0, data: {} };
  }
}
