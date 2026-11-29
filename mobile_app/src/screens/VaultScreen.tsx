import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { RegistrationState } from '../hooks/useDeviceIdentity';
import type {
  GuardianActiveAlert,
  GuardianWsState,
} from '../hooks/useGuardianSocket';
import { buildPayloadPreviewLines } from '../logic/stealthSequences';
import { checkBackendHealth } from '../services/api';
import { radius, spacing, themes } from '../theme/tokens';
import type {
  AppSettings,
  BackendContact,
  DeviceRole,
  GuardianAlertMode,
  SensitivityLevel,
} from '../types/app';

const V = themes.vaultDark;
const SENSITIVITY_LEVELS: readonly SensitivityLevel[] = [
  'Baja',
  'Media',
  'Alta',
];

interface VaultScreenProps {
  readonly mode: 'real' | 'coercion';
  readonly settings: AppSettings;
  readonly userId: string | null;
  readonly registrationState: RegistrationState;
  readonly contacts: readonly BackendContact[];
  readonly contactsLoading: boolean;
  readonly activeEmergencyId: string | null;
  readonly chunksUploaded: number;
  readonly guardianWsState: GuardianWsState;
  readonly guardianAlert: GuardianActiveAlert | null;
  readonly onOpenGuardianViewer: () => void;
  readonly onClose: () => void;
  readonly onUpdateSettings: (patch: Partial<AppSettings>) => void;
  readonly onSaveProfile: (params: {
    alias: string;
    role: DeviceRole;
  }) => Promise<boolean>;
  readonly onRetryRegistration: () => Promise<unknown>;
  readonly onRefreshContacts: () => Promise<void>;
  readonly onAddPhoneContact: (contact: {
    name: string;
    phone: string;
  }) => Promise<boolean>;
  readonly onRemoveContact: (id: string) => Promise<void>;
  readonly onCreateTelegramInvite: () => Promise<string | null>;
  readonly onCreateGuardianInvite: () => Promise<string | null>;
  readonly onAcceptGuardianInvite: (
    code: string
  ) => Promise<{ ok: boolean; message: string }>;
  readonly onAddKeyword: (word: string) => boolean;
  readonly onRemoveKeyword: (word: string) => void;
  readonly onTriggerManualTest: () => void;
  readonly onResolveRealEmergency: () => void;
  readonly onActivatePocketMode: () => void;
  readonly onOpenVoiceLab: () => void;
}

export function VaultScreen({
  mode,
  settings,
  userId,
  registrationState,
  contacts,
  contactsLoading,
  activeEmergencyId,
  chunksUploaded,
  guardianWsState,
  guardianAlert,
  onOpenGuardianViewer,
  onClose,
  onUpdateSettings,
  onSaveProfile,
  onRetryRegistration,
  onRefreshContacts,
  onAddPhoneContact,
  onRemoveContact,
  onCreateTelegramInvite,
  onCreateGuardianInvite,
  onAcceptGuardianInvite,
  onAddKeyword,
  onRemoveKeyword,
  onTriggerManualTest,
  onResolveRealEmergency,
  onActivatePocketMode,
  onOpenVoiceLab,
}: VaultScreenProps) {
  const [keywordInput, setKeywordInput] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [guardianCodeInput, setGuardianCodeInput] = useState('');
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [fakeMasterOn, setFakeMasterOn] = useState(false);

  const previewLines = useMemo(
    () =>
      buildPayloadPreviewLines({
        sendText: settings.sendText,
        sendGps: settings.sendGps,
        sendAudio: settings.sendAudio,
      }),
    [settings.sendAudio, settings.sendGps, settings.sendText]
  );

  const showBanner = (message: string) => {
    setFeedbackBanner(message);
    setTimeout(() => {
      setFeedbackBanner((current) => (current === message ? null : current));
    }, 2800);
  };

  if (mode === 'coercion') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <View style={styles.titleWrap}>
            <View style={styles.shieldBadge}>
              <Text style={styles.shieldText}>S</Text>
            </View>
            <View>
              <Text style={styles.vaultTitle}>Bóveda Silenciosa</Text>
              <Text style={styles.vaultSubtitle}>Monitoreo desactivado</Text>
            </View>
          </View>
          <Pressable onPress={onClose} style={styles.exitBtn}>
            <Text style={styles.exitBtnText}>Volver al juego</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.card}>
            <View style={styles.rowFirst}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Protección silenciosa</Text>
                <Text style={styles.rowDesc}>
                  Sin monitoreo ni alertas activas
                </Text>
              </View>
              <Switch
                value={fakeMasterOn}
                onValueChange={setFakeMasterOn}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Contactos de emergencia</Text>
            <Text style={[styles.rowDesc, { marginTop: spacing.sm }]}>
              No hay contactos configurados en este dispositivo.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Estado del servicio</Text>
            <Text style={[styles.rowDesc, { marginTop: spacing.sm }]}>
              Última verificación: sin eventos registrados.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const handleAddKeywordPress = () => {
    if (onAddKeyword(keywordInput)) {
      setKeywordInput('');
      showBanner('Palabra clave agregada');
    }
  };

  const handleAddContactPress = async () => {
    if (!contactName.trim() || !contactPhone.trim()) {
      showBanner('Ingresa nombre y teléfono');
      return;
    }
    const ok = await onAddPhoneContact({
      name: contactName,
      phone: contactPhone,
    });
    if (ok) {
      setContactName('');
      setContactPhone('');
      showBanner('Contacto guardado en servidor');
    } else {
      showBanner('No se pudo guardar el contacto');
    }
  };

  const handleInviteTelegramPress = async () => {
    const deepLink = await onCreateTelegramInvite();
    if (!deepLink) {
      showBanner('No se pudo generar la invitación de Telegram');
      return;
    }
    try {
      await Share.share({
        message: `Acepta esta invitación para recibir mis alertas en Telegram: ${deepLink}`,
      });
    } catch {
      showBanner(`Enlace generado: ${deepLink}`);
    }
  };

  const handleInviteGuardianPress = async () => {
    const code = await onCreateGuardianInvite();
    if (!code) {
      showBanner('No se pudo generar el código de guardián');
      return;
    }
    try {
      await Share.share({
        message: `Usa este código en ChromaTap (Modo Guardián) para vincularte: ${code}`,
      });
    } catch {
      showBanner(`Código generado: ${code}`);
    }
  };

  const handleAcceptGuardianPress = async () => {
    const trimmed = guardianCodeInput.trim();
    if (!trimmed) {
      showBanner('Ingresa un código de invitación');
      return;
    }
    const result = await onAcceptGuardianInvite(trimmed);
    if (result.ok) {
      setGuardianCodeInput('');
    }
    showBanner(result.message);
  };

  const handleSaveAliasPress = async () => {
    const ok = await onSaveProfile({
      alias: settings.alias,
      role: settings.role,
    });
    showBanner(
      ok ? 'Perfil actualizado en servidor' : 'No se pudo actualizar el perfil'
    );
  };

  const handleRoleChange = (nextRole: DeviceRole) => {
    onUpdateSettings({ role: nextRole });
    void onSaveProfile({ alias: settings.alias, role: nextRole });
  };

  const handleManualTestPress = () => {
    onTriggerManualTest();
    showBanner('Alerta de prueba enviada en silencio');
  };

  const handleCheckBackendPress = async () => {
    const ok = await checkBackendHealth(settings.backendUrl);
    showBanner(
      ok
        ? 'Conexión con servidor verificada (OK)'
        : 'Sin respuesta del servidor (revisa URL)'
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <View style={styles.titleWrap}>
          <View style={styles.shieldBadge}>
            <Text style={styles.shieldText}>S</Text>
          </View>
          <View>
            <Text style={styles.vaultTitle}>Bóveda Silenciosa</Text>
            <Text style={styles.vaultSubtitle}>
              {settings.masterOn
                ? 'Monitoreo activo en segundo plano'
                : 'Monitoreo en pausa'}
            </Text>
          </View>
        </View>
        <Pressable onPress={onClose} style={styles.exitBtn}>
          <Text style={styles.exitBtnText}>Volver al juego</Text>
        </Pressable>
      </View>

      {feedbackBanner ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{feedbackBanner}</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Active Emergency Resolution (Real Vault Only) */}
          {activeEmergencyId ? (
            <View style={[styles.card, { borderColor: V.danger }]}>
              <Text style={[styles.cardTitle, { color: '#FCA5A5' }]}>
                Alerta activa en curso
              </Text>
              <Text style={[styles.rowDesc, { marginTop: spacing.xs }]}>
                ID: {activeEmergencyId} · Bloques de audio enviados:{' '}
                {chunksUploaded}
              </Text>
              <Pressable
                onPress={() => {
                  onResolveRealEmergency();
                  showBanner('Emergencia finalizada correctamente');
                }}
                style={[
                  styles.primaryBtn,
                  { marginTop: spacing.sm, backgroundColor: V.success },
                ]}
              >
                <Text style={styles.primaryBtnText}>
                  Estoy a salvo · Finalizar alerta
                </Text>
              </Pressable>
            </View>
          ) : null}

          {/* Role selector */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Rol del dispositivo</Text>
            <View style={styles.segmentedTwo}>
              {(
                [
                  { id: 'protected', label: 'Protegido' },
                  { id: 'guardian', label: 'Guardián' },
                ] as readonly { id: DeviceRole; label: string }[]
              ).map((item) => {
                const active = settings.role === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handleRoleChange(item.id)}
                    style={[
                      styles.segmentedBtn,
                      active && styles.segmentedBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentedText,
                        active && styles.segmentedTextActive,
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {settings.role === 'guardian' ? (
              <View style={styles.subBlock}>
                <Text style={styles.rowDesc}>
                  Modo de recepción de alertas (Guardián):
                </Text>
                <View style={styles.segmentedTwo}>
                  {(
                    [
                      { id: 'discreet', label: 'Alerta Discreta' },
                      { id: 'direct', label: 'Alerta Directa' },
                    ] as readonly { id: GuardianAlertMode; label: string }[]
                  ).map((item) => {
                    const active = settings.guardianAlertMode === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() =>
                          onUpdateSettings({ guardianAlertMode: item.id })
                        }
                        style={[
                          styles.segmentedBtn,
                          active && styles.segmentedBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentedText,
                            active && styles.segmentedTextActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={[styles.rowDesc, { marginTop: spacing.sm }]}>
                  WebSocket Guardián:{' '}
                  {guardianWsState === 'connected'
                    ? 'Conectado (autenticado)'
                    : guardianWsState === 'connecting'
                      ? 'Conectando...'
                      : guardianWsState === 'auth_error'
                        ? 'Error de autorización (sin reintento)'
                        : 'Desconectado'}
                </Text>
                <View style={styles.inputRow}>
                  <TextInput
                    value={guardianCodeInput}
                    onChangeText={setGuardianCodeInput}
                    placeholder="Código de invitación (grd_...)"
                    placeholderTextColor={V.textSecondary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={styles.input}
                  />
                  <Pressable
                    onPress={() => void handleAcceptGuardianPress()}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>Vincular</Text>
                  </Pressable>
                </View>
                {guardianAlert ? (
                  <Pressable
                    onPress={onOpenGuardianViewer}
                    style={[
                      styles.primaryBtn,
                      {
                        marginTop: spacing.sm,
                        backgroundColor: guardianAlert.coercionDetected
                          ? V.danger
                          : V.accent,
                      },
                    ]}
                  >
                    <Text style={styles.primaryBtnText}>
                      Abrir Visor de Emergencia ({guardianAlert.victimAlias})
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Master Switch + Pocket Mode */}
          <View style={styles.card}>
            <View style={styles.rowFirst}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Protección silenciosa</Text>
                <Text style={styles.rowDesc}>
                  El punto del título confirma si está activa
                </Text>
              </View>
              <Switch
                value={settings.masterOn}
                onValueChange={(value) => onUpdateSettings({ masterOn: value })}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>
            <View style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Modo Bolsillo (OLED)</Text>
                <Text style={styles.rowDesc}>
                  Pantalla negra al mínimo brillo para mantener sensores activos
                  (mantén presionado 1.5 s para salir)
                </Text>
              </View>
              <Pressable
                onPress={onActivatePocketMode}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Activar</Text>
              </Pressable>
            </View>
          </View>

          {/* Voice Keywords */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Activación por voz</Text>
              <Switch
                value={settings.voiceOn}
                onValueChange={(value) => onUpdateSettings({ voiceOn: value })}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>
            <Text style={styles.rowDesc}>
              Palabras clave on-device que disparan la alerta sin cambiar la
              pantalla:
            </Text>
            <View style={styles.chipsWrap}>
              {settings.keywords.map((word) => (
                <View key={word} style={styles.chip}>
                  <Text style={styles.chipText}>{word}</Text>
                  <Pressable
                    onPress={() => onRemoveKeyword(word)}
                    accessibilityLabel={`Quitar ${word}`}
                    hitSlop={6}
                  >
                    <Text style={styles.chipRemove}>×</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <View style={styles.inputRow}>
              <TextInput
                value={keywordInput}
                onChangeText={setKeywordInput}
                placeholder="Agregar palabra (ej. manzana)"
                placeholderTextColor={V.textSecondary}
                style={styles.input}
                onSubmitEditing={handleAddKeywordPress}
                returnKeyType="done"
              />
              <Pressable onPress={handleAddKeywordPress} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Agregar</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={onOpenVoiceLab}
              style={[styles.secondaryBtn, { marginTop: spacing.sm }]}
            >
              <Text style={styles.secondaryBtnText}>
                Registrar o probar mi voz (offline)
              </Text>
            </Pressable>
          </View>

          {/* Motion Sensors */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Sensores de movimiento</Text>

            <View style={[styles.rowFirst, { marginTop: spacing.sm }]}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Código táctil (3 golpes)</Text>
                <Text style={styles.rowDesc}>
                  3 golpes rítmicos en bolsillo (filtro anti-caminata)
                </Text>
              </View>
              <Switch
                value={settings.tactile3TapOn}
                onValueChange={(value) =>
                  onUpdateSettings({ tactile3TapOn: value })
                }
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Detección de forcejeo</Text>
                <Text style={styles.rowDesc}>
                  Acelerómetro analiza sacudidas bruscas sostenidas
                </Text>
              </View>
              <Switch
                value={settings.struggleOn}
                onValueChange={(value) =>
                  onUpdateSettings({ struggleOn: value })
                }
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>
                  Detección de caída / impacto
                </Text>
                <Text style={styles.rowDesc}>
                  Detecta caída libre e impacto con cambio angular
                </Text>
              </View>
              <Switch
                value={settings.fallOn}
                onValueChange={(value) => onUpdateSettings({ fallOn: value })}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.subBlock}>
              <Text style={styles.rowDesc}>
                Sensibilidad (evita falsas alarmas):
              </Text>
              <View style={styles.segmentedThree}>
                {SENSITIVITY_LEVELS.map((level) => {
                  const active = settings.sensitivity === level;
                  return (
                    <Pressable
                      key={level}
                      onPress={() => onUpdateSettings({ sensitivity: level })}
                      style={[
                        styles.segmentedBtn,
                        active && styles.segmentedBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentedText,
                          active && styles.segmentedTextActive,
                        ]}
                      >
                        {level}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Alert Payload */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Contenido de la alerta</Text>

            <View style={[styles.rowFirst, { marginTop: spacing.sm }]}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Ubicación GPS</Text>
                <Text style={styles.rowDesc}>
                  Enlace directo al mapa con coordenadas en vivo
                </Text>
              </View>
              <Switch
                value={settings.sendGps}
                onValueChange={(value) => onUpdateSettings({ sendGps: value })}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Audio ambiente (2.5 s)</Text>
                <Text style={styles.rowDesc}>
                  Bloques rotativos sendonly con borrado inmediato local
                </Text>
              </View>
              <Switch
                value={settings.sendAudio}
                onValueChange={(value) =>
                  onUpdateSettings({ sendAudio: value })
                }
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle}>Mensaje de texto</Text>
                <Text style={styles.rowDesc}>
                  Envío inmediato vía Telegram / SMS
                </Text>
              </View>
              <Switch
                value={settings.sendText}
                onValueChange={(value) => onUpdateSettings({ sendText: value })}
                trackColor={{ false: '#2B3648', true: V.success }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={styles.previewBox}>
              <Text style={styles.previewHeader}>
                Vista previa ({contacts.length} contactos vinculados):
              </Text>
              {previewLines.length > 0 ? (
                previewLines.map((line) => (
                  <Text key={line} style={styles.previewLine}>
                    • {line}
                  </Text>
                ))
              ) : (
                <Text style={styles.previewLine}>
                  Selecciona al menos un dato para enviar.
                </Text>
              )}
            </View>
          </View>

          {/* Real Backend Contacts & Telegram Invite */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Contactos de emergencia</Text>
              <Pressable
                onPress={() => void onRefreshContacts()}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>
                  {contactsLoading ? 'Cargando...' : 'Actualizar'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.contactActions}>
              <Pressable
                onPress={() => void handleInviteTelegramPress()}
                style={[styles.primaryBtn, styles.flex]}
              >
                <Text style={styles.primaryBtnText}>Invitar por Telegram</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleInviteGuardianPress()}
                style={[styles.secondaryBtn, styles.flex, { alignItems: 'center', paddingVertical: 10 }]}
              >
                <Text style={styles.secondaryBtnText}>Invitar guardián</Text>
              </Pressable>
            </View>

            <View style={styles.contactsList}>
              {contacts.length === 0 ? (
                <Text style={styles.rowDesc}>
                  Sin contactos vinculados todavía. Invita por Telegram o añade
                  un teléfono abajo.
                </Text>
              ) : (
                contacts.map((contact) => (
                  <View key={contact.id} style={styles.contactItem}>
                    <View style={styles.rowInfo}>
                      <Text style={styles.contactName}>{contact.name}</Text>
                      <Text style={styles.contactPhone}>
                        {contact.kind}
                        {contact.phone ? ` · ${contact.phone}` : ''}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void onRemoveContact(contact.id)}
                      style={styles.secondaryBtn}
                    >
                      <Text style={styles.secondaryBtnText}>Quitar</Text>
                    </Pressable>
                  </View>
                ))
              )}
            </View>

            <View style={styles.inputRow}>
              <TextInput
                value={contactName}
                onChangeText={setContactName}
                placeholder="Nombre"
                placeholderTextColor={V.textSecondary}
                style={styles.input}
              />
              <TextInput
                value={contactPhone}
                onChangeText={setContactPhone}
                placeholder="Teléfono"
                placeholderTextColor={V.textSecondary}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </View>

            <View style={styles.contactActions}>
              <Pressable
                onPress={() => void handleAddContactPress()}
                style={[styles.secondaryBtn, styles.flex, { alignItems: 'center', paddingVertical: 10 }]}
              >
                <Text style={styles.secondaryBtnText}>Añadir teléfono</Text>
              </Pressable>
              <Pressable onPress={handleManualTestPress} style={styles.dangerBtn}>
                <Text style={styles.dangerBtnText}>Probar alerta</Text>
              </Pressable>
            </View>
          </View>

          {/* Device Identity & Server VPS */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Identidad y Servidor</Text>
            <Text style={[styles.rowDesc, { marginTop: spacing.xs }]}>
              ID de instalación (solo lectura):{' '}
              {userId ??
                (registrationState === 'loading'
                  ? 'Registrando...'
                  : 'Pendiente de conexión')}
            </Text>
            {!userId ? (
              <Pressable
                onPress={() => void onRetryRegistration()}
                style={[styles.secondaryBtn, { marginTop: spacing.sm, alignItems: 'center' }]}
              >
                <Text style={styles.secondaryBtnText}>Reintentar registro</Text>
              </Pressable>
            ) : null}

            <View style={styles.inputRow}>
              <TextInput
                value={settings.alias}
                onChangeText={(alias) => onUpdateSettings({ alias })}
                placeholder="Tu alias (ej. Ana)"
                placeholderTextColor={V.textSecondary}
                style={styles.input}
              />
              <Pressable
                onPress={() => void handleSaveAliasPress()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Guardar</Text>
              </Pressable>
            </View>

            <View style={styles.inputRow}>
              <TextInput
                value={settings.backendUrl}
                onChangeText={(backendUrl) => onUpdateSettings({ backendUrl })}
                placeholder="https://165-22-152-237.nip.io"
                placeholderTextColor={V.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={styles.input}
              />
              <Pressable
                onPress={handleCheckBackendPress}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Probar</Text>
              </Pressable>
            </View>
          </View>

          {/* Hidden Access Info */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Acceso oculto</Text>
            <Text style={[styles.rowDesc, { marginTop: spacing.sm }]}>
              1. Mantén presionado ChromaTap por 1.2 s.{'\n'}
              2. En reposo, secuencia 1 → 3 → 4 → 2 abre esta Bóveda.{'\n'}
              3. Secuencia 4 → 2 → 3 → 1 abre Bóveda de Coacción silenciosa.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: V.background,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: V.border,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  shieldBadge: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: 'rgba(59, 130, 246, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shieldText: {
    color: '#60A5FA',
    fontSize: 15,
    fontWeight: '800',
  },
  vaultTitle: {
    color: V.textPrimary,
    fontSize: 16,
    fontWeight: '700',
  },
  vaultSubtitle: {
    color: V.textSecondary,
    fontSize: 11,
    marginTop: 1,
  },
  exitBtn: {
    backgroundColor: V.surfaceElevated,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  exitBtnText: {
    color: V.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  banner: {
    marginHorizontal: 18,
    marginTop: spacing.sm,
    backgroundColor: V.surfaceElevated,
    borderWidth: 1,
    borderColor: V.accent,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bannerText: {
    color: V.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingVertical: spacing.md,
    gap: 14,
  },
  card: {
    backgroundColor: V.surface,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.md,
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardTitle: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  rowFirst: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  rowInfo: {
    flex: 1,
  },
  rowTitle: {
    color: V.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  rowDesc: {
    color: V.textSecondary,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  subBlock: {
    marginTop: 12,
  },
  segmentedTwo: {
    flexDirection: 'row',
    backgroundColor: V.background,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.sm,
    padding: 3,
    marginTop: 8,
    gap: 4,
  },
  segmentedThree: {
    flexDirection: 'row',
    backgroundColor: V.background,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.sm,
    padding: 3,
    marginTop: 8,
    gap: 4,
  },
  segmentedBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 7,
    alignItems: 'center',
  },
  segmentedBtnActive: {
    backgroundColor: V.surfaceElevated,
  },
  segmentedText: {
    color: V.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  segmentedTextActive: {
    color: V.textPrimary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(59, 130, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(59, 130, 246, 0.38)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: {
    color: '#93C5FD',
    fontSize: 12,
    fontWeight: '600',
  },
  chipRemove: {
    color: '#93C5FD',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 16,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  input: {
    flex: 1,
    backgroundColor: V.background,
    borderWidth: 1,
    borderColor: V.border,
    color: V.textPrimary,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: V.accent,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  secondaryBtn: {
    backgroundColor: V.surfaceElevated,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: V.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  dangerBtn: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.45)',
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerBtnText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '700',
  },
  previewBox: {
    marginTop: 12,
    backgroundColor: V.background,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: V.border,
    borderRadius: radius.sm,
    padding: 10,
    gap: 4,
  },
  previewHeader: {
    color: V.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  previewLine: {
    color: '#CBD5E1',
    fontSize: 11,
    lineHeight: 16,
  },
  contactsList: {
    marginTop: spacing.xs,
    gap: 8,
  },
  contactItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    backgroundColor: V.background,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  contactName: {
    color: V.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  contactPhone: {
    color: V.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  contactActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: spacing.sm,
  },
});
