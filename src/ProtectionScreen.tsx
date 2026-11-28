import React, {useCallback, useEffect, useState} from 'react';
import {AppState, Pressable, ScrollView, StatusBar, StyleSheet, Switch, Text, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {events, getStatus, microphonePermission, si, type ProtectionMode, type ProtectionSnapshot, type SiStatus, type SimulationResult, type SimulationSignal} from './si';
import {palette as p} from './voiceStyles';

const modes: {id: ProtectionMode; title: string; description: string; tests: {signal: SimulationSignal; label: string}[]}[] = [
  {id: 'voice', title: 'Ayuda por voz', description: 'Reconoce auxilio, ayuda y detente con el único perfil de este celular.', tests: [{signal: 'voice_keyword', label: 'Simular palabra y voz compatibles'}]},
  {id: 'home', title: 'Entorno doméstico', description: 'Explora cómo respondería a un grito o golpe. No analiza sonidos ni determina si hay violencia.', tests: [{signal: 'scream', label: 'Simular grito'}, {signal: 'impact', label: 'Simular golpe'}]},
  {id: 'bicycle', title: 'Bicicleta', description: 'Explora la respuesta ante una posible caída. Todavía no lee movimiento ni sensores.', tests: [{signal: 'fall', label: 'Simular caída'}]},
];
const signalNames = {voice_keyword: 'Palabra y voz compatibles', scream: 'Grito', impact: 'Golpe', fall: 'Posible caída'};

export default function ProtectionScreen({onOpenVoice, onBack, startupError = ''}: {onOpenVoice: () => void; onBack?: () => void; startupError?: string}) {
  const [snapshot, setSnapshot] = useState<ProtectionSnapshot | null>(null);
  const [status, setStatus] = useState<SiStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startupError);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const refresh = useCallback(async () => {
    const [raw, nextStatus] = await Promise.all([si.getProtectionSettings(), getStatus()]);
    setSnapshot(JSON.parse(raw)); setStatus(nextStatus);
  }, []);
  useEffect(() => { if (startupError) { setError(startupError); } }, [startupError]);
  useEffect(() => {
    const sync = () => { refresh().catch(e => setError(String(e))); };
    sync();
    const subscriptions = [events.addListener('SiStatus', sync), AppState.addEventListener('change', state => { if (state === 'active') { sync(); } })];
    return () => subscriptions.forEach(subscription => subscription.remove());
  }, [refresh]);
  const execute = async (work: () => Promise<unknown>) => {
    if (busy) { return; }
    setBusy(true); setError('');
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { try { await refresh(); } catch (e) { setError(String(e)); } setBusy(false); }
  };
  const toggle = (mode: ProtectionMode, enabled: boolean) => execute(async () => {
    setResult(null);
    if (mode === 'voice' && enabled && status?.hasProfile && !status.enrolling) { await microphonePermission(); }
    await si.setProtectionEnabled(mode, enabled);
  });
  return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor={p.background} />
    <ScrollView contentContainerStyle={styles.page}>
      {onBack ? <Action secondary label="Volver al perfil" onPress={onBack} /> : null}
      <Text style={styles.eyebrow}>CHROMATAP · CONFIGURACIÓN LOCAL</Text>
      <Text accessibilityRole="header" style={styles.title}>Mis protecciones</Text>
      <Text style={styles.body}>Activa las que necesitas. Puedes combinar varias y cambiar tu elección cuando quieras.</Text>
      {error ? <View accessibilityRole="alert" style={styles.error}><Text style={styles.text}>{error}</Text></View> : null}
      {!snapshot ? <Action label={busy ? 'Cargando…' : 'Volver a cargar configuración'} disabled={busy} onPress={() => execute(refresh)} /> : modes.map(mode => {
        const enabled = snapshot.settings[mode.id];
        return <View key={mode.id} style={styles.card}>
          <View style={styles.row}><View style={styles.grow}><Text accessibilityRole="header" style={styles.cardTitle}>{mode.title}</Text><Text style={styles.badge}>{mode.id === 'voice' ? 'DETECCIÓN REAL POR VOZ' : 'SOLO SIMULACIÓN'}</Text></View>
            <Switch accessibilityLabel={`Activar ${mode.title}`} accessibilityState={{checked: enabled, disabled: busy}} disabled={busy} value={enabled} onValueChange={value => toggle(mode.id, value)} trackColor={{false: '#43545B', true: '#51816B'}} thumbColor={enabled ? p.accent : p.muted} />
          </View>
          <Text style={styles.body}>{mode.description}</Text>
          <Text style={styles.config}>{enabled ? 'Activada en configuración' : 'Desactivada en configuración'}</Text>
          {mode.id === 'voice' ? <>
            <Text accessibilityLiveRegion="polite" style={styles.text}>{!status?.hasProfile ? 'Requiere registrar tu voz' : !enabled ? 'Micrófono detenido por configuración' : status.state === 'listening' ? 'Escuchando palabras clave' : status.state === 'starting' ? 'Preparando el micrófono…' : status.enrolling ? 'Registro de voz en curso' : 'El micrófono no está escuchando'}</Text>
            {enabled && status?.state === 'error' ? <Text style={styles.failure}>{status.message}</Text> : null}
            <Action label="Probar voz" disabled={busy} onPress={onOpenVoice} />
            <Text style={styles.caption}>La prueba real usa tu micrófono y tu perfil. La simulación de abajo supone una palabra y voz compatibles, sin escucharlas.</Text>
          </> : null}
          <Text style={styles.simLabel}>PRUEBAS SIMULADAS</Text>
          {mode.tests.map(test => <Action key={test.signal} secondary label={test.label} disabled={busy} onPress={() => execute(async () => {
            setResult(JSON.parse(await si.simulateProtectionEvent(mode.id, test.signal)));
          })} />)}
      {result?.mode === mode.id ? <View accessibilityLiveRegion="polite" style={styles.response}><Text style={styles.badge}>RESULTADO SIMULADO</Text><Text style={styles.cardTitle}>{result.outcome === 'would_respond' ? 'Respondería' : 'Ignorado: protección desactivada'}</Text><Text style={styles.text}>{signalNames[result.signal]} · {modes.find(candidate => candidate.id === result.mode)?.title}</Text><Text style={styles.caption}>No se emitió una activación real ni se envió una alerta.</Text></View> : null}
        </View>;
      })}

      {snapshot?.simulations.length ? <View><Text style={styles.simLabel}>HISTORIAL · SOLO SIMULACIONES</Text>{[...snapshot.simulations].reverse().slice(0, 10).map((item, i) => <View key={`${item.timestamp}-${i}`} style={styles.history}><Text style={styles.text}>{signalNames[item.signal]} · {item.outcome === 'would_respond' ? 'Respondería' : 'Ignorado: protección desactivada'}</Text><Text style={styles.caption}>{modes.find(mode => mode.id === item.mode)?.title} · {new Date(item.timestamp).toLocaleString('es-MX')}</Text></View>)}</View> : null}
      <Text style={styles.footer}>Prototipo sin llamadas ni alertas externas. Las simulaciones no detectan caídas o violencia. Las preferencias se guardan en este celular; Android puede interrumpir el micrófono.</Text>
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
function Action({label, onPress, disabled, secondary}: {label: string; onPress: () => void; disabled?: boolean; secondary?: boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled: !!disabled}} disabled={disabled} onPress={onPress} style={({pressed}) => [styles.action, secondary && styles.secondary, (pressed || disabled) && styles.dim]}><Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text></Pressable>;
}
const styles = StyleSheet.create({
  safe: {flex: 1, backgroundColor: p.background}, page: {padding: 24, paddingBottom: 40, maxWidth: 560, width: '100%', alignSelf: 'center'},
  eyebrow: {color: p.accent, fontSize: 10, letterSpacing: 1.6, marginTop: 16, marginBottom: 20}, title: {fontFamily: 'serif', fontSize: 36, color: p.text, marginBottom: 16},
  body: {fontSize: 14, lineHeight: 22, color: p.muted, marginBottom: 16}, text: {fontSize: 13, lineHeight: 20, color: p.text}, caption: {fontSize: 11, lineHeight: 18, color: p.muted, marginTop: 10},
  card: {padding: 20, borderRadius: 22, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 20}, row: {flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 18}, grow: {flex: 1}, cardTitle: {fontSize: 21, fontFamily: 'serif', color: p.text, marginBottom: 8}, badge: {color: p.accent, fontSize: 9, letterSpacing: 1.2, marginBottom: 8}, config: {color: p.accent, fontSize: 12, marginBottom: 12},
  action: {backgroundColor: p.accent, padding: 16, borderRadius: 14, minHeight: 50, justifyContent: 'center', marginTop: 10}, actionText: {color: '#132C23', fontSize: 13, fontWeight: '600', textAlign: 'center'}, secondary: {backgroundColor: 'transparent', borderWidth: 1, borderColor: p.border}, secondaryText: {color: p.text}, dim: {opacity: 0.5},
  simLabel: {fontSize: 10, letterSpacing: 1.4, color: p.muted, marginTop: 24, marginBottom: 4}, response: {borderRadius: 18, padding: 20, borderWidth: 1, borderColor: p.accent, marginVertical: 16}, history: {borderBottomWidth: 1, borderBottomColor: p.border, paddingVertical: 14}, error: {backgroundColor: '#482B2B', borderRadius: 12, padding: 16, marginBottom: 16}, failure: {fontSize: 12, color: '#F1B0A8', marginTop: 12}, footer: {fontSize: 11, lineHeight: 18, color: p.muted, marginTop: 24},
});
