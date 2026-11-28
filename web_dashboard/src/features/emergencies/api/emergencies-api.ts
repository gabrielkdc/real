import type { EmergencyDetail, ResolveResponse } from "../model/contracts";
import { resolveApiUrl } from "./endpoints";

const OPERATOR = "Central Vecinal";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(resolveApiUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`${init?.method ?? "GET"} ${path} failed with ${response.status}`);
  }
  return (await response.json()) as T;
}

export function fetchActiveEmergencies(signal?: AbortSignal): Promise<EmergencyDetail[]> {
  return request<EmergencyDetail[]>("/api/v1/emergencies/active", { signal });
}

export function acknowledgeEmergency(id: string): Promise<EmergencyDetail> {
  return request<EmergencyDetail>(`/api/v1/emergencies/${encodeURIComponent(id)}/acknowledge`, {
    method: "POST",
    body: JSON.stringify({ acknowledged_by: OPERATOR }),
  });
}

export function resolveEmergency(id: string): Promise<ResolveResponse> {
  return request<ResolveResponse>(`/api/v1/emergencies/${encodeURIComponent(id)}/resolve`, {
    method: "POST",
    body: JSON.stringify({ is_duress: false, resolved_by: OPERATOR }),
  });
}
