// In production Caddy serves /api/* and /ws/* on the same origin as the dashboard,
// so both values stay empty. Set them only for local development against another host.
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
export const WS_BASE_URL = process.env.NEXT_PUBLIC_WS_BASE_URL ?? "";

const trimSlash = (url: string) => url.replace(/\/+$/, "");

export function resolveApiUrl(path: string, baseUrl: string = API_BASE_URL): string {
  return `${trimSlash(baseUrl)}${path}`;
}

export function resolveSocketUrl(
  path: string,
  configuredBase: string,
  page: { protocol: string; host: string },
): string {
  if (configuredBase) return `${trimSlash(configuredBase)}${path}`;
  const scheme = page.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${page.host}${path}`;
}
