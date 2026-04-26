import { setupMessageRouter } from './messageRouter';
import { logger } from '../shared/logger';

logger.info('Background service worker started');
setupMessageRouter();

// Keep service worker alive during active review operations using Chrome alarms.
// MV3 service workers are killed after ~30s of inactivity — alarms prevent this
// only when we explicitly need it (e.g. long-running review fetch).
chrome.runtime.onInstalled.addListener(() => {
  logger.info('Extension installed/updated');
});
