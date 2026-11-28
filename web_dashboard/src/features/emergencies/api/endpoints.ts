// In production Caddy serves /api/* and /ws/* on the same origin as the dashboard,
// so both values stay empty. Set them only for local development against another host.
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
export const MONITOR_WS_URL = process.env.NEXT_PUBLIC_MONITOR_WS_URL ?? "";

export function resolveApiUrl(path: string, baseUrl: string = API_BASE_URL): string {
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

export function resolveMonitorSocketUrl(
  configuredUrl: string,
  page: { protocol: string; host: string },
): string {
  if (configuredUrl) return configuredUrl;
  const scheme = page.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${page.host}/ws/monitor`;
}
