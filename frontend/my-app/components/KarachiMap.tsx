"use client";

import { useEffect, useRef, useState } from "react";
import type L from "leaflet";
import { HAZARD_META, type ReportCluster, type RiskZone, type RouteCompareResponse } from "@/lib/types";

export type BasemapMode = "street" | "satellite" | "hybrid";

interface KarachiMapProps {
  basemap: BasemapMode;
  clusters: ReportCluster[];
  zones: RiskZone[];
  routeResult: RouteCompareResponse | null;
  showReports: boolean;
  showFloodZones: boolean;
  showSafetyZones: boolean;
  userLocation: { lat: number; lng: number } | null;
  focusTarget: { lat: number; lng: number; zoom?: number; ts?: number } | null;
  onSelectCluster: (cluster: ReportCluster) => void;
  reportPinMode?: boolean;
  reportPin?: { lat: number; lng: number } | null;
  onPickReportPin?: (lat: number, lng: number) => void;
  onViewportChange?: (bbox: [number, number, number, number]) => void;
}

function getHazardSvg(category: string, color: string): string {
  const stroke = color || "#0284C7";
  switch (category) {
    case "standing_water":
    case "water":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`;
    case "pothole_khadda":
    case "khadda":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    case "road_construction":
    case "construction":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="8" rx="1"/><path d="M17 14v7"/><path d="M7 14v7"/><path d="M17 3v3"/><path d="M7 3v3"/></svg>`;
    case "blocked_drain":
    case "drain":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/></svg>`;
    case "street_safety":
    case "safety":
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>`;
    default:
      return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
  }
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function KarachiMap({
  basemap,
  clusters,
  zones,
  routeResult,
  showReports,
  showFloodZones,
  showSafetyZones,
  userLocation,
  focusTarget,
  onSelectCluster,
  reportPinMode = false,
  reportPin,
  onPickReportPin,
  onViewportChange,
}: KarachiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const leafletRef = useRef<typeof L | null>(null);
  const tileLayerRef = useRef<L.LayerGroup | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const lastFittedRouteKeyRef = useRef<string>("");

  // CRITICAL FIX: Track when async Leaflet import finishes so basemap tiles & overlays ALWAYS render on first load!
  const [mapReady, setMapReady] = useState(false);

  const onSelectClusterRef = useRef(onSelectCluster);
  const onPickReportPinRef = useRef(onPickReportPin);
  const onViewportChangeRef = useRef(onViewportChange);
  useEffect(() => {
    onSelectClusterRef.current = onSelectCluster;
    onPickReportPinRef.current = onPickReportPin;
    onViewportChangeRef.current = onViewportChange;
  }, [onSelectCluster, onPickReportPin, onViewportChange]);

  // Initialize Leaflet ONCE
  useEffect(() => {
    let mounted = true;
    let resizeObs: ResizeObserver | null = null;

    (async () => {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import("leaflet")).default;
      if (!mounted || !containerRef.current) return;
      leafletRef.current = leaflet;

      const karachiBounds = leaflet.latLngBounds([24.55, 66.55], [25.35, 67.6]);

      const map = leaflet.map(containerRef.current, {
        center: [24.885, 67.07],
        zoom: 12,
        minZoom: 10,
        maxZoom: 19,
        maxBounds: karachiBounds,
        maxBoundsViscosity: 0.7,
        zoomControl: false,
        wheelDebounceTime: 80,
        wheelPxPerZoomLevel: 90,
      });

      leaflet.control.zoom({ position: "bottomright" }).addTo(map);
      tileLayerRef.current = leaflet.layerGroup().addTo(map);
      overlayLayerRef.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;

      const emitBounds = () => {
        const b = map.getBounds();
        onViewportChangeRef.current?.([
          Number(b.getWest().toFixed(4)),
          Number(b.getSouth().toFixed(4)),
          Number(b.getEast().toFixed(4)),
          Number(b.getNorth().toFixed(4)),
        ]);
      };
      map.on("moveend", emitBounds);
      emitBounds();

      resizeObs = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      resizeObs.observe(containerRef.current);

      setMapReady(true);
    })();

    return () => {
      mounted = false;
      resizeObs?.disconnect();
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !reportPinMode) return;
    const handleClick = (event: L.LeafletMouseEvent) => {
      onPickReportPinRef.current?.(
        Number(event.latlng.lat.toFixed(5)),
        Number(event.latlng.lng.toFixed(5))
      );
    };
    map.on("click", handleClick);
    return () => { map.off("click", handleClick); };
  }, [mapReady, reportPinMode]);

  useEffect(() => {
    containerRef.current?.classList.toggle("rm-street-map", basemap === "street");
    containerRef.current?.classList.toggle("rm-pick-map", reportPinMode);
  }, [basemap, reportPinMode]);

  // Basemap switcher — crisp high-res Street (OSM) + Esri World Imagery (sub-meter up to z19) + Esri Hybrid Labels
  useEffect(() => {
    const leaflet = leafletRef.current;
    const group = tileLayerRef.current;
    if (!mapReady || !leaflet || !group) return;
    group.clearLayers();

    if (basemap === "street") {
      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "&copy; OpenStreetMap contributors",
          maxNativeZoom: 19,
          maxZoom: 19,
        })
        .addTo(group);
    } else {
      // High-resolution Esri World Imagery (sharp street-level detail in Karachi up to zoom 19)
      leaflet
        .tileLayer(
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          {
            attribution: "Tiles &copy; Esri World Imagery",
            maxNativeZoom: 19,
            maxZoom: 19,
          }
        )
        .addTo(group);

      if (basemap === "hybrid") {
        // Crisp high-res road lines + place labels overlay for Hybrid view
        leaflet
          .tileLayer(
            "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
            {
              maxNativeZoom: 19,
              maxZoom: 19,
              opacity: 0.85,
            }
          )
          .addTo(group);
        leaflet
          .tileLayer(
            "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            {
              attribution: "Labels &copy; Esri",
              maxNativeZoom: 19,
              maxZoom: 19,
            }
          )
          .addTo(group);
      }
    }
  }, [basemap, mapReady]);

  // Smooth flyTo on explicit focusTarget
  useEffect(() => {
    if (!mapReady || !mapRef.current || !focusTarget) return;
    mapRef.current.flyTo([focusTarget.lat, focusTarget.lng], focusTarget.zoom || 14, {
      duration: 0.85,
    });
  }, [focusTarget, mapReady]);

  // Fit bounds ONLY once per distinct route
  useEffect(() => {
    const leaflet = leafletRef.current;
    const map = mapRef.current;
    const coords = routeResult?.safer_alternative?.geometry?.coordinates || routeResult?.fastest_route?.geometry?.coordinates;
    if (!mapReady || !leaflet || !map || !coords?.length) return;
    const key = `${coords[0][0]},${coords[0][1]}-${coords[coords.length - 1][0]},${coords[coords.length - 1][1]}-${coords.length}`;
    if (lastFittedRouteKeyRef.current === key) return;
    lastFittedRouteKeyRef.current = key;
    const latLngs = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
    map.fitBounds(leaflet.latLngBounds(latLngs), {
      paddingTopLeft: [50, 90],
      paddingBottomRight: [50, 90],
      maxZoom: 14,
    });
  }, [routeResult, mapReady]);

  // Overlays (Zones, Routes, A/B Endpoints, User GPS Blue Dot, Smart Contributor Clusters)
  useEffect(() => {
    const leaflet = leafletRef.current;
    const group = overlayLayerRef.current;
    if (!mapReady || !leaflet || !group) return;
    group.clearLayers();

    if (reportPin) {
      leaflet.marker([reportPin.lat, reportPin.lng], {
        icon: leaflet.divIcon({
          className: "rm-div-icon-anchor",
          html: '<div class="rm-report-pin">+</div>',
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      }).bindTooltip("New report location").addTo(group);
    }

    if (showFloodZones) {
      for (const z of zones) {
        const color =
          z.susceptibility_label === "high"
            ? "#0284C7"
            : z.susceptibility_label === "moderate"
            ? "#D97706"
            : "#64748B";
        leaflet
          .circle([z.lat, z.lng], {
            radius: 620,
            color,
            weight: 1.25,
            opacity: 0.65,
            fillColor: color,
            fillOpacity: z.susceptibility_label === "high" ? 0.14 : 0.08,
          })
          .bindTooltip(
            `<div style="font-size:12px;line-height:1.4"><strong>${escapeHtml(z.name)}</strong><br/>Post-rain susceptibility: <b>${z.post_rain_susceptibility}/100</b><br/>24h forecast: ${z.rain_next_24h_mm} mm</div>`
          )
          .addTo(group);
      }
    }

    if (showSafetyZones) {
      for (const z of zones.filter((x) => x.street_safety_label === "high")) {
        leaflet
          .circle([z.lat, z.lng], {
            radius: 440,
            color: "#DC2626",
            weight: 1.25,
            opacity: 0.7,
            dashArray: "4 5",
            fillColor: "#DC2626",
            fillOpacity: 0.09,
          })
          .bindTooltip(
            `<div style="font-size:12px;line-height:1.4"><strong>Safety Caution: ${escapeHtml(z.name)}</strong><br/>Street safety indicator: <b>${z.street_safety_risk}/100</b></div>`
          )
          .addTo(group);
      }
    }

    // Comparison route is light and dashed; recommended lower-exposure route is blue.
    if (routeResult?.fastest_route?.geometry?.coordinates?.length) {
      const fastLatLngs = routeResult.fastest_route.geometry.coordinates.map(
        ([lng, lat]) => [lat, lng] as [number, number]
      );
      leaflet
        .polyline(fastLatLngs, {
          color: "#94A3B8",
          weight: 4,
          opacity: 0.8,
          dashArray: "7 8",
        })
        .addTo(group);

      for (const h of routeResult.fastest_route.hazard_icons || []) {
        const meta = HAZARD_META[h.category] || HAZARD_META.standing_water;
        const svg = getHazardSvg(h.icon || h.category, meta.color);
        const icon = leaflet.divIcon({
          className: "rm-div-icon-anchor",
          html: `<div class="rm-route-hazard-dot" style="border-color:${meta.color}" title="${escapeHtml(h.title)}">${svg}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        leaflet
          .marker([h.lat, h.lng], { icon })
          .bindTooltip(`<strong>Route Hazard:</strong> ${escapeHtml(h.title)}`)
          .addTo(group);
      }
    }

    // Lower-exposure recommended route + Start (A) and End (B) pins
    if (routeResult?.safer_alternative?.geometry?.coordinates?.length) {
      const saferLatLngs = routeResult.safer_alternative.geometry.coordinates.map(
        ([lng, lat]) => [lat, lng] as [number, number]
      );
      leaflet
        .polyline(saferLatLngs, { color: "#FFFFFF", weight: 8.5, opacity: 0.88 })
        .addTo(group);
      leaflet
        .polyline(saferLatLngs, { color: "#0284C7", weight: 5, opacity: 0.98 })
        .addTo(group);

      // Start (A) pin
      const startPt = saferLatLngs[0];
      const endPt = saferLatLngs[saferLatLngs.length - 1];
      leaflet
        .marker(startPt, {
          icon: leaflet.divIcon({
            className: "rm-div-icon-anchor",
            html: `<div class="rm-endpoint-pin" style="background:#0284C7">A</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        })
        .bindTooltip("<strong>Start Point (A)</strong>")
        .addTo(group);

      // Destination (B) pin
      leaflet
        .marker(endPt, {
          icon: leaflet.divIcon({
            className: "rm-div-icon-anchor",
            html: `<div class="rm-endpoint-pin" style="background:#0284C7">B</div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
        })
        .bindTooltip("<strong>Destination (B)</strong>")
        .addTo(group);
    }

    // Live User GPS Location ("You are here" Pulsing Blue Dot)
    if (userLocation) {
      leaflet
        .marker([userLocation.lat, userLocation.lng], {
          icon: leaflet.divIcon({
            className: "rm-div-icon-anchor",
            html: `<div class="rm-user-loc" title="You are here"></div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 1000,
        })
        .bindTooltip("<strong>You are here</strong> (Live GPS)")
        .addTo(group);
    }

    // Smart Contributor Cluster Pills ([Avatar] [SVG Hazard Icon] +1 / +N)
    if (showReports) {
      for (const cluster of clusters) {
        const meta = HAZARD_META[cluster.primary_category] || HAZARD_META.standing_water;
        const svg = getHazardSvg(cluster.primary_category, meta.color);
        const initials = escapeHtml((cluster.top_contributor.name || "U")[0].toUpperCase());
        const avatarHtml = cluster.top_contributor.avatar_url
          ? `<img src="${escapeHtml(cluster.top_contributor.avatar_url)}" class="rm-cluster-avatar" alt="" />`
          : `<span class="rm-cluster-avatar" style="background:${meta.color}">${initials}</span>`;

        const html = `
          <div class="rm-cluster-pill" style="border-color:${meta.color}">
            ${avatarHtml}
            <span class="rm-cluster-icon">${svg}</span>
            <span class="rm-cluster-count">${escapeHtml(cluster.badge_label)}</span>
          </div>
        `;

        const divIcon = leaflet.divIcon({
          className: "rm-div-icon-anchor",
          html,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });

        const marker = leaflet.marker([cluster.lat, cluster.lng], { icon: divIcon }).addTo(group);
        marker.on("click", () => onSelectClusterRef.current(cluster));
      }
    }
  }, [mapReady, clusters, zones, routeResult, showReports, showFloodZones, showSafetyZones, userLocation, reportPin]);

  return <div ref={containerRef} className="h-full w-full" />;
}
