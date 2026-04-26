# 🧩 Production-Grade Browser Extension — Complete Build Plan
> Converting AI PR Review VS Code Extension → Cross-Browser Extension (Chrome, Firefox, Edge, Brave, Safari)

---

## 📌 Table of Contents

1. [Overview & Goals](#overview)
2. [Architecture Deep Dive](#architecture)
3. [Folder Structure](#folder-structure)
4. [Tech Stack & Tools](#tech-stack)
5. [Phase-by-Phase Build Plan](#phases)
6. [Manifest V3 Config](#manifest)
7. [Messaging System](#messaging)
8. [Security Design](#security)
9. [Cross-Browser Compatibility](#cross-browser)
10. [API Integration Layer](#api)
11. [UI/UX Layer](#ui)
12. [Testing Strategy](#testing)
13. [CI/CD Pipeline](#cicd)
14. [Store Deployment](#deployment)
15. [Common Pitfalls & Fixes](#pitfalls)

---

## 1. Overview & Goals {#overview}

### What We're Building
An **AI-powered GitHub PR Code Reviewer** browser extension that:
- Detects GitHub PR pages automatically
- Extracts diffs and code context
- Sends to AI backend for analysis
- Shows inline review comments, suggestions, and test case hints

### Core Principles
- **Thin extension** — move all logic to backend
- **Manifest V3** — required by Chrome, compatible with Firefox
- **Cross-browser first** — one codebase, all browsers
- **Zero API keys in frontend** — all secrets live in backend
- **Production from day 1** — no "we'll fix it later" design decisions

---

## 2. Architecture Deep Dive {#architecture}

### High-Level System Flow

```
Browser (Any)
│
├── Content Script (injected into github.com)
│       │
│       ├── Detect PR page via URL pattern
│       ├── Extract: diff, PR title, file paths, comments
│       └── Post message → Background Service Worker
│
├── Background Service Worker (persistent logic hub)
│       │
│       ├── Receive message from content script
│       ├── Auth: attach tokens to requests
│       ├── Call: Backend API (HTTPS)
│       ├── Receive AI analysis response
│       └── Send back to popup / content script
│
├── Popup UI (user-triggered overlay)
│       │
│       ├── Show analysis results
│       ├── Copy suggestions
│       └── Trigger re-analysis
│
└── Optional: Side Panel (Chrome 114+ / Firefox)
        └── Persistent review panel
```

### Component Responsibilities

| Component | Responsibility | Can Access |
|---|---|---|
| `content.js` | DOM interaction, data extraction | `document`, `window`, limited APIs |
| `background.js` | API calls, auth, routing | All Chrome/Firefox APIs, `fetch` |
| `popup.js` | UI rendering, user actions | `chrome.runtime`, `chrome.storage` |
| `sidepanel.js` | Extended review display | Same as popup |
| `api/` (backend) | AI processing, secret keys | Unrestricted server environment |

---

## 3. Folder Structure {#folder-structure}

```
browser-extension/
│
├── src/
│   ├── background/
│   │   ├── index.ts              # Service worker entry point
│   │   ├── messageRouter.ts      # Routes messages between components
│   │   ├── apiClient.ts          # All fetch calls to backend
│   │   └── authManager.ts        # Token storage & refresh
│   │
│   ├── content/
│   │   ├── index.ts              # Content script entry
│   │   ├── githubDetector.ts     # Detects PR pages
│   │   ├── diffExtractor.ts      # Extracts PR diff from DOM
│   │   └── injectedUI.ts         # Injects inline review UI (shadow DOM)
│   │
│   ├── popup/
│   │   ├── index.html
│   │   ├── popup.ts
│   │   └── popup.css
│   │
│   ├── sidepanel/
│   │   ├── index.html
│   │   ├── sidepanel.ts
│   │   └── sidepanel.css
│   │
│   ├── shared/
│   │   ├── types.ts              # Shared TypeScript types
│   │   ├── constants.ts          # URLs, message keys, config
│   │   ├── storage.ts            # chrome.storage abstraction
│   │   └── logger.ts             # Structured logging
│   │
│   └── assets/
│       ├── icons/                # 16, 32, 48, 128 px
│       └── styles/
│           └── base.css
│
├── public/
│   ├── manifest.json             # MV3 manifest (Chrome base)
│   └── manifest.firefox.json     # Firefox overrides
│
├── tests/
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── scripts/
│   ├── build.js                  # Cross-browser build script
│   └── package-extension.js      # Zips for store submission
│
├── .env.example
├── tsconfig.json
├── webpack.config.js             # or vite.config.ts
├── package.json
└── README.md
```

---

## 4. Tech Stack & Tools {#tech-stack}

### Extension Layer

| Purpose | Tool | Why |
|---|---|---|
| Language | TypeScript | Type safety, better DX, catches bugs early |
| Bundler | Webpack 5 or Vite + CRXJS | Fast builds, MV3 compatible |
| UI Framework | Vanilla TS or React (popup only) | Vanilla = smallest bundle; React if complex UI |
| Linter | ESLint + Prettier | Enforced code quality |
| Cross-browser shim | `webextension-polyfill` | Unifies Chrome & Firefox APIs under `browser.*` |

### Backend Layer

| Purpose | Tool | Why |
|---|---|---|
| Runtime | Node.js (Express) or Python (FastAPI) | Fast, async, AI SDK support |
| AI Provider | OpenAI / Anthropic / Groq | Choose based on latency + cost |
| Auth | JWT + refresh tokens | Stateless, scalable |
| Hosting | Railway / Render / AWS Lambda | Simple deploy |
| Rate limiting | `express-rate-limit` / Upstash Redis | Prevent abuse |

### Dev & Testing

| Purpose | Tool |
|---|---|
| Unit Tests | Vitest or Jest |
| E2E Tests | Playwright (with extension support) |
| Extension Reload | `web-ext` (Mozilla tool, works for Chrome too) |
| Debugging | Chrome DevTools → Extensions panel |
| CI | GitHub Actions |
| Store packaging | `web-ext build` or custom zip script |

---

## 5. Phase-by-Phase Build Plan {#phases}

---

### ✅ Phase 1 — Project Bootstrap (Day 1–2)

**Goal:** Runnable skeleton in browser

#### Steps:
1. Initialize project: `npm init`, install TypeScript, webpack/vite
2. Install `webextension-polyfill`: `npm i webextension-polyfill`
3. Create base `manifest.json` (MV3)
4. Create empty `background/index.ts`, `content/index.ts`, `popup/index.html`
5. Configure webpack with multiple entry points:
   ```js
   entry: {
     background: './src/background/index.ts',
     content: './src/content/index.ts',
     popup: './src/popup/popup.ts'
   }
   ```
6. Load unpacked extension in Chrome → confirm no errors
7. Add `web-ext` for auto-reload during development:
   ```bash
   npx web-ext run --source-dir dist/ --target chromium
   ```

**Blocker check:** Webpack must output flat files (no subdirs) — Chrome MV3 requires all scripts to be declared in manifest by explicit path.

---

### ✅ Phase 2 — GitHub PR Detection (Day 2–3)

**Goal:** Content script knows when it's on a PR page

#### `content/githubDetector.ts`
```ts
export function isGitHubPRPage(): boolean {
  return /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(location.href);
}

export function onPRPageLoad(callback: () => void): void {
  if (isGitHubPRPage()) callback();

  // Handle GitHub's SPA navigation (pjax / turbo)
  document.addEventListener('turbo:load', () => {
    if (isGitHubPRPage()) callback();
  });

  // Fallback: MutationObserver for URL changes
  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      if (isGitHubPRPage()) callback();
    }
  }).observe(document.body, { subtree: true, childList: true });
}
```

**Key insight:** GitHub is a SPA — `DOMContentLoaded` alone won't work. You MUST listen to `turbo:load` and/or use a `MutationObserver` on URL changes.

---

### ✅ Phase 3 — Diff Extraction (Day 3–4)

**Goal:** Extract PR diff from DOM or GitHub API

#### Strategy A — GitHub REST API (Recommended)
```ts
// content/diffExtractor.ts
export async function extractPRData() {
  const [, owner, repo, , prNumber] = location.pathname.split('/');
  
  // Send to background (only background can make cross-origin fetches in MV3)
  return browser.runtime.sendMessage({
    type: 'FETCH_PR_DATA',
    payload: { owner, repo, prNumber }
  });
}
```

#### Background handles the actual fetch:
```ts
// background/apiClient.ts
async function fetchGitHubPR({ owner, repo, prNumber }) {
  const token = await getStoredGitHubToken();
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/pulls/${prNumber}/files`,
    { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github.v3.diff' } }
  );
  return res.json();
}
```

**Why background does fetches:** Content scripts can't reliably make cross-origin requests in MV3. Background service workers can.

---

### ✅ Phase 4 — Background Service Worker (Day 4–5)

**Goal:** Fully functional message router + API proxy

#### `background/messageRouter.ts`
```ts
import browser from 'webextension-polyfill';
import { fetchGitHubPR } from './apiClient';
import { callAIBackend } from './aiProxy';

browser.runtime.onMessage.addListener(async (message, sender) => {
  switch (message.type) {
    case 'FETCH_PR_DATA':
      return await fetchGitHubPR(message.payload);

    case 'ANALYZE_PR':
      return await callAIBackend(message.payload);

    case 'GET_SETTINGS':
      return await browser.storage.local.get(['apiKey', 'theme']);

    default:
      console.warn('Unknown message type:', message.type);
  }
});
```

**Critical MV3 rule:** Service workers are killed after ~30s of inactivity. Use `chrome.alarms` to keep alive if needed, but better design: make all tasks short and stateless.

---

### ✅ Phase 5 — Backend Proxy & AI Integration (Day 5–7)

**Goal:** Extension never touches AI API keys directly

#### Backend (Node.js / Express)
```
POST /api/review
Body: { diff: string, prTitle: string, context: string }
Headers: Authorization: Bearer <user_jwt>

Response: {
  summary: string,
  issues: Issue[],
  suggestions: Suggestion[],
  testCases: TestCase[]
}
```

#### Extension calls backend (not AI directly):
```ts
// background/aiProxy.ts
export async function callAIBackend(prData: PRData) {
  const jwt = await getStoredJWT();
  const response = await fetch(`${BACKEND_URL}/api/review`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${jwt}`
    },
    body: JSON.stringify(prData)
  });

  if (!response.ok) {
    throw new Error(`Backend error: ${response.status}`);
  }

  return response.json();
}
```

**Never do this:**
```ts
// ❌ NEVER — API key exposed in extension bundle
const res = await fetch('https://api.openai.com/...', {
  headers: { Authorization: `Bearer sk-...` }
});
```

---

### ✅ Phase 6 — Popup UI (Day 7–9)

**Goal:** Clean, fast popup with review results

#### Popup states to handle:
- `idle` — no PR detected
- `loading` — analysis in progress
- `success` — show results
- `error` — show error + retry
- `not-pr-page` — inform user

#### Popup structure:
```html
<!-- popup/index.html -->
<div id="app">
  <header>
    <img src="../assets/icons/48.png" alt="Logo">
    <span>AI PR Reviewer</span>
  </header>
  <main id="content">
    <!-- Injected by popup.ts -->
  </main>
  <footer>
    <a id="settings-link">Settings</a>
  </footer>
</div>
```

**Popup best practices:**
- Max width: 380px (Chrome popup limit)
- No blocking UI — show spinner immediately
- Show partial results as they stream (if using streaming API)
- Keep popup.ts under 200 lines — extract to modules

---

### ✅ Phase 7 — Injected Inline UI (Day 9–11)

**Goal:** Show review comments directly on the GitHub diff

#### Use Shadow DOM to avoid CSS conflicts:
```ts
// content/injectedUI.ts
export function injectReviewPanel(results: ReviewResult) {
  const host = document.createElement('div');
  host.id = 'ai-reviewer-host';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `/* scoped styles only */`;

  const panel = document.createElement('div');
  panel.className = 'review-panel';
  panel.innerHTML = buildPanelHTML(results);

  shadow.appendChild(style);
  shadow.appendChild(panel);

  // Inject next to GitHub's PR diff section
  const diffSection = document.querySelector('#files');
  if (diffSection) {
    diffSection.insertAdjacentElement('beforebegin', host);
  }
}
```

**Why Shadow DOM:** GitHub's CSS will bleed into your injected HTML. Shadow DOM creates a CSS wall.

---

### ✅ Phase 8 — Auth System (Day 11–12)

**Goal:** Secure user auth without storing secrets in extension

#### Flow:
1. User opens extension popup → clicks "Sign In"
2. Extension calls `chrome.identity.launchWebAuthFlow` (OAuth)
3. Backend exchanges code for JWT
4. JWT stored in `chrome.storage.local` (encrypted at rest by browser)
5. Background attaches JWT to all API calls

```ts
// background/authManager.ts
export async function signIn() {
  const authUrl = `${BACKEND_URL}/auth/github?` + new URLSearchParams({
    client_id: GITHUB_OAUTH_CLIENT_ID,
    redirect_uri: browser.identity.getRedirectURL()
  });

  const redirectUrl = await browser.identity.launchWebAuthFlow({
    url: authUrl,
    interactive: true
  });

  const code = new URL(redirectUrl).searchParams.get('code');
  const { jwt } = await exchangeCodeForJWT(code);
  await browser.storage.local.set({ jwt });
}
```

---

## 6. Manifest V3 Configuration {#manifest}

```json
{
  "manifest_version": 3,
  "name": "AI PR Reviewer",
  "version": "1.0.0",
  "description": "AI-powered code review for GitHub PRs",

  "icons": {
    "16": "assets/icons/16.png",
    "32": "assets/icons/32.png",
    "48": "assets/icons/48.png",
    "128": "assets/icons/128.png"
  },

  "action": {
    "default_popup": "popup/index.html",
    "default_icon": "assets/icons/48.png"
  },

  "background": {
    "service_worker": "background/index.js",
    "type": "module"
  },

  "content_scripts": [
    {
      "matches": ["https://github.com/*/pull/*"],
      "js": ["content/index.js"],
      "run_at": "document_idle"
    }
  ],

  "side_panel": {
    "default_path": "sidepanel/index.html"
  },

  "permissions": [
    "storage",
    "identity",
    "sidePanel",
    "activeTab"
  ],

  "host_permissions": [
    "https://github.com/*",
    "https://api.github.com/*",
    "https://your-backend.com/*"
  ],

  "content_security_policy": {
    "extension_pages": "script-src 'self'; object-src 'none';"
  },

  "web_accessible_resources": [
    {
      "resources": ["assets/*"],
      "matches": ["https://github.com/*"]
    }
  ]
}
```

**Minimal permissions checklist:**
- ❌ No `<all_urls>` — target only `github.com`
- ❌ No `tabs` permission unless you need tab metadata
- ❌ No `cookies` — use `storage` instead
- ✅ `identity` — only if using OAuth

---

## 7. Messaging System {#messaging}

### Message Schema (TypeScript)

```ts
// shared/types.ts

type MessageType =
  | 'FETCH_PR_DATA'
  | 'ANALYZE_PR'
  | 'GET_SETTINGS'
  | 'SET_SETTINGS'
  | 'SIGN_IN'
  | 'SIGN_OUT'
  | 'ANALYSIS_RESULT'
  | 'ANALYSIS_ERROR';

interface Message<T = unknown> {
  type: MessageType;
  payload?: T;
  requestId?: string; // for tracking async responses
}

interface ReviewResult {
  summary: string;
  issues: Array<{
    file: string;
    line: number;
    severity: 'error' | 'warning' | 'info';
    message: string;
  }>;
  suggestions: string[];
  testCases: string[];
}
```

### Communication Patterns

```
Content → Background:
  browser.runtime.sendMessage({ type: 'ANALYZE_PR', payload: prData })

Background → Content (specific tab):
  browser.tabs.sendMessage(tabId, { type: 'ANALYSIS_RESULT', payload: result })

Popup → Background:
  browser.runtime.sendMessage({ type: 'GET_SETTINGS' })

Background → Popup:
  (popup polls, or use browser.runtime.connect for port-based messaging)
```

### Long-lived Connections (for streaming results)
```ts
// popup.ts
const port = browser.runtime.connect({ name: 'popup-channel' });
port.onMessage.addListener((msg) => {
  if (msg.type === 'STREAM_CHUNK') appendChunk(msg.payload);
  if (msg.type === 'STREAM_END') showComplete();
});

// background.ts
browser.runtime.onConnect.addListener((port) => {
  if (port.name === 'popup-channel') {
    // Stream chunks back through this port
  }
});
```

---

## 8. Security Design {#security}

### Threat Model

| Threat | Mitigation |
|---|---|
| API key exposure | All secrets on backend only |
| XSS via injected UI | Shadow DOM + strict CSP + sanitize all user data |
| Man-in-the-middle | HTTPS only, certificate pinning on backend |
| Token theft | Short-lived JWTs + refresh tokens in `chrome.storage.local` |
| Malicious page accessing extension | Content script → background boundary enforced |
| Overprivileged extension | Minimal permissions, reviewed on each release |

### Input Sanitization
```ts
// Never inject raw HTML from external sources
// ❌ Bad:
panel.innerHTML = apiResponse.html;

// ✅ Good: Use DOM APIs or a sanitizer
import DOMPurify from 'dompurify';
panel.innerHTML = DOMPurify.sanitize(apiResponse.html);
```

---

## 9. Cross-Browser Compatibility {#cross-browser}

### The Golden Rule
Use `webextension-polyfill` everywhere. Import as:
```ts
import browser from 'webextension-polyfill';
// Now use browser.* instead of chrome.* everywhere
```

### Manifest Differences

| Feature | Chrome (MV3) | Firefox (MV3) | Edge | Brave |
|---|---|---|---|---|
| Service Worker | `"service_worker"` | `"background.scripts"` | Same as Chrome | Same as Chrome |
| Side Panel | ✅ (`sidePanel`) | ✅ (`sidebar_action`) | ✅ | ✅ |
| `identity` API | ✅ | Limited | ✅ | ✅ |
| Streaming fetch | ✅ | ✅ | ✅ | ✅ |

### Firefox `manifest.firefox.json` overrides:
```json
{
  "background": {
    "scripts": ["background/index.js"],
    "persistent": false
  },
  "browser_specific_settings": {
    "gecko": {
      "id": "ai-pr-reviewer@yourcompany.com",
      "strict_min_version": "109.0"
    }
  },
  "sidebar_action": {
    "default_panel": "sidepanel/index.html"
  }
}
```

### Build script that merges manifests:
```js
// scripts/build.js
const base = require('./public/manifest.json');
const firefoxOverride = require('./public/manifest.firefox.json');

if (process.env.TARGET === 'firefox') {
  fs.writeFileSync('dist/manifest.json', JSON.stringify({ ...base, ...firefoxOverride }, null, 2));
} else {
  fs.writeFileSync('dist/manifest.json', JSON.stringify(base, null, 2));
}
```

### Package scripts:
```json
{
  "scripts": {
    "build:chrome": "TARGET=chrome webpack --config webpack.config.js",
    "build:firefox": "TARGET=firefox webpack --config webpack.config.js",
    "build:all": "npm run build:chrome && npm run build:firefox",
    "dev:chrome": "TARGET=chrome webpack --watch",
    "dev:firefox": "web-ext run --source-dir dist/ --target firefox-desktop"
  }
}
```

---

## 10. API Integration Layer {#api}

### Backend API Contract

```
Base URL: https://api.yourapp.com

POST /auth/github       — OAuth exchange
POST /auth/refresh      — Refresh JWT
POST /api/review        — Submit PR for review
GET  /api/review/:id    — Get cached review
GET  /api/health        — Uptime check
```

### Error Handling in Extension
```ts
// shared/apiHelpers.ts
export async function safeFetch<T>(url: string, options: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000); // 30s timeout

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeout);

    if (res.status === 401) {
      await refreshToken(); // Auto-refresh
      return safeFetch(url, options); // Retry once
    }

    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    return res.json();

  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out');
    throw err;
  }
}
```

### Retry Logic
```ts
export async function withRetry<T>(fn: () => Promise<T>, retries = 3, delay = 1000): Promise<T> {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i === retries - 1) throw err;
      await new Promise(r => setTimeout(r, delay * Math.pow(2, i))); // Exponential backoff
    }
  }
}
```

---

## 11. UI/UX Layer {#ui}

### Popup Component States
```ts
type UIState = 
  | { status: 'idle' }
  | { status: 'not-pr-page' }
  | { status: 'loading'; message: string }
  | { status: 'success'; result: ReviewResult }
  | { status: 'error'; error: string; retryable: boolean };
```

### Responsive Popup Layout
- Popup max-width: **380px**
- Popup max-height: **600px** (Chrome enforced)
- Font: System font stack (`-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif`)
- Dark mode: Respect `prefers-color-scheme`

### Shadow DOM Injection on GitHub
```ts
// content/injectedUI.ts
const PANEL_ID = 'ai-reviewer-root';

export function injectOrUpdatePanel(result: ReviewResult) {
  let host = document.getElementById(PANEL_ID);

  if (!host) {
    host = document.createElement('div');
    host.id = PANEL_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>${getStyles()}</style><div class="root"></div>`;
    document.querySelector('#files')?.insertAdjacentElement('afterend', host);
  }

  // Update content idempotently
  const root = host.shadowRoot?.querySelector('.root');
  if (root) root.innerHTML = buildResultsHTML(result);
}

function getStyles(): string {
  return `
    .root { font-family: -apple-system, sans-serif; padding: 16px; }
    .issue { border-left: 4px solid #d73a49; padding: 8px 12px; margin: 8px 0; background: #ffeef0; }
    .suggestion { border-left: 4px solid #28a745; padding: 8px 12px; margin: 8px 0; background: #e6ffed; }
  `;
}
```

---

## 12. Testing Strategy {#testing}

### Unit Tests (Vitest)
```ts
// tests/unit/githubDetector.test.ts
import { isGitHubPRPage } from '../../src/content/githubDetector';

describe('isGitHubPRPage', () => {
  it('detects PR URLs', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo/pull/42')).toBe(true);
  });
  it('rejects non-PR URLs', () => {
    expect(isGitHubPRPage('https://github.com/owner/repo')).toBe(false);
  });
});
```

### Integration Tests — Message Passing
```ts
// tests/integration/messageRouter.test.ts
// Mock chrome.runtime API
global.chrome = { runtime: { sendMessage: vi.fn(), onMessage: { addListener: vi.fn() } } };

// Test that background routes messages correctly
```

### E2E Tests (Playwright)
```ts
// tests/e2e/extension.spec.ts
import { chromium } from 'playwright';

test('shows review panel on PR page', async () => {
  const pathToExtension = path.join(__dirname, '../../dist');
  const context = await chromium.launchPersistentContext('', {
    args: [`--disable-extensions-except=${pathToExtension}`, `--load-extension=${pathToExtension}`]
  });

  const page = await context.newPage();
  await page.goto('https://github.com/microsoft/vscode/pull/1'); // Real or mocked PR
  await expect(page.locator('#ai-reviewer-root')).toBeVisible({ timeout: 10_000 });
});
```

### Manual Testing Checklist
- [ ] Chrome (stable, beta)
- [ ] Firefox (stable)
- [ ] Edge (Chromium-based)
- [ ] Brave
- [ ] GitHub PR with large diff (500+ files)
- [ ] GitHub PR with no diff (empty)
- [ ] Network failure (airplane mode)
- [ ] Expired JWT (auth refresh)
- [ ] SPA navigation (move between PRs)

---

## 13. CI/CD Pipeline {#cicd}

### GitHub Actions Workflow

```yaml
# .github/workflows/ci.yml
name: CI/CD

on:
  push:
    branches: [main, develop]
  pull_request:

jobs:
  build-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      
      - run: npm ci
      - run: npm run lint
      - run: npm run type-check
      - run: npm run test:unit
      - run: npm run build:all

      # Upload both zips as artifacts
      - uses: actions/upload-artifact@v4
        with:
          name: chrome-extension
          path: dist/chrome.zip
      
      - uses: actions/upload-artifact@v4
        with:
          name: firefox-extension
          path: dist/firefox.zip

  e2e:
    needs: build-and-test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run test:e2e
```

### Version Bump Strategy
```json
{
  "scripts": {
    "version:patch": "npm version patch && node scripts/sync-manifest-version.js",
    "version:minor": "npm version minor && node scripts/sync-manifest-version.js"
  }
}
```

```js
// scripts/sync-manifest-version.js — keeps package.json and manifest.json in sync
const pkg = require('./package.json');
const manifest = require('./public/manifest.json');
manifest.version = pkg.version;
fs.writeFileSync('./public/manifest.json', JSON.stringify(manifest, null, 2));
```

---

## 14. Store Deployment {#deployment}

### Chrome Web Store

**Required assets:**
- Icon: 128×128 PNG (no transparency in store listing icon)
- Screenshots: 1280×800 or 640×400 (at least 1, max 5)
- Promotional tile: 440×280 (optional but recommended)
- Privacy policy URL (required if using any remote code or user data)
- Detailed description (use keywords naturally)

**Packaging:**
```bash
# Create chrome.zip (exclude dev files)
zip -r chrome.zip dist/ --exclude "*.map" --exclude "*.ts"
```

**Review checklist:**
- [ ] No remote code execution (no eval, no `<script src="...">`)
- [ ] Permissions are minimal and justified
- [ ] Privacy policy accurately describes data collection
- [ ] Single purpose principle — extension does one clear thing
- [ ] No deceptive patterns in UI

### Firefox Add-ons (AMO)

```bash
# Build firefox zip
npm run build:firefox
web-ext build --source-dir dist-firefox/ --artifacts-dir web-ext-artifacts/
```

- Submit source code if using a build step (AMO requires it)
- Set `strict_min_version` in gecko settings
- Firefox review is manual — typically 1–2 weeks for first submission

### Edge Add-ons
- Submit the same Chrome zip
- Minor policy differences — review the Edge-specific guidelines
- Usually faster approval than Chrome

---

## 15. Common Pitfalls & Fixes {#pitfalls}

| Pitfall | Symptom | Fix |
|---|---|---|
| GitHub SPA navigation ignored | Extension doesn't activate on PR-to-PR navigate | Listen to `turbo:load` + MutationObserver URL watch |
| Service worker killed mid-request | Long API calls randomly fail | Design backend to respond in <25s; use streaming |
| CSS bleeding into injected UI | Your panel looks broken on some GitHub themes | Always use Shadow DOM for injected UI |
| `chrome.*` not available in Firefox | TypeError on Firefox | Use `webextension-polyfill` everywhere |
| Manifest v3 CSP blocks inline scripts | UI doesn't work, CSP errors in console | Never use inline `onclick=`, always use `addEventListener` |
| Popup loses state on close | User reopens popup, blank screen | Store all state in `chrome.storage.local`, not JS variables |
| API keys in bundle | Security audit fails, keys leaked | All keys on backend only, never in extension |
| `host_permissions` denied | Fetch fails silently | Declare all domains in `host_permissions` in manifest |
| Large diff causes message size error | Chrome message passing fails on big PRs | Stream large payloads through ports, not single messages |
| Content script loads on all pages | Slow page loads, wasted resources | Use precise `matches` in manifest, not `<all_urls>` |

---

## 🚀 Quick Start Checklist

- [ ] `npm create vite@latest my-extension -- --template vanilla-ts`
- [ ] Install `webextension-polyfill`, `dompurify`
- [ ] Set up webpack/vite multi-entry for background + content + popup
- [ ] Create `manifest.json` (MV3) with minimal permissions
- [ ] Implement `githubDetector.ts` with SPA support
- [ ] Build background message router
- [ ] Set up backend with `/api/review` endpoint
- [ ] Implement auth flow (GitHub OAuth → JWT)
- [ ] Build popup UI with all states
- [ ] Inject Shadow DOM panel on PR pages
- [ ] Add unit + E2E tests
- [ ] Set up GitHub Actions CI
- [ ] Build cross-browser packages
- [ ] Submit to Chrome Web Store + Firefox AMO

---

*Built for production. No shortcuts. Ship once, run everywhere.*
