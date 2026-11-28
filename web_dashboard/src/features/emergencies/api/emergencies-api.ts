import type { EmergencyDetail, ResolveResponse } from "../model/contracts";
import { request } from "./http";

export function fetchActiveEmergencies(signal?: AbortSignal): Promise<EmergencyDetail[]> {
  return request<EmergencyDetail[]>("/api/v1/emergencies/active", { signal });
}

export function fetchEmergency(id: string): Promise<EmergencyDetail> {
  return request<EmergencyDetail>(`/api/v1/emergencies/${encodeURIComponent(id)}`);
}

export function fetchLiveEmergency(token: string): Promise<EmergencyDetail> {
  return request<EmergencyDetail>(`/api/v1/emergencies/live/${encodeURIComponent(token)}`);
}

/** acknowledged_by is taken from the credential (auth-contract §4); the body stays empty. */
export function acknowledgeEmergency(id: string): Promise<EmergencyDetail> {
  return request<EmergencyDetail>(`/api/v1/emergencies/${encodeURIComponent(id)}/acknowledge`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function resolveEmergency(id: string): Promise<ResolveResponse> {
  return request<ResolveResponse>(`/api/v1/emergencies/${encodeURIComponent(id)}/resolve`, {
    method: "POST",
    body: JSON.stringify({ is_duress: false, resolved_by: "Central Vecinal" }),
  });
}
