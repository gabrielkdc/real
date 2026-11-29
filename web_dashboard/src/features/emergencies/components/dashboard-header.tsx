import Image from "next/image";
import type { SocketStatus } from "../hooks/use-event-socket";
import { ConnectionIndicator } from "./connection-indicator";

interface DashboardHeaderProps {
  socketStatus: SocketStatus;
  activeCount: number;
}

export function DashboardHeader({ socketStatus, activeCount }: DashboardHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-4 border-b border-line bg-surface px-6 py-4">
      <div className="flex items-center gap-3">
        <Image
          src="/chromatap-icon.png"
          alt="ChromaTap"
          width={40}
          height={40}
          unoptimized
          className="h-10 w-10 rounded-xl border border-line/60 shadow-sm"
        />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">Central Vecinal</h1>
          <p className="text-xs font-medium text-muted">Monitoreo de emergencias en tiempo real</p>
        </div>
      </div>

      <div className="flex items-center gap-6">
        <ConnectionIndicator status={socketStatus} />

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
