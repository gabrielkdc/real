import React, {useEffect, useState} from 'react';
import {BackHandler, Pressable, StyleSheet, Text, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import VoiceLab from './src/VoiceLab';
import {getStatus, microphonePermission, si} from './src/si';
import tokens from './prototype/design-tokens.json';

export default function App() {
  const [lab, setLab] = useState(false);
  useEffect(() => {
    getStatus().then(async status => {
      if (status.hasProfile && !status.enrolling && status.state === 'stopped') {
        await microphonePermission(); await si.startListening();
      }
    }).catch(() => { /* The voice screen exposes permission or startup errors. */ });
  }, []);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lab) { setLab(false); return true; }
      return false;
    });
    return () => back.remove();
  }, [lab]);
  if (lab) { return <VoiceLab onBack={() => setLab(false)} />; }
  return <SafeAreaProvider><SafeAreaView style={styles.safe}><View style={styles.page}>
    <Text style={styles.brand}>ChromaTap</Text>
    <Text style={styles.title}>Pruebas de voz</Text>
    <Text style={styles.description}>Registra un perfil en este celular y comprueba si reconoce tu voz al decir «auxilio». Todo se procesa localmente.</Text>
    <Pressable accessibilityRole="button" onPress={() => setLab(true)} style={styles.button}>
      <Text style={styles.buttonText}>Probar voz</Text>
    </Pressable>
    <Text style={styles.note}>Prototipo de prueba. No envía alertas ni realiza llamadas.</Text>
  </View></SafeAreaView></SafeAreaProvider>;
}
const theme = tokens.themes.pastelLight;
const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: theme.background}, page: {flex: 1, padding: 24, justifyContent: 'center'},
  brand: {fontSize: 24, fontWeight: '700', color: theme.textPrimary, marginBottom: 32},
  title: {fontSize: 30, fontWeight: '700', color: theme.textPrimary, marginBottom: 16},
  description: {fontSize: 16, lineHeight: 24, color: theme.textSecondary},
  button: {backgroundColor: theme.textPrimary, padding: 18, borderRadius: 12, alignItems: 'center', marginTop: 24},
  buttonText: {fontSize: 16, fontWeight: '600', color: theme.background},
  note: {color: theme.textSecondary, fontSize: 12, lineHeight: 18, marginTop: 24},
});
