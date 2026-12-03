import { describe, expect, it } from 'vitest';
import { PHONE_AI_TEST_TENANT, callClock, phoneAiCallAvailable } from './phone-ai';

describe('phone AI test call', () => {
  it('is offered only inside the Zocdoc Test Clinic', () => {
    expect(phoneAiCallAvailable(PHONE_AI_TEST_TENANT)).toBe(true);
    for (const other of ['tenant-apollo', '', null, undefined, 'global']) {
      expect(phoneAiCallAvailable(other), String(other)).toBe(false);
    }
  });

  it('shows the call length as m:ss', () => {
    expect(callClock(0)).toBe('0:00');
    expect(callClock(65)).toBe('1:05');
    expect(callClock(600.9)).toBe('10:00');
    expect(callClock(-3)).toBe('0:00');
  });
});
