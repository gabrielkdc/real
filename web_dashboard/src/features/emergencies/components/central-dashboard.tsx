"use client";

import { useCallback, useReducer, useState } from "react";
import {
  acknowledgeEmergency,
  fetchActiveEmergencies,
  resolveEmergency,
} from "../api/emergencies-api";
import { useMonitorSocket } from "../hooks/use-monitor-socket";
import {
  emergenciesReducer,
  initialEmergenciesState,
  selectActiveCount,
  selectSortedEmergencies,
} from "../model/emergencies-reducer";
import { fromDetail } from "../model/from-detail";
import { CoercionBanner } from "./coercion-banner";
import { DashboardHeader } from "./dashboard-header";
import type { EmergencyAction } from "./emergency-card";
import { EmergencyFeed } from "./emergency-feed";

/** Container: owns emergency state, the monitor WebSocket and the REST actions. */
export function CentralDashboard() {
  const [state, dispatch] = useReducer(emergenciesReducer, initialEmergenciesState);
  const [pendingActions, setPendingActions] = useState<Record<string, EmergencyAction>>({});
  const [error, setError] = useState<string | null>(null);

  const resync = useCallback(async () => {
    const requestedAt = Date.now();
    try {
      const details = await fetchActiveEmergencies();
      dispatch({
        type: "hydrate",
        emergencies: details.map(fromDetail),
        requestedAt,
        at: Date.now(),
      });
    } catch {
      setError("No se pudo cargar el estado inicial de emergencias.");
    }
  }, []);

  // onOpen fires on the first connection and on every reconnection, so the initial
  // GET /emergencies/active and the post-outage resync share one path.
  const socketStatus = useMonitorSocket({
    onEvent: (message) => dispatch({ type: "event", message, at: Date.now() }),
    onOpen: () => void resync(),
  });

  const handleAction = useCallback(async (id: string, action: EmergencyAction) => {
    setPendingActions((current) => ({ ...current, [id]: action }));
    setError(null);
    try {
      if (action === "acknowledge") {
        const detail = await acknowledgeEmergency(id);
        dispatch({ type: "upsert", emergency: fromDetail(detail), at: Date.now() });
      } else {
        await resolveEmergency(id);
        dispatch({ type: "remove", emergencyId: id });
      }
    } catch {
      setError(
        action === "acknowledge"
          ? "No se pudo confirmar la atención. Intenta de nuevo."
          : "No se pudo marcar como resuelta. Intenta de nuevo.",
      );
    } finally {
      setPendingActions((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }, []);

  const emergencies = selectSortedEmergencies(state);
  const coercedVictims = emergencies
    .filter((e) => e.coercion_detected)
    .map((e) => e.victim_alias);

  return (
    <div className="flex h-dvh flex-col bg-bg text-ink">
      <DashboardHeader socketStatus={socketStatus} activeCount={selectActiveCount(state)} />
      {coercedVictims.length > 0 ? <CoercionBanner victims={coercedVictims} /> : null}
      {error ? (
        <p role="alert" className="border-b border-warning/40 bg-warning/10 px-6 py-2 text-sm text-warning">
          {error}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <aside className="flex w-full max-w-md min-h-0 flex-col border-r border-line bg-surface">
          <EmergencyFeed
            emergencies={emergencies}
            pendingActions={pendingActions}
            onAction={handleAction}
          />
        </aside>
        <main className="flex flex-1 items-center justify-center p-6">
          <p className="text-sm text-muted">
            {emergencies.length > 0
              ? "Mapa GPS y audio en vivo se mostrarán aquí."
              : "Esperando alertas de la comunidad…"}
          </p>
        </main>
      </div>
    </div>
  );
}
