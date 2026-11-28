import { selectEvidenceLog, selectSensorEvidence } from "../model/evidence-log";
import type { LiveEmergencyState } from "../model/live-emergency-reducer";

const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** Collapsible "Telemetría y Evidencia" panel: sensor data of the trigger and a chronological log. */
export function EvidencePanel({ state }: { state: LiveEmergencyState }) {
  const sensors = selectSensorEvidence(state);
  const log = selectEvidenceLog(state);

  return (
    <details className="rounded-xl border border-line bg-surface p-4">
      <summary className="cursor-pointer text-sm font-semibold text-ink">
        Telemetría y Evidencia <span className="text-xs font-normal text-muted">({log.length} registros)</span>
      </summary>

      <dl className="mt-3 grid grid-cols-2 gap-3">
        {sensors.map((row) => (
          <div key={row.label}>
            <dt className="text-[11px] uppercase tracking-wider text-muted">{row.label}</dt>
            <dd className="text-sm font-semibold text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>

      <ol className="mt-4 max-h-56 space-y-1 overflow-y-auto border-t border-line pt-3">
        {log.map((entry) => (
          <li key={entry.id} className="flex gap-3 text-sm">
            <time dateTime={entry.at} className="shrink-0 font-mono text-xs leading-5 text-muted">
              {timeFormatter.format(new Date(entry.at))}
            </time>
            <span className="text-ink">{entry.label}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
