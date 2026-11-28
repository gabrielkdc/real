/** auth-contract §5: never reconnect after these close codes. */
const TERMINAL_CLOSE_CODES = new Set([4401, 4403, 4410]);

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;

export function isTerminalClose(code: number): boolean {
  return TERMINAL_CLOSE_CODES.has(code);
}

export function reconnectDelay(attempt: number): number {
  return Math.min(MIN_RETRY_MS * 2 ** attempt, MAX_RETRY_MS);
}
