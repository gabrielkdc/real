import React, {useEffect, useState} from 'react';
import {BackHandler} from 'react-native';
import VoiceLab from './src/VoiceLab';
import {getStatus, microphonePermission, si} from './src/si';
import ProtectionScreen from './src/ProtectionScreen';

export default function App() {
  const [lab, setLab] = useState(false);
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
      if (lab) { setLab(false); return true; }
      return false;
    });
    return () => back.remove();
  }, [lab]);
  if (lab) { return <VoiceLab onBack={() => setLab(false)} />; }
  return <ProtectionScreen onOpenVoice={() => setLab(true)} startupError={startupError} />;
}
