/**
 * Pure stealth gesture and sequence detection logic.
 * Pads are 0-indexed (0..3) corresponding to visual pads 1..4.
 */

export const BRAND_HOLD_DURATION_MS = 1200;

/** Visual sequence 1 -> 3 -> 4 -> 2 opens the real hidden Vault. */
export const REAL_VAULT_SEQUENCE: readonly number[] = [0, 2, 3, 1];

/** Visual sequence 4 -> 2 -> 3 -> 1 opens the fake/paused Vault under coercion. */
export const COERCION_SEQUENCE: readonly number[] = [3, 1, 2, 0];

export type IdleSequenceAction =
  | 'none'
  | 'open_real_vault'
  | 'open_coercion_vault';

export interface IdleSequenceResult {
  readonly nextBuffer: number[];
  readonly action: IdleSequenceAction;
}

function matchesSequence(
  buffer: readonly number[],
  target: readonly number[]
): boolean {
  if (buffer.length !== target.length) {
    return false;
  }
  for (let i = 0; i < target.length; i += 1) {
    if (buffer[i] !== target[i]) {
      return false;
    }
  }
  return true;
}

export function evaluateIdlePadSequence(
  currentBuffer: readonly number[],
  padIndex: number
): IdleSequenceResult {
  const maxLen = Math.max(REAL_VAULT_SEQUENCE.length, COERCION_SEQUENCE.length);
  const nextBuffer = [...currentBuffer, padIndex].slice(-maxLen);

  if (matchesSequence(nextBuffer, REAL_VAULT_SEQUENCE)) {
    return { nextBuffer: [], action: 'open_real_vault' };
  }

  if (matchesSequence(nextBuffer, COERCION_SEQUENCE)) {
    return { nextBuffer: [], action: 'open_coercion_vault' };
  }

  return { nextBuffer, action: 'none' };
}

/**
 * Returns true whenever the OS moves the app out of the foreground
 * so the Vault immediately hides back to the ChromaTap game facade.
 */
export function shouldAutoHideVault(appState: string): boolean {
  return appState !== 'active';
}

export function buildPayloadPreviewLines(params: {
  sendText: boolean;
  sendGps: boolean;
  sendAudio: boolean;
}): string[] {
  const lines: string[] = [];
  if (params.sendText) {
    lines.push('Mensaje: "Necesito ayuda urgente." (Telegram / SMS)');
  }
  if (params.sendGps) {
    lines.push('GPS: enlace de mapa con coordenadas en vivo cada 5 s');
  }
  if (params.sendAudio) {
    lines.push('Audio ambiente: bloques rotativos de 2.5 s (sendonly)');
  }
  return lines;
}
