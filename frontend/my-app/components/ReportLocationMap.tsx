"use client";

import { useEffect, useRef } from "react";
import type L from "leaflet";

export default function ReportLocationMap({
  lat,
  lng,
  onChange,
}: {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (!mounted || !containerRef.current) return;
      const map = leaflet.map(containerRef.current, {
        center: [lat, lng], zoom: 15, minZoom: 10, maxZoom: 18, zoomControl: false,
      });
      mapRef.current = map;
      leaflet.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      leaflet.control.zoom({ position: "bottomright" }).addTo(map);
      const marker = leaflet.marker([lat, lng], {
        draggable: true,
        icon: leaflet.divIcon({ className: "rm-div-icon-anchor", html: '<div class="rm-report-pin">+</div>', iconSize: [0, 0], iconAnchor: [0, 0] }),
      }).addTo(map);
      markerRef.current = marker;
      marker.on("dragend", () => {
        const p = marker.getLatLng();
        onChangeRef.current(Number(p.lat.toFixed(5)), Number(p.lng.toFixed(5)));
      });
      map.on("click", (event: L.LeafletMouseEvent) => {
        onChangeRef.current(Number(event.latlng.lat.toFixed(5)), Number(event.latlng.lng.toFixed(5)));
      });
      setTimeout(() => map.invalidateSize(), 0);
    })();
    return () => {
      mounted = false;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Initialize the map only once. Later location changes update the marker below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    markerRef.current?.setLatLng([lat, lng]);
    mapRef.current?.panTo([lat, lng]);
  }, [lat, lng]);

  return <div ref={containerRef} className="h-64 w-full rounded-xl sm:h-72" aria-label="Click or drag the map pin to set the report location" />;
}
