import {NativeEventEmitter, NativeModules, PermissionsAndroid, Platform} from 'react-native';

export type Evaluation = {
  keyword?: string;
  timestamp: number;
  outcome: 'confirmed' | 'rejected' | 'doubtful';
  similarity: number | null;
  reason: string;
  experimental: boolean;
};
export type SiStatus = {
  protections?: ProtectionSettings;
  keywords?: string[];
  voice?: {timestamp: number; outcome: 'confirmed' | 'rejected' | 'doubtful' | 'silent'; similarity: number | null; keyword?: string; reason?: string} | null;
  state: 'stopped' | 'starting' | 'listening' | 'enrolling' | 'error';
  message: string;
  hasProfile: boolean;
  enrolling: boolean;
  samples: number;
  activeEmergencyId?: string | null;
  chunksUploaded?: number;
  evaluations: Evaluation[];
};
export type AlertSensitivity = 'Baja' | 'Media' | 'Alta';
export type AlertConfig = {
  backendUrl: string;
  alias: string;
  tactile3Tap: boolean;
  sensitivity: AlertSensitivity;
  sendGps: boolean;
  sendAudio: boolean;
  sendText: boolean;
  audioWindowSeconds: number;
};
export type AlertConfigSnapshot = {
  config: AlertConfig;
  userId: string | null;
  activeEmergencyId: string | null;
  chunksUploaded: number;
  lastAlertError: string | null;
};
interface SiNative {
  getProtectionSettings(): Promise<string>;
  setProtectionEnabled(mode: ProtectionMode, enabled: boolean): Promise<string>;
  simulateProtectionEvent(mode: ProtectionMode, signal: SimulationSignal): Promise<string>;
  getAlertConfig?(): Promise<string>;
  copyDeviceId?(): Promise<string>;
  updateAlertConfig?(patchJson: string): Promise<string>;
  createTelegramInvite?(): Promise<string>;
  triggerManualAlert?(): Promise<string>;
  resolveActiveAlert?(isDuress: boolean): Promise<boolean>;
  checkBackendHealth?(url: string): Promise<boolean>;
  getStatus(): Promise<string>;
  beginEnrollment(consent: boolean): Promise<boolean>;
  captureSample(): Promise<number>;
  finishEnrollment(): Promise<boolean>;
  cancelEnrollment(): Promise<boolean>;
  startListening(): Promise<boolean>;
  stopListening(): Promise<boolean>;
  deleteProfile(): Promise<boolean>;
  addListener(name: string): void;
  removeListeners(count: number): void;
}
export type ProtectionMode = 'voice' | 'home' | 'bicycle';
export type SimulationSignal = 'voice_keyword' | 'scream' | 'impact' | 'fall';
export type ProtectionSettings = {version: 1; voice: boolean; home: boolean; bicycle: boolean};
export type SimulationResult = {timestamp: number; mode: ProtectionMode; signal: SimulationSignal; simulated: true; outcome: 'would_respond' | 'ignored_disabled'};
export type ProtectionSnapshot = {settings: ProtectionSettings; simulations: SimulationResult[]};
export const si = NativeModules.SiVoice as SiNative;
export const events = new NativeEventEmitter(NativeModules.SiVoice);
export const prompts = [
  {text: 'Hoy voy a contar cómo estuvo mi día.', seconds: 6},
  {text: 'La ventana de mi casa deja entrar la luz.', seconds: 6},
  {text: 'Uno, dos, tres, cuatro, cinco, seis, siete.', seconds: 6},
  ...Array.from({length: 6}, (_, i) => ({text: 'Auxilio', seconds: 3, soft: i >= 3})),
];
export async function getStatus(): Promise<SiStatus> {
  return JSON.parse(await si.getStatus());
}
let permissionRequestActive = false;
let permissionRequestEndedAt = 0;
export function isPermissionRequestActive() {
  return permissionRequestActive || Date.now() - permissionRequestEndedAt < 1500;
}
export async function microphonePermission() {
  if (Platform.OS !== 'android') {
    throw new Error('Esta primera versión funciona en Android.');
  }
  permissionRequestActive = true;
  try {
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title: 'Escucha de protección',
      message: 'El micrófono permite registrar tu voz y detectar «auxilio» en el celular.',
      buttonPositive: 'Continuar', buttonNegative: 'Ahora no',
    });
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Activa el permiso de micrófono para continuar.');
    }
    if (Number(Platform.Version) >= 33) {
      await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    // Optional GPS permission so silent triggers attach live coordinates when available.
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION).catch(() => {});
  } finally {
    permissionRequestActive = false;
    permissionRequestEndedAt = Date.now();
  }
}
