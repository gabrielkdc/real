import { ApiError } from "@/features/emergencies/api/http";

export type SessionNotice = "expired" | "logged-out" | null;

/** No emergency data is rendered unless the status is "authenticated" (fail closed). */
export type SessionState =
  | { status: "checking" }
  | { status: "authenticated"; expiresAt: string }
  | { status: "unauthenticated"; notice: SessionNotice }
  | { status: "error" };

export type SessionAction =
  | { type: "session-ok"; expiresAt: string }
  /** GET /central/session answered 401 at load. */
  | { type: "session-missing" }
  /** Any REST 401 or WS 4401/4403 while the dashboard was open. */
  | { type: "unauthorized" }
  | { type: "logged-out" }
  /** The session could not be verified (network error, backend without the auth contract). */
  | { type: "session-error" }
  | { type: "recheck" };

export const initialSessionState: SessionState = { status: "checking" };

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "session-ok":
      return { status: "authenticated", expiresAt: action.expiresAt };
    case "session-missing":
      return { status: "unauthenticated", notice: null };
    case "unauthorized":
      return state.status === "authenticated" ? { status: "unauthenticated", notice: "expired" } : state;
    case "logged-out":
      return { status: "unauthenticated", notice: "logged-out" };
    case "session-error":
      return { status: "error" };
    case "recheck":
      return { status: "checking" };
  }
}

/** Login answered 204 but the next session check got 401: the browser did not keep the cookie. */
export class SessionNotKeptError extends Error {
  constructor() {
    super("The Central session cookie was not kept by the browser");
    this.name = "SessionNotKeptError";
  }
}

export function loginErrorMessage(error: unknown): string {
  if (error instanceof SessionNotKeptError) {
    return "La clave es correcta, pero el navegador no guardó la sesión. Abre la Central por HTTPS.";
  }
  if (error instanceof ApiError && error.status === 401) return "Clave incorrecta.";
  if (error instanceof ApiError && error.status === 429) {
    return "Demasiados intentos. Espera un minuto e inténtalo de nuevo.";
  }
  return "No se pudo iniciar sesión. Intenta de nuevo.";
}
