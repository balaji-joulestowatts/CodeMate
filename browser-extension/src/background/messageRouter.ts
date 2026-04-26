import browser from 'webextension-polyfill';
import type { Message, PRData } from '../shared/types';
import { MSG } from '../shared/constants';
import { getSettings, setSettings, setLastReview, getLastReview } from '../shared/storage';
import { signIn, signOut, getAuthStatus } from './authManager';
import { submitPRForReview, fetchVapiConfig } from './apiClient';
import { logger } from '../shared/logger';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }

  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }

  return fallback;
}

export function setupMessageRouter(): void {
  browser.runtime.onMessage.addListener(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (rawMessage: unknown, _sender: any): Promise<unknown> => {
      const message = rawMessage as Message;
      return handleMessage(message);
    },
  );
}

async function handleMessage(message: Message): Promise<unknown> {
  logger.debug('Background received message:', message.type);

  switch (message.type) {
    case MSG.ANALYZE_PR: {
      const pr = message.payload as PRData;
      try {
        const result = await submitPRForReview(pr);
        await setLastReview(result);
        return { success: true, result };
      } catch (err) {
        logger.error('PR analysis failed:', err);
        return { success: false, error: errorMessage(err, 'PR analysis failed.') };
      }
    }

    case MSG.GET_SETTINGS:
      return getSettings();

    case MSG.SET_SETTINGS:
      await setSettings(message.payload as Record<string, unknown>);
      return { success: true };

    case MSG.SIGN_IN: {
      const { githubToken } = message.payload as { githubToken: string };
      try {
        const auth = await signIn(githubToken);
        return { success: true, auth };
      } catch (err) {
        return { success: false, error: errorMessage(err, 'Authentication failed.') };
      }
    }

    case MSG.SIGN_OUT:
      await signOut();
      return { success: true };

    case MSG.GET_AUTH_STATUS:
      return getAuthStatus();

    case MSG.GET_VAPI_CONFIG: {
      try {
        const config = await fetchVapiConfig();
        return { success: true, config };
      } catch (err) {
        return { success: false, error: errorMessage(err, 'Failed to load Vapi config.') };
      }
    }

    case MSG.GET_CURRENT_REVIEW: {
      const review = await getLastReview();
      return review ? { success: true, result: review } : { success: false };
    }

    default:
      logger.warn('Unknown message type:', message.type);
      return { success: false, error: `Unknown message type: ${message.type}` };
  }
}
