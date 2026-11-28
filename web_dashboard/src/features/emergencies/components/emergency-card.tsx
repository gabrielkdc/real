import type { TrackedEmergency } from "../model/emergencies-reducer";
import { STATUS_LABELS, TRIGGER_LABELS } from "../model/trigger-labels";

export type EmergencyAction = "acknowledge" | "resolve";

interface EmergencyCardProps {
  emergency: TrackedEmergency;
  selected: boolean;
  onSelect: (id: string) => void;
  pendingAction: EmergencyAction | null;
  onAction: (id: string, action: EmergencyAction) => void;
}

const timeFormatter = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit" });

const formatPercent = (value: number | null, scale = 1) =>
  value === null ? "—" : `${Math.round(value * scale)}%`;

export function EmergencyCard({
  emergency,
  selected,
  onSelect,
  pendingAction,
  onAction,
}: EmergencyCardProps) {
  const {
    emergency_id: id,
    victim_alias,
    trigger_type,
    status,
    coercion_detected,
    confidence,
    battery_pct,
    location,
    created_at,
  } = emergency;
  const isBusy = pendingAction !== null;

  return (
    <article
      aria-label={`Emergencia de ${victim_alias}`}
      className={`rounded-xl border bg-elevated p-4 ${
        coercion_detected ? "border-danger ring-2 ring-danger/60" : selected ? "border-accent" : "border-line"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-[17px] font-semibold text-ink">
            <button
              type="button"
              onClick={() => onSelect(id)}
              aria-current={selected ? "true" : undefined}
              className="truncate text-left hover:underline"
            >
              {victim_alias}
            </button>
          </h2>
          <p className="text-xs text-muted">
            {timeFormatter.format(new Date(created_at))} · {id}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
            status === "ACTIVE" ? "bg-danger/15 text-danger" : "bg-warning/15 text-warning"
          }`}
        >
          {STATUS_LABELS[status]}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <span className="rounded-md bg-accent/15 px-2 py-1 text-xs font-semibold text-accent">
          {TRIGGER_LABELS[trigger_type]}
        </span>
        {coercion_detected ? (
          <span className="rounded-md bg-danger px-2 py-1 text-xs font-bold text-white">
            Coacción
          </span>
        ) : null}
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted">Confianza</dt>
          <dd className="font-semibold tabular-nums text-ink">{formatPercent(confidence, 100)}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted">Batería</dt>
          <dd
            className={`font-semibold tabular-nums ${
              battery_pct !== null && battery_pct <= 15 ? "text-danger" : "text-ink"
            }`}
          >
            {formatPercent(battery_pct)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-muted">GPS</dt>
          <dd className="truncate font-mono text-xs leading-5 text-ink">
            {location ? `${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}` : "—"}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex gap-2">
        {status === "ACTIVE" ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onAction(id, "acknowledge")}
            className="flex-1 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pendingAction === "acknowledge" ? "Confirmando…" : "Confirmar atención"}
          </button>
        ) : null}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => onAction(id, "resolve")}
          className="flex-1 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface disabled:opacity-50"
        >
          {pendingAction === "resolve" ? "Resolviendo…" : "Marcar resuelta"}
        </button>
      </div>
    </article>
  );
}
