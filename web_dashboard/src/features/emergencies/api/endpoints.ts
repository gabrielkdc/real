// The browser always talks to its own origin: Caddy routes /api/* and /ws/* in production and the
// Next dev server proxies them to BACKEND_URL locally (next.config.ts). Same origin is what lets the
// HttpOnly Central cookie travel. API_BASE_URL is read only outside the browser (Node contract tests).
export const API_BASE_URL = typeof window === "undefined" ? (process.env.API_BASE_URL ?? "") : "";

const trimSlash = (url: string) => url.replace(/\/+$/, "");

export function resolveApiUrl(path: string, baseUrl: string = API_BASE_URL): string {
  return `${trimSlash(baseUrl)}${path}`;
}

export function resolveSocketUrl(path: string, page: { protocol: string; host: string }): string {
  const scheme = page.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${page.host}${path}`;
}
