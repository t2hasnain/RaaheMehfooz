# Backend Plan — FastAPI + Geospatial + Multi-Hazard Routing + Gemini Vision + Groq AI Memory

## 1. Tech Stack
- **Framework:** FastAPI (Python 3.12)
- **Local Datasets (`backend/data/`):**
  - `weather/open_meteo_forecast.json`, `osm/roads_major.geojson`, `osm/waterways.geojson`, `osm/facilities.geojson`, `dem/` (Copernicus GLO-30), `landcover/` (ESA WorldCover 2021), `manifest.json`
- **Dual-AI Stack:**
  - **Gemini Vision (`google-genai`):** Multi-label road photo analyzer (`POST /api/vision/autofill`) detecting single or multiple simultaneous hazards (`standing_water`, `pothole_khadda`, `road_construction`, `blocked_drain`, `street_safety`, `water_point_fault`), passability, severity, and auto-fill fields.
  - **Groq (`groq`):** Ultra-fast conversational engine (`POST /api/assistant/chat`) for the **Top AI Command Bar**, bilingual (English / Roman Urdu) route advice, map action generation, and short/long-term memory extraction (with Gemini fallback).
- **Persistence & Media:**
  - **Cloud Firestore** (primary live user profiles, reports, votes, feedback, and long-term AI memory, synced with Next.js client & optional backend bridge) + local JSON fallback (`backend/data/runtime/`) for offline resilience.
  - **Firebase Storage** (Blaze plan) for report photos & user avatars, protected by `storage.rules`.

---

## 2. Firestore & Storage Schema (Must Sync `firestore.rules`, `firestore.indexes.json`, `storage.rules`)
1. **`users/{uid}`:**
   - `full_name`, `avatar_url`, `primary_area`, `vehicle_type` (`motorbike` | `car` | `walk`), `preferred_language` (`en` | `ur`), `role` (`citizen` | `responder` | `manager`), `reports_count` (int), `helpful_votes_received` (int), `resolved_count` (int), `created_at`, `updated_at`
2. **`users/{uid}/ai_memory/{memoryId}` (Long-Term AI Memory):**
   - `key` (e.g., `home_area`, `work_area`, `vehicle_preference`, `avoid_corridor`), `value` (string), `source` (`explicit` | `inferred`), `updated_at`
3. **`citizen_reports/{reportId}`:**
   - `reporter_uid` (Firebase Auth UID), `reporter_name`, `reporter_avatar_url`
   - `primary_category` (`standing_water` | `pothole_khadda` | `road_construction` | `blocked_drain` | `street_safety` | `water_point_fault`)
   - `categories` (array of strings — supports multi-hazard photos!)
   - `title`, `description`, `area`, `lat`, `lng`
   - `photo_url`, `storage_path` (`/reports/{uid}/{reportId}/{filename}`)
   - `passability` (`all_vehicles` | `cars_only_bikes_risk` | `slow_single_lane` | `impassable_estimate`)
   - `severity` (`low` | `medium` | `high` | `critical`)
   - `ai_vision` (map: `detected_issues`, `confidence`, `visual_summary`, `source`)
   - `helpful_count` (int), `feedback_count` (int)
   - `verification_status` (`unverified` | `verified` | `dismissed`)
   - `status` (`open` | `in_progress` | `resolved`) — **`resolved`/`fixed` updatable ONLY by `reporter_uid` or `responder`/`manager`!**
   - `created_at`, `updated_at`, `resolved_at`, `resolved_by_uid`
4. **`citizen_reports/{reportId}/votes/{uid}`:**
   - `uid`, `helpful` (bool), `still_active` (bool, optional), `created_at`
5. **`citizen_reports/{reportId}/feedback/{feedbackId}`:**
   - `author_uid`, `author_name`, `author_avatar_url`, `comment` (max 280 chars), `status_hint` (`still_here` | `worse` | `clearing`), `created_at`
6. **Firebase Storage Paths (`storage.rules`):**
   - `/reports/{uid}/{reportId}/{fileName}` (`image/jpeg|png|webp`, `<= 5MB`, write only if `request.auth.uid == uid`)
   - `/avatars/{uid}/{fileName}` (`image/jpeg|png|webp`, `<= 2MB`, write only if `request.auth.uid == uid`)

---

## 3. FastAPI Endpoints
- `GET /health` — Health + dataset summary + AI provider availability flags (`gemini_configured`, `groq_configured`).
- `GET /api/weather/forecast` — Open-Meteo 4×4 Karachi forecast + rolling 1h/3h/6h/12h/24h rainfall.
- `GET /api/flood/risk-map` — Combines post-rain susceptibility, street-safety zones, and active multi-hazard report clusters.
- `GET /api/reports/clusters` — Groups nearby reports (~150 m radius), picks the **Top Contributor** (highest `helpful_count + feedback_count`) for the cluster badge (`+1` vs `+N`), and returns sorted reports per cluster.
- `POST /api/vision/autofill` (and `/api/analyze-photo`) — Gemini Vision multi-hazard photo inspection returning `{ is_road_scene, primary_category, categories[], suggested_title, suggested_description, severity, passability, confidence, detected_details }`.
- `POST /api/routes/compare` — Accepts `{ origin, destination, vehicle_type, avoid_flood, avoid_crime_risk, avoid_potholes_construction, live_reports[] }`; returns Fastest vs. Lower-Exposure Alternative + **inline route hazard icons** (`water`, `pothole_khadda`, `road_construction`, `blocked_drain`, `street_safety`) + reasons.
- `POST /api/assistant/chat` — Powered by **Groq** (with Gemini fallback). Accepts `{ session_id, question, viewport_bbox, active_route, user_memory[], nearby_clusters_capped[] }` (strictly capped to <= 15 sanitized clusters, zero PII); returns `{ answer, provider, map_actions[], suggested_memory_facts[] }`.
- `GET /api/assistant/session/{session_id}` & `DELETE /api/assistant/session/{session_id}` — Short-term session memory management.
- `GET/POST/PATCH /api/reports`, `POST /api/reports/{id}/vote`, `POST /api/reports/{id}/feedback`, `GET /api/analytics` — Local/hybrid report & feedback endpoints enforcing reporter ownership on status resolution.
