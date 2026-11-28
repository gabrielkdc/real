import { describe, expect, it } from "vitest";
import type { AudioChunkMetadata } from "@/features/emergencies/model/contracts";
import { liveEdgeCursor, mergeChunks, pickNext } from "./audio-queue";

const chunk = (seq: number): AudioChunkMetadata => ({
  seq,
  url: `/api/v1/emergencies/emg_101/audio-chunks/${seq}?token=tok`,
  duration_ms: 2500,
  created_at: `2026-11-28T22:10:0${seq}.000Z`,
});

describe("mergeChunks", () => {
  it("keeps chunks sorted by seq even when they arrive out of order", () => {
    expect(mergeChunks([chunk(1), chunk(3)], [chunk(2)]).map((c) => c.seq)).toEqual([1, 2, 3]);
  });

  it("ignores duplicates of a seq it already has", () => {
    const existing = [chunk(1), chunk(2)];
    expect(mergeChunks(existing, [chunk(2)])).toBe(existing);
  });
});

describe("pickNext", () => {
  it("plays the first chunk when nothing was played yet", () => {
    expect(pickNext([chunk(1), chunk(2)], 0)?.seq).toBe(1);
  });

  it("plays four consecutive chunks in order, one after another", () => {
    const chunks = [chunk(1), chunk(2), chunk(3), chunk(4)];
    const played: number[] = [];
    let cursor = 0;
    for (let next = pickNext(chunks, cursor); next; next = pickNext(chunks, cursor)) {
      played.push(next.seq);
      cursor = next.seq;
    }

    expect(played).toEqual([1, 2, 3, 4]);
  });

  it("returns null when the player caught up with the live edge", () => {
    expect(pickNext([chunk(1), chunk(2)], 2)).toBeNull();
  });

  it("continues with a chunk that arrives after the player went idle", () => {
    const later = mergeChunks([chunk(1), chunk(2)], [chunk(3)]);
    expect(pickNext(later, 2)?.seq).toBe(3);
  });
});

describe("liveEdgeCursor", () => {
  it("starts at the newest existing chunk so a late viewer hears live audio", () => {
    const chunks = [chunk(1), chunk(2), chunk(3)];
    expect(pickNext(chunks, liveEdgeCursor(chunks))?.seq).toBe(3);
  });

  it("starts from the beginning when there are no chunks yet", () => {
    expect(liveEdgeCursor([])).toBe(0);
  });
});
