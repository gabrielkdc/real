import React, {memo, useEffect, useRef, useState} from 'react';
import {AppState, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View} from 'react-native';
import {SafeAreaProvider, SafeAreaView} from 'react-native-safe-area-context';
import {colors, createGame, HEIGHT, move, step, WIDTH} from './tetris';

export default function PastelTetris({onOpenVoice, concealed = false}: {onOpenVoice: () => void; concealed?: boolean}) {
  const [game, setGame] = useState(createGame);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const taps = useRef(0);
  const {width, height} = useWindowDimensions();
  const cellSize = Math.max(10, Math.floor(Math.min((width - 72) / WIDTH, (height - 330) / HEIGHT, 25)));
  const level = Math.floor(game.lines / 5) + 1;
  useEffect(() => {
    if (concealed) { setPlaying(false); taps.current = 0; }
  }, [concealed]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') { setPlaying(false); taps.current = 0; }
    });
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!playing || game.over || concealed) { return; }
    const timer = setInterval(() => setGame(current => step(current)), Math.max(180, 850 - (level - 1) * 70));
    return () => clearInterval(timer);
  }, [playing, game.over, level, concealed]);
  const control = (direction: 'left' | 'right' | 'rotate' | 'down') => {
    if (direction === 'right') {
      taps.current += 1;
      if (taps.current === 7) {
        taps.current = 0; setPlaying(false); onOpenVoice(); return;
      }
    } else { taps.current = 0; }
    if (!playing || game.over) { return; }
    setGame(current => direction === 'down' ? step(current) : move(current, direction === 'left' ? -1 : direction === 'right' ? 1 : 0, direction === 'rotate'));
  };
  const cells = game.board.map(row => [...row]);
  if (!game.over) {
    game.piece.cells.forEach((row, dy) => row.forEach((value, dx) => {
      if (value) { cells[game.piece.y + dy][game.piece.x + dx] = game.piece.color; }
    }));
  }
  return <SafeAreaProvider><SafeAreaView style={s.safe}>
    <StatusBar barStyle="dark-content" backgroundColor="#FAF7F0" />
    <ScrollView contentContainerStyle={s.page}>
      <View style={s.header}><View><Text style={s.brand}>ChromaTap</Text><Text style={s.subtitle}>Un bloque a la vez.</Text></View><View style={s.level}><Text style={s.levelText}>NIVEL {level}</Text></View></View>
      <View style={s.stats}><View><Text style={s.label}>PUNTOS</Text><Text style={s.score}>{String(game.score).padStart(4, '0')}</Text></View><View><Text style={s.label}>LÍNEAS</Text><Text style={s.score}>{game.lines}</Text></View><View><Text style={s.label}>SIGUIENTE</Text><View accessible accessibilityLabel="Siguiente pieza" style={s.preview}>{game.next.cells.map((row, y) => <View key={y} style={s.row}>{row.map((value, x) => <View key={x} style={[s.mini, value ? {backgroundColor: colors[game.next.color - 1]} : s.clear]} />)}</View>)}</View></View></View>
      <View style={s.frame}>
        <Board cells={cells} size={cellSize} />
        {!playing || game.over ? <View style={s.overlay}><View style={s.message}><Text style={s.messageTitle}>{game.over ? 'Buen intento.' : started ? 'A tu ritmo.' : 'Haz espacio.'}</Text><Text style={s.messageText}>{game.over ? `${game.score} puntos · ¿Otra partida?` : started ? 'Tu partida está en pausa.' : 'Gira, acomoda y completa líneas.'}</Text></View></View> : null}
      </View>
      <Pressable accessibilityRole="button" style={({pressed}) => [s.play, pressed && s.pressed]} onPress={() => {
        taps.current = 0;
        if (game.over) { setGame(createGame()); }
        setStarted(true); setPlaying(value => game.over ? true : !value);
      }}><Text style={s.playText}>{game.over ? 'Volver a jugar' : playing ? 'Pausar' : started ? 'Continuar' : 'Jugar'}</Text></Pressable>
      <View style={s.controls}>{([['left', '←', 'Mover a la izquierda'], ['rotate', '↻', 'Girar pieza'], ['down', '↓', 'Bajar pieza'], ['right', '→', 'Mover a la derecha']] as const).map(([direction, symbol, label]) => <Pressable key={direction} accessibilityRole="button" accessibilityLabel={label} onPress={() => control(direction)} style={({pressed}) => [s.control, direction === 'rotate' && s.rotate, pressed && s.pressed]}><Text style={s.symbol}>{symbol}</Text></Pressable>)}</View>
      <Text style={s.hint}>Completa una línea para sumar puntos.</Text>
    </ScrollView>
  </SafeAreaView></SafeAreaProvider>;
}
const Board = memo(function Board({cells, size}: {cells: number[][]; size: number}) {
  return <View accessible accessibilityLabel="Tablero de bloques" accessibilityRole="image">{cells.map((row, y) => <View key={y} style={s.row}>{row.map((value, x) => <View key={x} style={[s.cell, {width: size, height: size, backgroundColor: value ? colors[value - 1] : '#EEECE6'}, value ? s.filled : null]} />)}</View>)}</View>;
});
const s = StyleSheet.create({
  safe: {flex: 1, backgroundColor: '#FAF7F0'}, page: {padding: 20, alignItems: 'center', maxWidth: 460, width: '100%', alignSelf: 'center', paddingBottom: 28},
  header: {width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22}, brand: {fontSize: 26, fontWeight: '800', color: '#354B47', letterSpacing: -1}, subtitle: {fontSize: 12, color: '#697C76', marginTop: 4}, level: {backgroundColor: '#E4EBDF', padding: 10, borderRadius: 16}, levelText: {fontSize: 10, fontWeight: '700', color: '#47634F', letterSpacing: 1},
  stats: {width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, paddingHorizontal: 12}, label: {fontSize: 9, letterSpacing: 1.4, fontWeight: '700', color: '#697C76'}, score: {fontSize: 25, fontWeight: '600', color: '#354B47', fontVariant: ['tabular-nums'], marginTop: 4}, preview: {height: 34, justifyContent: 'center', marginTop: 4}, mini: {width: 10, height: 10, margin: 1, borderRadius: 2}, clear: {backgroundColor: 'transparent'},
  frame: {padding: 8, backgroundColor: '#E2E4DA', borderRadius: 18, overflow: 'hidden'}, row: {flexDirection: 'row'}, cell: {borderWidth: 1, borderColor: '#FAF7F0', borderRadius: 4}, filled: {borderTopColor: '#FFFFFF99', borderBottomWidth: 3, borderBottomColor: '#00000012'},
  overlay: {...StyleSheet.absoluteFillObject, backgroundColor: '#FAF7F066', alignItems: 'center', justifyContent: 'center'}, message: {backgroundColor: '#FAF7F0', padding: 20, borderRadius: 18, margin: 10, alignItems: 'center'}, messageTitle: {fontSize: 24, fontWeight: '700', color: '#354B47'}, messageText: {fontSize: 12, color: '#697C76', marginTop: 8, textAlign: 'center'},
  play: {width: '100%', backgroundColor: '#354F46', minHeight: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 16}, playText: {color: '#FAF7F0', fontSize: 15, fontWeight: '600'}, controls: {flexDirection: 'row', gap: 12, marginTop: 12, width: '100%'}, control: {flex: 1, minHeight: 52, borderRadius: 16, backgroundColor: '#EBE7DE', justifyContent: 'center', alignItems: 'center'}, rotate: {backgroundColor: '#E4DEF2'}, symbol: {fontSize: 26, color: '#354B47'}, pressed: {opacity: 0.65, transform: [{scale: 0.96}]}, hint: {fontSize: 11, color: '#697C76', marginTop: 14},
});
