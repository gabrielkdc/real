import type { SocketStatus } from "../hooks/use-monitor-socket";

const STATUS_STYLES: Record<SocketStatus, { label: string; dot: string; text: string }> = {
  ONLINE: { label: "EN LÍNEA", dot: "bg-success", text: "text-success" },
  RECONNECTING: { label: "RECONECTANDO", dot: "bg-warning animate-pulse", text: "text-warning" },
  CONNECTING: { label: "CONECTANDO", dot: "bg-muted animate-pulse", text: "text-muted" },
};

interface DashboardHeaderProps {
  socketStatus: SocketStatus;
  activeCount: number;
}

export function DashboardHeader({ socketStatus, activeCount }: DashboardHeaderProps) {
  const status = STATUS_STYLES[socketStatus];

  return (
    <header className="flex items-center justify-between gap-4 border-b border-line bg-surface px-6 py-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Central Vecinal</h1>
        <p className="text-xs font-medium text-muted">Monitoreo de emergencias en tiempo real</p>
      </div>

      <div className="flex items-center gap-6">
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-2 text-xs font-bold tracking-widest ${status.text}`}
        >
          <span className={`size-2.5 rounded-full ${status.dot}`} aria-hidden="true" />
          {status.label}
        </div>

        <div className="rounded-lg border border-line bg-elevated px-4 py-2 text-right">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
            Emergencias activas
          </p>
          <p
            className={`text-2xl font-bold tabular-nums ${activeCount > 0 ? "text-danger" : "text-ink"}`}
          >
            {activeCount}
          </p>
        </div>
      </div>
    </header>
  );
}
