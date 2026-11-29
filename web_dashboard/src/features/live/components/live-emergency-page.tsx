"use client";

import Image from "next/image";
import { useCallback, useReducer, useState } from "react";
import { ApiError, fetchLiveEmergency } from "@/features/emergencies/api/emergencies-api";
import { ConnectionIndicator } from "@/features/emergencies/components/connection-indicator";
import { useEventSocket } from "@/features/emergencies/hooks/use-event-socket";
import { STATUS_LABELS, TRIGGER_LABELS } from "@/features/emergencies/model/trigger-labels";
import { createLiveEmergencyState, liveEmergencyReducer } from "../model/live-emergency-reducer";
import { EmergencyLiveView } from "./emergency-live-view";

const timeFormatter = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit" });

/** Public, mobile-first view opened from the Telegram link: GPS, status/coercion and live audio. */
export function LiveEmergencyPage({ token }: { token: string }) {
  const [state, dispatch] = useReducer(liveEmergencyReducer, null, createLiveEmergencyState);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    try {
      const detail = await fetchLiveEmergency(token);
      dispatch({ type: "hydrate", detail, at: Date.now() });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setNotFound(true);
    }
  }, [token]);

  // An unknown token is rejected at handshake (no close code to read), so REST 404 decides.
  const socketStatus = useEventSocket(notFound ? null : `/ws/live/${encodeURIComponent(token)}`, {
    onEvent: (message) => dispatch({ type: "event", message, at: Date.now() }),
    onOpen: () => void load(),
  });

  if (notFound) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-2 p-6 text-center">
        <h1 className="text-xl font-bold text-ink">Enlace no válido o expirado</h1>
        <p className="text-sm text-muted">Pide a la Central Vecinal un enlace nuevo.</p>
      </main>
    );
  }

  const emergency = state.emergency;
  const resolved = emergency?.status === "RESOLVED";

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Image
            src="/chromatap-icon.png"
            alt="ChromaTap"
            width={32}
            height={32}
            unoptimized
            className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-line/60"
          />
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
