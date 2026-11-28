"use client";

import { useCallback, useReducer, useState } from "react";
import { fetchLiveEmergency } from "@/features/emergencies/api/emergencies-api";
import { ConnectionIndicator } from "@/features/emergencies/components/connection-indicator";
import { useEventSocket } from "@/features/emergencies/hooks/use-event-socket";
import { STATUS_LABELS, TRIGGER_LABELS } from "@/features/emergencies/model/trigger-labels";
import { classifyLiveLinkError, linkStateFromClose, type LiveLinkState } from "../model/live-link";
import { createLiveEmergencyState, liveEmergencyReducer } from "../model/live-emergency-reducer";
import { EmergencyLiveView } from "./emergency-live-view";

const timeFormatter = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit" });

const CLOSED_LINK_COPY: Record<Exclude<LiveLinkState, "open">, { title: string; body: string }> = {
  expired: {
    title: "Este enlace ya venció",
    body: "Por seguridad, los enlaces de alerta dejan de funcionar 30 minutos después de cerrar la emergencia.",
  },
  "not-found": {
    title: "Enlace no válido",
    body: "Revisa que el enlace esté completo o pide uno nuevo a la Central Vecinal.",
  },
};

/**
 * Public, mobile-first view opened from the Telegram link (no login): GPS, status/coercion and live
 * audio. The ephemeral token in the URL is the only credential; 410 / close 4410 end the view.
 */
export function LiveEmergencyPage({ token }: { token: string }) {
  const [state, dispatch] = useReducer(liveEmergencyReducer, null, createLiveEmergencyState);
  const [linkState, setLinkState] = useState<LiveLinkState>("open");

  const load = useCallback(async (): Promise<LiveLinkState> => {
    try {
      const detail = await fetchLiveEmergency(token);
      dispatch({ type: "hydrate", detail, at: Date.now() });
      return "open";
    } catch (error) {
      const next = classifyLiveLinkError(error);
      if (next !== "open") setLinkState(next);
      return next;
    }
  }, [token]);

  const socketStatus = useEventSocket(
    linkState === "open" ? `/ws/live/${encodeURIComponent(token)}` : null,
    {
      onEvent: (message) => dispatch({ type: "event", message, at: Date.now() }),
      onOpen: () => void load(),
      onTerminalClose: (code) => setLinkState(linkStateFromClose(code)),
      // A rejected handshake only shows close 1006, so REST decides whether the link still works.
      canReconnect: async () => (await load()) === "open",
    },
  );

  if (linkState !== "open") {
    const copy = CLOSED_LINK_COPY[linkState];
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="text-xl font-bold text-ink">{copy.title}</h1>
        <p className="text-sm text-muted">{copy.body}</p>
      </main>
    );
  }

  const emergency = state.emergency;
  const resolved = emergency?.status === "RESOLVED";

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-danger">Alerta en vivo</p>
          <h1 className="text-2xl font-bold text-ink">{emergency?.victim_alias ?? "Cargando…"}</h1>
          {emergency ? (
            <p className="text-sm text-muted">
              {TRIGGER_LABELS[emergency.trigger_type]} · {STATUS_LABELS[emergency.status]} · desde{" "}
              {timeFormatter.format(new Date(emergency.created_at))}
            </p>
          ) : null}
        </div>
        <ConnectionIndicator status={socketStatus} />
      </header>

      {emergency?.coercion_detected && !resolved ? (
        <p role="alert" className="coercion-banner rounded-xl bg-danger px-4 py-3 text-center font-extrabold text-white">
          ⚠️ COACCIÓN DETECTADA — ALERTA CONTINUA ACTIVA
        </p>
      ) : null}

      {resolved ? (
        <p role="status" className="rounded-xl border border-success/40 bg-success/10 px-4 py-3 text-sm text-success">
          La emergencia fue cerrada por la Central.
        </p>
      ) : null}

      <EmergencyLiveView state={state} mapClassName="h-[45dvh] min-h-64" />

      {emergency?.battery_pct != null ? (
        <p className="text-center text-xs text-muted">Batería del teléfono: {emergency.battery_pct}%</p>
      ) : null}
    </main>
  );
}
