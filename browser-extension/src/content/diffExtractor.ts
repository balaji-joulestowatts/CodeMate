import browser from 'webextension-polyfill';
import { MSG } from '../shared/constants';
import type { PRData, ReviewResult } from '../shared/types';
import { logger } from '../shared/logger';

export async function requestReview(
  pr: PRData,
): Promise<{ success: boolean; result?: ReviewResult; error?: string }> {
  logger.info('Requesting review for', pr);
  try {
    const response = await browser.runtime.sendMessage({
      type: MSG.ANALYZE_PR,
      payload: pr,
    });
    return response as { success: boolean; result?: ReviewResult; error?: string };
  } catch (err) {
    logger.error('Failed to send ANALYZE_PR message:', err);
    return { success: false, error: (err as Error).message };
  }
}
