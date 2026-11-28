import { describe, expect, it } from "vitest";
import { resolveApiUrl, resolveSocketUrl } from "./endpoints";

describe("resolveApiUrl", () => {
  it("uses same-origin relative paths when no base URL is configured (Caddy routes /api)", () => {
    expect(resolveApiUrl("/api/v1/emergencies/active", "")).toBe("/api/v1/emergencies/active");
  });

  it("prefixes the configured base URL without doubling slashes", () => {
    expect(resolveApiUrl("/api/v1/emergencies/active", "http://localhost:8000/")).toBe(
      "http://localhost:8000/api/v1/emergencies/active",
    );
  });
});

describe("resolveSocketUrl", () => {
  const localPage = { protocol: "http:", host: "localhost:3000" };

  it("prefixes the configured WebSocket base URL", () => {
    expect(resolveSocketUrl("/ws/monitor", "ws://localhost:8000/", localPage)).toBe(
      "ws://localhost:8000/ws/monitor",
    );
  });

  it("derives wss:// from an https page when nothing is configured", () => {
    expect(
      resolveSocketUrl("/ws/live/tok_1", "", { protocol: "https:", host: "aegis.example.com" }),
    ).toBe("wss://aegis.example.com/ws/live/tok_1");
  });

  it("derives ws:// from an http page when nothing is configured", () => {
    expect(resolveSocketUrl("/ws/monitor", "", { protocol: "http:", host: "10.0.0.5" })).toBe(
      "ws://10.0.0.5/ws/monitor",
    );
  });
});
