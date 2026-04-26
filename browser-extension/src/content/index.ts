import browser from 'webextension-polyfill';
import { onPRPageLoad } from './githubDetector';
import { requestReview } from './diffExtractor';
import { injectOrUpdatePanel, showLoadingPanel, removePanel } from './injectedUI';
import { MSG } from '../shared/constants';
import { logger } from '../shared/logger';
import type { PRData } from '../shared/types';

logger.info('Content script loaded');

let isReviewing = false;

async function handlePRPage(pr: PRData): Promise<void> {
  if (isReviewing) return;

  // Notify popup that we're on a PR page
  try {
    await browser.runtime.sendMessage({ type: MSG.PR_DETECTED, payload: pr });
  } catch {
    // Popup may not be open — that's fine
  }

  const settings = await browser.runtime.sendMessage({ type: MSG.GET_SETTINGS }) as Record<string, unknown>;
  if (!settings['auto_review']) return;

  await runReview(pr);
}

async function runReview(pr: PRData): Promise<void> {
  isReviewing = true;
  showLoadingPanel();

  const response = await requestReview(pr);
  isReviewing = false;

  if (response.success && response.result) {
    injectOrUpdatePanel(response.result);
  } else {
    removePanel();
    logger.error('Review failed:', response.error);
  }
}

// Listen for manual trigger from popup
browser.runtime.onMessage.addListener((rawMsg: unknown) => {
  const msg = rawMsg as { type: string; payload?: unknown };
  if (msg.type === MSG.ANALYZE_PR) {
    const pr = msg.payload as PRData;
    runReview(pr);
  }
  return undefined;
});

onPRPageLoad((pr) => {
  logger.info('PR page detected:', pr);
  handlePRPage(pr);
});
