import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useVaultSecurity } from './src/hooks/useVaultSecurity';
import { ChromaTapScreen } from './src/screens/ChromaTapScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { useAppSettings } from './src/state/useAppSettings';
import type { SilentEvent, VaultMode } from './src/types/app';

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
  const [stealthPulseCount, setStealthPulseCount] = useState(0);
  const [, setSilentEvents] = useState<readonly SilentEvent[]>([]);

  const handleCloseVault = useCallback(() => {
    setVaultMode('closed');
  }, []);

  useVaultSecurity({
    vaultVisible: vaultMode !== 'closed',
    onForceCloseVault: handleCloseVault,
  });

  const recordSilentEvent = useCallback(
    (
      triggerType: SilentEvent['triggerType'],
      coercionDetected: boolean,
      details: string
    ) => {
      const event: SilentEvent = {
        id: `evt-${Date.now()}`,
        timestamp: new Date().toISOString(),
        triggerType,
        coercionDetected,
        details,
      };
      setSilentEvents((prev) => [event, ...prev].slice(0, 25));
      setStealthPulseCount((count) => count + 1);
    },
    []
  );

  const handleOpenRealVault = useCallback(() => {
    setVaultMode('real');
  }, []);

  const handleOpenCoercionVault = useCallback(() => {
    recordSilentEvent(
      'COERCION_SEQUENCE',
      true,
      'Duress sequence 4 -> 2 -> 3 -> 1 entered on idle pads'
    );
    setVaultMode('coercion');
  }, [recordSilentEvent]);

  const handleTriggerManualTest = useCallback(() => {
    recordSilentEvent(
      'MANUAL_TEST',
      false,
      `Manual test alert (${settings.contacts.length} contacts)`
    );
  }, [recordSilentEvent, settings.contacts.length]);

  const statusBarStyle =
    vaultMode !== 'closed' || settings.facade === 'neonDark'
      ? 'light'
      : 'dark';

  return (
    <SafeAreaProvider>
      <StatusBar style={statusBarStyle} />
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
          onClose={handleCloseVault}
          onUpdateSettings={updateSettings}
          onAddKeyword={addKeyword}
          onRemoveKeyword={removeKeyword}
          onAddContact={addContact}
          onRemoveContact={removeContact}
          onTriggerManualTest={handleTriggerManualTest}
        />
      )}
    </SafeAreaProvider>
  );
}
