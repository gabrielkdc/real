import type { TrackedEmergency } from "../model/emergencies-reducer";
import { EmergencyCard, type EmergencyAction } from "./emergency-card";

interface EmergencyFeedProps {
  emergencies: TrackedEmergency[];
  selectedId: string | null;
  pendingActions: Record<string, EmergencyAction>;
  onSelect: (id: string) => void;
  onAction: (id: string, action: EmergencyAction) => void;
}

export function EmergencyFeed({
  emergencies,
  selectedId,
  pendingActions,
  onSelect,
  onAction,
}: EmergencyFeedProps) {
  return (
    <section aria-label="Emergencias en tiempo real" className="flex min-h-0 flex-col">
      <h2 className="px-4 pt-4 pb-2 text-xs font-semibold uppercase tracking-wider text-muted">
        Feed en tiempo real
      </h2>
      {emergencies.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">Sin emergencias activas.</p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          {emergencies.map((emergency) => (
            <li key={emergency.emergency_id}>
              <EmergencyCard
                emergency={emergency}
                selected={emergency.emergency_id === selectedId}
                onSelect={onSelect}
                pendingAction={pendingActions[emergency.emergency_id] ?? null}
                onAction={onAction}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
