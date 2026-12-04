import { describe, expect, it } from 'vitest';
import {
  PHONE_AI_TEST_TENANT, bookedByPhoneAi, callClock, callerLabel, formatCallback, intentLabel, outcomeView,
  phoneAiCallAvailable,
  stepLabel,
} from './phone-ai';

describe('phone AI test call', () => {
  it('is offered only inside the Zocdoc Test Clinic', () => {
    expect(phoneAiCallAvailable(PHONE_AI_TEST_TENANT)).toBe(true);
    for (const other of ['tenant-apollo', '', null, undefined, 'global']) {
      expect(phoneAiCallAvailable(other), String(other)).toBe(false);
    }
  });

  it('labels call results, and calls left open as abandoned', () => {
    const now = Date.parse('2026-12-03T12:00:00Z');
    expect(outcomeView({ outcome: 'booked' }, now)).toEqual({ label: 'Booked', tone: 'success' });
    expect(outcomeView({ outcome: 'emergency' }, now).tone).toBe('destructive');
    expect(outcomeView({ outcome: 'in_progress', startedAt: '2026-12-03T11:50:00Z' }, now).label).toBe('In progress');
    expect(outcomeView({ outcome: 'in_progress', startedAt: '2026-12-03T10:00:00Z' }, now).label).toBe('Abandoned');
  });

  it('describes the caller without the full number', () => {
    expect(callerLabel({ channel: 'phone', callerLast4: '6579' })).toBe('••• 6579');
    expect(callerLabel({ channel: 'web' })).toBe('Browser test');
    expect(callerLabel({ channel: 'phone' })).toBe('Hidden number');
    expect(stepLabel('DateOfBirth')).toBe('date of birth');
    expect(intentLabel('reschedule')).toBe('Reschedule');
    expect(intentLabel('refill')).toBe('Refill');
    expect(stepLabel('Medicine')).toBe('medicine');
    expect(outcomeView({ outcome: 'refill_requested' }).label).toBe('Wants a refill');
    expect(formatCallback('+14698186579')).toBe('+1 469-818-6579');
    expect(formatCallback('+447700900123')).toBe('+447700900123');
  });

  it('spots appointments the line booked', () => {
    expect(bookedByPhoneAi('Booked by Phone AI (test line). Reason given: rash')).toBe(true);
    expect(bookedByPhoneAi('Follow-up. Booked by Phone AI')).toBe(false);
    expect(bookedByPhoneAi(undefined)).toBe(false);
  });

  it('shows the call length as m:ss', () => {
    expect(callClock(0)).toBe('0:00');
    expect(callClock(65)).toBe('1:05');
    expect(callClock(600.9)).toBe('10:00');
    expect(callClock(-3)).toBe('0:00');
  });
});
