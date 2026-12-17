import api from '@/lib/axios';
import { API_ENDPOINTS } from '@/constants';
import { useAuthStore } from '@/store/auth-store';
import { endSession, refreshSession } from '@/lib/session-client';
import type { LoginCredentials, AuthResponse as LoginResponse, User } from '@/types';
import { emailFromIdToken, rememberedBrowserFor } from '@/lib/remembered-browser';

/** A browser the person asked to remember, as Settings → Security lists it. */
export interface RememberedBrowserInfo {
  key: string;
  name: string;
  rememberedAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

/**
 * How someone proves it is them again for a sensitive step: their password, or a
 * fresh Google / Microsoft sign-in (for people who sign in that way and have no
 * password of their own).
 */
export type Reauth =
  | { currentPassword: string }
  | { ssoProvider: 'google' | 'microsoft'; ssoToken: string };

// NOTE: these methods only talk to the API and hand back the raw response. A caller keeps a new
// session with lib/session-client.ts establishSession() (refresh token → HttpOnly cookie) and
// then useAuthStore().login() (ID token → memory). See store/auth-store.ts.

export const authService = {
  /**
   * Exchange a Google ID token (from Google Identity Services) for this app's session.
   * `password` links Google to an account that already has its own password: the backend
   * answers 409 { code: 'USE_PASSWORD', linkable: true } until it is given once.
   */
  async loginWithGoogle(idToken: string, password?: string): Promise<LoginResponse> {
    try {
      // A browser this person asked to remember skips the code here too.
      const device = rememberedBrowserFor(emailFromIdToken(idToken));
      const { data } = await api.post<LoginResponse>(API_ENDPOINTS.AUTH.GOOGLE, {
        idToken,
        ...(device ? { device } : {}),
        ...(password ? { password } : {}),
      });
      return data;
    } catch (err: any) {
      console.error('[GOOGLE] HTTP error ←', err?.response?.status, JSON.stringify(err?.response?.data));
      throw err;
    }
  },

  async login(credentials: LoginCredentials): Promise<LoginResponse> {
    try {
      // A browser this person asked to remember signs in without the authenticator code.
      const device = rememberedBrowserFor(credentials.email);
      const { data } = await api.post<LoginResponse>(API_ENDPOINTS.AUTH.LOGIN, device ? { ...credentials, device } : credentials);
      return data;
    } catch (err: any) {
      const resp = err?.response;
      console.error('[LOGIN] HTTP error ←', resp?.status, JSON.stringify(resp?.data ?? err?.message));
      throw err;
    }
  },

  /** Complete a NEW_PASSWORD_REQUIRED Cognito challenge and receive the real token. */
  async respondChallenge(payload: { email: string; session: string; newPassword: string }): Promise<LoginResponse> {
    try {
      // Backend detects session+newPassword in the body and runs RespondToAuthChallenge internally
      const { data } = await api.post<LoginResponse>(API_ENDPOINTS.AUTH.LOGIN, payload);
      return data;
    } catch (err: any) {
      console.error('[CHALLENGE] HTTP error ←', err?.response?.status, JSON.stringify(err?.response?.data));
      throw err;
    }
  },

  /** Finish a login that asked for an authenticator-app code (ChallengeName SOFTWARE_TOKEN_MFA). */
  async respondMfa(payload: { email: string; session: string; code: string; challengeName?: string; rememberDevice?: boolean }): Promise<LoginResponse> {
    const { data } = await api.post<LoginResponse>(API_ENDPOINTS.AUTH.MFA_RESPOND, payload);
    return data;
  },

  /** Whether the signed-in user has an authenticator app enrolled. */
  async getMfaStatus(): Promise<{ mfaEnabled: boolean }> {
    const { data } = await api.get<{ mfaEnabled: boolean }>(API_ENDPOINTS.MFA.STATUS);
    return data;
  },

  /** Start enrolling an authenticator app. Who you are is checked again server-side. */
  async setupMfa(proof: Reauth): Promise<{ secretCode: string; otpauthUrl: string }> {
    const { data } = await api.post<{ secretCode: string; otpauthUrl: string }>(API_ENDPOINTS.MFA.SETUP, { ...proof });
    return data;
  },

  /** Confirm the first code from the app, which switches two-factor on. */
  async verifyMfa(proof: Reauth, code: string): Promise<{ mfaEnabled: boolean }> {
    const { data } = await api.post<{ mfaEnabled: boolean }>(API_ENDPOINTS.MFA.VERIFY, { ...proof, code });
    return data;
  },

  /** The browsers the signed-in person asked to remember. */
  async listRememberedBrowsers(): Promise<{ devices: RememberedBrowserInfo[]; days: number }> {
    const { data } = await api.get<{ devices: RememberedBrowserInfo[]; days: number }>(API_ENDPOINTS.MFA.DEVICES);
    return data;
  },

  /** Forget one remembered browser (`key`), or all of them: the code is asked for there again. */
  async forgetRememberedBrowsers(key?: string): Promise<void> {
    await api.delete(API_ENDPOINTS.MFA.DEVICES, { params: key ? { key } : undefined });
  },

  /** Turn two-factor off. Needs proof of who you are and a current code. */
  async disableMfa(proof: Reauth, code: string): Promise<{ mfaEnabled: boolean }> {
    const { data } = await api.delete<{ mfaEnabled: boolean }>(API_ENDPOINTS.MFA.STATUS, { data: { ...proof, code } });
    return data;
  },

  /**
   * A new ID token from the refresh token in the HttpOnly session cookie (via the same-site
   * /api/auth/refresh route). lib/axios.ts does this on its own; this is for manual callers.
   */
  async refresh(): Promise<{ token: string }> {
    const result = await refreshSession();
    if (!result.ok) throw new Error(result.error || `Session refresh failed (${result.status})`);
    return { token: result.token };
  },

  /**
   * Ends the session server-side: the refresh token is revoked and both session cookies are
   * cleared (via /api/auth/logout, which can read the HttpOnly cookie). Await it before the
   * store's logout() and before navigating, or middleware would still see the session cookie.
   * Never throws.
   */
  async logout(): Promise<void> {
    await endSession(useAuthStore.getState().token);
  },

  async getMe(): Promise<User> {
    const { data } = await api.get<{ user: User }>(API_ENDPOINTS.AUTH.ME);
    return data.user;
  },

  async forgotPassword(email: string): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, { email });
    return data;
  },


  async resetPassword(email: string, otp: string, newPassword: string): Promise<{ message: string }> {
    const { data } = await api.post<{ message: string }>(API_ENDPOINTS.AUTH.RESET_PASSWORD, { email, otp, newPassword });
    return data;
  },
};
