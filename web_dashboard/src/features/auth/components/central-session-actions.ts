import { ApiError } from "@/features/emergencies/api/http";
import { fetchCentralSession, loginCentral, logoutCentral } from "../api/central-auth-api";
import { SessionNotKeptError } from "../model/session";

/** Logs in and returns the session expiry; a 401 right after a 204 login means the cookie was not kept. */
export async function loginAndReadSession(key: string): Promise<string> {
  await loginCentral(key);
  try {
    const { expires_at } = await fetchCentralSession();
    return expires_at;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) throw new SessionNotKeptError();
    throw error;
  }
}

/**
 * Resolves only when the backend no longer holds a session (204, or 401 = already gone). Any other
 * failure rejects: the HttpOnly cookie may still be valid, so the UI must not pretend it logged out.
 */
export async function logoutAndConfirm(): Promise<void> {
  try {
    await logoutCentral();
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return;
    throw error;
  }
}
