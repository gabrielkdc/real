import { describe, expect, it } from "vitest";
import { ApiError } from "@/features/emergencies/api/http";
import {
  initialSessionState,
  loginErrorMessage,
  SessionNotKeptError,
  sessionReducer,
} from "./session";

describe("sessionReducer", () => {
  it("starts checking the session before showing anything", () => {
    expect(initialSessionState).toEqual({ status: "checking" });
  });

  it("enters the dashboard when GET /central/session answers 200", () => {
    expect(
      sessionReducer(initialSessionState, {
        type: "session-ok",
        expiresAt: "2026-11-29T10:00:00.000Z",
      }),
    ).toEqual({ status: "authenticated", expiresAt: "2026-11-29T10:00:00.000Z" });
  });

  it("shows the login on 401 at load without an expiry notice", () => {
    expect(sessionReducer(initialSessionState, { type: "session-missing" })).toEqual({
      status: "unauthenticated",
      notice: null,
    });
  });

  it("returns to the login with an expiry notice when an authenticated session gets a 401", () => {
    const authenticated = sessionReducer(initialSessionState, {
      type: "session-ok",
      expiresAt: "x",
    });

    expect(sessionReducer(authenticated, { type: "unauthorized" })).toEqual({
      status: "unauthenticated",
      notice: "expired",
    });
  });

  it("ignores late 401 signals once the login is already shown", () => {
    const loggedOut = sessionReducer(initialSessionState, { type: "logged-out" });

    expect(sessionReducer(loggedOut, { type: "unauthorized" })).toBe(loggedOut);
  });

  it("shows a logged-out notice after the logout button", () => {
    const authenticated = sessionReducer(initialSessionState, {
      type: "session-ok",
      expiresAt: "x",
    });

    expect(sessionReducer(authenticated, { type: "logged-out" })).toEqual({
      status: "unauthenticated",
      notice: "logged-out",
    });
  });

  it("fails closed when the session cannot be verified (network error, backend without login)", () => {
    expect(sessionReducer(initialSessionState, { type: "session-error" })).toEqual({
      status: "error",
    });
  });
});

describe("loginErrorMessage", () => {
  it.each([
    [new ApiError("x", 401), "Clave incorrecta."],
    [new ApiError("x", 429), "Demasiados intentos. Espera un minuto e inténtalo de nuevo."],
    [new ApiError("x", 500), "No se pudo iniciar sesión. Intenta de nuevo."],
    [new TypeError("Failed to fetch"), "No se pudo iniciar sesión. Intenta de nuevo."],
    [
      new SessionNotKeptError(),
      "La clave es correcta, pero el navegador no guardó la sesión. Abre la Central por HTTPS.",
    ],
  ])("maps %s to a Spanish message", (error, message) => {
    expect(loginErrorMessage(error)).toBe(message);
  });
});
