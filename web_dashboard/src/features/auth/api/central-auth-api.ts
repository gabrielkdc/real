import { request } from "@/features/emergencies/api/http";

export interface CentralSession {
  expires_at: string;
}

/** POST /central/login: the backend answers 204 and sets the HttpOnly `aegis_central` cookie. */
export function loginCentral(key: string): Promise<void> {
  return request<void>(
    "/api/v1/central/login",
    { method: "POST", body: JSON.stringify({ key }) },
    { notifyUnauthorized: false },
  );
}

/** GET /central/session: 200 with the expiry, or 401 when there is no valid cookie. */
export function fetchCentralSession(): Promise<CentralSession> {
  return request<CentralSession>("/api/v1/central/session", undefined, { notifyUnauthorized: false });
}

export function logoutCentral(): Promise<void> {
  return request<void>("/api/v1/central/logout", { method: "POST" }, { notifyUnauthorized: false });
}
