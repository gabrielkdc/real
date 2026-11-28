import React from 'react';
import {Switch} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import ProtectionScreen from '../src/ProtectionScreen';
import {getStatus, si} from '../src/si';

jest.mock('react-native-safe-area-context', () => {
  const {View} = require('react-native');
  return {SafeAreaProvider: View, SafeAreaView: View};
});
let mockSettings = {version: 1, voice: true, home: false, bicycle: false};
let mockHistory: unknown[] = [];
jest.mock('../src/si', () => ({
  events: {addListener: jest.fn(() => ({remove: jest.fn()}))},
  getStatus: jest.fn(async () => ({state: 'stopped', hasProfile: false, enrolling: false})),
  microphonePermission: jest.fn(async () => {}),
  si: {
    getProtectionSettings: jest.fn(async () => JSON.stringify({settings: mockSettings, simulations: mockHistory})),
    setProtectionEnabled: jest.fn(async (mode: 'voice' | 'home' | 'bicycle', enabled: boolean) => {
      mockSettings = {...mockSettings, [mode]: enabled}; return JSON.stringify(mockSettings);
    }),
    simulateProtectionEvent: jest.fn(async (mode: 'voice' | 'home' | 'bicycle', signal: string) => {
      const result = {mode, signal, timestamp: Date.now(), simulated: true, outcome: mockSettings[mode] ? 'would_respond' : 'ignored_disabled'};
      mockHistory.push(result); return JSON.stringify(result);
    }),
    startListening: jest.fn(),
  },
}));
let tree: renderer.ReactTestRenderer;
async function mount() { await act(async () => { tree = renderer.create(<ProtectionScreen onOpenVoice={() => {}} />); }); }
async function toggle(name: string, value: boolean) {
  const control = tree.root.findAllByType(Switch).find(item => item.props.accessibilityLabel === `Activar ${name}`)!;
  await act(async () => { await control.props.onValueChange(value); });
}
async function press(label: string) {
  const control = tree.root.findAll(node => typeof node.props.onPress === 'function').find(node =>
    node.findAll(child => child.props.children === label).length > 0)!;
  await act(async () => { await control.props.onPress(); });
}
beforeEach(() => {
  jest.clearAllMocks(); mockSettings = {version: 1, voice: true, home: false, bicycle: false}; mockHistory = [];
});
afterEach(() => { act(() => tree.unmount()); });

test('multiple protections remain enabled independently and survive screen remount', async () => {
  await mount(); await toggle('Entorno doméstico', true); await toggle('Bicicleta', true); await toggle('Ayuda por voz', false);
  expect(mockSettings).toEqual({version: 1, voice: false, home: true, bicycle: true});
  act(() => tree.unmount()); await mount();
  const values = tree.root.findAllByType(Switch).map(control => control.props.value);
  expect(values).toEqual([false, true, true]);
});
test('disabled fall simulation is ignored and enabled fall would respond without microphone activation', async () => {
  await mount(); await press('Simular caída');
  expect(mockHistory).toEqual([expect.objectContaining({simulated: true, outcome: 'ignored_disabled'})]);
  await toggle('Bicicleta', true); await press('Simular caída');
  expect(mockHistory[1]).toEqual(expect.objectContaining({simulated: true, outcome: 'would_respond'}));
  expect(si.startListening).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('RESULTADO SIMULADO');
});
test('shows voice enabled separately from actual listening and missing enrollment', async () => {
  await mount();
  expect(JSON.stringify(tree.toJSON())).toContain('Requiere registrar tu voz');
  expect(JSON.stringify(tree.toJSON())).not.toContain('Escuchando palabras clave');
});
test('a native startup failure remains visible with the persisted setting', async () => {
  (si.setProtectionEnabled as jest.Mock).mockImplementationOnce(async () => {
    mockSettings = {...mockSettings, voice: true}; throw new Error('No se pudo iniciar el micrófono');
  });
  (getStatus as jest.Mock).mockResolvedValueOnce({state: 'stopped', hasProfile: false, enrolling: false});
  await mount(); await toggle('Ayuda por voz', true);
  expect(JSON.stringify(tree.toJSON())).toContain('No se pudo iniciar el micrófono');
});
