"""Citizen multi-hazard reports store with votes, feedback, owner-only fix, and clustering."""

from __future__ import annotations

import json
import math
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings


def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


SEED_REPORTS: list[dict[str, Any]] = [
    {
        "id": "seed-rpt-001",
        "reporter_uid": "seed-user-bilal",
        "reporter_name": "Bilal Siddiqui",
        "reporter_avatar_url": None,
        "category": "standing_water",
        "primary_category": "standing_water",
        "categories": ["standing_water", "pothole_khadda"],
        "title": "Knee-deep ponding + hidden khadda near Nursery Flyover",
        "area": "Shahrah-e-Faisal",
        "lat": 24.8615,
        "lng": 67.0731,
        "photo_url": None,
        "description": "Seeded demo report: standing rainwater hides a deep pothole on the left service lane.",
        "severity": "high",
        "passability": "cars_only_bikes_risk",
        "ai_analysis": {
            "primary_category": "standing_water",
            "categories": ["standing_water", "pothole_khadda"],
            "issue_type": "standing_water",
            "severity": "high",
            "visual_water_level": "mid_shin_estimate",
            "suggested_action": "Motorbikes avoid left service lane; use main flyover.",
        },
        "helpful_count": 14,
        "feedback_count": 2,
        "voted_uids": ["seed-u2", "seed-u3"],
        "feedback": [
            {
                "id": "fb-1",
                "author_uid": "seed-u2",
                "author_name": "Ayesha K.",
                "comment": "Confirmed 15 mins ago, bikes are stalling in left lane.",
                "status_hint": "still_here",
                "created_at": "2026-12-24T05:20:00+00:00",
            },
            {
                "id": "fb-2",
                "author_uid": "seed-u3",
                "author_name": "Hamza R.",
                "comment": "Deep khadda right under the water near the bus stop.",
                "status_hint": "worse",
                "created_at": "2026-12-24T05:35:00+00:00",
            },
        ],
        "verification_status": "verified",
        "status": "open",
        "assigned_to": None,
        "created_at": "2026-12-24T05:00:00+00:00",
        "assigned_at": None,
        "resolved_at": None,
        "resolved_by_uid": None,
        "is_demo_seed": True,
    },
    {
        "id": "seed-rpt-001b",
        "reporter_uid": "seed-user-zain",
        "reporter_name": "Zain Ahmed",
        "reporter_avatar_url": None,
        "category": "standing_water",
        "primary_category": "standing_water",
        "categories": ["standing_water"],
        "title": "Water accumulating on Nursery service road",
        "area": "Shahrah-e-Faisal",
        "lat": 24.8619,
        "lng": 67.0734,
        "photo_url": None,
        "description": "Corroborating demo report at Nursery Flyover approach.",
        "severity": "medium",
        "passability": "slow_single_lane",
        "ai_analysis": None,
        "helpful_count": 4,
        "feedback_count": 0,
        "voted_uids": [],
        "feedback": [],
        "verification_status": "verified",
        "status": "open",
        "assigned_to": None,
        "created_at": "2026-12-24T05:12:00+00:00",
        "assigned_at": None,
        "resolved_at": None,
        "resolved_by_uid": None,
        "is_demo_seed": True,
    },
    {
        "id": "seed-rpt-002",
        "reporter_uid": "seed-user-sana",
        "reporter_name": "Sana Tariq",
        "reporter_avatar_url": None,
        "category": "road_construction",
        "primary_category": "road_construction",
        "categories": ["road_construction", "pothole_khadda", "street_safety"],
        "title": "BRT Red Line digging + unlit detour near Gulshan",
        "area": "Gulshan-e-Iqbal",
        "lat": 24.9182,
        "lng": 67.0971,
        "photo_url": None,
        "description": "Seeded demo report: construction barriers narrow University Rd to one uneven lane with poor lighting at night.",
        "severity": "high",
        "passability": "slow_single_lane",
        "ai_analysis": {
            "primary_category": "road_construction",
            "categories": ["road_construction", "pothole_khadda", "street_safety"],
            "issue_type": "road_construction",
            "severity": "high",
            "visual_water_level": "none",
            "suggested_action": "Use parallel arterial road after dusk.",
        },
        "helpful_count": 9,
        "feedback_count": 1,
        "voted_uids": [],
        "feedback": [
            {
                "id": "fb-3",
                "author_uid": "seed-u4",
                "author_name": "Usman M.",
                "comment": "Heavy dust and narrow detour, avoid at night.",
                "status_hint": "still_here",
                "created_at": "2026-12-24T04:50:00+00:00",
            }
        ],
        "verification_status": "verified",
        "status": "open",
        "assigned_to": None,
        "created_at": "2026-12-24T04:30:00+00:00",
        "assigned_at": None,
        "resolved_at": None,
        "resolved_by_uid": None,
        "is_demo_seed": True,
    },
    {
        "id": "seed-rpt-003",
        "reporter_uid": "seed-user-farhan",
        "reporter_name": "Farhan Ali",
        "reporter_avatar_url": None,
        "category": "blocked_drain",
        "primary_category": "blocked_drain",
        "categories": ["blocked_drain"],
        "title": "Storm drain grating clogged with debris",
        "area": "Azizabad",
        "lat": 24.9301,
        "lng": 67.0588,
        "photo_url": None,
        "description": "Seeded demo report: drain inlet blocked, high risk of ponding after rain.",
        "severity": "medium",
        "passability": "all_vehicles",
        "ai_analysis": {
            "primary_category": "blocked_drain",
            "categories": ["blocked_drain"],
            "issue_type": "blocked_drain",
            "severity": "medium",
            "visual_water_level": "none",
            "suggested_action": "Dispatch clearing crew before next rain window.",
        },
        "helpful_count": 5,
        "feedback_count": 0,
        "voted_uids": [],
        "feedback": [],
        "verification_status": "verified",
        "status": "in_progress",
        "assigned_to": "Drainage Team B",
        "created_at": "2026-12-24T03:00:00+00:00",
        "assigned_at": "2026-12-24T03:30:00+00:00",
        "resolved_at": None,
        "resolved_by_uid": None,
        "is_demo_seed": True,
    },
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_record(r: dict[str, Any]) -> dict[str, Any]:
    primary = r.get("primary_category") or r.get("category") or "standing_water"
    cats = r.get("categories") or [primary]
    if primary not in cats:
        cats = [primary] + list(cats)
    r.setdefault("primary_category", primary)
    r.setdefault("category", primary)
    r["categories"] = cats
    r.setdefault("reporter_uid", "anonymous")
    r.setdefault("reporter_name", "Karachi Contributor")
    r.setdefault("reporter_avatar_url", None)
    r.setdefault("severity", (r.get("ai_analysis") or {}).get("severity", "medium"))
    r.setdefault("passability", "slow_single_lane")
    r.setdefault("helpful_count", 0)
    r.setdefault("feedback_count", len(r.get("feedback") or []))
    r.setdefault("voted_uids", [])
    r.setdefault("feedback", [])
    return r


class ReportsStore:
    def __init__(self, file_path: Path) -> None:
        self.file_path = file_path
        self.file_path.parent.mkdir(parents=True, exist_ok=True)
        if not self.file_path.exists():
            self._save(SEED_REPORTS)

    def _load(self) -> list[dict[str, Any]]:
        try:
            raw = json.loads(self.file_path.read_text(encoding="utf-8"))
            return [_normalize_record(dict(r)) for r in raw]
        except (OSError, json.JSONDecodeError):
            return []

    def _save(self, records: list[dict[str, Any]]) -> None:
        self.file_path.write_text(json.dumps(records, indent=2), encoding="utf-8")

    def list_reports(
        self,
        category: Optional[str] = None,
        status: Optional[str] = None,
        area: Optional[str] = None,
    ) -> list[dict[str, Any]]:
        items = self._load()
        if category:
            items = [r for r in items if category in r.get("categories", []) or r.get("primary_category") == category]
        if status:
            items = [r for r in items if r.get("status") == status]
        if area:
            items = [r for r in items if area.lower() in str(r.get("area", "")).lower()]
        return items

    def get_report(self, report_id: str) -> Optional[dict[str, Any]]:
        for r in self._load():
            if r.get("id") == report_id:
                return r
        return None

    def create_report(self, data: dict[str, Any]) -> dict[str, Any]:
        records = self._load()
        primary = data.get("primary_category") or data.get("category") or "standing_water"
        cats = list(dict.fromkeys([primary, *(data.get("categories") or [])]))
        record = _normalize_record(
            {
                "id": str(uuid.uuid4()),
                "reporter_uid": data.get("reporter_uid") or "anonymous",
                "reporter_name": data.get("reporter_name") or "Karachi Contributor",
                "reporter_avatar_url": data.get("reporter_avatar_url"),
                "category": primary,
                "primary_category": primary,
                "categories": cats,
                "title": data["title"],
                "area": data.get("area", "Karachi"),
                "lat": float(data["lat"]),
                "lng": float(data["lng"]),
                "photo_url": data.get("photo_url"),
                "report_method": data.get("report_method", "map_pin"),
                "description": data.get("description", ""),
                "severity": data.get("severity") or (data.get("ai_analysis") or {}).get("severity", "medium"),
                "passability": data.get("passability") or "slow_single_lane",
                "ai_analysis": data.get("ai_analysis"),
                "helpful_count": 0,
                "feedback_count": 0,
                "voted_uids": [],
                "feedback": [],
                "verification_status": "unverified",
                "status": "open",
                "assigned_to": None,
                "created_at": utc_now_iso(),
                "assigned_at": None,
                "resolved_at": None,
                "resolved_by_uid": None,
                "is_demo_seed": False,
            }
        )
        records.insert(0, record)
        self._save(records)
        return record

    def update_report(
        self,
        report_id: str,
        patch: dict[str, Any],
        actor_uid: Optional[str] = None,
        actor_role: str = "citizen",
    ) -> tuple[Optional[dict[str, Any]], Optional[str]]:
        """Update report enforcing owner/responder-only resolution."""
        records = self._load()
        for r in records:
            if r.get("id") == report_id:
                is_staff = actor_role in ("responder", "manager", "admin")
                is_owner = bool(actor_uid) and r.get("reporter_uid") == actor_uid

                # Enforce strict status ownership when resolving/fixing
                if patch.get("status") == "resolved" and actor_uid is not None:
                    if not (is_owner or is_staff):
                        return None, "Only the original reporter or an authorized responder/manager can mark a report as fixed."

                for k in ("verification_status", "status", "assigned_to"):
                    if k in patch and patch[k] is not None:
                        r[k] = patch[k]
                if patch.get("assigned_to") and not r.get("assigned_at"):
                    r["assigned_at"] = utc_now_iso()
                if patch.get("status") == "in_progress" and not r.get("assigned_at"):
                    r["assigned_at"] = utc_now_iso()
                if patch.get("status") == "resolved" and not r.get("resolved_at"):
                    r["resolved_at"] = utc_now_iso()
                    r["resolved_by_uid"] = actor_uid or r.get("reporter_uid")
                self._save(records)
                return r, None
        return None, "not_found"

    def toggle_helpful_vote(self, report_id: str, voter_uid: str) -> Optional[dict[str, Any]]:
        records = self._load()
        for r in records:
            if r.get("id") == report_id:
                voted = list(r.get("voted_uids") or [])
                if voter_uid in voted:
                    voted.remove(voter_uid)
                    r["helpful_count"] = max(0, int(r.get("helpful_count", 0)) - 1)
                else:
                    voted.append(voter_uid)
                    r["helpful_count"] = int(r.get("helpful_count", 0)) + 1
                r["voted_uids"] = voted
                self._save(records)
                return r
        return None

    def add_feedback(
        self,
        report_id: str,
        author_uid: str,
        author_name: str,
        comment: str,
        status_hint: str = "still_here",
    ) -> Optional[dict[str, Any]]:
        records = self._load()
        for r in records:
            if r.get("id") == report_id:
                fb_list = list(r.get("feedback") or [])
                fb_list.insert(
                    0,
                    {
                        "id": str(uuid.uuid4())[:8],
                        "author_uid": author_uid,
                        "author_name": author_name,
                        "comment": comment[:280],
                        "status_hint": status_hint,
                        "created_at": utc_now_iso(),
                    },
                )
                r["feedback"] = fb_list
                r["feedback_count"] = len(fb_list)
                self._save(records)
                return r
        return None

    def build_clusters(self, radius_m: float = 180.0, include_resolved: bool = False) -> list[dict[str, Any]]:
        """Group nearby reports (~180m) and surface Top Contributor Avatar + '+1' or '+N' badge."""
        items = self._load()
        if not include_resolved:
            items = [r for r in items if r.get("status") != "resolved"]

        clusters_raw: list[list[dict[str, Any]]] = []
        for r in items:
            placed = False
            for group in clusters_raw:
                anchor = group[0]
                if _haversine_m(anchor["lat"], anchor["lng"], r["lat"], r["lng"]) <= radius_m:
                    group.append(r)
                    placed = True
                    break
            if not placed:
                clusters_raw.append([r])

        result: list[dict[str, Any]] = []
        for idx, group in enumerate(clusters_raw, start=1):
            # Rank by most helpful likes + feedback count so top contributor leads the pill!
            ranked = sorted(
                group,
                key=lambda x: (int(x.get("helpful_count", 0)) * 2 + int(x.get("feedback_count", 0)), x.get("created_at", "")),
                reverse=True,
            )
            top = ranked[0]
            all_cats: list[str] = []
            for g in ranked:
                for c in g.get("categories", []):
                    if c not in all_cats:
                        all_cats.append(c)

            count = len(ranked)
            result.append(
                {
                    "cluster_id": f"clu-{idx}-{top['id'][:8]}",
                    "lat": round(sum(g["lat"] for g in ranked) / count, 6),
                    "lng": round(sum(g["lng"] for g in ranked) / count, 6),
                    "area": top.get("area", "Karachi"),
                    "report_count": count,
                    "badge_label": f"+{count}",
                    "primary_category": top.get("primary_category", "standing_water"),
                    "categories": all_cats,
                    "top_contributor": {
                        "name": top.get("reporter_name", "Karachi Contributor"),
                        "avatar_url": top.get("reporter_avatar_url"),
                        "helpful_count": int(top.get("helpful_count", 0)),
                        "feedback_count": int(top.get("feedback_count", 0)),
                    },
                    "total_helpful": sum(int(g.get("helpful_count", 0)) for g in ranked),
                    "total_feedback": sum(int(g.get("feedback_count", 0)) for g in ranked),
                    "top_report": top,
                    "reports": ranked,
                }
            )
        return result

    def analytics(self) -> dict[str, Any]:
        records = self._load()
        total = len(records)
        open_count = sum(1 for r in records if r.get("status") != "resolved")
        resolved_count = total - open_count
        verified_count = sum(1 for r in records if r.get("verification_status") == "verified")
        total_helpful = sum(int(r.get("helpful_count", 0)) for r in records)

        cat_counts: dict[str, int] = {}
        area_counts: dict[str, int] = {}
        durations: list[float] = []

        for r in records:
            for c in r.get("categories") or [r.get("primary_category", "unknown")]:
                cat_counts[c] = cat_counts.get(c, 0) + 1
            a = r.get("area", "Karachi")
            area_counts[a] = area_counts.get(a, 0) + 1
            if r.get("created_at") and r.get("resolved_at"):
                try:
                    t0 = datetime.fromisoformat(r["created_at"])
                    t1 = datetime.fromisoformat(r["resolved_at"])
                    durations.append(max(0.0, (t1 - t0).total_seconds() / 3600.0))
                except ValueError:
                    pass

        top_categories = sorted(
            [{"category": k, "count": v} for k, v in cat_counts.items()],
            key=lambda x: x["count"],
            reverse=True,
        )
        top_areas = sorted(
            [{"area": k, "count": v} for k, v in area_counts.items()],
            key=lambda x: x["count"],
            reverse=True,
        )[:5]

        return {
            "total_reports": total,
            "open_count": open_count,
            "resolved_count": resolved_count,
            "verified_count": verified_count,
            "total_helpful_votes": total_helpful,
            "avg_resolution_hours": round(sum(durations) / len(durations), 2) if durations else None,
            "top_categories": top_categories,
            "top_areas": top_areas,
            "note": "Includes demonstration seed records marked is_demo_seed=true.",
        }


def get_reports_store() -> ReportsStore:
    settings = get_settings()
    return ReportsStore(settings.data_path / "runtime" / "reports.json")
