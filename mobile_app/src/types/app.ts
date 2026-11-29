import type { GameFacadeThemeName } from '../theme/tokens';

export type DeviceRole = 'protected' | 'guardian';

export type GuardianAlertMode = 'discreet' | 'direct';

export type SensitivityLevel = 'Baja' | 'Media' | 'Alta';

export type VaultMode = 'closed' | 'real' | 'coercion';

export interface EmergencyContact {
  readonly id: string;
  readonly name: string;
  readonly phone: string;
  readonly telegramChatId?: string;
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
  readonly userId: string;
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
  readonly contacts: readonly EmergencyContact[];
  readonly bestScore: number;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  backendUrl: 'https://165-22-152-237.nip.io',
  userId: 'usr_demo_01',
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
  contacts: [
    { id: 'c-1', name: 'Mamá', phone: '+52 614 123 4567' },
    { id: 'c-2', name: 'Carlos (Hermano)', phone: '+52 614 987 6543' },
  ],
  bestScore: 0,
};
