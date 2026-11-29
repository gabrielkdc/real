import React, {useCallback, useEffect, useState} from 'react';
import {AppState, Pressable, ScrollView, Share, StatusBar, StyleSheet, Switch, Text, TextInput, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {
  events,
  getStatus,
  microphonePermission,
  si,
  type AlertConfig,
  type AlertConfigSnapshot,
  type AlertSensitivity,
  type ProtectionMode,
  type ProtectionSnapshot,
  type SiStatus,
  type SimulationResult,
  type SimulationSignal,
} from './si';
import {palette as p} from './voiceStyles';

const modes: {id: ProtectionMode; title: string; description: string; tests: {signal: SimulationSignal; label: string}[]}[] = [
  {id: 'voice', title: 'Ayuda por voz', description: 'Reconoce auxilio, ayuda y detente con tu perfil de voz y envía alerta silenciosa en vivo.', tests: [{signal: 'voice_keyword', label: 'Simular palabra y voz compatibles'}]},
  {id: 'home', title: 'Entorno doméstico', description: 'Detecta forcejeo sostenido con el acelerómetro y permite pruebas simuladas.', tests: [{signal: 'scream', label: 'Simular grito'}, {signal: 'impact', label: 'Simular golpe'}]},
  {id: 'bicycle', title: 'Bicicleta', description: 'Detecta caída libre + impacto + giro brusco con el acelerómetro y permite simulación.', tests: [{signal: 'fall', label: 'Simular caída'}]},
];
const signalNames = {voice_keyword: 'Palabra y voz compatibles', scream: 'Grito', impact: 'Golpe', fall: 'Posible caída'};
const sensitivities: AlertSensitivity[] = ['Baja', 'Media', 'Alta'];

export default function ProtectionScreen({onOpenVoice, onBack, startupError = ''}: {onOpenVoice: () => void; onBack?: () => void; startupError?: string}) {
  const [snapshot, setSnapshot] = useState<ProtectionSnapshot | null>(null);
  const [status, setStatus] = useState<SiStatus | null>(null);
  const [alertSnap, setAlertSnap] = useState<AlertConfigSnapshot | null>(null);
  const [aliasInput, setAliasInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(startupError);
  const [result, setResult] = useState<SimulationResult | null>(null);

  const refresh = useCallback(async () => {
    const [raw, nextStatus] = await Promise.all([si.getProtectionSettings(), getStatus()]);
    setSnapshot(JSON.parse(raw));
    setStatus(nextStatus);
    if (typeof si.getAlertConfig === 'function') {
      const parsed: AlertConfigSnapshot = JSON.parse(await si.getAlertConfig());
      setAlertSnap(parsed);
      setAliasInput(prev => (prev ? prev : parsed.config.alias));
      setUrlInput(prev => (prev ? prev : parsed.config.backendUrl));
    }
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
    setBusy(true); setError(''); setNotice('');
    try { await work(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { try { await refresh(); } catch (e) { setError(String(e)); } setBusy(false); }
  };

  const toggle = (mode: ProtectionMode, enabled: boolean) => execute(async () => {
    setResult(null);
    if (mode === 'voice' && enabled && status?.hasProfile && !status.enrolling) { await microphonePermission(); }
    await si.setProtectionEnabled(mode, enabled);
  });

  const patchAlert = (patch: Partial<AlertConfig>, okMsg?: string) => execute(async () => {
    if (typeof si.updateAlertConfig !== 'function') { return; }
    await si.updateAlertConfig(JSON.stringify(patch));
    if (okMsg) { setNotice(okMsg); }
  });

  const activeEmergencyId = alertSnap?.activeEmergencyId ?? status?.activeEmergencyId ?? null;
  const chunksUploaded = alertSnap?.chunksUploaded ?? status?.chunksUploaded ?? 0;
  const listening = status?.state === 'listening';

  return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor={p.background} />
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      {onBack ? <Action secondary label="Volver al perfil" onPress={onBack} /> : null}
      <Text style={styles.eyebrow}>CHROMATAP · CONFIGURACIÓN LOCAL</Text>
      <Text accessibilityRole="header" style={styles.title}>Mis protecciones</Text>
      <Text style={styles.body}>Activa las que necesitas. Puedes combinar voz, 3 golpes en bolsillo y sensores en segundo plano incluso con pantalla apagada.</Text>
      {error ? <View accessibilityRole="alert" style={styles.error}><Text style={styles.text}>{error}</Text></View> : null}
      {notice ? <View style={styles.notice}><Text style={styles.text}>{notice}</Text></View> : null}

      {activeEmergencyId ? <View style={[styles.card, styles.activeCard]}>
        <Text style={styles.badge}>ALERTA SILENCIOSA ACTIVA</Text>
        <Text style={styles.cardTitle}>Enviando respaldo en vivo</Text>
        <Text style={styles.text}>ID: {activeEmergencyId} · Bloques de audio WAV: {chunksUploaded}</Text>
        {alertSnap?.lastAlertError ? <Text style={styles.failure}>{alertSnap.lastAlertError}</Text> : null}
        <Action label="Estoy a salvo · Finalizar alerta" disabled={busy} onPress={() => execute(async () => {
          if (typeof si.resolveActiveAlert === 'function') {
            await si.resolveActiveAlert(false);
            setNotice('Alerta finalizada correctamente.');
          }
        })} />
      </View> : null}

      {alertSnap ? <View style={styles.card}>
        <Text style={styles.badge}>ACELERÓMETRO + BACKEND EN VIVO</Text>
        <Text style={styles.cardTitle}>Código táctil (3 golpes) y Central</Text>
        <Text style={styles.body}>Da 3 golpes rítmicos en el bolsillo (con pausa de 1 s al terminar). Funciona con la pantalla apagada mientras el monitoreo está activo.</Text>
        <Action
          secondary={!alertSnap.config.tactile3Tap}
          disabled={busy}
          label={alertSnap.config.tactile3Tap ? '3 golpes en bolsillo: ACTIVADO' : '3 golpes en bolsillo: PAUSADO'}
          onPress={() => patchAlert({tactile3Tap: !alertSnap.config.tactile3Tap})}
        />
        <Text style={styles.simLabel}>SENSIBILIDAD DEL BOLSILLO</Text>
        <View style={styles.segmentRow}>
          {sensitivities.map(level => {
            const selected = alertSnap.config.sensitivity === level;
            return <Pressable
              key={level}
              disabled={busy}
              onPress={() => patchAlert({sensitivity: level}, `Sensibilidad ajustada a ${level}`)}
              style={[styles.segmentBtn, selected && styles.segmentBtnActive]}
            >
              <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{level}</Text>
            </Pressable>;
          })}
        </View>
        <Action
          disabled={busy || status?.state === 'starting'}
          label={listening ? 'Detener monitoreo en segundo plano' : 'Activar monitoreo en bolsillo'}
          onPress={() => execute(async () => {
            if (listening) {
              await si.stopListening();
            } else {
              await microphonePermission();
              await si.startListening();
            }
          })}
        />
        <Text style={styles.simLabel}>ID PROPIO DE ESTE TELÉFONO</Text>
        <View style={styles.idBox}>
          <Text selectable style={styles.idText}>{alertSnap.userId ?? 'Generando…'}</Text>
        </View>
        <Action secondary disabled={busy || !alertSnap.userId} label="Copiar ID de este teléfono" onPress={() => execute(async () => {
          if (typeof si.copyDeviceId === 'function') {
            const id = await si.copyDeviceId();
            setNotice(`ID copiado al portapapeles: ${id}`);
          } else if (alertSnap.userId) {
            await Share.share({message: alertSnap.userId}).catch(() => {});
          }
        })} />
        <Text style={styles.simLabel}>SERVIDOR Y ALIAS (CENTRAL + TELEGRAM)</Text>
        <TextInput
          value={aliasInput}
          onChangeText={setAliasInput}
          placeholder="Tu nombre o alias (ej. María G.)"
          placeholderTextColor={p.muted}
          style={styles.input}
        />
        <TextInput
          value={urlInput}
          onChangeText={setUrlInput}
          placeholder="https://165-22-152-237.nip.io"
          placeholderTextColor={p.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Action secondary disabled={busy} label="Guardar y probar servidor" onPress={() => execute(async () => {
          if (typeof si.updateAlertConfig === 'function') {
            await si.updateAlertConfig(JSON.stringify({alias: aliasInput, backendUrl: urlInput}));
          }
          if (typeof si.checkBackendHealth === 'function') {
            const ok = await si.checkBackendHealth(urlInput);
            setNotice(ok ? 'Servidor conectado (OK) y perfil guardado.' : 'Guardado, pero el servidor no respondió.');
          }
        })} />
        <Action disabled={busy} label="Invitar contacto / jueces por Telegram" onPress={() => execute(async () => {
          if (typeof si.createTelegramInvite !== 'function') { return; }
          const inv = JSON.parse(await si.createTelegramInvite());
          const link = String(inv.deep_link ?? '');
          setInviteLink(link);
          setNotice('Enlace de Telegram listo para compartir.');
          if (link) {
            await Share.share({message: `Únete como contacto de confianza en ChromaTap: ${link}`}).catch(() => {});
          }
        })} />
        {inviteLink ? <Text selectable style={styles.caption}>Enlace Telegram: {inviteLink}</Text> : null}
        <Action secondary disabled={busy} label="Enviar alerta de prueba real (Central + Telegram)" onPress={() => execute(async () => {
          if (typeof si.triggerManualAlert !== 'function') { return; }
          await si.triggerManualAlert();
          setNotice('Alerta de prueba enviada al servidor, Telegram y simulador IoT.');
        })} />
      </View> : null}

      {!snapshot ? <Action label={busy ? 'Cargando…' : 'Volver a cargar configuración'} disabled={busy} onPress={() => execute(refresh)} /> : modes.map(mode => {
        const enabled = snapshot.settings[mode.id];
        return <View key={mode.id} style={styles.card}>
          <View style={styles.row}><View style={styles.grow}><Text accessibilityRole="header" style={styles.cardTitle}>{mode.title}</Text><Text style={styles.badge}>{mode.id === 'voice' ? 'DETECCIÓN REAL POR VOZ' : 'ACELERÓMETRO + SIMULACIÓN'}</Text></View>
            <Switch accessibilityLabel={`Activar ${mode.title}`} accessibilityState={{checked: enabled, disabled: busy}} disabled={busy} value={enabled} onValueChange={value => toggle(mode.id, value)} trackColor={{false: '#43545B', true: '#51816B'}} thumbColor={enabled ? p.accent : p.muted} />
          </View>
          <Text style={styles.body}>{mode.description}</Text>
          <Text style={styles.config}>{enabled ? 'Activada en configuración' : 'Desactivada en configuración'}</Text>
          {mode.id === 'voice' ? <>
            <Text accessibilityLiveRegion="polite" style={styles.text}>{!status?.hasProfile ? 'Requiere registrar tu voz' : !enabled ? 'Micrófono detenido por configuración' : status.state === 'listening' ? 'Escuchando palabras clave' : status.state === 'starting' ? 'Preparando el micrófono…' : status.enrolling ? 'Registro de voz en curso' : 'El micrófono no está escuchando'}</Text>
            {enabled && status?.state === 'error' ? <Text style={styles.failure}>{status.message}</Text> : null}
            <Action label="Probar voz" disabled={busy} onPress={onOpenVoice} />
            <Text style={styles.caption}>La prueba real usa tu micrófono y tu perfil. Al confirmarse tu voz, dispara la alerta silenciosa al servidor.</Text>
          </> : null}
          <Text style={styles.simLabel}>PRUEBAS SIMULADAS</Text>
          {mode.tests.map(test => <Action key={test.signal} secondary label={test.label} disabled={busy} onPress={() => execute(async () => {
            setResult(JSON.parse(await si.simulateProtectionEvent(mode.id, test.signal)));
          })} />)}
      {result?.mode === mode.id ? <View accessibilityLiveRegion="polite" style={styles.response}><Text style={styles.badge}>RESULTADO SIMULADO</Text><Text style={styles.cardTitle}>{result.outcome === 'would_respond' ? 'Respondería' : 'Ignorado: protección desactivada'}</Text><Text style={styles.text}>{signalNames[result.signal]} · {modes.find(candidate => candidate.id === result.mode)?.title}</Text><Text style={styles.caption}>No se emitió una activación real ni se envió una alerta.</Text></View> : null}
        </View>;
      })}

      {snapshot?.simulations.length ? <View><Text style={styles.simLabel}>HISTORIAL · SOLO SIMULACIONES</Text>{[...snapshot.simulations].reverse().slice(0, 10).map((item, i) => <View key={`${item.timestamp}-${i}`} style={styles.history}><Text style={styles.text}>{signalNames[item.signal]} · {item.outcome === 'would_respond' ? 'Respondería' : 'Ignorado: protección desactivada'}</Text><Text style={styles.caption}>{modes.find(mode => mode.id === item.mode)?.title} · {new Date(item.timestamp).toLocaleString('es-MX')}</Text></View>)}</View> : null}
      <Text style={styles.footer}>Detección 100% on-device. Ningún audio sale del celular antes de confirmarse una alerta real.</Text>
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
  card: {padding: 20, borderRadius: 22, backgroundColor: p.surface, borderWidth: 1, borderColor: p.border, marginBottom: 20},
  activeCard: {borderColor: '#EF4444'},
  row: {flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 18}, grow: {flex: 1}, cardTitle: {fontSize: 21, fontFamily: 'serif', color: p.text, marginBottom: 8}, badge: {color: p.accent, fontSize: 9, letterSpacing: 1.2, marginBottom: 8}, config: {color: p.accent, fontSize: 12, marginBottom: 12},
  action: {backgroundColor: p.accent, padding: 16, borderRadius: 14, minHeight: 50, justifyContent: 'center', marginTop: 10}, actionText: {color: '#132C23', fontSize: 13, fontWeight: '600', textAlign: 'center'}, secondary: {backgroundColor: 'transparent', borderWidth: 1, borderColor: p.border}, secondaryText: {color: p.text}, dim: {opacity: 0.5},
  simLabel: {fontSize: 10, letterSpacing: 1.4, color: p.muted, marginTop: 18, marginBottom: 6}, response: {borderRadius: 18, padding: 20, borderWidth: 1, borderColor: p.accent, marginVertical: 16}, history: {borderBottomWidth: 1, borderBottomColor: p.border, paddingVertical: 14},
  error: {backgroundColor: '#482B2B', borderRadius: 12, padding: 16, marginBottom: 16},
  notice: {backgroundColor: '#1E3A2F', borderRadius: 12, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: '#51816B'},
  failure: {fontSize: 12, color: '#F1B0A8', marginTop: 12}, footer: {fontSize: 11, lineHeight: 18, color: p.muted, marginTop: 24},
  segmentRow: {flexDirection: 'row', gap: 8, marginTop: 4, marginBottom: 6},
  segmentBtn: {flex: 1, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: p.border, alignItems: 'center'},
  segmentBtnActive: {backgroundColor: p.accent, borderColor: p.accent},
  segmentText: {color: p.text, fontSize: 12, fontWeight: '600'},
  segmentTextActive: {color: '#132C23'},
  input: {borderWidth: 1, borderColor: p.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, color: p.text, fontSize: 13, marginTop: 8, backgroundColor: p.background},
  idBox: {borderWidth: 1, borderColor: p.border, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: p.background, marginTop: 4},
  idText: {color: p.accent, fontSize: 14, fontWeight: '700', letterSpacing: 0.6},
});
