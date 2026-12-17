import type { NextConfig } from "next";

/*
 * The Content-Security-Policy is NOT set here. It carries a fresh script nonce per request, so
 * middleware.ts sets it on every page (see lib/csp.ts). A fixed copy here would be sent as a
 * second policy, and the browser enforces both.
 */

const securityHeaders = [
  // HTTPS only, for a year. No preload: amplifyapp.com is a shared domain.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The camera is used by the kiosk and face enrolment, on this site only. Location, on this site
  // only, for organisations that limit desk staff to their clinics (a phone off the clinic's Wi-Fi
  // proves it is at the clinic; the position is compared once and never stored). The microphone, on
  // this site only, for AI notes in the Consultation room and the Phone AI test call
  // (lib/phone-ai.ts); the browser still asks first. Nothing else.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(self), payment=(), usb=(), serial=(), bluetooth=(), interest-cohort=()",
  },
  // Google and Microsoft sign-in open pop-ups that report back to this window.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
];

const nextConfig: NextConfig = {
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts", "framer-motion"],
  },
  // next/image is not used; with no remote patterns the image optimizer cannot be
  // pointed at outside hosts.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
