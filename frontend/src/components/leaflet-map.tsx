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

function buildSafePopupNode(label: string, areaHint: string, detail: string): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.style.fontFamily = "inherit";
  wrapper.style.lineHeight = "1.4";

  const titleEl = document.createElement("strong");
  titleEl.textContent = label;
  wrapper.appendChild(titleEl);

  wrapper.appendChild(document.createElement("br"));
  const areaEl = document.createElement("span");
  areaEl.textContent = areaHint;
  wrapper.appendChild(areaEl);

  wrapper.appendChild(document.createElement("br"));
  const detailEl = document.createElement("span");
  detailEl.style.color = "#48504B";
  detailEl.textContent = detail;
  wrapper.appendChild(detailEl);

  return wrapper;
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

      const hubNode = document.createElement("strong");
      hubNode.textContent = "Your active location hub";
      leaflet
        .circleMarker([centerLat, centerLng], {
          radius: 8,
          color: "#134E32",
          fillColor: "#134E32",
          fillOpacity: 0.9,
        })
        .addTo(mapInstance)
        .bindPopup(hubNode);

      for (const m of markers) {
        const marker = leaflet
          .circleMarker([m.lat, m.lng], {
            radius: 7,
            color: "#E59F3E",
            fillColor: "#E59F3E",
            fillOpacity: 0.9,
          })
          .addTo(mapInstance)
          .bindPopup(buildSafePopupNode(m.label, m.areaHint, m.detail));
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
    <div className="space-y-3">
      {tileWarning && (
        <p className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
          Map tiles could not load (offline or blocked). Coordinates and distances remain active in list view.
        </p>
      )}
      <div
        ref={containerRef}
        className="h-80 w-full overflow-hidden rounded-xl border border-[#DCE0DD] bg-[#FFFFFF]"
        aria-label="OpenStreetMap dispatch map"
      />
    </div>
  );
}
