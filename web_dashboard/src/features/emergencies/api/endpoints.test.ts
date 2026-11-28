import { describe, expect, it } from "vitest";
import { resolveApiUrl, resolveSocketUrl } from "./endpoints";

describe("resolveApiUrl", () => {
  it("uses same-origin relative paths when no base URL is given (browser, Caddy, dev proxy)", () => {
    expect(resolveApiUrl("/api/v1/emergencies/active", "")).toBe("/api/v1/emergencies/active");
  });

  it("prefixes an absolute base without doubling slashes (Node contract tests)", () => {
    expect(resolveApiUrl("/api/v1/emergencies/active", "http://localhost:8000/")).toBe(
      "http://localhost:8000/api/v1/emergencies/active",
    );
  });
});

describe("resolveSocketUrl", () => {
  it("derives wss:// on the page origin for an https page", () => {
    expect(resolveSocketUrl("/ws/live/tok_1", { protocol: "https:", host: "aegis.example.com" })).toBe(
      "wss://aegis.example.com/ws/live/tok_1",
    );
  });

  it("derives ws:// on the page origin for an http page (dev proxy)", () => {
    expect(resolveSocketUrl("/ws/monitor", { protocol: "http:", host: "localhost:3000" })).toBe(
      "ws://localhost:3000/ws/monitor",
    );
  });
});
