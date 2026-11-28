import type { AudioChunkMetadata } from "@/features/emergencies/model/contracts";

/** Merges new chunks into a seq-sorted list; returns the same array when nothing is new. */
export function mergeChunks(
  existing: AudioChunkMetadata[],
  incoming: AudioChunkMetadata[],
): AudioChunkMetadata[] {
  const known = new Set(existing.map((c) => c.seq));
  const fresh = incoming.filter((c) => !known.has(c.seq));
  if (fresh.length === 0) return existing;
  return [...existing, ...fresh].toSorted((a, b) => a.seq - b.seq);
}

/** Next chunk to play after `cursor` (the last played seq), or null when caught up. */
export function pickNext(chunks: AudioChunkMetadata[], cursor: number): AudioChunkMetadata | null {
  return chunks.find((c) => c.seq > cursor) ?? null;
}

/** Cursor that makes a late viewer start at the newest chunk instead of replaying history. */
export function liveEdgeCursor(chunks: AudioChunkMetadata[]): number {
  const last = chunks.at(-1);
  return last ? last.seq - 1 : 0;
}
