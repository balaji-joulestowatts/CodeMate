import { GITHUB_PR_PATTERN } from '../shared/constants';
import type { PRData } from '../shared/types';

export function isGitHubPRPage(url = location.href): boolean {
  return GITHUB_PR_PATTERN.test(url);
}

export function extractPRDataFromURL(url = location.href): PRData | null {
  const match = url.match(GITHUB_PR_PATTERN);
  if (!match) return null;
  return {
    owner: match[1],
    repo: match[2],
    pr_number: parseInt(match[3], 10),
    pr_title: document.title.replace(/^.*?· /, '').replace(/ · .*$/, '').trim(),
  };
}

export function onPRPageLoad(callback: (pr: PRData) => void): void {
  function tryCallback(): void {
    if (!isGitHubPRPage()) return;
    const pr = extractPRDataFromURL();
    if (pr) callback(pr);
  }

  // Initial check
  tryCallback();

  // GitHub SPA navigation via Turbo (replaces pjax)
  document.addEventListener('turbo:load', tryCallback);
  document.addEventListener('turbo:render', tryCallback);

  // Fallback for URL changes not caught by turbo events
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      tryCallback();
    }
  }).observe(document.body, { subtree: true, childList: true });
}
