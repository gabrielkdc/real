"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { WS_BASE_URL, resolveSocketUrl } from "../api/endpoints";
import type { MonitorEvent } from "../model/contracts";
import { parseMonitorEvent } from "../model/parse-monitor-event";

export type SocketStatus = "CONNECTING" | "ONLINE" | "RECONNECTING";

const MIN_RETRY_MS = 1_000;
const MAX_RETRY_MS = 10_000;

interface EventSocketHandlers {
  onEvent: (message: MonitorEvent) => void;
  /** Runs on every successful (re)connection; used to resync state missed while offline. */
  onOpen: () => void;
}

/**
 * Keeps a WebSocket to a backend event channel (`/ws/monitor`, `/ws/live/{token}`) open,
 * reconnecting with capped exponential backoff. Pass `null` to stay disconnected.
 */
export function useEventSocket(
  path: string | null,
  { onEvent, onOpen }: EventSocketHandlers,
): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>("CONNECTING");
  const handleEvent = useEffectEvent(onEvent);
  const handleOpen = useEffectEvent(onOpen);

  useEffect(() => {
    if (path === null) return;
    const url = resolveSocketUrl(path, WS_BASE_URL, window.location);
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

      socket.onclose = () => {
        if (disposed) return;
        setStatus("RECONNECTING");
        const delay = Math.min(MIN_RETRY_MS * 2 ** attempt, MAX_RETRY_MS);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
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
