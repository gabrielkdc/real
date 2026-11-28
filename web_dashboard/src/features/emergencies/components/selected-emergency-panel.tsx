"use client";

import { useEffect, useReducer } from "react";
import { EmergencyLiveView } from "@/features/live/components/emergency-live-view";
import { EvidencePanel } from "@/features/live/components/evidence-panel";
import {
  createLiveEmergencyState,
  liveEmergencyReducer,
} from "@/features/live/model/live-emergency-reducer";
import { fetchEmergency } from "../api/emergencies-api";
import type { MonitorEvent } from "../model/contracts";
import { STATUS_LABELS, TRIGGER_LABELS } from "../model/trigger-labels";

export type MonitorSubscribe = (listener: (message: MonitorEvent) => void) => () => void;

interface SelectedEmergencyPanelProps {
  emergencyId: string;
  /** Increments on every monitor (re)connection so the detail is reloaded after an outage. */
  connectionEpoch: number;
  subscribe: MonitorSubscribe;
}

/** Container for the selected emergency: loads its detail and follows its live events. Keyed by id. */
export function SelectedEmergencyPanel({
  emergencyId,
  connectionEpoch,
  subscribe,
}: SelectedEmergencyPanelProps) {
  const [state, dispatch] = useReducer(liveEmergencyReducer, emergencyId, createLiveEmergencyState);

  useEffect(
    () => subscribe((message) => dispatch({ type: "event", message, at: Date.now() })),
    [subscribe],
  );

  useEffect(() => {
    let cancelled = false;
    fetchEmergency(emergencyId)
      .then((detail) => {
        if (!cancelled) dispatch({ type: "hydrate", detail, at: Date.now() });
      })
      .catch(() => {
        // The feed still shows the emergency; the panel keeps WebSocket data until the next resync.
      });
    return () => {
      cancelled = true;
    };
  }, [emergencyId, connectionEpoch]);

  const emergency = state.emergency;

  return (
    <section aria-label="Emergencia seleccionada" className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-bold text-ink">{emergency?.victim_alias ?? "Cargando…"}</h2>
        {emergency ? (
          <p className="text-sm text-muted">
            {TRIGGER_LABELS[emergency.trigger_type]} · {STATUS_LABELS[emergency.status]}
            {emergency.battery_pct !== null ? ` · Batería ${emergency.battery_pct}%` : ""}
          </p>
        ) : null}
      </div>
      <EmergencyLiveView state={state} mapClassName="min-h-72 flex-1" />
      <EvidencePanel state={state} />
    </section>
  );
}
