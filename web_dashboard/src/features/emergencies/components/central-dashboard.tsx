"use client";

import { useCallback, useReducer, useRef, useState } from "react";
import {
  acknowledgeEmergency,
  fetchActiveEmergencies,
  resolveEmergency,
} from "../api/emergencies-api";
import { ApiError } from "../api/http";
import { fetchCentralSession } from "@/features/auth/api/central-auth-api";
import { notifyUnauthorized } from "@/features/auth/model/session-events";
import { IoTZonePanel } from "@/features/iot/components/iot-zone-panel";
import { DEFAULT_ZONE_ID } from "@/features/iot/model/iot-zone";
import { useEventSocket } from "../hooks/use-event-socket";
import type { MonitorEvent } from "../model/contracts";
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
import { SelectedEmergencyPanel, type MonitorSubscribe } from "./selected-emergency-panel";

/**
 * Before reconnecting after a close without code (the backend may reject the handshake before
 * accepting it), confirm the session over REST so an expired cookie never loops reconnections.
 */
async function sessionStillValid(): Promise<boolean> {
  try {
    await fetchCentralSession();
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      notifyUnauthorized();
      return false;
    }
    return true;
  }
}

interface CentralDashboardProps {
  /** Rejects when the backend could not close the session; the dashboard then stays open. */
  onLogout: () => Promise<void>;
}

/** Container: owns emergency state, the monitor WebSocket and the REST actions. Rendered only with a session. */
export function CentralDashboard({ onLogout }: CentralDashboardProps) {
  const [state, dispatch] = useReducer(emergenciesReducer, initialEmergenciesState);
  const [pendingActions, setPendingActions] = useState<Record<string, EmergencyAction>>({});
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectionEpoch, setConnectionEpoch] = useState(0);
  const listenersRef = useRef(new Set<(message: MonitorEvent) => void>());

  const subscribe = useCallback<MonitorSubscribe>((listener) => {
    const listeners = listenersRef.current;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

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
  const socketStatus = useEventSocket("/ws/monitor", {
    onEvent: (message) => {
      dispatch({ type: "event", message, at: Date.now() });
      for (const listener of listenersRef.current) listener(message);
    },
    onOpen: () => {
      setConnectionEpoch((epoch) => epoch + 1);
      void resync();
    },
    // 4401 / 4403: the session is gone or lacks permission; the gate shows the login.
    onTerminalClose: () => notifyUnauthorized(),
    canReconnect: sessionStillValid,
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

  const handleLogout = async () => {
    setError(null);
    try {
      await onLogout();
    } catch {
      setError("No se pudo cerrar la sesión. Revisa la conexión e intenta de nuevo.");
    }
  };

  const emergencies = selectSortedEmergencies(state);
  const coercedVictims = emergencies
    .filter((e) => e.coercion_detected)
    .map((e) => e.victim_alias);
  // Follow the user's pick while it is still open; otherwise show the most urgent emergency.
  const activeId =
    selectedId && state.byId[selectedId] ? selectedId : (emergencies[0]?.emergency_id ?? null);
  const zoneId = (activeId && state.byId[activeId]?.iot_zone) || DEFAULT_ZONE_ID;

  return (
    <div className="flex h-dvh flex-col bg-bg text-ink">
      <DashboardHeader
        socketStatus={socketStatus}
        activeCount={selectActiveCount(state)}
        onLogout={() => void handleLogout()}
      />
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
            selectedId={activeId}
            pendingActions={pendingActions}
            onSelect={setSelectedId}
            onAction={handleAction}
          />
        </aside>
        <main className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-6 xl:grid-cols-[minmax(0,1fr)_400px]">
          <div className="flex min-h-0 flex-col">
            {activeId ? (
              <SelectedEmergencyPanel
                key={activeId}
                emergencyId={activeId}
                connectionEpoch={connectionEpoch}
                subscribe={subscribe}
              />
            ) : (
              <p className="m-auto text-sm text-muted">Esperando alertas de la comunidad…</p>
            )}
          </div>
          <div>
            <IoTZonePanel
              key={zoneId}
              zoneId={zoneId}
              emergencyId={activeId}
              connectionEpoch={connectionEpoch}
              subscribe={subscribe}
            />
          </div>
        </main>
      </div>
    </div>
  );
}
