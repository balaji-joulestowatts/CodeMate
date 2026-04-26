import browser from 'webextension-polyfill';
import type { AuthState, Settings } from './types';
import { STORAGE_KEYS } from './constants';

export async function getAuth(): Promise<AuthState> {
  const result = await browser.storage.local.get(STORAGE_KEYS.AUTH);
  return (result[STORAGE_KEYS.AUTH] as AuthState) ?? { isAuthenticated: false };
}

export async function setAuth(auth: AuthState): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.AUTH]: auth });
}

export async function clearAuth(): Promise<void> {
  await browser.storage.local.remove(STORAGE_KEYS.AUTH);
}

export async function getSettings(): Promise<Settings> {
  const result = await browser.storage.local.get(STORAGE_KEYS.SETTINGS);
  return (result[STORAGE_KEYS.SETTINGS] as Settings) ?? {};
}

export async function setSettings(settings: Partial<Settings>): Promise<void> {
  const current = await getSettings();
  await browser.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: { ...current, ...settings },
  });
}

export async function getLastReview(): Promise<unknown> {
  const result = await browser.storage.local.get(STORAGE_KEYS.LAST_REVIEW);
  return result[STORAGE_KEYS.LAST_REVIEW] ?? null;
}

export async function setLastReview(review: unknown): Promise<void> {
  await browser.storage.local.set({ [STORAGE_KEYS.LAST_REVIEW]: review });
}
