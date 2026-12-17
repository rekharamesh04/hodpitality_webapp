/**
 * Tokens never reach localStorage, and a session an older version stored there is taken out
 * of it (for one move into the HttpOnly cookie) before anything else can read it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS } from '@/constants';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  get length() { return this.data.size; }
}

let storage: MemoryStorage;

async function loadStore() {
  vi.resetModules();
  return import('@/store/auth-store');
}

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('sessionStorage', new MemoryStorage());
  vi.stubGlobal('window', { location: { protocol: 'https:', pathname: '/' }, localStorage: storage });
  vi.stubGlobal('document', { cookie: '' });
});
afterEach(() => { vi.unstubAllGlobals(); });

const user = { id: 'u1', email: 'a@b.c', name: 'A', role: 'company_admin' } as any;

describe('auth store', () => {
  it('keeps the ID token in memory only and never stores a token', async () => {
    const { useAuthStore } = await loadStore();
    useAuthStore.getState().login(user, { token: 'id.token.value', refreshToken: 'secret-refresh' });

    expect(useAuthStore.getState().token).toBe('id.token.value');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    const everything = [...storage.data.values()].join(' ');
    expect(everything).not.toContain('id.token.value');
    expect(everything).not.toContain('secret-refresh');
    // Who is signed in is still remembered, so a reload knows to restore the session.
    const persisted = JSON.parse(storage.getItem(STORAGE_KEYS.USER)!);
    expect(persisted.state).toEqual({ user, isAuthenticated: true });
  });

  it('a refresh replaces the token in memory and stores nothing', async () => {
    const { useAuthStore } = await loadStore();
    useAuthStore.getState().login(user, { token: 'first' });
    useAuthStore.getState().setTokens({ token: 'second' });
    expect(useAuthStore.getState().token).toBe('second');
    expect([...storage.data.values()].join(' ')).not.toContain('second');
  });

  it('logout forgets the user and the token', async () => {
    const { useAuthStore } = await loadStore();
    useAuthStore.getState().login(user, { token: 'id.token.value' });
    useAuthStore.getState().logout();
    expect(useAuthStore.getState()).toMatchObject({ user: null, token: null, isAuthenticated: false });
  });

  it('takes an older version’s stored session out of localStorage, once, for the cookie', async () => {
    storage.setItem(STORAGE_KEYS.AUTH_TOKEN, 'old.id.token');
    storage.setItem(STORAGE_KEYS.REFRESH_TOKEN, 'old-refresh-token');
    storage.setItem(STORAGE_KEYS.USER, JSON.stringify({
      state: { user, token: 'old.id.token', refreshToken: 'old-refresh-token', isAuthenticated: true }, version: 0,
    }));

    const { useAuthStore, takeLegacySession } = await loadStore();

    expect(takeLegacySession()).toEqual({ token: 'old.id.token', refreshToken: 'old-refresh-token' });
    expect(takeLegacySession()).toBeNull();
    // Gone from storage, including the persisted store, which is rewritten without tokens.
    const everything = [...storage.data.values()].join(' ');
    expect(everything).not.toContain('old-refresh-token');
    expect(everything).not.toContain('old.id.token');
    // Still signed in: the session is restored from the cookie rather than dropped.
    expect(useAuthStore.getState()).toMatchObject({ user, isAuthenticated: true, token: null });
  });

  it('finds a refresh token that only the persisted store held', async () => {
    storage.setItem(STORAGE_KEYS.USER, JSON.stringify({
      state: { user, token: 'old.id.token', refreshToken: 'only-in-store', isAuthenticated: true }, version: 0,
    }));
    const { takeLegacySession } = await loadStore();
    expect(takeLegacySession()).toEqual({ token: 'old.id.token', refreshToken: 'only-in-store' });
  });

  it('has nothing to move when nothing was stored', async () => {
    const { takeLegacySession } = await loadStore();
    expect(takeLegacySession()).toBeNull();
  });
});
