import { notifyUnauthorized } from "@/features/auth/model/session-events";
import { resolveApiUrl } from "./endpoints";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface RequestOptions {
  /** Set to false when the caller handles 401 itself (e.g. a wrong key on the login form). */
  notifyUnauthorized?: boolean;
}

/**
 * Same-origin JSON request: the Central session cookie (HttpOnly) travels automatically.
 * A 401 signals the Central gate to show the login again.
 */
export async function request<T>(
  path: string,
  init?: RequestInit,
  { notifyUnauthorized: notify = true }: RequestOptions = {},
): Promise<T> {
  const response = await fetch(resolveApiUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 401 && notify) notifyUnauthorized();
    throw new ApiError(`${init?.method ?? "GET"} ${path} failed with ${response.status}`, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
