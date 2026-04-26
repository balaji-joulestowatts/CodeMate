import { getSettings } from '../shared/storage';
import { DEFAULT_BACKEND_URL } from '../shared/constants';
import { refreshAccessToken, getAccessToken, getGitHubToken } from './authManager';
import { logger } from '../shared/logger';
import type { ReviewResult, PRData, VapiConfig } from '../shared/types';

const REQUEST_TIMEOUT_MS = 45_000;

async function getBackendUrl(): Promise<string> {
  const settings = await getSettings();
  return settings.backend_url || DEFAULT_BACKEND_URL;
}

async function safeFetch<T>(
  url: string,
  options: RequestInit,
  retry = true,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timer);

    if (res.status === 401 && retry) {
      logger.info('Access token expired, refreshing...');
      const newToken = await refreshAccessToken();
      if (!newToken) throw new Error('Session expired. Please sign in again.');

      const headers = new Headers(options.headers);
      headers.set('Authorization', `Bearer ${newToken}`);
      return safeFetch<T>(url, { ...options, headers }, false);
    }

    if (!res.ok) {
      const body = await res.text();
      logger.error(`HTTP ${res.status} from ${url}: ${body}`);
      throw new Error(`HTTP ${res.status}: ${body}`);
    }

    return res.json() as Promise<T>;
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === 'AbortError') {
      logger.error(`Request to ${url} timed out after ${REQUEST_TIMEOUT_MS}ms`);
      throw new Error('Request timed out after 45s');
    }
    logger.error(`Fetch error for ${url}:`, err);
    throw err;
  }
}

async function authedHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function submitPRForReview(pr: PRData): Promise<ReviewResult> {
  const backendUrl = await getBackendUrl();
  const headers = await authedHeaders();
  const githubToken = await getGitHubToken();

  logger.info('Submitting PR for review:', pr);

  return safeFetch<ReviewResult>(`${backendUrl}/api/review`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      owner: pr.owner,
      repo: pr.repo,
      pr_number: pr.pr_number,
      pr_title: pr.pr_title,
      github_token: githubToken,
    }),
  });
}

export async function fetchCachedReview(reviewId: string): Promise<ReviewResult> {
  const backendUrl = await getBackendUrl();
  const headers = await authedHeaders();
  return safeFetch<ReviewResult>(`${backendUrl}/api/review/${reviewId}`, {
    method: 'GET',
    headers,
  });
}

export async function fetchGitHubPRFiles(
  owner: string,
  repo: string,
  prNumber: number,
  githubToken: string,
): Promise<unknown[]> {
  const url = `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${githubToken}`,
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`GitHub API error: ${res.status}`);
    return res.json();
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function fetchVapiConfig(): Promise<VapiConfig> {
  const backendUrl = await getBackendUrl();
  return safeFetch<VapiConfig>(`${backendUrl}/vapi/config`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  });
}
