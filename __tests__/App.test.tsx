import React from 'react';
import {Alert} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import App from '../App';
import {getStatus, si} from '../src/si';

jest.mock('react-native-safe-area-context', () => {
  const {View} = require('react-native');
  return {SafeAreaProvider: View, SafeAreaView: View};
});
jest.mock('../src/si', () => ({
  events: {addListener: jest.fn(() => ({remove: jest.fn()}))},
  getStatus: jest.fn(), microphonePermission: jest.fn(async () => {}),
  prompts: Array.from({length: 9}, () => ({text: 'Auxilio', seconds: 3})),
  si: {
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
test('starts listening only after the completed profile has been saved', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 9});
  await mount(); await press('Guardar y activar escucha');
  expect(si.finishEnrollment).toHaveBeenCalledTimes(1);
  expect(si.startListening).toHaveBeenCalledTimes(1);
  expect((si.finishEnrollment as jest.Mock).mock.invocationCallOrder[0])
    .toBeLessThan((si.startListening as jest.Mock).mock.invocationCallOrder[0]);
});
test('a failed profile save does not activate listening', async () => {
  mockStatus.mockResolvedValue({...snapshot, enrolling: true, samples: 9});
  (si.finishEnrollment as jest.Mock).mockRejectedValueOnce(new Error('No se pudo guardar'));
  await mount(); await press('Guardar y activar escucha');
  expect(si.startListening).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).toContain('No se pudo guardar');
});
