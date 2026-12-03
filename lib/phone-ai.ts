/**
 * Phone AI test line — TEMPORARY, for testing only.
 *
 * A browser call into the same Amazon Connect flow as the toll-free test number:
 * the AI asks for the caller's details and books into the Zocdoc Test Clinic. The
 * button is shown only while working in that clinic; the server checks again
 * (Zocdoc Test Clinic users and super admins only).
 *
 * To remove: delete this file, components/phone-ai/, the <PhoneAiCallButton />
 * line in app/(dashboard)/layout.tsx, the Chime/Lambda entries in next.config.ts
 * (CSP connect-src and the microphone permission), and the amazon-chime-sdk-js
 * dependency.
 */

/** The only organisation the test line books into. */
export const PHONE_AI_TEST_TENANT = 'tenant-b61d8f62-8ec4-4459-9468-24f9c1e4a325';

/** Starts a browser call (Lambda in us-west-2). Not a secret: it requires a signed-in user. */
export const PHONE_AI_CALL_URL = 'https://c5rzvbummlxchgbmpowah7rtpa0jsabo.lambda-url.us-west-2.on.aws/';

/** Whether to show the "Connect to call service" button for the organisation being worked in. */
export function phoneAiCallAvailable(actingTenant: string | null | undefined): boolean {
  return actingTenant === PHONE_AI_TEST_TENANT;
}

/** 65 → "1:05" */
export function callClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
