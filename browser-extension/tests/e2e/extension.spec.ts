import { test, expect, chromium } from '@playwright/test';
import path from 'path';

const EXTENSION_PATH = path.join(__dirname, '../../dist/chrome');

test.describe('AI PR Reviewer Extension', () => {
  test('extension loads without errors', async () => {
    const context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--no-sandbox',
      ],
    });

    const page = await context.newPage();

    // Find extension background page or service worker
    let extensionId: string | null = null;
    for (const sw of context.serviceWorkers()) {
      const url = sw.url();
      if (url.includes('chrome-extension://')) {
        extensionId = url.split('//')[1].split('/')[0];
        break;
      }
    }

    expect(extensionId).not.toBeNull();

    await page.goto(`chrome-extension://${extensionId}/popup/index.html`);
    await expect(page.locator('.title')).toContainText('AI PR Reviewer');

    await context.close();
  });

  test('popup shows unauthenticated state when no token set', async () => {
    const context = await chromium.launchPersistentContext('', {
      headless: false,
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        '--no-sandbox',
      ],
    });

    // Get extension ID
    let extensionId = '';
    await context.waitForEvent('serviceworker');
    for (const sw of context.serviceWorkers()) {
      const url = sw.url();
      if (url.includes('chrome-extension://')) {
        extensionId = url.split('//')[1].split('/')[0];
      }
    }

    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/popup/index.html`);

    // Should show unauthenticated state
    const content = page.locator('#content');
    await expect(content).toBeVisible({ timeout: 5000 });

    await context.close();
  });
});
