import React, {useCallback, useEffect, useState} from 'react';
import {Alert, AppState, Pressable, ScrollView, StatusBar, StyleSheet, Text, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {events, getStatus, microphonePermission, prompts, si, type SiStatus} from './si';

const initial: SiStatus = {state: 'stopped', message: 'Preparando tu espacio', hasProfile: false, enrolling: false, samples: 0, evaluations: []};
const outcomeNames = {confirmed: 'Activación confirmada', rejected: 'Otra voz', doubtful: 'Voz no concluyente'};

export default function VoiceLab({onBack}: {onBack?: () => void}) {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [error, setError] = useState('');
  const [voice, setVoice] = useState<SiStatus['voice']>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  const refresh = useCallback(async () => {
    try { const next = await getStatus(); setStatus(next); setVoice(next.voice); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar el perfil'); }
  }, []);
  useEffect(() => {
    refresh();
    const subscriptions = [
      events.addListener('SiStatus', () => refresh()),
      events.addListener('SiEvaluation', () => refresh()),
      AppState.addEventListener('change', state => { if (state === 'active') { refresh(); } }),
    ];
    return () => subscriptions.forEach(item => item.remove());
  }, [refresh]);
  useEffect(() => {
    if (!recording) { return; }
    const timer = setInterval(() => setRemaining(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [recording]);
  const execute = async (work: () => Promise<unknown>) => {
    if (busy) { return; }
    setBusy(true); setError('');
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación'); }
    finally { setBusy(false); setRecording(false); await refresh(); }
  };
  const begin = () => Alert.alert('Tu voz se queda contigo',
    'Guardaremos un único perfil cifrado en este celular. Las grabaciones se procesan localmente y se descartan. Puedes eliminar el perfil. Si ya tienes uno, se reemplazará solo cuando termines el registro nuevo.', [
      {text: 'Ahora no', style: 'cancel'},
      {text: 'Acepto y continúo', onPress: () => execute(async () => {
        await microphonePermission(); await si.beginEnrollment(true);
      })},
    ]);
  const active = status.state === 'listening';
  const prompt = prompts[status.samples];
  const recent = active && voice && now - voice.timestamp < 3500 ? voice.outcome : 'silent';
  const micColor = recent === 'confirmed' ? '#22C55E' : recent === 'doubtful' ? '#F59E0B' : recent === 'rejected' ? '#EF4444' : '#94A3B8';
  const micLabel = recent === 'confirmed' ? 'Tu voz detectada' : recent === 'doubtful' ? 'Voz dudosa' : recent === 'rejected' ? 'Otra voz detectada' : active ? 'Micrófono activo · esperando «auxilio»' : 'Micrófono detenido';
  return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor="#102A29" />
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.header}><Text style={styles.brand}>Prueba de voz</Text>{onBack ? <Pressable accessibilityRole="button" disabled={busy} onPress={onBack}><Text style={styles.tag}>VOLVER</Text></Pressable> : null}</View>
      <Text style={styles.eyebrow}>PROTECCIÓN POR VOZ · PROTOTIPO</Text>
      <Text accessibilityRole="header" style={styles.title}>Registra y prueba.</Text>
      <Text style={styles.intro}>Di «auxilio» y deja una pausa. Solo al detectar esa palabra compararemos la voz: verde si coincide, rojo si no coincide y ámbar si el resultado es dudoso. Otras palabras no cambian el indicador.</Text>
      <View style={styles.status}>
        <View accessibilityRole="image" accessibilityLabel={micLabel} style={styles.mic}>
          <View style={[styles.micBody, {backgroundColor: micColor}]} />
          <View style={[styles.micArc, {borderColor: micColor}]} />
          <View style={[styles.micStem, {backgroundColor: micColor}]} />
        </View>
        <View style={styles.grow}><Text style={styles.statusTitle}>{active ? 'Escucha activa' : status.state === 'starting' ? 'Iniciando escucha' : status.enrolling ? 'Registro de voz' : 'Escucha detenida'}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.muted}>{micLabel}</Text></View>
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {status.enrolling ? <View style={styles.card}>
        <Text style={styles.cardLabel}>TU PERFIL / {Math.min(status.samples + 1, 9)} DE 9</Text>
        <View style={styles.steps}>{prompts.map((_, i) => <View key={i} style={[styles.step, i < status.samples && styles.stepDone]} />)}</View>
        {prompt ? <>
          <Text style={styles.instruction}>{'soft' in prompt && prompt.soft ? 'Con voz suave, sin forzarla' : 'Con tu voz natural'}</Text>
          <Text style={styles.phrase}>«{prompt.text}»</Text>
          <Text style={styles.cardBody}>Busca un lugar tranquilo. Pulsa grabar y comienza a hablar. La captura termina sola.</Text>
          <Button disabled={busy} title={recording ? `Grabando · ${remaining} s` : `Grabar · ${prompt.seconds} s`} onPress={() => execute(async () => {
            setRemaining(prompt.seconds); setRecording(true); await si.captureSample();
          })} />
        </> : <>
          <Text style={styles.phrase}>Tu perfil está listo.</Text>
          <Button disabled={busy} title="Guardar perfil y escuchar" onPress={() => execute(async () => {
            await si.finishEnrollment(); await si.startListening();
          })} />
        </>}
        <Button secondary disabled={busy} title="Cancelar registro" onPress={() => execute(async () => { await si.cancelEnrollment(); if (status.hasProfile) { await si.startListening(); } })} />
      </View> : <View style={styles.card}>
        <Text style={styles.cardLabel}>01 / TU PERFIL</Text>
        <Text style={styles.cardTitle}>{status.hasProfile ? 'Una voz registrada.' : 'Primero, conozcamos tu voz.'}</Text>
        <Text style={styles.cardBody}>{status.hasProfile ? 'Este celular reconoce un solo perfil. Puedes actualizarlo cuando lo necesites.' : 'Tres frases y seis repeticiones de «auxilio». El audio original no se conserva.'}</Text>
        {status.hasProfile ? <Button disabled={busy || status.state === 'starting'} title={active ? 'Detener escucha' : 'Activar escucha'} onPress={() => execute(async () => {
          if (active) { await si.stopListening(); } else { await microphonePermission(); await si.startListening(); }
        })} /> : null}
        <Button secondary={status.hasProfile} disabled={busy || status.state === 'starting'} title={status.hasProfile ? 'Volver a registrar mi voz' : 'Registrar mi voz'} onPress={begin} />
        {status.hasProfile ? <Button secondary disabled={busy} title="Eliminar perfil y resultados" onPress={() => Alert.alert('Eliminar perfil', 'La escucha se detendrá y se borrarán el perfil y las evaluaciones de este celular.', [
          {text: 'Conservar', style: 'cancel'}, {text: 'Eliminar', style: 'destructive', onPress: () => execute(() => si.deleteProfile())},
        ])} /> : null}
      </View>}
      <Text style={styles.section}>PRUEBAS DE «AUXILIO»</Text>
      <Text style={styles.muted}>Conserva el perfil de la primera persona. Túrnense diciendo «auxilio» con una pausa entre intentos. No vuelvan a registrar el perfil al cambiar de persona.</Text>
      {status.evaluations.length ? [...status.evaluations].reverse().slice(0, 10).map((item, i) => <View key={`${item.timestamp}-${i}`} style={styles.evaluation}>
        <Text style={styles.result}>{outcomeNames[item.outcome]}</Text>
        <Text style={styles.muted}>{new Date(item.timestamp).toLocaleString('es-MX')}</Text>
      </View>) : <Text style={styles.empty}>Todavía no hay detecciones.</Text>}
      <View style={styles.footer}><Text style={styles.footTitle}>Una primera prueba, con límites claros.</Text>
        <Text style={styles.footText}>Esta versión solo registra resultados internos. No llama ni envía alertas. Una voz dudosa no activa el evento confirmado. La escucha necesita permisos y una notificación de Android; si el sistema la detiene, tendrás que reactivarla.</Text>
      </View>
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
function Button({title, onPress, disabled, secondary}: {title: string; onPress: () => void; disabled?: boolean; secondary?: boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled: !!disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, secondary && styles.secondary, (disabled || pressed) && styles.dim]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
  </Pressable>;
}
const styles = StyleSheet.create({
  mic: {width: 32, height: 40, alignItems: 'center'},
  micBody: {width: 12, height: 23, borderRadius: 8},
  micArc: {position: 'absolute', top: 11, width: 24, height: 20, borderWidth: 3, borderTopWidth: 0, borderBottomLeftRadius: 14, borderBottomRightRadius: 14},
  micStem: {position: 'absolute', top: 30, width: 3, height: 8},
  safe: {flex: 1, backgroundColor: '#0B0F14'}, page: {padding: 24, paddingBottom: 40},
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24},
  brand: {color: '#F3EFE4', fontSize: 21, fontFamily: 'serif'}, tag: {color: '#AEBAC9', fontSize: 10, letterSpacing: 1.5},
  eyebrow: {color: '#AEC9B0', fontSize: 10, letterSpacing: 1.7, marginBottom: 16},
  title: {color: '#F3EFE4', fontSize: 32, lineHeight: 38, fontFamily: 'serif'},
  intro: {color: '#AEBAC9', fontSize: 16, lineHeight: 25, marginTop: 20, marginBottom: 28},
  status: {flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 20, borderTopWidth: 1, borderTopColor: '#39504B'},
  dot: {width: 12, height: 12, borderRadius: 6, backgroundColor: '#869790'}, dotActive: {backgroundColor: '#C5DF91'}, grow: {flex: 1},
  statusTitle: {color: '#F3EFE4', fontSize: 16, marginBottom: 4}, muted: {color: '#AEBAC9', fontSize: 12, lineHeight: 18},
  card: {backgroundColor: '#F3EFE4', borderRadius: 4, padding: 22, marginTop: 12, marginBottom: 32},
  cardLabel: {color: '#50625B', fontSize: 10, letterSpacing: 1.8, marginBottom: 22},
  cardTitle: {color: '#0B0F14', fontSize: 28, fontFamily: 'serif', marginBottom: 12},
  cardBody: {color: '#43554D', fontSize: 14, lineHeight: 22, marginBottom: 20},
  button: {minHeight: 52, justifyContent: 'center', alignItems: 'center', padding: 14, backgroundColor: '#173C33', borderRadius: 3, marginTop: 8},
  buttonText: {color: '#F3EFE4', fontSize: 14, fontWeight: '600', textAlign: 'center'}, secondary: {backgroundColor: 'transparent', borderWidth: 1, borderColor: '#85958A'},
  secondaryText: {color: '#173C33'}, dim: {opacity: 0.5}, error: {color: '#FFD0B6', lineHeight: 21, marginVertical: 12},
  steps: {flexDirection: 'row', gap: 5, marginBottom: 24}, step: {height: 4, flex: 1, backgroundColor: '#D6D9CC'}, stepDone: {backgroundColor: '#376D49'},
  instruction: {color: '#50625B', fontSize: 13}, phrase: {fontFamily: 'serif', fontSize: 28, color: '#0B0F14', marginVertical: 18},
  section: {color: '#AEC9B0', fontSize: 10, letterSpacing: 1.8}, empty: {color: '#AEBAC9', marginVertical: 20, fontSize: 14},
  evaluation: {paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#39504B'}, result: {color: '#F3EFE4', fontSize: 15, marginBottom: 4},
  footer: {marginTop: 32, paddingTop: 24, borderTopWidth: 1, borderTopColor: '#39504B'}, footTitle: {color: '#F3EFE4', fontFamily: 'serif', fontSize: 20, marginBottom: 12},
  footText: {color: '#AEBAC9', lineHeight: 21, fontSize: 12},
});
