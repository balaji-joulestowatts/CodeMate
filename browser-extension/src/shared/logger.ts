type Level = 'debug' | 'info' | 'warn' | 'error';

const PREFIX = '[AI-PR-Reviewer]';

function log(level: Level, ...args: unknown[]): void {
  const ts = new Date().toISOString().slice(11, 23);
  const label = `${PREFIX} [${ts}]`;
  // eslint-disable-next-line no-console
  console[level](label, ...args);
}

export const logger = {
  debug: (...args: unknown[]) => log('debug', ...args),
  info: (...args: unknown[]) => log('info', ...args),
  warn: (...args: unknown[]) => log('warn', ...args),
  error: (...args: unknown[]) => log('error', ...args),
};
