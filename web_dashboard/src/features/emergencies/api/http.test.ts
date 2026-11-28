import { afterEach, describe, expect, it, vi } from "vitest";
import { subscribeUnauthorized } from "@/features/auth/model/session-events";
import { ApiError, request } from "./http";

const respond = (status: number, body?: unknown) =>
  vi.fn(() =>
    Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("request", () => {
  it("calls the same-origin path so the session cookie travels with it", async () => {
    const fetchMock = respond(200, { ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await request("/api/v1/emergencies/active");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/emergencies/active",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });

  it("returns undefined for 204 No Content", async () => {
    vi.stubGlobal("fetch", respond(204));

    await expect(request("/api/v1/central/logout", { method: "POST" })).resolves.toBeUndefined();
  });

  it("throws ApiError with the status for other failures", async () => {
    vi.stubGlobal("fetch", respond(410, { detail: "expired" }));

    await expect(request("/api/v1/emergencies/live/tok")).rejects.toMatchObject({
      name: "ApiError",
      status: 410,
    });
  });

  it("notifies the session listeners on 401 so the Central goes back to login", async () => {
    vi.stubGlobal("fetch", respond(401, { detail: "unauthorized" }));
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);

    await expect(request("/api/v1/emergencies/active")).rejects.toBeInstanceOf(ApiError);
    unsubscribe();

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("does not notify for 401 responses when the caller handles them (login with a wrong key)", async () => {
    vi.stubGlobal("fetch", respond(401));
    const listener = vi.fn();
    const unsubscribe = subscribeUnauthorized(listener);

    await expect(
      request("/api/v1/central/login", { method: "POST" }, { notifyUnauthorized: false }),
    ).rejects.toMatchObject({ status: 401 });
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
  });
});
