"""Vehicle-aware multi-hazard safer routing over Karachi's OSM major road graph."""

from __future__ import annotations

from functools import lru_cache
from typing import Any, Optional

import networkx as nx

from app.services.data_store import DataStore
from app.services.reports_store import ReportsStore
from app.services.risk_engine import build_risk_map, haversine_m

SPEED_MPS_BY_VEHICLE = {
    "motorbike": 9.2,
    "car": 8.33,
    "walk": 1.35,
}

HAZARD_ICON_MAP = {
    "standing_water": "water",
    "flooded_road": "water",
    "pothole_khadda": "khadda",
    "road_construction": "construction",
    "blocked_drain": "drain",
    "street_safety": "safety",
    "water_point_fault": "water_point",
}


class RoutingEngine:
    def __init__(self, store: DataStore) -> None:
        self.store = store
        self.graph = self._build_graph(store.roads_major())
        self.nodes: list[tuple[float, float]] = list(self.graph.nodes)
        self.component_by_node: dict[tuple[float, float], int] = {}
        self.component_sizes: dict[int, int] = {}
        for index, component in enumerate(nx.connected_components(self.graph)):
            self.component_sizes[index] = len(component)
            for node in component:
                self.component_by_node[node] = index

    def _build_graph(self, geojson: dict[str, Any]) -> nx.Graph:
        g = nx.Graph()
        for feat in geojson.get("features", []):
            geom = feat.get("geometry") or {}
            if geom.get("type") != "LineString":
                continue
            coords = geom.get("coordinates") or []
            props = feat.get("properties") or {}
            name = props.get("name") or props.get("highway") or "Road segment"
            for i in range(len(coords) - 1):
                lng1, lat1 = float(coords[i][0]), float(coords[i][1])
                lng2, lat2 = float(coords[i + 1][0]), float(coords[i + 1][1])
                u = (round(lat1, 5), round(lng1, 5))
                v = (round(lat2, 5), round(lng2, 5))
                if u == v:
                    continue
                dist_m = haversine_m(u[0], u[1], v[0], v[1])
                if dist_m <= 0:
                    continue
                g.add_edge(u, v, distance_m=dist_m, name=name)
        return g

    def _nearest_connected_pair(self, origin: tuple[float, float], destination: tuple[float, float]) -> tuple[tuple[float, float], tuple[float, float]] | None:
        """Snap both endpoints onto the same mapped road component, within 2 km each."""
        if not self.nodes:
            return None
        def candidates(point: tuple[float, float]) -> list[tuple[float, tuple[float, float]]]:
            nearby = sorted(self.nodes, key=lambda node: (node[0] - point[0]) ** 2 + (node[1] - point[1]) ** 2)[:60]
            return [(distance, node) for node in nearby if (distance := haversine_m(point[0], point[1], node[0], node[1])) <= 2000]
        starts = candidates(origin)
        ends = candidates(destination)
        options = [
            (start_distance + end_distance + 2000 / max(1, self.component_sizes[self.component_by_node[start]]), start, end)
            for start_distance, start in starts
            for end_distance, end in ends
            if start != end and self.component_by_node[start] == self.component_by_node[end]
        ]
        if not options:
            return None
        _, start, end = min(options, key=lambda item: item[0])
        return start, end

    def _edge_exposure(
        self,
        u: tuple[float, float],
        v: tuple[float, float],
        zones: list[dict[str, Any]],
        active_clusters: list[dict[str, Any]],
    ) -> tuple[float, float, float, list[str], list[dict[str, Any]]]:
        mid_lat = (u[0] + v[0]) / 2.0
        mid_lng = (u[1] + v[1]) / 2.0
        flood_risk = 0.0
        safety_risk = 0.0
        road_hazard_risk = 0.0
        tags: list[str] = []
        matched_hazards: list[dict[str, Any]] = []

        for z in zones:
            d = haversine_m(mid_lat, mid_lng, z["lat"], z["lng"])
            if d <= 900.0:
                proximity = max(0.0, 1.0 - d / 900.0)
                fz = (z["post_rain_susceptibility"] / 100.0) * proximity
                sz = (z["street_safety_risk"] / 100.0) * proximity
                flood_risk = max(flood_risk, fz)
                safety_risk = max(safety_risk, sz)
                if z["already_water_reported"]:
                    tags.append(f"Reported water near {z['name']}")
                elif z["susceptibility_label"] == "high":
                    tags.append(f"High post-rain susceptibility near {z['name']}")
                if z["street_safety_label"] == "high":
                    tags.append(f"Elevated safety risk near {z['name']}")

        for c in active_clusters:
            d = haversine_m(mid_lat, mid_lng, c["lat"], c["lng"])
            if d <= 450.0:
                cats = c.get("categories") or [c.get("primary_category", "standing_water")]
                prox = max(0.0, 1.0 - d / 450.0)
                if any(k in cats for k in ("pothole_khadda", "road_construction")):
                    road_hazard_risk = max(road_hazard_risk, 0.85 * prox)
                if "standing_water" in cats or "blocked_drain" in cats:
                    flood_risk = max(flood_risk, 0.9 * prox)
                if "street_safety" in cats:
                    safety_risk = max(safety_risk, 0.85 * prox)
                primary = c.get("primary_category", "standing_water")
                top_title = (c.get("top_report") or {}).get("title") or primary.replace("_", " ").title()
                tags.append(f"{primary.replace('_', ' ').title()} ({c.get('badge_label', '+1')}) in {c.get('area', 'Karachi')}")
                matched_hazards.append(
                    {
                        "cluster_id": c["cluster_id"],
                        "lat": c["lat"],
                        "lng": c["lng"],
                        "category": primary,
                        "categories": cats,
                        "icon": HAZARD_ICON_MAP.get(primary, "water"),
                        "title": top_title,
                        "badge_label": c.get("badge_label", "+1"),
                    }
                )

        return flood_risk, safety_risk, road_hazard_risk, tags, matched_hazards

    def _summarize_path(
        self,
        path: list[tuple[float, float]],
        zones: list[dict[str, Any]],
        active_clusters: list[dict[str, Any]],
        vehicle_type: str = "car",
    ) -> dict[str, Any]:
        total_m = 0.0
        max_flood = 0.0
        max_safety = 0.0
        max_road_hazard = 0.0
        exposure_notes: set[str] = set()
        hazards_by_id: dict[str, dict[str, Any]] = {}
        road_names: list[str] = []
        generic_names = {"road segment", "primary", "secondary", "tertiary", "trunk", "motorway"}

        for i in range(len(path) - 1):
            u, v = path[i], path[i + 1]
            edge = self.graph[u][v]
            total_m += float(edge["distance_m"])
            rname = str(edge.get("name") or "").strip()
            if rname and rname.lower() not in generic_names:
                if not road_names or road_names[-1] != rname:
                    road_names.append(rname)
            fr, sr, hr, tags, matched = self._edge_exposure(u, v, zones, active_clusters)
            max_flood = max(max_flood, fr)
            max_safety = max(max_safety, sr)
            max_road_hazard = max(max_road_hazard, hr)
            exposure_notes.update(tags)
            for h in matched:
                hazards_by_id[h["cluster_id"]] = h

        speed = SPEED_MPS_BY_VEHICLE.get(vehicle_type, 8.33)
        return {
            "geometry": {
                "type": "LineString",
                "coordinates": [[lng, lat] for lat, lng in path],
            },
            "distance_km": round(total_m / 1000.0, 2),
            "eta_min": round(max(1.0, total_m / speed / 60.0), 1),
            "road_names": road_names[:10],
            "hazard_icons": list(hazards_by_id.values())[:10],
            "exposure": {
                "peak_flood_factor": round(max_flood, 2),
                "peak_safety_factor": round(max_safety, 2),
                "peak_road_hazard_factor": round(max_road_hazard, 2),
                "flags": sorted(exposure_notes)[:6],
            },
        }

    def compare_routes(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        reports_store: ReportsStore,
        avoid_flood: bool = True,
        avoid_crime_risk: bool = True,
        avoid_potholes_construction: bool = True,
        vehicle_type: str = "car",
        live_clusters: Optional[list[dict[str, Any]]] = None,
    ) -> dict[str, Any]:
        risk_map = build_risk_map(self.store, reports_store)
        zones = risk_map["zones"]
        active_clusters = live_clusters if live_clusters is not None else reports_store.build_clusters()

        snapped = self._nearest_connected_pair(origin, destination)

        if snapped is None:
            return {
                "status": "unavailable",
                "message": "Could not connect both selected areas on the mapped major-road graph within 2 km of each point.",
                "fastest_route": None,
                "safer_alternative": None,
                "reasons": [],
            }
        src, dst = snapped

        try:
            fastest_path = nx.shortest_path(self.graph, src, dst, weight="distance_m")
        except nx.NetworkXNoPath:
            return {
                "status": "unavailable",
                "message": "No connected mapped major-road route is available for these points.",
                "fastest_route": None,
                "safer_alternative": None,
                "reasons": [],
            }

        bike_multiplier = 1.45 if vehicle_type == "motorbike" else 1.0

        def safer_weight(u: tuple[float, float], v: tuple[float, float], data: dict[str, Any]) -> float:
            base = float(data["distance_m"])
            fr, sr, hr, _, _ = self._edge_exposure(u, v, zones, active_clusters)
            penalty = 1.0
            if avoid_flood:
                penalty += fr * 4.5 * bike_multiplier
            if avoid_crime_risk:
                penalty += sr * 3.2
            if avoid_potholes_construction:
                penalty += hr * 3.8 * bike_multiplier
            return base * penalty

        safer_path = nx.shortest_path(self.graph, src, dst, weight=safer_weight)

        fastest = self._summarize_path(fastest_path, zones, active_clusters, vehicle_type=vehicle_type)
        safer = self._summarize_path(safer_path, zones, active_clusters, vehicle_type=vehicle_type)

        reasons: list[str] = []
        if safer_path == fastest_path:
            reasons.append(
                f"Fastest {vehicle_type} route already has the lowest modeled water, khadda/construction, and safety exposure on major roads."
            )
        else:
            delta_min = round(safer["eta_min"] - fastest["eta_min"], 1)
            delta_km = round(safer["distance_km"] - fastest["distance_km"], 2)
            reasons.append(
                f"Lower-exposure {vehicle_type} alternative adds {delta_km:+.2f} km ({delta_min:+.1f} min) to avoid reported hazards."
            )
            avoided_flags = set(fastest["exposure"]["flags"]) - set(safer["exposure"]["flags"])
            for flag in sorted(avoided_flags):
                reasons.append(f"Avoids: {flag}.")

        return {
            "status": "ok",
            "vehicle_type": vehicle_type,
            "disclaimer": "Lower-exposure route is NOT a safety guarantee; obey closures and local advisories.",
            "fastest_route": fastest,
            "safer_alternative": safer,
            "reasons": reasons,
            "graph_stats": {
                "nodes": self.graph.number_of_nodes(),
                "edges": self.graph.number_of_edges(),
                "source": "backend/data/osm/roads_major.geojson",
            },
        }


@lru_cache(maxsize=1)
def get_routing_engine() -> RoutingEngine:
    from app.services.data_store import get_data_store

    return RoutingEngine(get_data_store())
