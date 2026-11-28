import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PocketModeOverlay } from './src/components/PocketModeOverlay';
import { useEmergencyPipeline } from './src/hooks/useEmergencyPipeline';
import { useKinematicSensors } from './src/hooks/useKinematicSensors';
import { useVaultSecurity } from './src/hooks/useVaultSecurity';
import { ChromaTapScreen } from './src/screens/ChromaTapScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import type { KinematicTriggerEvent } from './src/sensors/kinematicDsp';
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

  const handleCloseVault = useCallback(() => {
    setVaultMode('closed');
  }, []);

  const handleSilentPulse = useCallback(() => {
    setStealthPulseCount((count) => count + 1);
  }, []);

  useVaultSecurity({
    vaultVisible: vaultMode !== 'closed',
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
    masterOn: settings.masterOn,
    sensitivity: settings.sensitivity,
    enableTactile3Tap: settings.tactile3TapOn,
    enableFall: settings.fallOn,
    enableStruggle: settings.struggleOn,
    onTrigger: handleKinematicTrigger,
  });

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

  const statusBarStyle =
    pocketModeActive || vaultMode !== 'closed' || settings.facade === 'neonDark'
      ? 'light'
      : 'dark';

  return (
    <SafeAreaProvider>
      <StatusBar style={statusBarStyle} hidden={pocketModeActive} />
      {vaultMode === 'closed' ? (
        <ChromaTapScreen
          facade={settings.facade}
          masterOn={settings.masterOn}
          bestScore={settings.bestScore}
          stealthPulseCount={stealthPulseCount}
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
          onClose={handleCloseVault}
          onUpdateSettings={updateSettings}
          onAddKeyword={addKeyword}
          onRemoveKeyword={removeKeyword}
          onAddContact={addContact}
          onRemoveContact={removeContact}
          onTriggerManualTest={handleTriggerManualTest}
          onResolveRealEmergency={() => void resolveRealEmergency()}
          onActivatePocketMode={handleActivatePocketMode}
        />
      )}
      <PocketModeOverlay
        visible={pocketModeActive}
        onExit={handleExitPocketMode}
      />
    </SafeAreaProvider>
  );
}
