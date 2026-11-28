import { afterEach, describe, expect, it, vi } from "vitest";
import { sendIotCommand } from "./iot-api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sendIotCommand", () => {
  it("posts the command to /iot/{zone_id}/command", async () => {
    const state = {
      zone_id: "cuadra_chihuahua_01",
      exterior_lights_on: false,
      community_siren_on: false,
      updated_at: "2026-11-28T22:20:00.000Z",
    };
    const fetchMock = vi.fn(() => Promise.resolve(new Response(JSON.stringify(state), { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);

    const body = {
      command: "DEACTIVATE" as const,
      exterior_lights_on: false,
      community_siren_on: false,
      emergency_id: "emg_101",
    };
    await expect(sendIotCommand("cuadra_chihuahua_01", body)).resolves.toEqual(state);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/iot/cuadra_chihuahua_01/command",
      expect.objectContaining({ method: "POST", body: JSON.stringify(body) }),
    );
  });
});
