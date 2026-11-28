"use client";

import dynamic from "next/dynamic";
import type { LeafletMapProps } from "./leaflet-map";

const LeafletMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-elevated text-sm text-muted">
      Cargando mapa…
    </div>
  ),
});

/** Live GPS map: Leaflet is loaded dynamically on the client only (no SSR). */
export function LiveMap(props: LeafletMapProps) {
  return (
    <div className="relative isolate h-full w-full overflow-hidden rounded-xl border border-line">
      <LeafletMap {...props} />
      {!props.hasFix ? (
        <p className="pointer-events-none absolute inset-x-0 bottom-3 z-[1000] mx-auto w-fit rounded-md bg-bg/85 px-3 py-1 text-xs text-muted">
          Esperando señal GPS…
        </p>
      ) : null}
    </div>
  );
}
