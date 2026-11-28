import { request } from "@/features/emergencies/api/http";
import type { IoTZoneState } from "@/features/emergencies/model/contracts";
import type { IotCommandRequest } from "../model/iot-zone";

export function fetchIotZone(zoneId: string): Promise<IoTZoneState> {
  return request<IoTZoneState>(`/api/v1/iot/${encodeURIComponent(zoneId)}`);
}

export function sendIotCommand(zoneId: string, body: IotCommandRequest): Promise<IoTZoneState> {
  return request<IoTZoneState>(`/api/v1/iot/${encodeURIComponent(zoneId)}/command`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
