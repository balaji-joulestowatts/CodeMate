import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock webextension-polyfill before importing detector
vi.mock('webextension-polyfill', () => ({ default: {} }));

// githubDetector uses location.href — we need to mock it
const mockLocation = { href: 'https://github.com' };
vi.stubGlobal('location', mockLocation);

import { isGitHubPRPage, extractPRDataFromURL } from '../../src/content/githubDetector';

describe('isGitHubPRPage', () => {
  it('detects standard PR URLs', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo/pull/42')).toBe(true);
  });

  it('detects PR URLs with sub-paths', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo/pull/42/files')).toBe(true);
  });

  it('rejects repo home page', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo')).toBe(false);
  });

  it('rejects issues page', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo/issues/42')).toBe(false);
  });

  it('rejects non-GitHub URLs', () => {
    expect(isGitHubPRPage('https://gitlab.com/owner/repo/merge_requests/1')).toBe(false);
  });
});

describe('extractPRDataFromURL', () => {
  it('extracts owner, repo, and PR number', () => {
    const result = extractPRDataFromURL('https://github.com/acme/backend/pull/99');
    expect(result).not.toBeNull();
    expect(result!.owner).toBe('acme');
    expect(result!.repo).toBe('backend');
    expect(result!.pr_number).toBe(99);
  });

  it('returns null for non-PR URLs', () => {
    expect(extractPRDataFromURL('https://github.com/acme/backend')).toBeNull();
  });
});
