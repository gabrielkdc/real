import type { EmergencyStatus, TriggerType } from "./contracts";

export const TRIGGER_LABELS: Record<TriggerType, string> = {
  TACTILE_3_TAP: "3 Golpes",
  VOICE_KEYWORD: "Palabra Clave",
  KINEMATIC_STRUGGLE: "Forcejeo",
  KINEMATIC_FALL: "Caída",
  COERCION_SEQUENCE: "Coacción",
  MULTIMODAL: "Multimodal",
  MANUAL_TEST: "Prueba Manual",
};

export const STATUS_LABELS: Record<EmergencyStatus, string> = {
  ACTIVE: "Activa",
  ACKNOWLEDGED: "En atención",
  RESOLVED: "Resuelta",
};
