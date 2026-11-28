import type { IoTZoneState, MonitorEvent } from "@/features/emergencies/model/contracts";

/** Default demo zone (backend `DEFAULT_ZONE_ID`), used when no emergency is selected. */
export const DEFAULT_ZONE_ID = "cuadra_chihuahua_01";

export type IotCommandName = "ACTIVATE" | "DEACTIVATE" | "SET";

/** Body of POST /api/v1/iot/{zone_id}/command. */
export interface IotCommandRequest {
  command: IotCommandName;
  exterior_lights_on: boolean;
  community_siren_on: boolean;
  emergency_id: string | null;
}

/** Applies an `iot.updated` event for `zoneId`; `at` stamps updated_at (the event carries none). */
export function applyIotEvent(
  state: IoTZoneState | null,
  zoneId: string,
  message: MonitorEvent,
  at: string,
): IoTZoneState | null {
  if (message.event !== "iot.updated" || message.data.zone_id !== zoneId) return state;
  return {
    zone_id: zoneId,
    exterior_lights_on: message.data.exterior_lights_on,
    community_siren_on: message.data.community_siren_on,
    updated_at: at,
  };
}

/** Builds an explicit command so changing one device never resets the other. */
export function buildIotCommand(
  target: { lights: boolean; siren: boolean },
  emergencyId: string | null,
): IotCommandRequest {
  const command: IotCommandName =
    target.lights && target.siren ? "ACTIVATE" : !target.lights && !target.siren ? "DEACTIVATE" : "SET";
  return {
    command,
    exterior_lights_on: target.lights,
    community_siren_on: target.siren,
    emergency_id: emergencyId,
  };
}
