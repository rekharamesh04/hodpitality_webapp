/**
 * Scripts run only with this response's nonce: 'unsafe-inline' is gone from script-src.
 */
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { contentSecurityPolicy, makeNonce } from '@/lib/csp';
import { middleware } from '@/middleware';

const directive = (policy: string, name: string) =>
  policy.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? '';

describe('content security policy', () => {
  it('lets scripts run only with the nonce, never inline by default', () => {
    const scripts = directive(contentSecurityPolicy('abc123', false), 'script-src');
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it('allows eval only in development, for React Refresh', () => {
    expect(directive(contentSecurityPolicy('n', true), 'script-src')).toContain("'unsafe-eval'");
  });

  it('keeps the rest of the policy', () => {
    const policy = contentSecurityPolicy('n', false);
    expect(directive(policy, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(policy, 'object-src')).toBe("object-src 'none'");
    expect(directive(policy, 'base-uri')).toBe("base-uri 'self'");
    expect(policy).toContain('upgrade-insecure-requests');
  });

  it('makes a new 128-bit nonce every time', () => {
    const seen = new Set(Array.from({ length: 200 }, makeNonce));
    expect(seen.size).toBe(200);
    expect(atob(makeNonce())).toHaveLength(16);
  });

  it('middleware sends a fresh nonce on each page and gives the same one to the page renderer', () => {
    const nonces = ['/login', '/biometric-policy', '/login?signedOut=1'].map((path) => {
      const response = middleware(new NextRequest(`https://portal.example${path}`));
      const policy = response.headers.get('content-security-policy') ?? '';
      const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
      expect(nonce, path).toBeTruthy();
      // Next.js receives the request headers through this override header.
      expect(response.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
      return nonce;
    });
    expect(new Set(nonces).size).toBe(3);
  });
});
