"use client";

import { useCallback, useEffect, useReducer, useState } from "react";
import { CentralDashboard } from "@/features/emergencies/components/central-dashboard";
import { ApiError } from "@/features/emergencies/api/http";
import { fetchCentralSession } from "../api/central-auth-api";
import { initialSessionState, sessionReducer } from "../model/session";
import { subscribeUnauthorized } from "../model/session-events";
import { loginAndReadSession, logoutAndConfirm } from "./central-session-actions";
import { LoginScreen } from "./login-screen";

/** Longest delay setTimeout accepts; the 12 h Central session is far below it. */
const MAX_TIMER_MS = 2_147_483_647;

function FullScreenMessage({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-bg p-6 text-center text-sm text-muted">
      {children}
    </main>
  );
}

/**
 * Renders the Central dashboard only for a verified session (fail closed): GET /central/session
 * on load, login on 401, and back to login on any later 401, WS 4401/4403 or cookie expiry.
 */
export function CentralAuthGate() {
  const [session, dispatch] = useReducer(sessionReducer, initialSessionState);
  const [checkNonce, setCheckNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchCentralSession()
      .then(({ expires_at }) => {
        if (!cancelled) dispatch({ type: "session-ok", expiresAt: expires_at });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        dispatch(error instanceof ApiError && error.status === 401 ? { type: "session-missing" } : { type: "session-error" });
      });
    return () => {
      cancelled = true;
    };
  }, [checkNonce]);

  useEffect(() => subscribeUnauthorized(() => dispatch({ type: "unauthorized" })), []);

  // Compares the server expiry with the browser clock; with clock skew the next REST 401 still applies.
  const expiresAt = session.status === "authenticated" ? session.expiresAt : null;
  useEffect(() => {
    if (!expiresAt) return;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (Number.isNaN(remaining)) return;
    const timer = setTimeout(() => dispatch({ type: "unauthorized" }), Math.min(Math.max(remaining, 0), MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  const login = useCallback(async (key: string) => {
    dispatch({ type: "session-ok", expiresAt: await loginAndReadSession(key) });
  }, []);

  // Rejects (dashboard stays open) when the backend could not close the session.
  const logout = useCallback(async () => {
    await logoutAndConfirm();
    dispatch({ type: "logged-out" });
  }, []);

  const retry = () => {
    dispatch({ type: "recheck" });
    setCheckNonce((n) => n + 1);
  };

  switch (session.status) {
    case "checking":
      return <FullScreenMessage>Verificando sesión…</FullScreenMessage>;
    case "error":
      return (
        <FullScreenMessage>
          <p>No se pudo verificar la sesión con el servidor.</p>
          <button
            type="button"
            onClick={retry}
            className="rounded-lg border border-line px-3 py-2 font-semibold text-ink hover:bg-elevated"
          >
            Reintentar
          </button>
        </FullScreenMessage>
      );
    case "unauthenticated":
      return <LoginScreen notice={session.notice} onLogin={login} />;
    case "authenticated":
      return <CentralDashboard onLogout={logout} />;
  }
}
