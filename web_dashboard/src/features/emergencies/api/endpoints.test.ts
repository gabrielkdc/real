import { describe, expect, it } from "vitest";
import { resolveApiUrl, resolveMonitorSocketUrl } from "./endpoints";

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

describe("resolveMonitorSocketUrl", () => {
  it("returns the configured WebSocket URL as is", () => {
    expect(
      resolveMonitorSocketUrl("ws://localhost:8000/ws/monitor", {
        protocol: "http:",
        host: "localhost:3000",
      }),
    ).toBe("ws://localhost:8000/ws/monitor");
  });

  it("derives wss:// from an https page when nothing is configured", () => {
    expect(
      resolveMonitorSocketUrl("", { protocol: "https:", host: "aegis.example.com" }),
    ).toBe("wss://aegis.example.com/ws/monitor");
  });

  it("derives ws:// from an http page when nothing is configured", () => {
    expect(resolveMonitorSocketUrl("", { protocol: "http:", host: "10.0.0.5" })).toBe(
      "ws://10.0.0.5/ws/monitor",
    );
  });
});
