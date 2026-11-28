import { describe, expect, it } from "vitest";
import { isTerminalClose, reconnectDelay } from "./socket-policy";

describe("isTerminalClose", () => {
  it.each([4401, 4403, 4410])("never reconnects after close %i", (code) => {
    expect(isTerminalClose(code)).toBe(true);
  });

  it.each([1000, 1001, 1006, 1011])("may reconnect after close %i", (code) => {
    expect(isTerminalClose(code)).toBe(false);
  });
});

describe("reconnectDelay", () => {
  it("backs off exponentially from 1 s and caps at 10 s", () => {
    expect([0, 1, 2, 3, 4, 5].map(reconnectDelay)).toEqual([1000, 2000, 4000, 8000, 10000, 10000]);
  });
});
