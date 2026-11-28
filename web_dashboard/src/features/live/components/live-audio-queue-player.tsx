"use client";

import { useEffect, useRef, useState } from "react";
import { resolveApiUrl } from "@/features/emergencies/api/endpoints";
import type { AudioChunkMetadata } from "@/features/emergencies/model/contracts";
import { liveEdgeCursor, pickNext } from "../model/audio-queue";

interface LiveAudioQueuePlayerProps {
  chunks: AudioChunkMetadata[];
}

const timeFormatter = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/**
 * Plays ambient audio chunks (2-3 s each) back to back in seq order.
 * Mount it once the chunk list is loaded: it starts at the live edge, not at chunk 1.
 */
export function LiveAudioQueuePlayer({ chunks }: LiveAudioQueuePlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const preloadRef = useRef<HTMLAudioElement | null>(null);
  const [cursor, setCursor] = useState(() => liveEdgeCursor(chunks));
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const target = pickNext(chunks, cursor);
  const upcoming = target ? pickNext(chunks, target.seq) : null;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !target) return;
    const src = resolveApiUrl(target.url);
    if (audio.dataset.seq === String(target.seq)) return;

    audio.dataset.seq = String(target.seq);
    audio.src = src;
    audio
      .play()
      .then(() => setBlocked(false))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "NotAllowedError") setBlocked(true);
      });
  }, [target]);

  useEffect(() => {
    if (!upcoming) return;
    preloadRef.current ??= new Audio();
    preloadRef.current.preload = "auto";
    preloadRef.current.src = resolveApiUrl(upcoming.url);
  }, [upcoming]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const advance = () => {
    if (target) setCursor(target.seq);
  };

  const unlock = () => {
    void audioRef.current?.play().then(() => setBlocked(false));
  };

  const replayFrom = (seq: number) => {
    const audio = audioRef.current;
    if (audio && target?.seq === seq) {
      audio.currentTime = 0;
      void audio.play();
      return;
    }
    if (audio) delete audio.dataset.seq;
    setCursor(seq - 1);
  };

  const active = isPlaying && !muted;
  const currentSeq = isPlaying ? target?.seq : undefined;

  return (
    <section aria-label="Audio ambiental en vivo" className="rounded-xl border border-line bg-surface p-4">
      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          advance();
        }}
        onError={advance}
      />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 items-end gap-1" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((bar) => (
              <span
                key={bar}
                className={`w-1.5 rounded-full ${active ? "audio-bar bg-success" : "h-1.5 bg-line"}`}
                style={active ? { animationDelay: `${bar * 120}ms` } : undefined}
              />
            ))}
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">Audio ambiental en vivo</p>
            <p className="text-xs text-muted" aria-live="polite">
              {currentSeq !== undefined
                ? `Reproduciendo bloque #${currentSeq}`
                : chunks.length === 0
                  ? "Esperando el primer bloque de audio…"
                  : "En espera del siguiente bloque…"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          aria-pressed={muted}
          className="rounded-lg border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-elevated"
        >
          {muted ? "Activar sonido" : "Silenciar"}
        </button>
      </div>

      {blocked ? (
        <button
          type="button"
          onClick={unlock}
          className="mt-3 w-full rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white"
        >
          Toca para escuchar el audio en vivo
        </button>
      ) : null}

      {chunks.length > 0 ? (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-muted">
            Bloques recibidos ({chunks.length})
          </summary>
          <ol className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {chunks.toReversed().map((chunk) => (
              <li
                key={chunk.seq}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-sm ${
                  chunk.seq === currentSeq ? "bg-success/10 text-success" : "text-ink"
                }`}
              >
                <span className="tabular-nums">
                  #{chunk.seq} · {(chunk.duration_ms / 1000).toFixed(1)} s ·{" "}
                  {timeFormatter.format(new Date(chunk.created_at))}
                </span>
                <span className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => replayFrom(chunk.seq)}
                    className="text-xs font-semibold text-accent hover:underline"
                  >
                    Reproducir
                  </button>
                  <a
                    href={resolveApiUrl(chunk.url)}
                    download={`bloque-${chunk.seq}`}
                    className="text-xs font-semibold text-muted hover:underline"
                  >
                    Descargar
                  </a>
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </section>
  );
}
