import React, {useEffect, useState} from 'react';
import {AppState, BackHandler, View} from 'react-native';
import VoiceLab from './src/VoiceLab';
import {getStatus, isPermissionRequestActive, microphonePermission, si} from './src/si';
import ProtectionScreen from './src/ProtectionScreen';
import PastelTetris from './src/PastelTetris';

export default function App() {
  const [screen, setScreen] = useState<'game' | 'voice' | 'protections'>('game');
  const [startupError, setStartupError] = useState('');
  useEffect(() => {
    getStatus().then(async status => {
      if (status.protections?.voice !== false && status.hasProfile && !status.enrolling && status.state === 'stopped') {
        await microphonePermission(); await si.startListening();
      }
    }).catch(error => setStartupError(String(error)));
  }, []);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen !== 'game') { setScreen('game'); return true; }
      return false;
    });
    return () => back.remove();
  }, [screen]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' && !isPermissionRequestActive()) { setScreen('game'); }
    });
    return () => subscription.remove();
  }, []);
  return <>
    <View style={{flex: 1, display: screen === 'game' ? 'flex' : 'none'}}><PastelTetris concealed={screen !== 'game'} onOpenVoice={() => setScreen('voice')} /></View>
    {screen === 'voice' ? <View style={privateScreen}><VoiceLab onBack={() => setScreen('game')} onOpenProtections={() => setScreen('protections')} /></View> : null}
    {screen === 'protections' ? <View style={privateScreen}><ProtectionScreen onBack={() => setScreen('voice')} onOpenVoice={() => setScreen('voice')} startupError={startupError} /></View> : null}
  </>;
}
const privateScreen = {position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0};
