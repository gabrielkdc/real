import { resolveApiUrl } from "@/features/emergencies/api/endpoints";
import { ApiError } from "@/features/emergencies/api/emergencies-api";
import type { IoTZoneState } from "@/features/emergencies/model/contracts";
import type { IotCommandRequest } from "../model/iot-zone";

async function requestZone(path: string, init?: RequestInit): Promise<IoTZoneState> {
  const response = await fetch(resolveApiUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ApiError(`${init?.method ?? "GET"} ${path} failed with ${response.status}`, response.status);
  }
  return (await response.json()) as IoTZoneState;
}

export function fetchIotZone(zoneId: string): Promise<IoTZoneState> {
  return requestZone(`/api/v1/iot/${encodeURIComponent(zoneId)}`);
}

export function sendIotCommand(zoneId: string, body: IotCommandRequest): Promise<IoTZoneState> {
  return requestZone(`/api/v1/iot/${encodeURIComponent(zoneId)}/command`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}
