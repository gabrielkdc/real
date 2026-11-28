import type { SocketStatus } from "../hooks/use-event-socket";

const STATUS_STYLES: Record<SocketStatus, { label: string; dot: string; text: string }> = {
  ONLINE: { label: "EN LÍNEA", dot: "bg-success", text: "text-success" },
  RECONNECTING: { label: "RECONECTANDO", dot: "bg-warning animate-pulse", text: "text-warning" },
  CONNECTING: { label: "CONECTANDO", dot: "bg-muted animate-pulse", text: "text-muted" },
  CLOSED: { label: "DESCONECTADO", dot: "bg-danger", text: "text-danger" },
};

export function ConnectionIndicator({ status }: { status: SocketStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-center gap-2 text-xs font-bold tracking-widest ${style.text}`}
    >
      <span className={`size-2.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
    </div>
  );
}
