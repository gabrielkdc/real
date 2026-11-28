"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import type { GeoPoint } from "@/features/emergencies/model/contracts";

export interface LeafletMapProps {
  center: GeoPoint;
  track: GeoPoint[];
  /** False until the first GPS fix: the map shows the demo default without a marker. */
  hasFix: boolean;
  alert: boolean;
}

interface MapLayers {
  map: L.Map;
  marker: L.CircleMarker;
  path: L.Polyline;
}

const INITIAL_ZOOM = 16;

/** Imperative Leaflet map. Loaded only on the client through LiveMap (Leaflet needs `window`). */
export default function LeafletMap({ center, track, hasFix, alert }: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const layersRef = useRef<MapLayers | null>(null);
  const initialCenterRef = useRef(center);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const { lat, lng } = initialCenterRef.current;

    const map = L.map(container).setView([lat, lng], INITIAL_ZOOM);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);
    const path = L.polyline([], { color: "#3b82f6", weight: 4, opacity: 0.85 }).addTo(map);
    const marker = L.circleMarker([lat, lng], {
      radius: 10,
      weight: 3,
      color: "#ffffff",
      fillColor: "#ef4444",
      fillOpacity: 1,
    }).addTo(map);

    layersRef.current = { map, marker, path };
    return () => {
      map.remove();
      layersRef.current = null;
    };
  }, []);

  useEffect(() => {
    const layers = layersRef.current;
    if (!layers) return;
    layers.path.setLatLngs(track.map((p) => [p.lat, p.lng]));
    layers.marker.setLatLng([center.lat, center.lng]);
    layers.marker.setStyle({
      fillColor: alert ? "#ef4444" : "#f59e0b",
      opacity: hasFix ? 1 : 0,
      fillOpacity: hasFix ? 1 : 0,
    });
    layers.map.panTo([center.lat, center.lng]);
  }, [center.lat, center.lng, track, hasFix, alert]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Mapa de ubicación en vivo"
      className="h-full w-full"
    />
  );
}
