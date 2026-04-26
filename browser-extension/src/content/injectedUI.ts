import type { ReviewResult, ReviewIssue } from '../shared/types';

const HOST_ID = 'ai-pr-reviewer-root';

export function injectOrUpdatePanel(result: ReviewResult): void {
  let host = document.getElementById(HOST_ID);

  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${getStyles()}</style><div class="root"></div>`;

    // Insert after the PR description area, before the diff
    const target =
      document.querySelector('#files') ||
      document.querySelector('.pull-request-tab-content') ||
      document.querySelector('.repository-content');

    if (target) {
      target.insertAdjacentElement('beforebegin', host);
    } else {
      document.body.appendChild(host);
    }
  }

  const root = host.shadowRoot?.querySelector('.root');
  if (root) {
    root.innerHTML = buildPanelHTML(result);
    bindCopyButtons(host.shadowRoot!);
  }
}

export function removePanel(): void {
  document.getElementById(HOST_ID)?.remove();
}

export function showLoadingPanel(): void {
  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${getStyles()}</style><div class="root"></div>`;
    const target = document.querySelector('#files') || document.body;
    target.insertAdjacentElement('beforebegin', host);
  }

  const root = host.shadowRoot?.querySelector('.root');
  if (root) {
    root.innerHTML = `
      <div class="panel">
        <div class="header">
          <span class="logo">AI PR Reviewer</span>
          <span class="loading-badge">Analyzing...</span>
        </div>
        <div class="loading-body">
          <div class="spinner"></div>
          <p>Running AI code review...</p>
        </div>
      </div>
    `;
  }
}

function buildPanelHTML(result: ReviewResult): string {
  const scoreClass =
    result.score >= 80 ? 'score-high' : result.score >= 60 ? 'score-mid' : 'score-low';

  const issuesByFile = groupByFile(result.issues);

  return `
    <div class="panel">
      <div class="header">
        <span class="logo">AI PR Reviewer</span>
        <div class="score-badge ${scoreClass}">${result.score}/100</div>
      </div>

      <div class="summary">${escapeHTML(result.summary)}</div>

      ${result.issues.length > 0 ? `
        <div class="section">
          <h3>Issues (${result.issues.length})</h3>
          ${Object.entries(issuesByFile).map(([file, issues]) => `
            <div class="file-group">
              <div class="file-name">${escapeHTML(file)}</div>
              ${issues.map((issue) => buildIssueHTML(issue)).join('')}
            </div>
          `).join('')}
        </div>
      ` : '<div class="no-issues">No issues found</div>'}

      ${result.suggestions.length > 0 ? `
        <div class="section">
          <h3>Suggestions</h3>
          <ul class="suggestion-list">
            ${result.suggestions.map((s) => `<li>${escapeHTML(s)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      ${result.test_cases.length > 0 ? `
        <div class="section">
          <h3>Recommended Tests</h3>
          <ul class="test-list">
            ${result.test_cases.map((t) => `<li>${escapeHTML(t)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div class="footer">
        <button class="copy-btn" data-copy="${escapeAttr(JSON.stringify(result))}">Copy JSON</button>
        <button class="dismiss-btn">Dismiss</button>
      </div>
    </div>
  `;
}

function buildIssueHTML(issue: ReviewIssue): string {
  const lineInfo = issue.line ? ` · line ${issue.line}` : '';
  return `
    <div class="issue issue-${issue.severity}">
      <div class="issue-header">
        <span class="badge badge-${issue.severity}">${issue.severity.toUpperCase()}</span>
        <span class="issue-location">${lineInfo}</span>
      </div>
      <div class="issue-message">${escapeHTML(issue.message)}</div>
      ${issue.suggestion ? `<div class="issue-suggestion">${escapeHTML(issue.suggestion)}</div>` : ''}
    </div>
  `;
}

function groupByFile(issues: ReviewIssue[]): Record<string, ReviewIssue[]> {
  return issues.reduce<Record<string, ReviewIssue[]>>((acc, issue) => {
    if (!acc[issue.file]) acc[issue.file] = [];
    acc[issue.file].push(issue);
    return acc;
  }, {});
}

function bindCopyButtons(shadow: ShadowRoot): void {
  shadow.querySelector('.copy-btn')?.addEventListener('click', (e) => {
    const btn = e.target as HTMLButtonElement;
    const data = btn.dataset['copy'] ?? '';
    navigator.clipboard.writeText(data).catch(() => null);
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy JSON'; }, 2000);
  });

  shadow.querySelector('.dismiss-btn')?.addEventListener('click', () => {
    document.getElementById(HOST_ID)?.remove();
  });
}

function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeAttr(str: string): string {
  return str.replace(/"/g, '&quot;');
}

function getStyles(): string {
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    .panel {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      color: #24292f;
      background: #ffffff;
      border: 1px solid #d0d7de;
      border-radius: 6px;
      margin: 16px 0;
      overflow: hidden;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      background: #f6f8fa;
      border-bottom: 1px solid #d0d7de;
    }
    .logo { font-weight: 600; font-size: 15px; color: #0969da; }
    .score-badge {
      font-weight: 700;
      font-size: 14px;
      padding: 2px 10px;
      border-radius: 12px;
    }
    .score-high { background: #dafbe1; color: #116329; }
    .score-mid  { background: #fff8c5; color: #7d4e00; }
    .score-low  { background: #ffebe9; color: #82071e; }
    .loading-badge { color: #57606a; font-size: 13px; }
    .summary {
      padding: 12px 16px;
      background: #f6f8fa;
      border-bottom: 1px solid #d0d7de;
      color: #57606a;
    }
    .section { padding: 12px 16px; border-bottom: 1px solid #eaecef; }
    .section h3 { font-size: 13px; font-weight: 600; color: #57606a; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 0.5px; }
    .no-issues { padding: 12px 16px; color: #116329; font-weight: 500; }
    .file-group { margin-bottom: 8px; }
    .file-name { font-size: 12px; font-weight: 600; color: #0969da; font-family: 'SFMono-Regular', Consolas, monospace; padding: 4px 0; }
    .issue { padding: 8px 10px; border-radius: 4px; margin: 4px 0; border-left: 3px solid; }
    .issue-error   { background: #ffebe9; border-color: #cf222e; }
    .issue-warning { background: #fff8c5; border-color: #bf8700; }
    .issue-info    { background: #ddf4ff; border-color: #0969da; }
    .issue-header  { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
    .badge { font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 10px; text-transform: uppercase; }
    .badge-error   { background: #cf222e; color: white; }
    .badge-warning { background: #bf8700; color: white; }
    .badge-info    { background: #0969da; color: white; }
    .issue-location { font-size: 11px; color: #57606a; font-family: monospace; }
    .issue-message { font-size: 13px; color: #24292f; }
    .issue-suggestion { font-size: 12px; color: #57606a; margin-top: 4px; padding: 4px 8px; background: rgba(0,0,0,0.04); border-radius: 3px; font-family: monospace; }
    .suggestion-list, .test-list { padding-left: 18px; }
    .suggestion-list li, .test-list li { font-size: 13px; color: #24292f; margin: 4px 0; }
    .footer { display: flex; gap: 8px; padding: 10px 16px; }
    .copy-btn, .dismiss-btn {
      font-size: 12px;
      padding: 4px 12px;
      border-radius: 4px;
      cursor: pointer;
      border: 1px solid #d0d7de;
      background: #f6f8fa;
      color: #24292f;
    }
    .copy-btn:hover, .dismiss-btn:hover { background: #eaecef; }
    .loading-body { display: flex; align-items: center; gap: 12px; padding: 20px 16px; color: #57606a; }
    .spinner {
      width: 20px; height: 20px;
      border: 2px solid #eaecef;
      border-top-color: #0969da;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      flex-shrink: 0;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-color-scheme: dark) {
      .panel { background: #161b22; color: #c9d1d9; border-color: #30363d; }
      .header { background: #21262d; border-color: #30363d; }
      .summary { background: #21262d; border-color: #30363d; color: #8b949e; }
      .section { border-color: #21262d; }
      .file-name { color: #58a6ff; }
      .issue-error   { background: rgba(218,54,51,0.15); }
      .issue-warning { background: rgba(187,128,9,0.15); }
      .issue-info    { background: rgba(56,139,253,0.15); }
      .issue-message { color: #c9d1d9; }
      .issue-suggestion { background: rgba(255,255,255,0.06); color: #8b949e; }
      .suggestion-list li, .test-list li { color: #c9d1d9; }
      .copy-btn, .dismiss-btn { background: #21262d; border-color: #30363d; color: #c9d1d9; }
      .copy-btn:hover, .dismiss-btn:hover { background: #30363d; }
    }
  `;
}
