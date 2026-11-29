import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PocketModeOverlay } from './src/components/PocketModeOverlay';
import { useDeviceIdentity } from './src/hooks/useDeviceIdentity';
import { useEmergencyPipeline } from './src/hooks/useEmergencyPipeline';
import {
  useGuardianSocket,
  type GuardianActiveAlert,
} from './src/hooks/useGuardianSocket';
import { useSiActivation } from './src/hooks/useSiActivation';
import VoiceLab from './src/si/VoiceLab';
import { isSiAvailable } from './src/si/si';
import { useKinematicSensors } from './src/hooks/useKinematicSensors';
import { useVaultSecurity } from './src/hooks/useVaultSecurity';
import { useVoiceKeywordDetector } from './src/hooks/useVoiceKeywordDetector';
import { ChromaTapScreen } from './src/screens/ChromaTapScreen';
import { GuardianViewerModal } from './src/screens/GuardianViewerModal';
import { VaultScreen } from './src/screens/VaultScreen';
import type { KinematicTriggerEvent } from './src/sensors/kinematicDsp';
import {
  acceptGuardianInvite,
  acknowledgeEmergency,
  ApiHttpError,
  createGuardianInvite,
  createPhoneContact,
  createTelegramInvite,
  deleteContact,
  listContacts,
  sendIotCommand,
} from './src/services/api';
import { formatGuardianInviteAcceptError } from './src/services/guardianProtocol';
import { useAppSettings } from './src/state/useAppSettings';
import type { BackendContact, VaultMode } from './src/types/app';

export default function App() {
  const {
    settings,
    updateSettings,
    addKeyword,
    removeKeyword,
    updateBestScore,
  } = useAppSettings();

  const {
    userId,
    deviceToken,
    registrationState,
    retryRegistration,
    syncProfile,
  } = useDeviceIdentity({
    backendUrl: settings.backendUrl,
    alias: settings.alias,
    role: settings.role,
  });

  const [voiceLabVisible, setVoiceLabVisible] = useState(false);
  const [vaultMode, setVaultMode] = useState<VaultMode>('closed');
  const [pocketModeActive, setPocketModeActive] = useState(false);
  const [stealthPulseCount, setStealthPulseCount] = useState(0);
  const [guardianViewerVisible, setGuardianViewerVisible] = useState(false);
  const [contacts, setContacts] = useState<readonly BackendContact[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);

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

  const refreshContacts = useCallback(async () => {
    if (!userId) {
      return;
    }
    setContactsLoading(true);
    try {
      const items = await listContacts(settings.backendUrl, userId, deviceToken);
      setContacts(items);
    } catch {
      // Keep last known list silently; never erase identity on 401.
    } finally {
      setContactsLoading(false);
    }
  }, [deviceToken, settings.backendUrl, userId]);

  // Fetch live contacts only when the authentic Vault is opened.
  useEffect(() => {
    if (vaultMode === 'real' && userId) {
      void refreshContacts();
    }
  }, [refreshContacts, userId, vaultMode]);

  const handleAddPhoneContact = useCallback(
    async (contact: { name: string; phone: string }): Promise<boolean> => {
      if (!userId) {
        return false;
      }
      try {
        const created = await createPhoneContact(
          settings.backendUrl,
          userId,
          contact,
          deviceToken
        );
        setContacts((prev) => [...prev, created]);
        return true;
      } catch {
        return false;
      }
    },
    [deviceToken, settings.backendUrl, userId]
  );

  const handleRemoveContact = useCallback(
    async (contactId: string): Promise<void> => {
      if (!userId) {
        return;
      }
      try {
        await deleteContact(settings.backendUrl, userId, contactId, deviceToken);
        setContacts((prev) => prev.filter((item) => item.id !== contactId));
      } catch {
        // Ignore transient failure.
      }
    },
    [deviceToken, settings.backendUrl, userId]
  );

  const handleCreateTelegramInvite = useCallback(async (): Promise<
    string | null
  > => {
    try {
      const invite = await createTelegramInvite(
        settings.backendUrl,
        deviceToken,
        userId
      );
      return invite.deep_link || null;
    } catch {
      return null;
    }
  }, [deviceToken, settings.backendUrl, userId]);

  const handleCreateGuardianInvite = useCallback(async (): Promise<
    string | null
  > => {
    try {
      const invite = await createGuardianInvite(
        settings.backendUrl,
        deviceToken
      );
      return invite.code || null;
    } catch {
      return null;
    }
  }, [deviceToken, settings.backendUrl]);

  const handleAcceptGuardianInvite = useCallback(
    async (code: string): Promise<{ ok: boolean; message: string }> => {
      try {
        const res = await acceptGuardianInvite(
          settings.backendUrl,
          code,
          deviceToken
        );
        return {
          ok: true,
          message: `Vinculado con ${res.protected_alias}`,
        };
      } catch (err) {
        if (err instanceof ApiHttpError) {
          return {
            ok: false,
            message: formatGuardianInviteAcceptError(err.status),
          };
        }
        return {
          ok: false,
          message: 'No se pudo aceptar la invitación. Revisa tu conexión.',
        };
      }
    },
    [deviceToken, settings.backendUrl]
  );

  const {
    activeEmergencyId,
    chunksUploaded,
    startEmergency,
    resolveRealEmergency,
    sendCoercionDuress,
  } = useEmergencyPipeline({
    settings,
    userId,
    deviceToken,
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
    enabled: isProtectedMode && settings.masterOn && settings.voiceOn && !isSiAvailable(),
    keywords: settings.keywords,
    sensitivity: settings.sensitivity,
    onKeywordMatched: handleVoiceKeywordMatched,
  });

  useSiActivation({
    enabled: isProtectedMode && settings.masterOn && settings.voiceOn && !activeEmergencyId && !!deviceToken,
    onActivation: handleVoiceKeywordMatched,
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

  const handleGuardianAlertResolved = useCallback(() => {
    setGuardianViewerVisible(false);
  }, []);

  const {
    connectionState: guardianWsState,
    activeAlert: guardianAlert,
    markAcknowledged,
    setAlarmActive,
  } = useGuardianSocket({
    enabled: isGuardianMode && Boolean(userId) && Boolean(deviceToken),
    backendUrl: settings.backendUrl,
    userId: userId ?? '',
    deviceToken,
    onAlertReceived: handleGuardianAlertReceived,
    onAlertResolved: handleGuardianAlertResolved,
  });

  const handleAcknowledgeGuardian = useCallback(
    async (emergencyId: string) => {
      try {
        await acknowledgeEmergency(
          settings.backendUrl,
          emergencyId,
          deviceToken
        );
      } catch {
        // Optimistically reflect acknowledgement in UI during demo retries.
      }
      markAcknowledged();
    },
    [deviceToken, markAcknowledged, settings.backendUrl]
  );

  const handleToggleGuardianAlarm = useCallback(
    async (zoneId: string, activate: boolean, emergencyId: string) => {
      try {
        await sendIotCommand(
          settings.backendUrl,
          zoneId,
          activate ? 'ACTIVATE' : 'DEACTIVATE',
          emergencyId,
          deviceToken
        );
      } catch {
        // Keep local toggle responsive for demo fallback.
      }
      setAlarmActive(activate);
    },
    [deviceToken, setAlarmActive, settings.backendUrl]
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

  if (voiceLabVisible) return <VoiceLab allowListening={isProtectedMode && settings.masterOn && settings.voiceOn && !activeEmergencyId && !!deviceToken} onBack={() => setVoiceLabVisible(false)} />;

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
          onOpenVoiceLab={() => setVoiceLabVisible(true)}
          mode={vaultMode}
          settings={settings}
          userId={userId}
          registrationState={registrationState}
          contacts={contacts}
          contactsLoading={contactsLoading}
          activeEmergencyId={activeEmergencyId}
          chunksUploaded={chunksUploaded}
          guardianWsState={guardianWsState}
          guardianAlert={guardianAlert}
          onOpenGuardianViewer={() => setGuardianViewerVisible(true)}
          onClose={handleCloseVault}
          onUpdateSettings={updateSettings}
          onSaveProfile={syncProfile}
          onRetryRegistration={retryRegistration}
          onRefreshContacts={refreshContacts}
          onAddPhoneContact={handleAddPhoneContact}
          onRemoveContact={handleRemoveContact}
          onCreateTelegramInvite={handleCreateTelegramInvite}
          onCreateGuardianInvite={handleCreateGuardianInvite}
          onAcceptGuardianInvite={handleAcceptGuardianInvite}
          onAddKeyword={addKeyword}
          onRemoveKeyword={removeKeyword}
          onTriggerManualTest={handleTriggerManualTest}
          onResolveRealEmergency={() => void resolveRealEmergency()}
          onActivatePocketMode={handleActivatePocketMode}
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
