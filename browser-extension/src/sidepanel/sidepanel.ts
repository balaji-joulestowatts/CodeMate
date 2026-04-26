import browser from 'webextension-polyfill';
import { MSG } from '../shared/constants';
import type { ReviewResult } from '../shared/types';

function el(id: string): HTMLElement {
  return document.getElementById(id) as HTMLElement;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function render(): Promise<void> {
  const content = el('content');

  const response = (await browser.runtime.sendMessage({ type: MSG.GET_CURRENT_REVIEW })) as {
    success: boolean;
    result?: ReviewResult;
  } | null;

  if (!response?.success || !response.result) {
    content.innerHTML = `
      <div class="loading-view">
        <span>No review available yet. Open a GitHub PR and click "Review this PR".</span>
      </div>`;
    return;
  }

  const result = response.result;
  const scoreClass = result.score >= 80 ? 'score-high' : result.score >= 60 ? 'score-mid' : 'score-low';

  const issuesHTML = result.issues
    .map(
      (i) => `
      <div class="issue ${esc(i.severity)}">
        <div style="display:flex;gap:6px;align-items:center;margin-bottom:3px">
          <span class="badge ${esc(i.severity)}">${esc(i.severity)}</span>
          <span class="file-label">${esc(i.file)}${i.line ? `:${i.line}` : ''}</span>
        </div>
        <div class="issue-text">${esc(i.message)}</div>
        ${i.suggestion ? `<div class="issue-fix">${esc(i.suggestion)}</div>` : ''}
      </div>`,
    )
    .join('');

  const suggestHTML = result.suggestions.length
    ? `<div class="section">
        <div class="section-title">Suggestions</div>
        <ul class="extras-list">${result.suggestions.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
       </div>`
    : '';

  const testsHTML = result.test_cases.length
    ? `<div class="section">
        <div class="section-title">Recommended Tests</div>
        <ul class="extras-list">${result.test_cases.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
       </div>`
    : '';

  content.innerHTML = `
    <div class="score-row">
      <div class="score-circle ${scoreClass}">
        <span class="score-number">${result.score}</span>
        <span class="score-label">/ 100</span>
      </div>
      <p class="summary">${esc(result.summary)}</p>
    </div>

    ${result.issues.length ? `
    <div class="section">
      <div class="section-title">Issues (${result.issues.length})</div>
      ${issuesHTML}
    </div>` : '<p style="color:var(--success);padding:8px 0">✓ No issues found</p>'}

    ${suggestHTML}
    ${testsHTML}
  `;
}

document.addEventListener('DOMContentLoaded', render);
