export type MessageType =
  | 'FETCH_PR_DATA'
  | 'ANALYZE_PR'
  | 'GET_SETTINGS'
  | 'SET_SETTINGS'
  | 'SIGN_IN'
  | 'SIGN_OUT'
  | 'GET_AUTH_STATUS'
  | 'GET_VAPI_CONFIG'
  | 'ANALYSIS_RESULT'
  | 'ANALYSIS_ERROR'
  | 'STREAM_CHUNK'
  | 'STREAM_END'
  | 'PR_DETECTED'
  | 'GET_CURRENT_REVIEW';

export interface Message<T = unknown> {
  type: MessageType;
  payload?: T;
  requestId?: string;
}

export interface ReviewIssue {
  file: string;
  line: number | null;
  severity: 'error' | 'warning' | 'info';
  message: string;
  suggestion?: string | null;
}

export interface ReviewResult {
  review_id: string;
  summary: string;
  issues: ReviewIssue[];
  suggestions: string[];
  test_cases: string[];
  score: number;
}

export interface PRData {
  owner: string;
  repo: string;
  pr_number: number;
  pr_title?: string;
}

export interface AuthState {
  isAuthenticated: boolean;
  github_login?: string;
  access_token?: string;
  refresh_token?: string;
  github_token?: string;
}

export interface Settings {
  github_token?: string;
  backend_url?: string;
  vapi_public_key?: string;
  vapi_assistant_id?: string;
  theme?: 'light' | 'dark' | 'auto';
  auto_review?: boolean;
}

export interface VapiConfig {
  assistant_id: string;
  public_key: string;
  configured: boolean;
}

export type UIStatus =
  | 'idle'
  | 'not-pr-page'
  | 'loading'
  | 'success'
  | 'error'
  | 'unauthenticated';

export interface UIState {
  status: UIStatus;
  message?: string;
  result?: ReviewResult;
  error?: string;
  prData?: PRData;
}
