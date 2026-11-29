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
  voice?: {timestamp: number; outcome: 'confirmed' | 'rejected' | 'doubtful' | 'silent'; similarity: number | null; keyword?: string} | null;
  state: 'stopped' | 'starting' | 'listening' | 'enrolling' | 'error';
  message: string;
  hasProfile: boolean;
  enrolling: boolean;
  samples: number;
  evaluations: Evaluation[];
};
interface SiNative {
  getProtectionSettings(): Promise<string>;
  setProtectionEnabled(mode: ProtectionMode, enabled: boolean): Promise<string>;
  simulateProtectionEvent(mode: ProtectionMode, signal: SimulationSignal): Promise<string>;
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
export function isSiAvailable(): boolean {
  return NativeModules.SiVoice != null;
}
export const events: NativeEventEmitter | null = isSiAvailable()
  ? new NativeEventEmitter(NativeModules.SiVoice)
  : null;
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
  } finally {
    permissionRequestActive = false;
    permissionRequestEndedAt = Date.now();
  }
}
