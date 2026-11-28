import type { GameFacadeThemeName } from '../theme/tokens';

export type DeviceRole = 'protected' | 'guardian';

export type GuardianAlertMode = 'discreet' | 'direct';

export type SensitivityLevel = 'Baja' | 'Media' | 'Alta';

export type VaultMode = 'closed' | 'real' | 'coercion';

export type ContactKind = 'TELEGRAM' | 'GUARDIAN' | 'PHONE';

export interface BackendContact {
  readonly id: string;
  readonly name: string;
  readonly kind: ContactKind;
  readonly phone?: string | null;
  readonly created_at?: string;
}

export type SilentTriggerType =
  | 'TACTILE_3_TAP'
  | 'VOICE_KEYWORD'
  | 'KINEMATIC_FALL'
  | 'KINEMATIC_STRUGGLE'
  | 'MULTIMODAL'
  | 'COERCION_SEQUENCE'
  | 'MANUAL_TEST';

export interface SilentEvent {
  readonly id: string;
  readonly timestamp: string;
  readonly triggerType: SilentTriggerType;
  readonly coercionDetected: boolean;
  readonly details: string;
}

export interface AppSettings {
  readonly backendUrl: string;
  readonly alias: string;
  readonly facade: GameFacadeThemeName;
  readonly role: DeviceRole;
  readonly guardianAlertMode: GuardianAlertMode;
  readonly masterOn: boolean;
  readonly voiceOn: boolean;
  readonly tactile3TapOn: boolean;
  readonly struggleOn: boolean;
  readonly fallOn: boolean;
  readonly sensitivity: SensitivityLevel;
  readonly sendGps: boolean;
  readonly sendAudio: boolean;
  readonly sendText: boolean;
  readonly audioWindowSeconds: number;
  readonly keywords: readonly string[];
  readonly bestScore: number;
}

export const DEFAULT_BACKEND_URL = 'https://165-22-152-237.nip.io';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  backendUrl: DEFAULT_BACKEND_URL,
  alias: '',
  facade: 'pastelLight',
  role: 'protected',
  guardianAlertMode: 'discreet',
  masterOn: true,
  voiceOn: true,
  tactile3TapOn: true,
  struggleOn: true,
  fallOn: true,
  sensitivity: 'Media',
  sendGps: true,
  sendAudio: true,
  sendText: true,
  audioWindowSeconds: 30,
  keywords: ['Auxilio', 'Socorro', 'Ayuda'],
  bestScore: 0,
};
