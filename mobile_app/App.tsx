import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PocketModeOverlay } from './src/components/PocketModeOverlay';
import { useEmergencyPipeline } from './src/hooks/useEmergencyPipeline';
import {
  useGuardianSocket,
  type GuardianActiveAlert,
} from './src/hooks/useGuardianSocket';
import { useKinematicSensors } from './src/hooks/useKinematicSensors';
import { useSiActivation } from './src/hooks/useSiActivation';
import { useVaultSecurity } from './src/hooks/useVaultSecurity';
import { useVoiceKeywordDetector } from './src/hooks/useVoiceKeywordDetector';
import { ChromaTapScreen } from './src/screens/ChromaTapScreen';
import { GuardianViewerModal } from './src/screens/GuardianViewerModal';
import { VaultScreen } from './src/screens/VaultScreen';
import type { KinematicTriggerEvent } from './src/sensors/kinematicDsp';
import { acknowledgeEmergency, sendIotCommand } from './src/services/api';
import VoiceLab from './src/si/VoiceLab';
import { isSiAvailable, si } from './src/si/si';
import { useAppSettings } from './src/state/useAppSettings';
import type { VaultMode } from './src/types/app';

export default function App() {
  const {
    settings,
    updateSettings,
    addKeyword,
    removeKeyword,
    addContact,
    removeContact,
    updateBestScore,
  } = useAppSettings();

  const [vaultMode, setVaultMode] = useState<VaultMode>('closed');
  const [pocketModeActive, setPocketModeActive] = useState(false);
  const [stealthPulseCount, setStealthPulseCount] = useState(0);
  const [guardianViewerVisible, setGuardianViewerVisible] = useState(false);
  const [voiceLabVisible, setVoiceLabVisible] = useState(false);

  const handleCloseVault = useCallback(() => {
    setVaultMode('closed');
    setVoiceLabVisible(false);
  }, []);

  const handleSilentPulse = useCallback(() => {
    setStealthPulseCount((count) => count + 1);
  }, []);

  useVaultSecurity({
    vaultVisible: vaultMode !== 'closed' || voiceLabVisible,
    onForceCloseVault: handleCloseVault,
  });

  const {
    activeEmergencyId,
    chunksUploaded,
    startEmergency,
    resolveRealEmergency,
    sendCoercionDuress,
  } = useEmergencyPipeline({
    settings,
    pocketModeActive,
    onSilentPulse: handleSilentPulse,
  });

  const isProtectedMode = settings.role === 'protected';
  const isGuardianMode = settings.role === 'guardian';

  const handleKinematicTrigger = useCallback(
    (event: KinematicTriggerEvent) => {
      const intervals =
        event.type === 'TACTILE_3_TAP' &&
        typeof event.metrics.dt1Ms === 'number' &&
        typeof event.metrics.dt2Ms === 'number'
          ? [event.metrics.dt1Ms, event.metrics.dt2Ms]
          : undefined;

      const accelRms =
        event.type === 'KINEMATIC_STRUGGLE'
          ? Math.max(
              event.metrics.rmsX ?? 0,
              event.metrics.rmsY ?? 0,
              event.metrics.rmsZ ?? 0
            )
          : null;

      void startEmergency({
        triggerType: event.type,
        confidence: event.confidence,
        coercionDetected: false,
        tactileIntervalsMs: intervals,
        accelRms,
      });
    },
    [startEmergency]
  );

  useKinematicSensors({
    masterOn: isProtectedMode && settings.masterOn,
    sensitivity: settings.sensitivity,
    enableTactile3Tap: settings.tactile3TapOn,
    enableFall: settings.fallOn,
    enableStruggle: settings.struggleOn,
    onTrigger: handleKinematicTrigger,
  });

  const handleVoiceKeywordMatched = useCallback(
    (keyword: string) => {
      void startEmergency({
        triggerType: 'VOICE_KEYWORD',
        confidence: 0.96,
        coercionDetected: false,
        matchedKeyword: keyword,
      });
    },
    [startEmergency]
  );

  useVoiceKeywordDetector({
    enabled:
      isProtectedMode &&
      settings.masterOn &&
      settings.voiceOn &&
      !isSiAvailable(),
    keywords: settings.keywords,
    sensitivity: settings.sensitivity,
    onKeywordMatched: handleVoiceKeywordMatched,
  });

  const handleSiActivation = useCallback((keyword: string) => {
    void (async () => {
      try {
        // SI owns the microphone while listening; release it before the
        // emergency pipeline starts recording ambient support chunks.
        await si.stopListening();
      } catch {
        // Microphone already released or module unavailable.
      }
      await startEmergency({
        triggerType: 'VOICE_KEYWORD',
        confidence: 1,
        coercionDetected: false,
        matchedKeyword: keyword,
      });
    })();
  }, [startEmergency]);

  useSiActivation({
    enabled: isProtectedMode && settings.masterOn && settings.voiceOn && !activeEmergencyId,
    onActivation: handleSiActivation,
  });

  const handleGuardianAlertReceived = useCallback(
    (_alert: GuardianActiveAlert) => {
      if (settings.guardianAlertMode === 'direct') {
        setGuardianViewerVisible(true);
      } else {
        handleSilentPulse();
      }
    },
    [handleSilentPulse, settings.guardianAlertMode]
  );

  const {
    connectionState: guardianWsState,
    activeAlert: guardianAlert,
    markAcknowledged,
    setAlarmActive,
  } = useGuardianSocket({
    enabled: isGuardianMode,
    backendUrl: settings.backendUrl,
    userId: settings.userId,
    onAlertReceived: handleGuardianAlertReceived,
  });

  const handleAcknowledgeGuardian = useCallback(
    async (emergencyId: string) => {
      try {
        await acknowledgeEmergency(
          settings.backendUrl,
          emergencyId,
          settings.userId
        );
      } catch {
        // Optimistically reflect acknowledgement in UI during demo retries.
      }
      markAcknowledged();
    },
    [markAcknowledged, settings.backendUrl, settings.userId]
  );

  const handleToggleGuardianAlarm = useCallback(
    async (zoneId: string, activate: boolean, emergencyId: string) => {
      try {
        await sendIotCommand(
          settings.backendUrl,
          zoneId,
          activate ? 'ACTIVATE' : 'DEACTIVATE',
          emergencyId
        );
      } catch {
        // Keep local toggle responsive for demo fallback.
      }
      setAlarmActive(activate);
    },
    [setAlarmActive, settings.backendUrl]
  );

  const handleOpenRealVault = useCallback(() => {
    setVaultMode('real');
  }, []);

  const handleOpenCoercionVault = useCallback(() => {
    void sendCoercionDuress();
    setVaultMode('coercion');
  }, [sendCoercionDuress]);

  const handleTriggerManualTest = useCallback(() => {
    void startEmergency({
      triggerType: 'MANUAL_TEST',
      confidence: 1.0,
      coercionDetected: false,
    });
  }, [startEmergency]);

  const handleActivatePocketMode = useCallback(() => {
    setVaultMode('closed');
    setPocketModeActive(true);
  }, []);

  const handleExitPocketMode = useCallback(() => {
    setPocketModeActive(false);
  }, []);

  const discreetGuardianNotice =
    isGuardianMode &&
    settings.guardianAlertMode === 'discreet' &&
    guardianAlert !== null;

  const statusBarStyle =
    pocketModeActive ||
    guardianViewerVisible ||
    vaultMode !== 'closed' ||
    settings.facade === 'neonDark'
      ? 'light'
      : 'dark';

  if (voiceLabVisible) {
    return <VoiceLab allowListening={isProtectedMode && settings.masterOn && settings.voiceOn && !activeEmergencyId} onBack={() => setVoiceLabVisible(false)} />;
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={statusBarStyle} hidden={pocketModeActive} />
      {vaultMode === 'closed' ? (
        <ChromaTapScreen
          facade={settings.facade}
          masterOn={settings.masterOn}
          bestScore={settings.bestScore}
          stealthPulseCount={stealthPulseCount}
          discreetGuardianNotice={discreetGuardianNotice}
          onChangeFacade={(facade) => updateSettings({ facade })}
          onUpdateBestScore={updateBestScore}
          onOpenRealVault={handleOpenRealVault}
          onOpenCoercionVault={handleOpenCoercionVault}
        />
      ) : (
        <VaultScreen
          mode={vaultMode}
          settings={settings}
          activeEmergencyId={activeEmergencyId}
          chunksUploaded={chunksUploaded}
          guardianWsState={guardianWsState}
          guardianAlert={guardianAlert}
          onOpenGuardianViewer={() => setGuardianViewerVisible(true)}
          onClose={handleCloseVault}
          onUpdateSettings={updateSettings}
          onAddKeyword={addKeyword}
          onRemoveKeyword={removeKeyword}
          onAddContact={addContact}
          onRemoveContact={removeContact}
          onTriggerManualTest={handleTriggerManualTest}
          onResolveRealEmergency={() => void resolveRealEmergency()}
          onActivatePocketMode={handleActivatePocketMode}
          onOpenVoiceLab={() => setVoiceLabVisible(true)}
        />
      )}
      <GuardianViewerModal
        visible={guardianViewerVisible}
        alert={guardianAlert}
        onClose={() => setGuardianViewerVisible(false)}
        onAcknowledge={handleAcknowledgeGuardian}
        onToggleAlarm={handleToggleGuardianAlarm}
      />
      <PocketModeOverlay
        visible={pocketModeActive}
        onExit={handleExitPocketMode}
      />
    </SafeAreaProvider>
  );
}
