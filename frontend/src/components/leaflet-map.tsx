"use client";

import React, { useEffect, useRef, useState } from "react";
import type L from "leaflet";

export interface MapMarker {
  id: number;
  label: string;
  areaHint: string;
  lat: number;
  lng: number;
  detail: string;
}

export function DispatchLeafletMap({
  centerLat,
  centerLng,
  markers,
  onSelectMarker,
}: {
  centerLat: number;
  centerLng: number;
  markers: MapMarker[];
  onSelectMarker?: (id: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [tileWarning, setTileWarning] = useState(false);

  useEffect(() => {
    let active = true;
    let mapInstance: L.Map | null = null;

    const init = async () => {
      if (!containerRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (!active || !containerRef.current) return;

      mapInstance = leaflet.map(containerRef.current, {
        center: [centerLat, centerLng],
        zoom: 12,
      });
      mapRef.current = mapInstance;

      const tileLayer = leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 18,
      });
      tileLayer.on("tileerror", () => {
        if (active) setTileWarning(true);
      });
      tileLayer.addTo(mapInstance);

      leaflet
        .circleMarker([centerLat, centerLng], {
          radius: 8,
          color: "#14532D",
          fillColor: "#14532D",
          fillOpacity: 0.9,
        })
        .addTo(mapInstance)
        .bindPopup("Your NGO hub");

      for (const m of markers) {
        const marker = leaflet
          .circleMarker([m.lat, m.lng], {
            radius: 7,
            color: "#D97706",
            fillColor: "#D97706",
            fillOpacity: 0.85,
          })
          .addTo(mapInstance)
          .bindPopup(`<strong>${m.label}</strong><br/>${m.areaHint}<br/>${m.detail}`);
        marker.on("click", () => {
          if (onSelectMarker) onSelectMarker(m.id);
        });
      }
    };

    init();
    return () => {
      active = false;
      if (mapInstance) {
        mapInstance.remove();
        mapRef.current = null;
      }
    };
  }, [centerLat, centerLng, markers, onSelectMarker]);

  return (
    <div className="space-y-2">
      {tileWarning && (
        <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
          Map tiles could not load (offline or blocked). Coordinates and straight-line distances remain active in list view.
        </p>
      )}
      <div
        ref={containerRef}
        className="h-80 w-full rounded-xl border border-[#E7E5E4] bg-[#F4F2ED]"
        aria-label="OpenStreetMap dispatch map"
      />
    </div>
  );
}
