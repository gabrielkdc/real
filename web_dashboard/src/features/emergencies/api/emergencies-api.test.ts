import { afterEach, describe, expect, it, vi } from "vitest";
import { acknowledgeEmergency, resolveEmergency } from "./emergencies-api";

const okJson = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("emergencies api", () => {
  it("sends a JSON body on acknowledge (FastAPI rejects a missing body with 422)", async () => {
    const fetchMock = vi.fn(() => okJson({ emergency_id: "emg_101" }));
    vi.stubGlobal("fetch", fetchMock);

    await acknowledgeEmergency("emg_101");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/emergencies/emg_101/acknowledge",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ acknowledged_by: "Central Vecinal" }),
      }),
    );
  });

  it("resolves without duress and returns the backend ResolveResponse", async () => {
    const response = { ok: true, emergency_id: "emg_101", status: "RESOLVED", message: "x" };
    const fetchMock = vi.fn(() => okJson(response));
    vi.stubGlobal("fetch", fetchMock);

    await expect(resolveEmergency("emg_101")).resolves.toEqual(response);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/emergencies/emg_101/resolve",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ is_duress: false, resolved_by: "Central Vecinal" }),
      }),
    );
  });

  it("throws with the status code when the backend rejects the request", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 422 }))));

    await expect(acknowledgeEmergency("emg_101")).rejects.toThrow("422");
  });
});
