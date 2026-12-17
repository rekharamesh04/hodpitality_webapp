import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User } from '@/types';
import { STORAGE_KEYS } from '@/constants';
import { clearLocationPass } from '@/lib/location-pass';

/**
 * WHERE THE TOKENS LIVE
 * ---------------------
 * - The ID token (the API's bearer): in this store's memory only. Never written to
 *   localStorage, so a script that runs later cannot lift it from storage; after a reload it is
 *   minted again from the refresh cookie (lib/axios.ts → /api/auth/refresh).
 * - The refresh token: never here. It goes straight from the login response to an HttpOnly
 *   cookie (lib/session-client.ts → /api/auth/session) that page scripts cannot read.
 *
 * Only `user` and `isAuthenticated` are persisted, so the portal knows after a reload whom to
 * show and that a session is worth restoring.
 */

/** Tokens minted client-side before real auth existed. None of them is a Cognito session, so any request made with one would be answered by fake data rather than the API. */
function isLocalBypassToken(token: string | null | undefined): boolean {
  return !!token && (
    token.startsWith('mock-jwt-') ||
    token.startsWith('local-session-') ||
    token.startsWith('local-google-session-')
  );
}

/** A session saved by an older version of the portal, in localStorage, still to be moved into the cookie. */
export interface LegacySession {
  token: string;
  refreshToken: string;
}

let legacySession: LegacySession | null = null;

/**
 * Before the store loads, take any tokens an older version left in localStorage and remove them
 * there. They are handed to the session cookie once (lib/axios.ts), so nobody signed in when
 * this version is deployed is signed out by it.
 */
function captureLegacyTokens() {
  if (typeof window === 'undefined') return;
  try {
    let token = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN) || '';
    let refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN) || '';
    const persisted = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER) || 'null') as
      { state?: { token?: unknown; refreshToken?: unknown } } | null;
    if (!token && typeof persisted?.state?.token === 'string') token = persisted.state.token;
    if (!refreshToken && typeof persisted?.state?.refreshToken === 'string') refreshToken = persisted.state.refreshToken;

    localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem('auth_token');

    if (isLocalBypassToken(token)) {
      document.cookie = 'auth_token=; path=/; max-age=0';
      return;
    }
    if (refreshToken) legacySession = { token, refreshToken };
  } catch {
    // Storage unavailable or unreadable: nothing to move.
  }
}

/** The legacy session, once. Later calls get null. */
export function takeLegacySession(): LegacySession | null {
  const session = legacySession;
  legacySession = null;
  return session;
}

captureLegacyTokens();

/** Tokens returned alongside a login/refresh response. Only `token` is kept, in memory; see above. */
interface TokenSet {
  token: string;
  /** Accepted for compatibility and ignored: the refresh token belongs in the HttpOnly cookie. */
  refreshToken?: string;
  /** Accepted for compatibility and ignored: the API never returns one. */
  accessToken?: string;
}

interface AuthState {
  user: User | null;
  /** The Cognito ID token, the API's bearer. In memory only. */
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  /** Called by the refresh flow with a new token — does NOT touch `user`. */
  setTokens: (tokens: TokenSet) => void;
  /** Call only after lib/session-client.ts establishSession() has kept the refresh token. */
  login: (user: User, tokens: TokenSet) => void;
  /** Local half of signing out. The cookies are cleared by endSession() or by /login?signedOut=1. */
  logout: () => void;
  setLoading: (loading: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: true,

      setUser: (user) =>
        set({
          user,
          isAuthenticated: !!user,
        }),

      setTokens: (tokens) => set({ token: tokens.token }),

      login: (user, tokens) =>
        set({
          user,
          token: tokens.token,
          isAuthenticated: true,
          isLoading: false,
        }),

      logout: () => {
        // A location pass belongs to the person who earned it; the next person signs in from scratch.
        clearLocationPass();
        set({
          user: null,
          token: null,
          isAuthenticated: false,
        });
      },

      setLoading: (loading) =>
        set({ isLoading: loading }),
    }),
    {
      name: STORAGE_KEYS.USER,
      // 1: tokens are no longer persisted. Older saved states are rewritten without them.
      version: 1,
      migrate: (persisted) => {
        const state = (persisted ?? {}) as Partial<AuthState>;
        return { user: state.user ?? null, isAuthenticated: !!state.isAuthenticated } as AuthState;
      },
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setLoading(false);
      },
    }
  )
);
