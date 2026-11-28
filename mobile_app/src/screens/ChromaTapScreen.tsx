import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ColorPad } from '../components/ColorPad';
import {
  BRAND_HOLD_DURATION_MS,
  evaluateIdlePadSequence,
} from '../logic/stealthSequences';
import {
  PAD_KEYS,
  radius,
  spacing,
  themes,
  type GameFacadeThemeName,
} from '../theme/tokens';

interface ChromaTapScreenProps {
  readonly facade: GameFacadeThemeName;
  readonly masterOn: boolean;
  readonly bestScore: number;
  readonly stealthPulseCount: number;
  readonly discreetGuardianNotice?: boolean;
  readonly onChangeFacade: (facade: GameFacadeThemeName) => void;
  readonly onUpdateBestScore: (score: number) => void;
  readonly onOpenRealVault: () => void;
  readonly onOpenCoercionVault: () => void;
}

export function ChromaTapScreen({
  facade,
  masterOn,
  bestScore,
  stealthPulseCount,
  discreetGuardianNotice = false,
  onChangeFacade,
  onUpdateBestScore,
  onOpenRealVault,
  onOpenCoercionVault,
}: ChromaTapScreenProps) {
  const theme = themes[facade];
  const isNeon = facade === 'neonDark';

  const [playing, setPlaying] = useState(false);
  const [acceptingInput, setAcceptingInput] = useState(false);
  const [score, setScore] = useState(0);
  const [litPad, setLitPad] = useState<number | null>(null);
  const [statusText, setStatusText] = useState(
    'Toca "Jugar" y repite la secuencia'
  );

  const sequenceRef = useRef<number[]>([]);
  const playerStepRef = useRef(0);
  const secretBufferRef = useRef<number[]>([]);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const holdProgress = useRef(new Animated.Value(0)).current;
  const holdAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const dotPulseScale = useRef(new Animated.Value(1)).current;

  const clearScheduledTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, delayMs: number) => {
    const id = setTimeout(fn, delayMs);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      clearScheduledTimers();
      holdAnimRef.current?.stop();
    };
  }, [clearScheduledTimers]);

  // Subtle micro-pulse on the stealth dot when a silent event occurs.
  useEffect(() => {
    if (stealthPulseCount === 0) {
      return;
    }
    Animated.sequence([
      Animated.timing(dotPulseScale, {
        toValue: 1.7,
        duration: 160,
        useNativeDriver: true,
      }),
      Animated.timing(dotPulseScale, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start();
  }, [stealthPulseCount, dotPulseScale]);

  const flashPad = useCallback(
    (padIndex: number, durationMs = 300) => {
      setLitPad(padIndex);
      scheduleTimeout(() => {
        setLitPad((current) => (current === padIndex ? null : current));
      }, durationMs);
    },
    [scheduleTimeout]
  );

  const startNextRound = useCallback(() => {
    clearScheduledTimers();
    setAcceptingInput(false);
    playerStepRef.current = 0;

    const nextPad = Math.floor(Math.random() * 4);
    sequenceRef.current = [...sequenceRef.current, nextPad];
    const currentSeq = sequenceRef.current;

    setScore(currentSeq.length - 1);
    setStatusText('Observa la secuencia...');

    currentSeq.forEach((padIndex, stepIdx) => {
      scheduleTimeout(() => {
        flashPad(padIndex, 300);
        if (stepIdx === currentSeq.length - 1) {
          scheduleTimeout(() => {
            setAcceptingInput(true);
            setStatusText('Tu turno');
          }, 340);
        }
      }, 520 * (stepIdx + 1));
    });
  }, [clearScheduledTimers, flashPad, scheduleTimeout]);

  const handlePlayPress = useCallback(() => {
    secretBufferRef.current = [];
    sequenceRef.current = [];
    playerStepRef.current = 0;
    setPlaying(true);
    setScore(0);
    startNextRound();
  }, [startNextRound]);

  const handlePadPress = useCallback(
    (padIndex: number) => {
      flashPad(padIndex, 200);

      if (!playing) {
        const result = evaluateIdlePadSequence(
          secretBufferRef.current,
          padIndex
        );
        secretBufferRef.current = result.nextBuffer;

        if (result.action === 'open_real_vault') {
          onOpenRealVault();
        } else if (result.action === 'open_coercion_vault') {
          onOpenCoercionVault();
        }
        return;
      }

      if (!acceptingInput) {
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        // Ignore haptics errors on unsupported devices.
      });

      const expected = sequenceRef.current[playerStepRef.current];
      if (padIndex === expected) {
        playerStepRef.current += 1;
        if (playerStepRef.current === sequenceRef.current.length) {
          const completedScore = sequenceRef.current.length;
          setScore(completedScore);
          if (completedScore > bestScore) {
            onUpdateBestScore(completedScore);
          }
          setAcceptingInput(false);
          setStatusText('¡Bien! Siguiente nivel...');
          scheduleTimeout(startNextRound, 650);
        }
      } else {
        clearScheduledTimers();
        setPlaying(false);
        setAcceptingInput(false);
        setStatusText('Secuencia incorrecta · Intenta de nuevo');
      }
    },
    [
      acceptingInput,
      bestScore,
      clearScheduledTimers,
      flashPad,
      onOpenCoercionVault,
      onOpenRealVault,
      onUpdateBestScore,
      playing,
      scheduleTimeout,
      startNextRound,
    ]
  );

  const handleBrandPressIn = useCallback(() => {
    holdProgress.setValue(0);
    const animation = Animated.timing(holdProgress, {
      toValue: 1,
      duration: BRAND_HOLD_DURATION_MS,
      useNativeDriver: true,
    });
    holdAnimRef.current = animation;
    animation.start(({ finished }) => {
      if (finished) {
        holdProgress.setValue(0);
        onOpenRealVault();
      }
    });
  }, [holdProgress, onOpenRealVault]);

  const handleBrandPressOut = useCallback(() => {
    holdAnimRef.current?.stop();
    holdAnimRef.current = null;
    holdProgress.setValue(0);
  }, [holdProgress]);

  const dotColor = masterOn ? theme.stealthDotActive : theme.stealthDotPaused;

  return (
    <SafeAreaView
      style={[styles.container, { backgroundColor: theme.background }]}
      edges={['top', 'bottom']}
    >
      <View style={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPressIn={handleBrandPressIn}
            onPressOut={handleBrandPressOut}
            style={styles.brandWrap}
            accessibilityLabel="ChromaTap"
          >
            <View style={styles.brandRow}>
              <Text style={[styles.brandText, { color: theme.textPrimary }]}>
                ChromaTap
              </Text>
              <Animated.View
                style={[
                  styles.stealthDot,
                  {
                    backgroundColor: dotColor,
                    transform: [{ scale: dotPulseScale }],
                  },
                ]}
              />
            </View>
            <View style={styles.holdTrack}>
              <Animated.View
                style={[
                  styles.holdFill,
                  {
                    backgroundColor: dotColor,
                    transform: [{ scaleX: holdProgress }],
                  },
                ]}
              />
            </View>
          </Pressable>

          <View
            style={[
              styles.themePill,
              {
                backgroundColor: theme.surfaceMuted,
                borderColor: theme.border,
              },
            ]}
          >
            <Pressable
              onPress={() => onChangeFacade('pastelLight')}
              style={[
                styles.themeButton,
                !isNeon && { backgroundColor: theme.surface },
              ]}
            >
              <Text
                style={[
                  styles.themeButtonText,
                  { color: !isNeon ? theme.textPrimary : theme.textSecondary },
                ]}
              >
                Pastel
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onChangeFacade('neonDark')}
              style={[
                styles.themeButton,
                isNeon && { backgroundColor: theme.surface },
              ]}
            >
              <Text
                style={[
                  styles.themeButtonText,
                  { color: isNeon ? theme.textPrimary : theme.textSecondary },
                ]}
              >
                Neón
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Score Row */}
        <View style={styles.statsRow}>
          <View
            style={[
              styles.statCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
              Nivel
            </Text>
            <Text style={[styles.statValue, { color: theme.textPrimary }]}>
              {score}
            </Text>
          </View>
          <View
            style={[
              styles.statCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>
              Mejor
            </Text>
            <Text style={[styles.statValue, { color: theme.textPrimary }]}>
              {bestScore}
            </Text>
          </View>
        </View>

        {/* Status */}
        <Text style={[styles.gameStatus, { color: theme.textSecondary }]}>
          {statusText}
        </Text>

        {/* 2x2 Color Pad Grid */}
        <View style={styles.board}>
          {PAD_KEYS.map((padKey, idx) => (
            <ColorPad
              key={padKey}
              index={idx}
              colors={theme.pads[padKey]}
              isNeon={isNeon}
              isLit={litPad === idx}
              onPress={handlePadPress}
            />
          ))}
        </View>
      </View>

      {/* Bottom Controls */}
      <View style={styles.footerWrap}>
        <Pressable
          onPress={handlePlayPress}
          style={({ pressed }) => [
            styles.playButton,
            {
              backgroundColor: theme.textPrimary,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <Text style={[styles.playButtonText, { color: theme.background }]}>
            {playing ? 'Reiniciar' : 'Jugar'}
          </Text>
        </Pressable>
        <Text style={[styles.footerText, { color: theme.textSecondary }]}>
          {discreetGuardianNotice
            ? 'Sincronización de perfil pendiente · Abre ajustes'
            : 'Modo casual · Entrena tu memoria visual'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    justifyContent: 'space-between',
  },
  content: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandWrap: {
    paddingVertical: spacing.xs,
    paddingHorizontal: 2,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandText: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  stealthDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
  },
  holdTrack: {
    marginTop: 4,
    height: 3,
    width: '100%',
    overflow: 'hidden',
    borderRadius: radius.pill,
  },
  holdFill: {
    height: 3,
    width: '100%',
    borderRadius: radius.pill,
  },
  themePill: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.pill,
    padding: 3,
    gap: 2,
  },
  themeButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  themeButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: spacing.md,
  },
  statCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  statValue: {
    fontSize: 26,
    fontWeight: '800',
    marginTop: 2,
  },
  gameStatus: {
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '600',
    minHeight: 20,
    marginVertical: 14,
  },
  board: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 16,
    marginTop: spacing.xs,
  },
  footerWrap: {
    paddingTop: spacing.md,
  },
  playButton: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: 'center',
  },
  playButtonText: {
    fontSize: 16,
    fontWeight: '700',
  },
  footerText: {
    textAlign: 'center',
    fontSize: 11,
    marginTop: 10,
  },
});
