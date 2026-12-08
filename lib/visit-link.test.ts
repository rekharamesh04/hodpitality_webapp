import { afterEach, describe, expect, it, vi } from 'vitest';
import { clock12, longDate, visitLink } from './visit-link';

afterEach(() => vi.unstubAllGlobals());

describe('a reminder link', () => {
  it('reads dates and times the same wherever the patient is', () => {
    expect(longDate('2026-12-09')).toBe('Wednesday, December 9');
    expect(longDate('soon')).toBe('soon');
    expect(['00:05', '09:00', '12:00', '14:30', ''].map(clock12)).toEqual(['12:05 AM', '9:00 AM', '12:00 PM', '2:30 PM', '']);
  });

  it('sends the token in the body, never in the address, and no login', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ state: 'confirmed' }) });
    vi.stubGlobal('fetch', fetch);
    await visitLink('secret-token', 'confirm');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toMatch(/\/visit-link$/);
    expect(JSON.parse(init.body)).toEqual({ token: 'secret-token', action: 'confirm' });
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it('passes on why something was refused', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 'Taken', code: 'TIME_TAKEN' }) }));
    await expect(visitLink('t', 'change')).rejects.toMatchObject({ message: 'Taken', code: 'TIME_TAKEN' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(visitLink('t', 'view')).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
