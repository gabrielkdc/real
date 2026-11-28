import { describe, expect, it } from "vitest";
import { ApiError } from "@/features/emergencies/api/http";
import { classifyLiveLinkError, linkStateFromClose } from "./live-link";

describe("classifyLiveLinkError", () => {
  it("treats 410 as an expired link", () => {
    expect(classifyLiveLinkError(new ApiError("x", 410))).toBe("expired");
  });

  it("treats 404 as an unknown link", () => {
    expect(classifyLiveLinkError(new ApiError("x", 404))).toBe("not-found");
  });

  it("keeps the link open on other failures so the socket can retry", () => {
    expect(classifyLiveLinkError(new ApiError("x", 503))).toBe("open");
    expect(classifyLiveLinkError(new TypeError("Failed to fetch"))).toBe("open");
  });
});

describe("linkStateFromClose", () => {
  it("treats WebSocket close 4410 as an expired link", () => {
    expect(linkStateFromClose(4410)).toBe("expired");
  });

  it("treats 4401 and 4403 as an unknown link", () => {
    expect(linkStateFromClose(4401)).toBe("not-found");
    expect(linkStateFromClose(4403)).toBe("not-found");
  });
});
