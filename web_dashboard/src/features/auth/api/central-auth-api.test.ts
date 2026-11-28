import { afterEach, describe, expect, it, vi } from "vitest";
import { subscribeUnauthorized } from "../model/session-events";
import { fetchCentralSession, loginCentral, logoutCentral } from "./central-auth-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("central auth api", () => {
  it("logs in with POST /central/login {key} and expects 204", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    await loginCentral("clave-central");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/central/login",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ key: "clave-central" }),
        credentials: "same-origin",
      }),
    );
  });

  it("rejects a wrong key with status 401 without signalling an expired session", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))));
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);

    await expect(loginCentral("mala")).rejects.toMatchObject({ status: 401 });
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
  });

  it("reads GET /central/session", async () => {
    const session = { expires_at: "2026-11-29T10:00:00.000Z" };
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(session), { status: 200 }))),
    );

    await expect(fetchCentralSession()).resolves.toEqual(session);
  });

  it("returns 401 from GET /central/session as an error the gate turns into the login screen", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 401 }))));

    await expect(fetchCentralSession()).rejects.toMatchObject({ status: 401 });
  });

  it("logs out with POST /central/logout", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    await logoutCentral();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/central/logout",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
