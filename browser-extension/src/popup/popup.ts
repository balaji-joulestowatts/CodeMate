import browser from 'webextension-polyfill';
import Vapi from '@vapi-ai/web';
import { MSG } from '../shared/constants';
import type { AuthState, ReviewResult, Settings, PRData, VapiConfig } from '../shared/types';

// ─── DOM helpers ──────────────────────────────────────────────────────────────

function el<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

function esc(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function errorText(err: unknown, fallback: string): string {
  if (!err) return fallback;
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (typeof err === 'object') {
    const e = err as any;
    if (e.message) return String(e.message);
    if (e.error?.message) return String(e.error.message);
    if (e.statusCode) return `Status ${e.statusCode}`;
    try { return JSON.stringify(err); } catch { /* ignore */ }
  }
  return fallback;
}

function normalizeVapiError(err: unknown): string {
  const message = errorText(err, 'Failed to start Vapi voice call');
  if (message.includes('401') || message.toLowerCase().includes('unauthorized')) {
    return 'Vapi rejected the browser call. Set a valid VAPI_PUBLIC_KEY for the web SDK, not the private API key.';
  }
  return message;
}

function isVapiUnauthorizedError(err: unknown): boolean {
  const message = errorText(err, '').toLowerCase();
  return message.includes('401') || message.includes('unauthorized');
}

// ─── App state ────────────────────────────────────────────────────────────────

let currentPR: PRData | null = null;
let vapiClient: Vapi | null = null;
let vapiClientKey = '';
let isListening = false;
let lastVoiceCommand = '';

function hasReviewCommand(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return (
    normalized.includes('review this pr') ||
    normalized.includes('review this pull request') ||
    normalized.includes('review pr') ||
    normalized.includes('analyze this pr') ||
    normalized.includes('analyse this pr')
  );
}

function readTranscriptText(message: unknown): string {
  const data = message as { type?: string; transcript?: string; text?: string; transcriptType?: string; role?: string };
  if (data?.type !== 'transcript') return '';
  if (data.transcriptType && data.transcriptType !== 'final') return '';
  if (data.role && data.role !== 'user') return '';
  return (data.transcript || data.text || '').trim();
}

function updateVoiceButton(): void {
  const btns = [el<HTMLButtonElement>('voice-btn'), el<HTMLButtonElement>('voice-btn-global')];
  btns.forEach(btn => {
    if (!btn) return;
    btn.classList.toggle('listening', isListening);
    if (btn.classList.contains('icon-btn')) {
      btn.textContent = isListening ? '■' : '🎤';
    } else {
      btn.textContent = isListening ? '■' : '🎤';
    }
    btn.title = isListening ? 'Stop voice' : 'Start voice';
  });
}

function stopVoiceCall(): void {
  if (!vapiClient) return;
  try {
    vapiClient.stop();
  } catch {
    // Ignore stop failures from stale calls.
  }
}

function setVapiClient(publicKey: string): void {
  vapiClient = new Vapi(publicKey);
  vapiClientKey = publicKey;

  vapiClient.on('call-start', () => {
    isListening = true;
    updateVoiceButton();
  });

  vapiClient.on('call-end', () => {
    isListening = false;
    updateVoiceButton();
  });

  vapiClient.on('message', (message: unknown) => {
    const transcript = readTranscriptText(message);
    if (!transcript) return;
    const dedupeKey = transcript.toLowerCase();
    if (dedupeKey === lastVoiceCommand) return;
    if (!hasReviewCommand(transcript)) return;
    lastVoiceCommand = dedupeKey;

    if (!currentPR) {
      render({ status: 'error', error: 'Voice command heard, but this tab is not a PR page.' });
      return;
    }

    stopVoiceCall();
    isListening = false;
    updateVoiceButton();
    void triggerReview(currentPR);
  });
}

async function fetchBackendVapiConfig(): Promise<{ publicKey: string; assistantId: string } | null> {
  const response = (await browser.runtime.sendMessage({
    type: MSG.GET_VAPI_CONFIG,
  })) as { success: boolean; config?: VapiConfig; error?: string };

  if (!response.success || !response.config) {
    return null;
  }

  const publicKey = (response.config.public_key || '').trim();
  const assistantId = (response.config.assistant_id || '').trim();
  if (!publicKey || !assistantId) {
    return null;
  }

  await browser.runtime.sendMessage({
    type: MSG.SET_SETTINGS,
    payload: {
      vapi_public_key: publicKey,
      vapi_assistant_id: assistantId,
    },
  });

  return { publicKey, assistantId };
}

async function resolveVapiCredentials(): Promise<{ publicKey: string; assistantId: string } | null> {
  const settings = (await browser.runtime.sendMessage({ type: MSG.GET_SETTINGS })) as Settings;
  const publicKey = settings.vapi_public_key?.trim() || '';
  const assistantId = settings.vapi_assistant_id?.trim() || '';

  if (publicKey && assistantId) {
    return { publicKey, assistantId };
  }

  return fetchBackendVapiConfig();
}

async function tryStartVapi(
  publicKey: string,
  assistantId: string,
  retryOnUnauthorized: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!vapiClient || vapiClientKey !== publicKey) {
    setVapiClient(publicKey);
  }

  if (!vapiClient) {
    return { ok: false, error: 'Failed to initialize Vapi client.' };
  }

  try {
    await vapiClient.start(assistantId);
    isListening = true;
    updateVoiceButton();
    return { ok: true };
  } catch (err) {
    if (retryOnUnauthorized && isVapiUnauthorizedError(err)) {
      const refreshed = await fetchBackendVapiConfig();
      if (refreshed && (refreshed.publicKey !== publicKey || refreshed.assistantId !== assistantId)) {
        return tryStartVapi(refreshed.publicKey, refreshed.assistantId, false);
      }
    }
    return { ok: false, error: normalizeVapiError(err) };
  }
}

async function ensureVapi(): Promise<{ ok: true } | { ok: false; error: string }> {
  const creds = await resolveVapiCredentials();
  if (!creds) {
    return {
      ok: false,
      error:
        'Vapi is not configured. Add a browser public key to VAPI_PUBLIC_KEY and the assistant ID to VAPI_ASSISTANT_ID, or set both in extension Settings.',
    };
  }

  if (isListening) {
    return { ok: true };
  }

  return tryStartVapi(creds.publicKey, creds.assistantId, true);
}

async function toggleVoice(): Promise<void> {
  if (isListening) {
    stopVoiceCall();
    isListening = false;
    updateVoiceButton();
    return;
  }

  const started = await ensureVapi();
  if (!started.ok) {
    render({ status: 'error', error: started.ok === false ? started.error : 'Voice failed', prData: currentPR ?? undefined, isVoiceError: true });
  }
}

// ─── Render ───────────────────────────────────────────────────────────────────

function render(state: { status: string; message?: string; error?: string; result?: ReviewResult; prData?: PRData; isVoiceError?: boolean }): void {
  const content = el('content');

  switch (state.status) {
    case 'idle':
      content.innerHTML = `
        <div class="state-view">
          <div class="state-icon">🔍</div>
          <h2>Navigate to a GitHub PR</h2>
          <p>Open any pull request on GitHub and click "Review" to analyze it.</p>
        </div>`;
      break;

    case 'not-pr-page':
      content.innerHTML = `
        <div class="state-view">
          <div class="state-icon">📄</div>
          <h2>Not a PR page</h2>
          <p>Navigate to a GitHub pull request to start a review.</p>
        </div>`;
      break;

    case 'unauthenticated':
      content.innerHTML = `
        <div class="state-view">
          <div class="state-icon">🔑</div>
          <h2>Sign In Required</h2>
          <p>Add your GitHub token in Settings to get started.</p>
          <br/>
          <button class="btn btn-primary btn-full" id="open-settings-inline">Open Settings</button>
        </div>`;
      el('open-settings-inline')?.addEventListener('click', openSettings);
      break;

    case 'loading':
      content.innerHTML = `
        <div class="loading-view">
          <div class="spinner"></div>
          <span>${esc(state.message ?? 'Analyzing PR...')}</span>
        </div>`;
      break;

    case 'error':
      content.innerHTML = `
        <div class="state-view">
          <div class="state-icon">❌</div>
          <h2>${state.isVoiceError ? 'Voice Connection Failed' : 'Review failed'}</h2>
          <p>${esc(state.error ?? 'Unknown error')}</p>
        </div>
        <div class="action-bar">
          ${state.isVoiceError ? '' : '<button class="btn btn-primary" id="retry-btn">Retry</button>'}
        </div>`;
      if (!state.isVoiceError) {
        el('retry-btn')?.addEventListener('click', () => currentPR && triggerReview(currentPR));
      }
      break;

    case 'success':
      renderSuccess(content, state.result!);
      break;
  }
}

function renderSuccess(container: HTMLElement, result: ReviewResult): void {
  const scoreClass =
    result.score >= 80 ? 'score-high' : result.score >= 60 ? 'score-mid' : 'score-low';

  const prInfo = currentPR
    ? `<div class="pr-bar"><strong>${esc(currentPR.owner)}/${esc(currentPR.repo)}</strong> #${currentPR.pr_number}</div>`
    : '';

  const issuesHTML = buildIssuesHTML(result);
  const extrasHTML = buildExtrasHTML(result);

  container.innerHTML = `
    ${prInfo}
    <div class="score-section">
      <div class="score-circle ${scoreClass}">
        <span class="score-number">${result.score}</span>
        <span class="score-label">/ 100</span>
      </div>
      <p class="score-summary">${esc(result.summary)}</p>
    </div>
    ${issuesHTML}
    ${extrasHTML}
    <div class="action-bar">
      <button class="btn btn-primary" id="re-review-btn">Re-review</button>
      <button class="btn" id="copy-report-btn">Copy Report</button>
    </div>`;

  el('re-review-btn')?.addEventListener('click', () => currentPR && triggerReview(currentPR));
  el('copy-report-btn')?.addEventListener('click', () => {
    const text = formatReportText(result);
    navigator.clipboard.writeText(text).catch(() => null);
    const btn = el('copy-report-btn');
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy Report'; }, 2000);
  });
}

function buildIssuesHTML(result: ReviewResult): string {
  if (!result.issues.length) {
    return '<div class="section-header">Issues <span style="color:var(--success)">✓ None found</span></div>';
  }

  const items = result.issues
    .map(
      (issue) => `
      <div class="issue-item ${esc(issue.severity)}">
        <div class="issue-meta">
          <span class="badge ${esc(issue.severity)}">${esc(issue.severity)}</span>
          <span class="issue-file">${esc(issue.file)}${issue.line ? `:${issue.line}` : ''}</span>
        </div>
        <div class="issue-text">${esc(issue.message)}</div>
        ${issue.suggestion ? `<div class="issue-suggestion">${esc(issue.suggestion)}</div>` : ''}
      </div>`,
    )
    .join('');

  const errorCount   = result.issues.filter((i) => i.severity === 'error').length;
  const warningCount = result.issues.filter((i) => i.severity === 'warning').length;

  const counts = [
    errorCount   ? `<span style="color:var(--danger)">${errorCount} error${errorCount > 1 ? 's' : ''}</span>` : '',
    warningCount ? `<span style="color:var(--warning)">${warningCount} warning${warningCount > 1 ? 's' : ''}</span>` : '',
  ]
    .filter(Boolean)
    .join(', ');

  return `
    <div class="issues-section">
      <div class="section-header">Issues <span style="font-weight:normal;text-transform:none">${counts}</span></div>
      ${items}
    </div>`;
}

function buildExtrasHTML(result: ReviewResult): string {
  let html = '';

  if (result.suggestions.length) {
    html += `
      <div class="extras-section">
        <h3>Suggestions</h3>
        <ul class="extras-list">
          ${result.suggestions.map((s) => `<li>${esc(s)}</li>`).join('')}
        </ul>
      </div>`;
  }

  if (result.test_cases.length) {
    html += `
      <div class="extras-section">
        <h3>Recommended Tests</h3>
        <ul class="extras-list">
          ${result.test_cases.map((t) => `<li>${esc(t)}</li>`).join('')}
        </ul>
      </div>`;
  }

  return html;
}

function formatReportText(result: ReviewResult): string {
  const lines: string[] = [
    `AI PR Review — Score: ${result.score}/100`,
    '='.repeat(40),
    '',
    result.summary,
    '',
  ];

  if (result.issues.length) {
    lines.push('## Issues');
    for (const issue of result.issues) {
      const loc = issue.line ? `:${issue.line}` : '';
      lines.push(`[${issue.severity.toUpperCase()}] ${issue.file}${loc} — ${issue.message}`);
      if (issue.suggestion) lines.push(`  → ${issue.suggestion}`);
    }
    lines.push('');
  }

  if (result.suggestions.length) {
    lines.push('## Suggestions');
    result.suggestions.forEach((s) => lines.push(`• ${s}`));
    lines.push('');
  }

  if (result.test_cases.length) {
    lines.push('## Recommended Tests');
    result.test_cases.forEach((t) => lines.push(`• ${t}`));
  }

  return lines.join('\n');
}

// ─── Settings panel ───────────────────────────────────────────────────────────

function openSettings(): void {
  el('settings-panel').classList.remove('hidden');
  loadSettingsIntoForm();
}

function closeSettings(): void {
  el('settings-panel').classList.add('hidden');
}

async function loadSettingsIntoForm(): Promise<void> {
  const settings = (await browser.runtime.sendMessage({ type: MSG.GET_SETTINGS })) as Settings;
  const auth = (await browser.runtime.sendMessage({ type: MSG.GET_AUTH_STATUS })) as AuthState;
  const vapiResponse = (await browser.runtime.sendMessage({ type: MSG.GET_VAPI_CONFIG })) as {
    success: boolean;
    config?: { assistant_id: string; public_key: string; configured: boolean };
  };

  const tokenInput = el<HTMLInputElement>('github-token');
  const urlInput   = el<HTMLInputElement>('backend-url');
  const vapiPublicKeyInput = el<HTMLInputElement>('vapi-public-key');
  const vapiAssistantIdInput = el<HTMLInputElement>('vapi-assistant-id');
  const autoCheck  = el<HTMLInputElement>('auto-review');
  const signOutBtn = el('sign-out-btn');

  if (settings.github_token) tokenInput.value = settings.github_token;
  if (settings.backend_url)  urlInput.value   = settings.backend_url;
  if (settings.vapi_public_key) vapiPublicKeyInput.value = settings.vapi_public_key;
  if (settings.vapi_assistant_id) vapiAssistantIdInput.value = settings.vapi_assistant_id;

  if (vapiResponse.success && vapiResponse.config) {
    if (!vapiPublicKeyInput.value && vapiResponse.config.public_key) {
      vapiPublicKeyInput.value = vapiResponse.config.public_key;
    }
    if (!vapiAssistantIdInput.value && vapiResponse.config.assistant_id) {
      vapiAssistantIdInput.value = vapiResponse.config.assistant_id;
    }
  }

  autoCheck.checked = settings.auto_review ?? false;

  if (auth.isAuthenticated) {
    signOutBtn.classList.remove('hidden');
    signOutBtn.textContent = `Sign Out (${auth.github_login})`;
  } else {
    signOutBtn.classList.add('hidden');
  }
}

async function saveSettings(): Promise<void> {
  const statusEl  = el('settings-status');
  const tokenInput = el<HTMLInputElement>('github-token');
  const urlInput   = el<HTMLInputElement>('backend-url');
  const vapiPublicKeyInput = el<HTMLInputElement>('vapi-public-key');
  const vapiAssistantIdInput = el<HTMLInputElement>('vapi-assistant-id');
  const autoCheck  = el<HTMLInputElement>('auto-review');

  const githubToken = tokenInput.value.trim();
  const backendUrl  = urlInput.value.trim();
  const vapiPublicKey = vapiPublicKeyInput.value.trim();
  const vapiAssistantId = vapiAssistantIdInput.value.trim();
  const autoReview  = autoCheck.checked;

  statusEl.className = 'status-msg';
  statusEl.textContent = 'Saving...';

  try {
    await browser.runtime.sendMessage({
      type: MSG.SET_SETTINGS,
      payload: {
        github_token: githubToken,
        backend_url: backendUrl || undefined,
        vapi_public_key: vapiPublicKey || undefined,
        vapi_assistant_id: vapiAssistantId || undefined,
        auto_review: autoReview,
      },
    });

    if (githubToken) {
      const result = (await browser.runtime.sendMessage({
        type: MSG.SIGN_IN,
        payload: { githubToken },
      })) as { success: boolean; error?: string; auth?: AuthState };

      if (!result.success) {
        statusEl.className = 'status-msg error';
        statusEl.textContent = result.error ?? 'Sign-in failed';
        return;
      }

      statusEl.className = 'status-msg success';
      statusEl.textContent = `Signed in as ${result.auth?.github_login}`;
      el('sign-out-btn').classList.remove('hidden');
      (el('sign-out-btn') as HTMLButtonElement).textContent = `Sign Out (${result.auth?.github_login})`;
    } else {
      statusEl.className = 'status-msg success';
      statusEl.textContent = 'Settings saved';
    }
  } catch (err) {
    statusEl.className = 'status-msg error';
    statusEl.textContent = (err as Error).message;
  }
}

// ─── Review trigger ───────────────────────────────────────────────────────────

async function triggerReview(pr: PRData): Promise<void> {
  render({ status: 'loading', message: 'Running AI code review...', prData: pr });

  try {
    const response = (await browser.runtime.sendMessage({
      type: MSG.ANALYZE_PR,
      payload: pr,
    })) as { success: boolean; result?: ReviewResult; error?: string };

    if (response.success && response.result) {
      render({ status: 'success', result: response.result, prData: pr });
    } else {
      render({ status: 'error', error: response.error ?? 'Review failed', prData: pr });
    }
  } catch (err) {
    render({ status: 'error', error: errorText(err, 'Review failed.'), prData: pr });
  }
}

function wireVoiceButton(): void {
  ['voice-btn', 'voice-btn-global'].forEach(id => {
    const btn = el<HTMLButtonElement>(id);
    if (!btn) return;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      void toggleVoice();
    });
  });
  updateVoiceButton();
}

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init(): Promise<void> {
  // Wire up settings panel
  el('settings-btn').addEventListener('click', openSettings);
  el('settings-close').addEventListener('click', closeSettings);
  el('save-settings').addEventListener('click', saveSettings);
  el('sign-out-btn').addEventListener('click', async () => {
    await browser.runtime.sendMessage({ type: MSG.SIGN_OUT });
    el('sign-out-btn').classList.add('hidden');
    el('settings-status').className = 'status-msg success';
    el('settings-status').textContent = 'Signed out';
  });

  // Check auth status
  const auth = (await browser.runtime.sendMessage({ type: MSG.GET_AUTH_STATUS })) as AuthState;

  if (!auth.isAuthenticated) {
    render({ status: 'unauthenticated' });
    return;
  }

  // Check if we're on a GitHub PR page
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ?? '';

  const prMatch = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!prMatch) {
    render({ status: 'not-pr-page' });
    return;
  }

  currentPR = {
    owner: prMatch[1],
    repo: prMatch[2],
    pr_number: parseInt(prMatch[3], 10),
    pr_title: tab?.title?.replace(/^.*?· /, '').replace(/ · .*$/, '').trim(),
  };

  // Show PR detected state with review button
  const content = el('content');
  content.innerHTML = `
    <div class="pr-bar">
      <strong>${esc(currentPR.owner)}/${esc(currentPR.repo)}</strong>
      &nbsp;#${currentPR.pr_number}
    </div>
    <div class="state-view">
      <div class="state-icon">🔬</div>
      <h2>PR detected</h2>
      <p>${esc(currentPR.pr_title ?? `PR #${currentPR.pr_number}`)}</p>
      <br/>
      <button class="btn btn-primary btn-full" id="start-review-btn">Review this PR</button>
      <div class="voice-row">
        <button class="voice-btn" id="voice-btn" title="Start voice">🎤</button>
      </div>
    </div>`;

  el('start-review-btn')?.addEventListener('click', () => currentPR && triggerReview(currentPR));
  wireVoiceButton();
}

document.addEventListener('DOMContentLoaded', init);
