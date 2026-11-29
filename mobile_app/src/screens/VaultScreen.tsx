import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  GuardianActiveAlert,
  GuardianWsState,
} from '../hooks/useGuardianSocket';
import { buildPayloadPreviewLines } from '../logic/stealthSequences';
import { checkBackendHealth } from '../services/api';
import { radius, spacing, themes } from '../theme/tokens';
import type {
  AppSettings,
  DeviceRole,
  EmergencyContact,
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
  readonly activeEmergencyId: string | null;
  readonly chunksUploaded: number;
  readonly guardianWsState: GuardianWsState;
  readonly guardianAlert: GuardianActiveAlert | null;
  readonly onOpenGuardianViewer: () => void;
  readonly onClose: () => void;
  readonly onUpdateSettings: (patch: Partial<AppSettings>) => void;
  readonly onAddKeyword: (word: string) => boolean;
  readonly onRemoveKeyword: (word: string) => void;
  readonly onAddContact: (contact: Omit<EmergencyContact, 'id'>) => boolean;
  readonly onRemoveContact: (id: string) => void;
  readonly onTriggerManualTest: () => void;
  readonly onResolveRealEmergency: () => void;
  readonly onActivatePocketMode: () => void;
  readonly onOpenVoiceLab: () => void;
}

export function VaultScreen({
  mode,
  settings,
  activeEmergencyId,
  chunksUploaded,
  guardianWsState,
  guardianAlert,
  onOpenGuardianViewer,
  onClose,
  onUpdateSettings,
  onAddKeyword,
  onRemoveKeyword,
  onAddContact,
  onRemoveContact,
  onTriggerManualTest,
  onResolveRealEmergency,
  onActivatePocketMode,
  onOpenVoiceLab,
}: VaultScreenProps) {
  const [keywordInput, setKeywordInput] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactTelegram, setContactTelegram] = useState('');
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
    }, 2600);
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

  const handleAddContactPress = () => {
    if (
      onAddContact({
        name: contactName,
        phone: contactPhone,
        telegramChatId: contactTelegram,
      })
    ) {
      setContactName('');
      setContactPhone('');
      setContactTelegram('');
      showBanner('Contacto guardado');
    } else {
      showBanner('Ingresa nombre y teléfono');
    }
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
                style={[styles.primaryBtn, { marginTop: spacing.sm, backgroundColor: V.success }]}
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
                    onPress={() => onUpdateSettings({ role: item.id })}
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
                    ? 'Conectado'
                    : guardianWsState === 'connecting'
                      ? 'Conectando...'
                      : 'Desconectado'}
                </Text>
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
                  (doble toque para salir)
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
                Vista previa ({settings.contacts.length} contactos):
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

          {/* Contacts */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Contactos de emergencia</Text>

            <View style={styles.contactsList}>
              {settings.contacts.map((contact) => (
                <View key={contact.id} style={styles.contactItem}>
                  <View style={styles.rowInfo}>
                    <Text style={styles.contactName}>{contact.name}</Text>
                    <Text style={styles.contactPhone}>
                      {contact.phone}
                      {contact.telegramChatId
                        ? ` · TG ${contact.telegramChatId}`
                        : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => onRemoveContact(contact.id)}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>Quitar</Text>
                  </Pressable>
                </View>
              ))}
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
            <TextInput
              value={contactTelegram}
              onChangeText={setContactTelegram}
              placeholder="Telegram Chat ID (opcional)"
              placeholderTextColor={V.textSecondary}
              style={[styles.input, { marginTop: spacing.sm }]}
            />

            <View style={styles.contactActions}>
              <Pressable
                onPress={handleAddContactPress}
                style={[styles.primaryBtn, styles.flex]}
              >
                <Text style={styles.primaryBtnText}>Añadir contacto</Text>
              </Pressable>
              <Pressable onPress={handleManualTestPress} style={styles.dangerBtn}>
                <Text style={styles.dangerBtnText}>Probar alerta</Text>
              </Pressable>
            </View>
          </View>

          {/* Backend VPS Config */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Servidor Backend (VPS)</Text>
            <Text style={[styles.rowDesc, { marginTop: spacing.xs }]}>
              URL pública de DigitalOcean y usuario vinculado:
            </Text>
            <TextInput
              value={settings.backendUrl}
              onChangeText={(backendUrl) => onUpdateSettings({ backendUrl })}
              placeholder="https://aegis.example.com"
              placeholderTextColor={V.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={[styles.input, { marginTop: spacing.sm }]}
            />
            <View style={styles.inputRow}>
              <TextInput
                value={settings.userId}
                onChangeText={(userId) => onUpdateSettings({ userId })}
                placeholder="usr_demo_01"
                placeholderTextColor={V.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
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
    marginTop: spacing.sm,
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
