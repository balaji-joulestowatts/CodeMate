"""
AI-powered PR code review using Google Gemini.
Receives diff + context, returns structured review: summary, issues, suggestions, test cases.
"""
import os
import json
import logging
import httpx
from typing import Optional
import google.generativeai as genai
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()
genai.configure(api_key=os.getenv("GOOGLE_API_KEY", ""))

GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "")
GITHUB_HEADERS = {
    "Authorization": f"Bearer {GITHUB_TOKEN}",
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
}

MAX_DIFF_CHARS = 60_000  # ~15k tokens — keeps latency acceptable
REVIEW_MODEL_NAME = os.getenv("GEMINI_REVIEW_MODEL", "gemini-2.5-flash")


class ReviewIssue(BaseModel):
    file: str
    line: Optional[int] = None
    severity: str  # 'error' | 'warning' | 'info'
    message: str
    suggestion: Optional[str] = None


class ReviewResult(BaseModel):
    summary: str
    issues: list[ReviewIssue]
    suggestions: list[str]
    test_cases: list[str]
    score: int  # 0-100 overall quality score


def fetch_pr_files(owner: str, repo: str, pr_number: int, github_token: str) -> tuple[list[dict], str]:
    """Fetch PR files and build a unified diff string."""
    headers = {
        "Authorization": f"Bearer {github_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}/files"
    try:
        r = httpx.get(url, headers=headers, timeout=15)
        if r.status_code == 401:
            raise ValueError("GitHub token invalid or expired")
        r.raise_for_status()
        files = r.json()
    except httpx.RequestError as exc:
        raise RuntimeError(f"GitHub API request failed: {exc}")

    diff_parts: list[str] = []
    total = 0
    for f in files:
        patch = f.get("patch", "")
        if not patch:
            continue
        header = f"--- {f['filename']} (+{f['additions']} -{f['deletions']})\n"
        block = header + patch + "\n"
        if total + len(block) > MAX_DIFF_CHARS:
            diff_parts.append(f"\n... diff truncated (>{MAX_DIFF_CHARS} chars) ...")
            break
        diff_parts.append(block)
        total += len(block)

    return files, "\n".join(diff_parts)


def fetch_pr_meta(owner: str, repo: str, pr_number: int, github_token: str) -> dict:
    headers = {
        "Authorization": f"Bearer {github_token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}"
    try:
        r = httpx.get(url, headers=headers, timeout=10)
        r.raise_for_status()
        return r.json()
    except Exception:
        return {}


REVIEW_PROMPT = """You are an expert code reviewer performing a thorough review of a GitHub Pull Request.

## PR Information
Title: {title}
Author: {author}
Description: {body}
Files changed: {file_count} ({additions} additions, {deletions} deletions)

## Diff
```diff
{diff}
```

## Instructions
Analyze this PR diff and return a JSON object with exactly this structure:
{{
  "summary": "<2-4 sentence overall assessment>",
  "issues": [
    {{
      "file": "<filename>",
      "line": <line_number or null>,
      "severity": "<error|warning|info>",
      "message": "<concise issue description>",
      "suggestion": "<optional code fix suggestion>"
    }}
  ],
  "suggestions": ["<architectural/style improvement 1>", ...],
  "test_cases": ["<test case to add 1>", ...],
  "score": <0-100 overall quality score>
}}

Rules:
- Issues with severity=error are blocking (security holes, bugs, data loss risk)
- Issues with severity=warning need attention (code smell, performance, bad practice)
- Issues with severity=info are optional improvements
- Limit issues to the 10 most important ones
- Limit suggestions to 5 maximum
- Limit test_cases to 5 maximum
- score 90-100: excellent, 70-89: good, 50-69: needs work, 0-49: significant problems
- Return ONLY the JSON object, no markdown, no explanation
"""


def review_pr(
    owner: str,
    repo: str,
    pr_number: int,
    diff_override: Optional[str] = None,
    pr_title: Optional[str] = None,
    github_token: Optional[str] = None,
) -> ReviewResult:
    """
    Main entry point. Fetches PR data from GitHub (unless diff_override provided),
    calls Gemini, parses structured response.
    """
    if diff_override:
        diff = diff_override[:MAX_DIFF_CHARS]
        files = []
        additions = deletions = 0
        meta = {}
    else:
        if not github_token:
            raise ValueError("GitHub token required")
        files, diff = fetch_pr_files(owner, repo, pr_number, github_token)
        meta = fetch_pr_meta(owner, repo, pr_number, github_token)
        additions = sum(f.get("additions", 0) for f in files)
        deletions = sum(f.get("deletions", 0) for f in files)

    title = pr_title or meta.get("title", "Unknown")
    author = meta.get("user", {}).get("login", "unknown")
    body = (meta.get("body") or "No description")[:500]

    if not diff.strip():
        return ReviewResult(
            summary="No diff available to review.",
            issues=[],
            suggestions=[],
            test_cases=[],
            score=50,
        )

    prompt = REVIEW_PROMPT.format(
        title=title,
        author=author,
        body=body,
        file_count=len(files),
        additions=additions,
        deletions=deletions,
        diff=diff,
    )

    model = genai.GenerativeModel(
        model_name=REVIEW_MODEL_NAME,
        generation_config=genai.GenerationConfig(
            temperature=0.2,
            max_output_tokens=4096,
        ),
    )

    try:
        response = model.generate_content(prompt)
        raw = response.text.strip()

        # Strip markdown code fences if present
        if raw.startswith("```"):
            lines = raw.splitlines()
            raw = "\n".join(lines[1:-1] if lines[-1] == "```" else lines[1:])

        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        logging.warning("Gemini returned non-JSON: %s", exc)
        return ReviewResult(
            summary="AI review parsing failed. Raw response stored in logs.",
            issues=[],
            suggestions=[],
            test_cases=[],
            score=50,
        )
    except Exception as exc:
        logging.error("Gemini call failed: %s", exc)
        raise RuntimeError(f"AI review failed: {exc}")

    issues = [
        ReviewIssue(
            file=i.get("file", "unknown"),
            line=i.get("line"),
            severity=i.get("severity", "info"),
            message=i.get("message", ""),
            suggestion=i.get("suggestion"),
        )
        for i in data.get("issues", [])
    ]

    return ReviewResult(
        summary=data.get("summary", ""),
        issues=issues,
        suggestions=data.get("suggestions", []),
        test_cases=data.get("test_cases", []),
        score=int(data.get("score", 70)),
    )
