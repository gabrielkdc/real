import React from 'react';
import {Alert} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import App from '../src/VoiceLab';
import RootApp from '../App';
import {events, getStatus, si} from '../src/si';

jest.mock('react-native-safe-area-context', () => {
  const {View} = require('react-native');
  return {SafeAreaProvider: View, SafeAreaView: View};
});
jest.mock('../src/si', () => ({
  events: {addListener: jest.fn(() => ({remove: jest.fn()}))},
  getStatus: jest.fn(), microphonePermission: jest.fn(async () => {}),
  isPermissionRequestActive: jest.fn(() => false),
  prompts: Array.from({length: 9}, () => ({text: 'Auxilio', seconds: 3})),
  si: {
    getProtectionSettings: jest.fn(async () => JSON.stringify({settings: {version: 1, voice: true, home: false, bicycle: false}, simulations: []})),
    setProtectionEnabled: jest.fn(async () => '{}'), simulateProtectionEvent: jest.fn(async () => '{}'),
    beginEnrollment: jest.fn(async () => true), captureSample: jest.fn(async () => 1),
    finishEnrollment: jest.fn(async () => true), startListening: jest.fn(async () => true),
    cancelEnrollment: jest.fn(async () => true), stopListening: jest.fn(async () => true),
    deleteProfile: jest.fn(async () => true),
  },
}));
const mockStatus = getStatus as jest.Mock;
const snapshot = {state: 'stopped', message: 'Detenida', hasProfile: false, enrolling: false, samples: 0, evaluations: []};
let tree: renderer.ReactTestRenderer;
async function mount() { await act(async () => { tree = renderer.create(<App />); }); }
async function press(label: string) {
  const button = tree.root.findAll(node => typeof node.props.onPress === 'function').find(node =>
    node.findAll(child => typeof child.props.children === 'string' && child.props.children.includes(label)).length > 0);
  expect(button).toBeDefined();
  await act(async () => { button!.props.onPress(); });
}
beforeEach(() => { jest.clearAllMocks(); mockStatus.mockResolvedValue({...snapshot}); });
afterEach(() => { act(() => tree?.unmount()); });

test('requires consent before beginning enrollment', async () => {
  const dialog = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await mount(); await press('Registrar mi voz');
  expect(si.beginEnrollment).not.toHaveBeenCalled();
  const buttons = dialog.mock.calls[0][2]!;
  await act(async () => { buttons[1].onPress!(); });
  expect(si.beginEnrollment).toHaveBeenCalledWith(true);
  dialog.mockRestore();
});
test('does not save an incomplete enrollment or start listening during capture', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 4});
  await mount(); await press('Grabar');
  expect(si.captureSample).toHaveBeenCalledTimes(1);
  expect(si.finishEnrollment).not.toHaveBeenCalled();
  expect(si.startListening).not.toHaveBeenCalled();
});
test('saves the profile before starting listening', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 9});
  await mount(); await press('Guardar perfil y escuchar');
  expect(si.finishEnrollment).toHaveBeenCalledTimes(1);
  expect(si.startListening).toHaveBeenCalledTimes(1);
});
test('a failed profile save does not activate listening', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 9});
  (si.finishEnrollment as jest.Mock).mockRejectedValueOnce(new Error('No se pudo guardar'));
  await mount(); await press('Guardar perfil y escuchar');
  expect(si.startListening).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('No se pudo guardar');
});

 test('keyword result changes the indicator and expires instead of staying green', async () => {
  jest.useFakeTimers();
  mockStatus.mockResolvedValue({...snapshot, hasProfile: true, state: 'listening'});
  await mount();
  const callback = (events.addListener as jest.Mock).mock.calls.find(call => call[0] === 'SiEvaluation')![1];
  mockStatus.mockResolvedValue({...snapshot, hasProfile: true, state: 'listening', voice: {timestamp: Date.now(), outcome: 'confirmed', similarity: 0.9, keyword: 'detente'}});
  await act(async () => { callback(); });
  expect(JSON.stringify(tree.toJSON())).toContain('Tu voz detectada');
  expect(JSON.stringify(tree.toJSON())).toContain('detente');
  await act(async () => { jest.advanceTimersByTime(4000); });
  expect(JSON.stringify(tree.toJSON())).not.toContain('Tu voz detectada');
  act(() => tree.unmount());
  jest.useRealTimers();
});

test('opens voice only after seven right taps and keeps protections reachable', async () => {
  jest.useFakeTimers();
  await act(async () => { tree = renderer.create(<RootApp />); });
  const right = () => tree.root.findAll(node => node.props.accessibilityLabel === 'Mover a la derecha' && typeof node.props.onPress === 'function')[0];
  for (let i = 0; i < 6; i++) { await act(async () => { right().props.onPress(); }); }
  expect(JSON.stringify(tree.toJSON())).not.toContain('Registrar mi voz');
  await act(async () => { right().props.onPress(); });
  expect(JSON.stringify(tree.toJSON())).toContain('Registrar mi voz');
  await press('Mis protecciones');
  expect(JSON.stringify(tree.toJSON())).toContain('Entorno doméstico');
  await press('Volver al perfil');
  await press('VOLVER');
  expect(JSON.stringify(tree.toJSON())).not.toContain('Registrar mi voz');
  expect(JSON.stringify(tree.toJSON())).toContain('Jugar');
  act(() => tree.unmount());
  jest.useRealTimers();
});

test('shows a different voice when auxilio is detected with a nonmatching profile', async () => {
  mockStatus.mockResolvedValue({...snapshot, hasProfile: true, state: 'listening'});
  await mount();
  expect(JSON.stringify(tree.toJSON())).not.toContain('Tu voz detectada');
  const callback = (events.addListener as jest.Mock).mock.calls.find(call => call[0] === 'SiEvaluation')![1];
  mockStatus.mockResolvedValue({...snapshot, hasProfile: true, state: 'listening', voice: {timestamp: Date.now(), outcome: 'rejected', similarity: 0.1, keyword: 'ayuda'}});
  await act(async () => { callback(); });
  expect(JSON.stringify(tree.toJSON())).toContain('Otra voz detectada');
  expect(JSON.stringify(tree.toJSON())).toContain('ayuda');
  expect(JSON.stringify(tree.toJSON())).not.toContain('Tu voz detectada');
});

test('opening the app does not start the microphone when voice is disabled', async () => {
  mockStatus.mockResolvedValue({...snapshot, hasProfile: true, protections: {version: 1, voice: false, home: true, bicycle: true}});
  await act(async () => { tree = renderer.create(<RootApp />); });
  expect(si.startListening).not.toHaveBeenCalled();
});
test('saving enrollment with voice disabled saves only and does not activate the microphone', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 9, protections: {version: 1, voice: false, home: false, bicycle: true}});
  await mount(); await press('Guardar perfil');
  expect(si.finishEnrollment).toHaveBeenCalledTimes(1);
  expect(si.startListening).not.toHaveBeenCalled();
});
