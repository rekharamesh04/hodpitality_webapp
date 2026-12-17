/**
 * Content-Security-Policy: where this site may load code and data from. Built per request by
 * middleware.ts, because the script rule carries a fresh nonce each time.
 *
 * - scripts: only those carrying this response's nonce, and what they load ('strict-dynamic').
 *   Next.js stamps the nonce on its own scripts and bundles (it reads it from this header on the
 *   request); next-themes gets it from app/layout.tsx. An injected <script> has no nonce and does
 *   not run — that is what replacing 'unsafe-inline' buys. Google's sign-in script and the code
 *   split chunks (Chime, the barcode reader) are added by those trusted scripts, so they run.
 *   'self' and accounts.google.com are kept only for browsers too old for 'strict-dynamic'
 *   (Safari before 15.4), which ignore it and fall back to that list; newer browsers ignore the
 *   list. 'wasm-unsafe-eval' lets the kiosk run the licence barcode reader (WebAssembly, served
 *   from /vendor on this site). It allows compiling WebAssembly only, not JavaScript eval.
 *   'unsafe-eval' only in development (React Refresh needs it).
 * - styles: 'unsafe-inline' stays. React and framer-motion set style="" attributes, which a nonce
 *   cannot cover, and styles cannot run code.
 * - connect: our API (us-east-2), the uploads bucket (presigned PUT/GET), and Google/Microsoft
 *   sign-in.
 * - images: our own, data:/blob: (QR codes, camera stills), and https: for signed S3 photo URLs.
 * - frames: only Google/Microsoft sign-in, and blob: for in-page PDF previews.
 * - frame-ancestors 'none': no other site may embed EntryFlow (clickjacking).
 */

const DEFAULT_API = 'https://9zid3fs6h0.execute-api.us-east-2.amazonaws.com';

/** The API's origin, so a local .env.local pointing elsewhere keeps working. */
function apiOrigin(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL || DEFAULT_API).origin;
  } catch {
    return DEFAULT_API;
  }
}

/** A fresh, unguessable nonce: 128 random bits, base64. Edge-runtime safe (no Buffer). */
export function makeNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export function contentSecurityPolicy(nonce: string, isDev = process.env.NODE_ENV !== 'production'): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      `'nonce-${nonce}'`, "'strict-dynamic'", "'self'", "'wasm-unsafe-eval'", "https://accounts.google.com",
      ...(isDev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'", "https://accounts.google.com"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:"],
    "connect-src": [
      "'self'",
      apiOrigin(),
      "https://*.execute-api.us-east-2.amazonaws.com",
      "https://*.s3.us-east-2.amazonaws.com",
      "https://s3.us-east-2.amazonaws.com",
      // AI notes: the consultation recording goes straight to this one bucket (us-west-2, Amazon
      // Connect Health) through a one-file upload link. See lib/ai-notes.ts.
      "https://entryflow-connect-health-test-117984641938.s3.us-west-2.amazonaws.com",
      "https://accounts.google.com",
      "https://login.microsoftonline.com",
      // TEMPORARY Phone AI test call (lib/phone-ai.ts): the Lambda that starts it, and the
      // Amazon Chime audio servers Amazon Connect web calling runs on.
      "https://rwozyffk7amlc7jnljviowupuq0zoysg.lambda-url.us-west-2.on.aws",
      "https://*.chime.aws",
      "wss://*.chime.aws",
      ...(isDev ? ["ws:", "http://localhost:*"] : []),
    ],
    "media-src": ["'self'", "blob:", "mediastream:"],
    "frame-src": ["'self'", "blob:", "https://accounts.google.com", "https://login.microsoftonline.com"],
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}
