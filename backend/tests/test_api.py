import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

from app.main import app
from app.services.reports_store import ReportsStore


class BackendAPITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_health_endpoint(self) -> None:
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "ok")
        self.assertIn("ai_providers", body)
        self.assertTrue(body["datasets"]["manifest_loaded"])
        self.assertGreater(body["datasets"]["osm_roads_major_count"], 0)

    def test_weather_forecast(self) -> None:
        res = self.client.get("/api/weather/forecast")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("rolling_rain_mm", body["summary"])
        self.assertEqual(body["summary"]["grid_points"], 16)

    def test_flood_risk_map(self) -> None:
        res = self.client.get("/api/flood/risk-map")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("disclaimer", body)
        self.assertGreater(len(body["zones"]), 0)

    def test_vehicle_aware_multi_hazard_route_compare(self) -> None:
        payload = {
            "origin": [24.8615, 67.0731],
            "destination": [24.9182, 67.0971],
            "vehicle_type": "motorbike",
            "avoid_flood": True,
            "avoid_crime_risk": True,
            "avoid_potholes_construction": True,
        }
        res = self.client.post("/api/routes/compare", json=payload)
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn(body["status"], ("ok", "partial_graph_fallback"))
        self.assertIsNotNone(body["fastest_route"])
        self.assertIn("hazard_icons", body["fastest_route"])
        self.assertIn("reasons", body)

    def test_reports_clustering_votes_feedback_and_owner_only_fix(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_store = ReportsStore(Path(tmpdir) / "reports.json")
            with patch("app.routers.reports.get_reports_store", return_value=tmp_store):
                created = self.client.post(
                    "/api/reports",
                    json={
                        "category": "standing_water",
                        "categories": ["standing_water", "pothole_khadda", "road_construction"],
                        "title": "Standing water + deep khadda near bus stop",
                        "area": "Gulshan-e-Iqbal",
                        "lat": 24.9180,
                        "lng": 67.0970,
                        "description": "Multi-hazard unit test report",
                        "reporter_uid": "uid-creator-1",
                        "reporter_name": "Ali Raza",
                    },
                )
                self.assertEqual(created.status_code, 201)
                rpt_id = created.json()["id"]
                self.assertIn("pothole_khadda", created.json()["categories"])

                # Another user votes helpful & leaves feedback
                voted = self.client.post(f"/api/reports/{rpt_id}/vote", json={"voter_uid": "uid-other-2"})
                self.assertEqual(voted.status_code, 200)
                self.assertEqual(voted.json()["helpful_count"], 1)

                fb = self.client.post(
                    f"/api/reports/{rpt_id}/feedback",
                    json={
                        "author_uid": "uid-other-2",
                        "author_name": "Sara",
                        "comment": "Still flooded for bikes.",
                        "status_hint": "still_here",
                    },
                )
                self.assertEqual(fb.status_code, 201)
                self.assertEqual(fb.json()["feedback_count"], 1)

                # Non-owner citizen CANNOT mark fixed (must return 403)
                forbidden = self.client.patch(
                    f"/api/reports/{rpt_id}",
                    json={"status": "resolved", "actor_uid": "uid-other-2", "actor_role": "citizen"},
                )
                self.assertEqual(forbidden.status_code, 403)

                # Original reporter CAN mark fixed
                resolved = self.client.patch(
                    f"/api/reports/{rpt_id}",
                    json={"status": "resolved", "actor_uid": "uid-creator-1", "actor_role": "citizen"},
                )
                self.assertEqual(resolved.status_code, 200)
                self.assertEqual(resolved.json()["status"], "resolved")

                # Clusters endpoint picks top contributor and '+N' badge
                clusters = self.client.get("/api/reports/clusters")
                self.assertEqual(clusters.status_code, 200)
                cl_list = clusters.json()["clusters"]
                self.assertGreater(len(cl_list), 0)
                # Nursery seed cluster has 2 nearby reports -> '+2', led by Bilal (14 likes)
                nursery = [c for c in cl_list if c["area"] == "Shahrah-e-Faisal"]
                self.assertTrue(nursery)
                self.assertEqual(nursery[0]["badge_label"], "+2")
                self.assertEqual(nursery[0]["top_contributor"]["name"], "Bilal Siddiqui")

    def test_vision_autofill_endpoint(self) -> None:
        res = self.client.post(
            "/api/vision/autofill",
            files={"file": ("road.jpg", b"\xff\xd8\xff\xe0dummy", "image/jpeg")},
            data={"language": "en"},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("primary_category", body)
        self.assertIn("categories", body)
        self.assertIsInstance(body["categories"], list)
        self.assertIn("passability", body)

    def test_assistant_bounded_context_and_memory(self) -> None:
        fake_clusters = [
            {
                "cluster_id": f"c-{i}",
                "area": "Karachi",
                "lat": 24.86 + i * 0.001,
                "lng": 67.07,
                "report_count": 1,
                "primary_category": "standing_water",
                "categories": ["standing_water"],
                "top_report": {"title": f"Report {i}", "severity": "medium", "status": "open"},
            }
            for i in range(25)
        ]
        res = self.client.post(
            "/api/assistant/chat",
            json={
                "question": "I ride a 125cc bike, is Nursery flooded right now?",
                "session_id": "test-mem-session",
                "nearby_clusters": fake_clusters,
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertIn("answer", body)
        # Strictly bounded to <= 15 clusters even when 25 sent!
        self.assertEqual(body["context_limits"]["clusters_sent"], 15)
        self.assertTrue(body["context_limits"]["pii_stripped"])
        self.assertGreaterEqual(body["short_term_turns"], 1)
        # Should infer motorbike vehicle preference for long-term memory
        keys = [f["key"] for f in body["suggested_memory_facts"]]
        self.assertIn("vehicle_type", keys)
        # Should include fly_to map action for Nursery
        self.assertTrue(any(a["type"] == "fly_to" for a in body["map_actions"]))

        # Clear session memory
        cleared = self.client.delete("/api/assistant/session/test-mem-session")
        self.assertEqual(cleared.status_code, 200)

    def test_api_secret_enforcement(self) -> None:
        from app.core.config import Settings

        mock_settings = Settings(API_SECRET="test-secret-123")
        with patch("app.core.security.get_settings", return_value=mock_settings):
            r_missing = self.client.get("/api/weather/forecast")
            self.assertEqual(r_missing.status_code, 401)
            r_ok = self.client.get("/api/weather/forecast", headers={"X-API-Secret": "test-secret-123"})
            self.assertEqual(r_ok.status_code, 200)


if __name__ == "__main__":
    unittest.main(verbosity=2)
