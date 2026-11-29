import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, AppState, Pressable, ScrollView, StatusBar, Text, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {palette, styles} from './voiceStyles';
import {events, getStatus, microphonePermission, prompts, si, type SiStatus} from './si';

const initial: SiStatus = {state: 'stopped', message: 'Preparando tu espacio', hasProfile: false, enrolling: false, samples: 0, evaluations: []};
const outcomeNames = {confirmed: 'Activación confirmada', rejected: 'Otra voz', doubtful: 'Voz no concluyente'};
const reasonLabels: Record<string, string> = {
  voice_match: 'Coincidencia de voz',
  ambiguous_voice: 'Similitud intermedia',
  different_voice: 'Perfil distinto',
  insufficient_audio: 'Audio muy corto o bajo',
};
function formatEvaluationDetail(keyword: string | undefined, similarity: number | null | undefined, reason?: string) {
  const parts = [`«${keyword ?? 'auxilio'}»`];
  if (typeof similarity === 'number' && Number.isFinite(similarity)) {
    parts.push(`${Math.round(similarity * 100)}%`);
  }
  if (reason && reasonLabels[reason]) {
    parts.push(reasonLabels[reason]);
  }
  return parts.join(' · ');
}

export default function VoiceLab({onBack, onOpenProtections}: {onBack?: () => void; onOpenProtections?: () => void}) {
  const [status, setStatus] = useState(initial);
  const scroll = useRef<ScrollView>(null);
  const cardTop = useRef(0);
  useEffect(() => {
    scroll.current?.scrollTo({y: status.enrolling ? Math.max(0, cardTop.current - 16) : 0, animated: true});
  }, [status.enrolling, status.samples]);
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
  const voiceEnabled = status.protections?.voice !== false;
  const prompt = prompts[status.samples];
  const recent = active && voice && now - voice.timestamp < 3500 ? voice.outcome : 'silent';
  const micColor = recent === 'confirmed' ? '#22C55E' : recent === 'doubtful' ? '#F59E0B' : recent === 'rejected' ? '#EF4444' : '#94A3B8';
  const micLabel = recent === 'confirmed' ? 'Tu voz detectada' : recent === 'doubtful' ? 'Voz dudosa' : recent === 'rejected' ? 'Otra voz detectada' : active ? 'Micrófono activo · esperando palabra clave' : 'Micrófono detenido';
  const phase = status.samples < 3 ? 'Frases naturales' : status.samples < 6 ? 'Tu palabra clave' : 'Con voz suave';
  const progress = status.samples / prompts.length;
  return <SafeAreaProvider><SafeAreaView style={styles.safe}>
    <StatusBar barStyle="light-content" backgroundColor={palette.background} />
    <ScrollView ref={scroll} contentContainerStyle={styles.page}>
      <View style={styles.header}>
        {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="VOLVER" disabled={busy} onPress={onBack} style={styles.back}><Text style={styles.backText}>‹</Text><Text style={styles.backLabel}>VOLVER</Text></Pressable> : <Text style={styles.backLabel}>CHROMATAP</Text>}
        <View style={styles.localBadge}><View style={styles.localDot} /><Text style={styles.localText}>Solo en tu celular</Text></View>
      </View>
      {onOpenProtections ? <Button secondary title="Mis protecciones" disabled={busy} onPress={onOpenProtections} /> : null}
      <Text style={styles.eyebrow}>TU VOZ, TU PERFIL</Text>
      <Text accessibilityRole="header" style={styles.title}>{status.enrolling ? prompt ? 'Una muestra.' + '\n' + 'Un paso más.' : 'Ya casi está.' : status.hasProfile ? 'Tu voz está lista.' : 'Empecemos' + '\n' + 'por tu voz.'}</Text>
      <Text style={styles.intro}>{status.enrolling ? prompt ? 'Lee el texto a tu ritmo. Te acompañamos, una grabación a la vez.' : 'Completaste todas las muestras. Guarda tu perfil para empezar a probarlo.' : status.hasProfile ? 'Un único perfil en este celular. Di una de tus palabras clave para comprobar si reconoce tu voz.' : 'Unas grabaciones cortas para reconocer tu voz al pedir ayuda. Sin conexión y sin guardar el audio original.'}</Text>
      {error ? <View accessibilityRole="alert" style={styles.errorBox}><Text style={styles.errorTitle}>Vamos a intentarlo de nuevo</Text><Text style={styles.error}>{error}</Text><Text style={styles.errorHint}>{status.enrolling ? 'Las muestras aceptadas siguen guardadas durante este registro.' : 'Revisa el mensaje antes de volver a intentarlo.'}</Text></View> : null}
      {status.enrolling ? <View style={styles.card} onLayout={event => {
        cardTop.current = event.nativeEvent.layout.y;
        scroll.current?.scrollTo({y: Math.max(0, cardTop.current - 16), animated: true});
      }}>
        <View style={styles.row}><Text style={styles.cardLabel}>{prompt ? phase.toUpperCase() : 'REGISTRO COMPLETO'}</Text><Text style={styles.count}>{status.samples} / {prompts.length}</Text></View>
        <View accessibilityRole="progressbar" accessibilityValue={{min: 0, max: prompts.length, now: status.samples}} style={styles.track}><View style={[styles.fill, {width: `${progress * 100}%`}]} /></View>
        <View style={styles.steps}>{['Frases', 'Auxilio', 'Voz suave'].map((text, i) => <Text key={text} style={[styles.phase, status.samples >= i * 3 && styles.phaseActive]}>{text}</Text>)}</View>
        {prompt ? <>
          <Text style={styles.instruction}>{'soft' in prompt && prompt.soft ? 'Dilo suavemente, sin susurrar ni forzar la voz' : 'Dilo con tu voz natural'}</Text>
          <View style={styles.phraseBox}><Text style={styles.quote}>“</Text><Text style={styles.phrase}>{prompt.text}</Text><Text style={styles.readHint}>{status.samples < 3 ? 'Lee la frase completa' : 'Di la palabra una sola vez'}</Text></View>
          <View style={styles.recordMeta}>
            {recording ? <ActivityIndicator color={palette.accent} /> : <View style={styles.smallDot} />}
            <Text accessibilityLiveRegion="polite" style={styles.recordLabel}>{recording ? remaining > 0 ? `Te escuchamos · ${remaining} s` : 'Revisando la muestra…' : `Muestra ${status.samples + 1} de ${prompts.length} · ${prompt.seconds} segundos`}</Text>
          </View>
          <Button disabled={busy} title={recording ? remaining > 0 ? `Grabando · ${remaining} s` : 'Revisando muestra…' : `Grabar · ${prompt.seconds} s`} onPress={() => execute(async () => {
            setRemaining(prompt.seconds); setRecording(true); await si.captureSample();
          })} />
          <Text style={styles.helper}>Pulsa grabar y empieza a hablar. La captura termina sola.</Text>
        </> : <>
          <View style={styles.completeMark}><Text style={styles.check}>✓</Text></View>
          <Text style={styles.cardTitle}>Nueve muestras. Una sola voz.</Text>
          <Text style={styles.body}>Tu perfil está listo para guardarse. Después podrás probar «auxilio» con tu voz y con otra persona.</Text>
          <Button disabled={busy} title={busy ? 'Guardando perfil…' : voiceEnabled ? 'Guardar perfil y escuchar' : 'Guardar perfil'} onPress={() => execute(async () => { await si.finishEnrollment(); if (voiceEnabled) { await si.startListening(); } })} />
        </>}
        <Button secondary disabled={busy} title="Cancelar registro" onPress={() => execute(async () => { await si.cancelEnrollment(); if (status.hasProfile && voiceEnabled) { await si.startListening(); } })} />
      </View> : !status.hasProfile ? <View style={styles.card}>
        <View style={styles.heroMark}><WaveMark /></View>
        <Text style={styles.cardTitle}>Un minuto para conocerte.</Text>
        <Text style={styles.body}>Busca un lugar tranquilo y mantén el celular cerca, sin tapar el micrófono.</Text>
        <Button disabled={busy} title={busy ? 'Preparando registro…' : 'Registrar mi voz'} onPress={begin} />
        <Text style={styles.helper}>9 muestras · aproximadamente 1 minuto</Text>
        <View style={styles.checklist}>
          {[['01', 'Lee tres frases', 'Con tu voz de todos los días.'], ['02', 'Di «auxilio»', 'Tres veces normal y tres con voz suave.'], ['03', 'Guarda y prueba', 'Un solo perfil, siempre en este celular.']].map(([number, title, detail]) => <View key={number} style={styles.checkRow}><Text style={styles.ordinal}>{number}</Text><View style={styles.grow}><Text style={styles.itemTitle}>{title}</Text><Text style={styles.muted}>{detail}</Text></View></View>)}
        </View>
      </View> : <>
        <View style={styles.profileCard}>
          <View style={styles.row}><View style={styles.profileMark}><WaveMark small /></View><View style={styles.grow}><Text style={styles.itemTitle}>Mi perfil de voz</Text><Text style={styles.muted}>Un perfil · guardado en este celular</Text></View><Text style={styles.saved}>✓</Text></View>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardLabel}>PRUEBA DE PALABRA CLAVE</Text>
          <View style={styles.micCircle}><View accessibilityRole="image" accessibilityLabel={micLabel} style={styles.mic}>
            <View style={[styles.micBody, {backgroundColor: micColor}]} /><View style={[styles.micArc, {borderColor: micColor}]} /><View style={[styles.micStem, {backgroundColor: micColor}]} />
          </View></View>
          <Text accessibilityLiveRegion="polite" style={styles.micTitle}>{micLabel}</Text>
          <View style={styles.keywords}>{(status.keywords ?? ['auxilio', 'ayuda', 'detente']).map(word => <View key={word} style={styles.keyword}><Text style={styles.keywordText}>{word}</Text></View>)}</View>
          {recent !== 'silent' && voice?.keyword ? <Text style={styles.detected}>Palabra detectada: {formatEvaluationDetail(voice.keyword, voice.similarity, voice.reason)}</Text> : null}
          <Text style={styles.bodyCenter}>{active ? 'Di cualquiera de estas palabras y deja una pausa. Solo entonces comparamos la voz.' : status.state === 'starting' ? 'Preparando el micrófono. Espera un momento.' : 'Activa el micrófono para comenzar la prueba.'}</Text>
          <Button disabled={!voiceEnabled || busy || status.state === 'starting'} title={!voiceEnabled ? 'Voz desactivada en Mis protecciones' : active ? 'Detener escucha' : 'Activar escucha'} onPress={() => execute(async () => { if (active) { await si.stopListening(); } else { await microphonePermission(); await si.startListening(); } })} />
          <View style={styles.legend}>{[['#22C55E', 'Coincide'], ['#EF4444', 'Otra voz'], ['#F59E0B', 'Dudosa']].map(([color, label]) => <View key={label} style={styles.legendItem}><View style={[styles.legendDot, {backgroundColor: color}]} /><Text style={styles.muted}>{label}</Text></View>)}</View>
        </View>
        <View style={styles.tip}><Text style={styles.tipTitle}>¿Lo probamos entre dos?</Text><Text style={styles.muted}>Conserva tu perfil y túrnense diciendo la misma palabra clave. No vuelvas a registrar la voz al cambiar de persona.</Text></View>
        {status.evaluations.length ? <View style={styles.history}><Text style={styles.cardLabel}>ÚLTIMAS PRUEBAS</Text>{[...status.evaluations].reverse().slice(0, 5).map((item, i) => <View key={`${item.timestamp}-${i}`} style={styles.evaluation}><View style={styles.grow}><Text style={styles.itemTitle}>{outcomeNames[item.outcome]}</Text><Text style={styles.muted}>{formatEvaluationDetail(item.keyword, item.similarity, item.reason)}</Text><Text style={styles.muted}>{new Date(item.timestamp).toLocaleString('es-MX')}</Text></View><Text style={styles.resultIcon}>{item.outcome === 'confirmed' ? '✓' : item.outcome === 'rejected' ? '×' : '?'}</Text></View>)}</View> : null}
        <Button secondary disabled={busy || status.state === 'starting'} title="Volver a registrar mi voz" onPress={begin} />
        <Pressable accessibilityRole="button" disabled={busy} style={styles.delete} onPress={() => Alert.alert('Eliminar perfil', 'La escucha se detendrá y se borrarán el perfil y las evaluaciones de este celular.', [{text: 'Conservar', style: 'cancel'}, {text: 'Eliminar', style: 'destructive', onPress: () => execute(() => si.deleteProfile())}])}><Text style={styles.deleteText}>Eliminar perfil y resultados</Text></Pressable>
      </>}
      <View style={styles.footer}><Text style={styles.footerTitle}>Tu voz se queda contigo.</Text><Text style={styles.footText}>El perfil se guarda cifrado. Puedes eliminarlo cuando quieras. Esta prueba no llama ni envía alertas; los resultados todavía son experimentales.</Text></View>
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
function WaveMark({small = false}: {small?: boolean}) {
  return <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.wave}>{[12, 24, 38, 28, 16].map((height, i) => <View key={i} style={[styles.waveBar, {height: small ? height * 0.6 : height}]} />)}</View>;
}
function Button({title, onPress, disabled, secondary}: {title: string; onPress: () => void; disabled?: boolean; secondary?: boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled: !!disabled}} disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, secondary && styles.secondary, (disabled || pressed) && styles.dim]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}
