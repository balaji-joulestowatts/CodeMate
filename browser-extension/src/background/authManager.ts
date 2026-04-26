import { getAuth, setAuth, clearAuth, getSettings } from '../shared/storage';
import { DEFAULT_BACKEND_URL } from '../shared/constants';
import type { AuthState } from '../shared/types';
import { logger } from '../shared/logger';

async function getBackendUrl(): Promise<string> {
  const settings = await getSettings();
  return settings.backend_url || DEFAULT_BACKEND_URL;
}

export async function signIn(githubToken: string): Promise<AuthState> {
  const backendUrl = await getBackendUrl();
  const response = await fetch(`${backendUrl}/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ github_token: githubToken }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Authentication failed: ${err}`);
  }

  const data = await response.json();
  const auth: AuthState = {
    isAuthenticated: true,
    github_login: data.github_login,
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    github_token: githubToken,
  };

  await setAuth(auth);
  logger.info('Signed in as', auth.github_login);
  return auth;
}

export async function signOut(): Promise<void> {
  await clearAuth();
  logger.info('Signed out');
}

export async function refreshAccessToken(): Promise<string | null> {
  const auth = await getAuth();
  if (!auth.refresh_token) return null;

  const backendUrl = await getBackendUrl();
  try {
    const response = await fetch(`${backendUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: auth.refresh_token }),
    });

    if (!response.ok) {
      await clearAuth();
      return null;
    }

    const data = await response.json();
    await setAuth({
      ...auth,
      access_token: data.access_token,
      refresh_token: data.refresh_token,
    });
    return data.access_token;
  } catch (err) {
    logger.error('Token refresh failed:', err);
    return null;
  }
}

export async function getAccessToken(): Promise<string | null> {
  const auth = await getAuth();
  return auth.access_token ?? null;
}

export async function getGitHubToken(): Promise<string | null> {
  const auth = await getAuth();
  return auth.github_token ?? null;
}

export async function getAuthStatus(): Promise<AuthState> {
  return getAuth();
}
