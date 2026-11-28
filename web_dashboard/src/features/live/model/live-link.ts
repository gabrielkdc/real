import { ApiError } from "@/features/emergencies/api/http";

/** "open": keep showing the live view; the others end it without reconnecting. */
export type LiveLinkState = "open" | "expired" | "not-found";

export function classifyLiveLinkError(error: unknown): LiveLinkState {
  if (error instanceof ApiError && error.status === 410) return "expired";
  if (error instanceof ApiError && error.status === 404) return "not-found";
  return "open";
}

/** State for a terminal WebSocket close (4401, 4403, 4410) on /ws/live/{token}. */
export function linkStateFromClose(code: number): Exclude<LiveLinkState, "open"> {
  return code === 4410 ? "expired" : "not-found";
}
