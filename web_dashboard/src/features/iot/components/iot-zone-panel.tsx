"use client";

import { useEffect, useRef, useState } from "react";
import type { MonitorSubscribe } from "@/features/emergencies/components/selected-emergency-panel";
import type { IoTZoneState } from "@/features/emergencies/model/contracts";
import { fetchIotZone, sendIotCommand } from "../api/iot-api";
import { useSirenSound } from "../hooks/use-siren-sound";
import { applyIotEvent, buildIotCommand } from "../model/iot-zone";
import { NeighborhoodIoTSimulator } from "./neighborhood-iot-simulator";

interface IoTZonePanelProps {
  zoneId: string;
  /** Linked to commands so the backend/MQTT payload references the emergency being handled. */
  emergencyId: string | null;
  connectionEpoch: number;
  subscribe: MonitorSubscribe;
}

/** Container for the block simulator: zone state, live iot.updated, manual commands and siren sound. */
export function IoTZonePanel({ zoneId, emergencyId, connectionEpoch, subscribe }: IoTZonePanelProps) {
  const [zone, setZone] = useState<IoTZoneState | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [soundOn, setSoundOn] = useState(false);
  const eventSeenRef = useRef(false);

  useEffect(
    () =>
      subscribe((message) => {
        if (message.event !== "iot.updated") return;
        eventSeenRef.current = true;
        setZone((current) => applyIotEvent(current, zoneId, message, new Date().toISOString()));
      }),
    [subscribe, zoneId],
  );

  useEffect(() => {
    let cancelled = false;
    eventSeenRef.current = false;
    fetchIotZone(zoneId)
      .then((state) => {
        // A live update that arrived while the GET was in flight is newer than its snapshot.
        if (!cancelled && !eventSeenRef.current) setZone(state);
      })
      .catch(() => {
        if (!cancelled) setError("No se pudo leer el estado de la cuadra.");
      });
    return () => {
      cancelled = true;
    };
  }, [zoneId, connectionEpoch]);

  const lightsOn = zone?.exterior_lights_on ?? false;
  const sirenOn = zone?.community_siren_on ?? false;
  useSirenSound(sirenOn && soundOn);

  const send = async (target: { lights: boolean; siren: boolean }) => {
    setPending(true);
    setError(null);
    try {
      setZone(await sendIotCommand(zoneId, buildIotCommand(target, emergencyId)));
    } catch {
      setError("No se pudo enviar el comando a la cuadra. Intenta de nuevo.");
    } finally {
      setPending(false);
    }
  };

  const toggleClass = (on: boolean, tone: "warning" | "danger") =>
    `flex-1 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
      on
        ? tone === "warning"
          ? "border-warning bg-warning/15 text-warning"
          : "border-danger bg-danger/15 text-danger"
        : "border-line text-ink hover:bg-elevated"
    }`;

  return (
    <section aria-label="Simulador IoT de la cuadra" className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted">Cuadra IoT</h2>
        <p className="truncate font-mono text-xs text-muted">{zoneId}</p>
      </div>

      <NeighborhoodIoTSimulator lightsOn={lightsOn} sirenOn={sirenOn} />

      <p className="text-xs text-muted" aria-live="polite">
        Luces exteriores: <strong className={lightsOn ? "text-warning" : "text-ink"}>{lightsOn ? "ENCENDIDAS" : "APAGADAS"}</strong>
        {" · "}
        Sirena comunitaria: <strong className={sirenOn ? "text-danger" : "text-ink"}>{sirenOn ? "ACTIVA" : "INACTIVA"}</strong>
      </p>

      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={lightsOn}
          disabled={pending}
          onClick={() => void send({ lights: !lightsOn, siren: sirenOn })}
          className={toggleClass(lightsOn, "warning")}
        >
          Luces {lightsOn ? "ON" : "OFF"}
        </button>
        <button
          type="button"
          aria-pressed={sirenOn}
          disabled={pending}
          onClick={() => void send({ lights: lightsOn, siren: !sirenOn })}
          className={toggleClass(sirenOn, "danger")}
        >
          Sirena {sirenOn ? "ON" : "OFF"}
        </button>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => void send({ lights: true, siren: true })}
          className="flex-1 rounded-lg bg-danger px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          Activar todo
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => void send({ lights: false, siren: false })}
          className="flex-1 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-elevated disabled:opacity-50"
        >
          Apagar todo
        </button>
      </div>

      <button
        type="button"
        aria-pressed={soundOn}
        onClick={() => setSoundOn((on) => !on)}
        className="self-start text-xs font-semibold text-accent hover:underline"
      >
        {soundOn ? "Silenciar sonido de sirena" : "Activar sonido de sirena"}
      </button>

      {error ? (
        <p role="alert" className="text-xs text-warning">
          {error}
        </p>
      ) : null}
    </section>
  );
}
