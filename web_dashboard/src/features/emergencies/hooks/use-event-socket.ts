"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { resolveSocketUrl } from "../api/endpoints";
import type { MonitorEvent } from "../model/contracts";
import { parseMonitorEvent } from "../model/parse-monitor-event";
import { isTerminalClose, reconnectDelay } from "./socket-policy";

/** CLOSED: a terminal close code or a failed reconnect check; the socket stays down. */
export type SocketStatus = "CONNECTING" | "ONLINE" | "RECONNECTING" | "CLOSED";

interface EventSocketHandlers {
  onEvent: (message: MonitorEvent) => void;
  /** Runs on every successful (re)connection; used to resync state missed while offline. */
  onOpen: () => void;
  /** Close 4401 / 4403 / 4410 (auth-contract §5): never reconnected. */
  onTerminalClose?: (code: number) => void;
  /**
   * Runs after any other close, before reconnecting. Resolve false to stay closed. Needed because a
   * backend that rejects the handshake before accepting it only produces close 1006 in the browser.
   */
  canReconnect?: () => Promise<boolean>;
}

const alwaysReconnect = async () => true;

/**
 * Keeps a same-origin WebSocket to a backend event channel (`/ws/monitor`, `/ws/live/{token}`) open,
 * reconnecting with capped exponential backoff. Pass `null` to stay disconnected.
 */
export function useEventSocket(
  path: string | null,
  { onEvent, onOpen, onTerminalClose, canReconnect = alwaysReconnect }: EventSocketHandlers,
): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>("CONNECTING");
  const handleEvent = useEffectEvent(onEvent);
  const handleOpen = useEffectEvent(onOpen);
  const handleTerminalClose = useEffectEvent((code: number) => onTerminalClose?.(code));
  const checkReconnect = useEffectEvent(() => canReconnect());

  useEffect(() => {
    if (path === null) return;
    const url = resolveSocketUrl(path, window.location);
    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    let disposed = false;

    const connect = () => {
      socket = new WebSocket(url);

      socket.onopen = () => {
        attempt = 0;
        setStatus("ONLINE");
        handleOpen();
      };

      socket.onmessage = (frame) => {
        if (typeof frame.data !== "string") return;
        const message = parseMonitorEvent(frame.data);
        if (message) handleEvent(message);
      };

      socket.onclose = (closeEvent) => {
        if (disposed) return;
        if (isTerminalClose(closeEvent.code)) {
          setStatus("CLOSED");
          handleTerminalClose(closeEvent.code);
          return;
        }
        setStatus("RECONNECTING");
        void checkReconnect().then((allowed) => {
          if (disposed) return;
          if (!allowed) {
            setStatus("CLOSED");
            return;
          }
          retryTimer = setTimeout(connect, reconnectDelay(attempt));
          attempt += 1;
        });
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      socket?.close();
    };
  }, [path]);

  return status;
}
