import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/features/emergencies/api/http";
import { SessionNotKeptError } from "../model/session";
import { loginAndReadSession, logoutAndConfirm } from "./central-session-actions";

vi.mock("../api/central-auth-api", () => ({
  loginCentral: vi.fn(),
  fetchCentralSession: vi.fn(),
  logoutCentral: vi.fn(),
}));

const api = await import("../api/central-auth-api");

afterEach(() => {
  vi.clearAllMocks();
});

describe("loginAndReadSession", () => {
  it("returns the session expiry after a successful login", async () => {
    vi.mocked(api.loginCentral).mockResolvedValue();
    vi.mocked(api.fetchCentralSession).mockResolvedValue({ expires_at: "2026-11-29T10:00:00Z" });

    await expect(loginAndReadSession("clave")).resolves.toBe("2026-11-29T10:00:00Z");
  });

  it("reports a cookie the browser did not keep instead of a wrong key", async () => {
    vi.mocked(api.loginCentral).mockResolvedValue();
    vi.mocked(api.fetchCentralSession).mockRejectedValue(new ApiError("x", 401));

    await expect(loginAndReadSession("clave")).rejects.toBeInstanceOf(SessionNotKeptError);
  });

  it("passes a wrong key (401 on login) through unchanged", async () => {
    vi.mocked(api.loginCentral).mockRejectedValue(new ApiError("x", 401));

    await expect(loginAndReadSession("mala")).rejects.toMatchObject({ status: 401 });
  });
});

describe("logoutAndConfirm", () => {
  it("resolves when the backend closed the session", async () => {
    vi.mocked(api.logoutCentral).mockResolvedValue();

    await expect(logoutAndConfirm()).resolves.toBeUndefined();
  });

  it("treats 401 as already logged out", async () => {
    vi.mocked(api.logoutCentral).mockRejectedValue(new ApiError("x", 401));

    await expect(logoutAndConfirm()).resolves.toBeUndefined();
  });

  it("rejects on network or server errors so the dashboard stays open and the cookie is not assumed gone", async () => {
    vi.mocked(api.logoutCentral).mockRejectedValue(new ApiError("x", 503));

    await expect(logoutAndConfirm()).rejects.toMatchObject({ status: 503 });
  });
});
