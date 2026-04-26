export const DEFAULT_BACKEND_URL = 'http://localhost:8000';

export const STORAGE_KEYS = {
  AUTH: 'auth_state',
  SETTINGS: 'settings',
  LAST_REVIEW: 'last_review',
} as const;

export const MSG = {
  FETCH_PR_DATA: 'FETCH_PR_DATA',
  ANALYZE_PR: 'ANALYZE_PR',
  GET_SETTINGS: 'GET_SETTINGS',
  SET_SETTINGS: 'SET_SETTINGS',
  SIGN_IN: 'SIGN_IN',
  SIGN_OUT: 'SIGN_OUT',
  GET_AUTH_STATUS: 'GET_AUTH_STATUS',
  GET_VAPI_CONFIG: 'GET_VAPI_CONFIG',
  ANALYSIS_RESULT: 'ANALYSIS_RESULT',
  ANALYSIS_ERROR: 'ANALYSIS_ERROR',
  PR_DETECTED: 'PR_DETECTED',
  GET_CURRENT_REVIEW: 'GET_CURRENT_REVIEW',
} as const;

export const GITHUB_PR_PATTERN = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/;
