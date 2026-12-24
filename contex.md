# AquaShield AI — project context

## Purpose

Build a Karachi flood intelligence and emergency decision support application. It should combine forecast rainfall, observed satellite rainfall and water, terrain, land cover, mapped drainage, and verified citizen reports. A map and assistant should explain the evidence behind each result. This document summarizes the supplied implementation guide; it is a plan, not a record of implemented features or verified local data.

## What each output means

| Output | Source and meaning |
| --- | --- |
| Rain forecast | Open-Meteo numerical weather forecast. It is not a street-level measurement. |
| Recent rainfall | NASA GPM IMERG satellite estimate. It arrives after observation and is not a live street sensor. |
| Observed surface water | Sentinel-1 radar or cloud-masked Sentinel-2 imagery, compared with earlier imagery and permanent water. Subject to image timing and urban artifacts. |
| Flood susceptibility | A relative score computed from rainfall, terrain, drainage proximity, land cover, soil moisture, and historical evidence. A score of 75/100 is **not** a 75% flood probability. |
| Predicted flood likelihood | Only use this label after training and validating a model against reliable flood labels. |
| Lower-exposure route | Road graph weighted by modeled exposure. It is not a safety guarantee; confirmed closures and inundated segments must be excluded. |

Every layer should carry `source`, `observed_at` or `forecast_for`, `retrieved_at`, spatial resolution, coverage, and a quality/verification flag. Show stale or missing data to the operator rather than presenting it as current.

## Suggested first implementation

1. Define a Karachi area of interest and one consistent coordinate reference system. The guide's rectangle `[66.85, 24.75, 67.35, 25.15]` is an illustrative starting bound, not an administrative boundary.
2. Query Open-Meteo for a coarse grid of forecast points. Calculate rolling 1, 3, 6, 12, and 24 hour rainfall features. A 100 m output grid does not imply 100 m weather precision.
3. Obtain a DEM, land-cover raster, and OSM roads/waterways for the same area. Align raster resolution, projection, extent, and timestamps before combining features.
4. Derive slope, depressions, flow direction, and accumulation from the DEM. Build a relative susceptibility score with normalized 0–1 inputs. The guide proposes weights of 25% rainfall, 20% depression, 15% accumulation, 15% drainage vulnerability, 10% urban cover, 10% soil moisture, and 5% historical evidence. Treat all weights and thresholds as initial assumptions.
5. Serve a map layer and an explanation for each cell. Add a rainfall/runoff scenario using `runoff_m3 = rainfall_mm / 1000 * catchment_m2 * runoff_coefficient`; label drainage capacity and ponding depth as assumptions.
6. Add risk-weighted OSM routing and compare route exposure. Do not route through verified closures or confirmed floodwater.
7. Add Sentinel before/after comparison and citizen photo reports when imagery access and moderation workflow are ready. Gemini may summarize visible evidence and call deterministic backend tools; it must not invent depth, location, or timestamps.

For a short build, stop here unless data and time permit more. XGBoost needs labeled historical floods and event/region holdout validation. Population exposure, resource allocation, RAG, notifications, and full hydraulic simulation are later stages.

## Architecture and proposed stack

- **Web:** Next.js, TypeScript, Tailwind CSS, MapLibre GL JS; deck.gl for optional 3D overlays.
- **API:** Python/FastAPI for weather, geospatial processing, risk calculations, reports, routing, and Gemini tool functions.
- **Processing:** Rasterio, GeoPandas, pysheds, NumPy/SciPy; OSMnx/NetworkX for routing. Earth Engine is a useful cloud path for satellite and raster preparation.
- **Storage:** PostgreSQL + PostGIS for geometry and reports; object storage or a local data directory for rasters/images; Redis only when caching or jobs warrant it.
- **Optional:** XGBoost/scikit-learn/SHAP for validated ML, OR-Tools for human-reviewed resource recommendations, Firebase Auth, Cloud Firestore, Firebase Storage, Firebase Cloud Messaging.

The guide lists proposed endpoints under `/api/weather`, `/api/satellite`, `/api/terrain`, `/api/drainage`, `/api/flood`, `/api/routes`, `/api/reports`, `/api/impact`, `/api/resources`, and `/api/agent`. These are a design backlog, not existing routes. Start with forecast, risk map, simulation, and route comparison.

## Data and access: API versus download

| Source | Access type | Obtain or set up | First-build need |
| --- | --- | --- | --- |
| Open-Meteo forecast / archive | HTTPS API | No API key for the documented non-commercial use; check terms and limits before production. | Forecast: yes; archive: later |
| OpenStreetMap via Overpass | HTTPS query API; export GeoJSON | Query Karachi roads, waterways, hospitals, schools. Public endpoints can be limited; cache results and respect usage policy. Drain mapping is incomplete. | Roads and waterways: yes |
| NASA SRTM or Copernicus GLO-30 | Raster dataset (GeoTIFF or Earth Engine) | Download Karachi DEM tiles or access through Earth Engine. A 30 m DEM cannot resolve curbs or individual drains. | Yes |
| ESA WorldCover | Raster dataset or Earth Engine | Obtain Karachi land-cover tiles; WorldCover v200 represents 2021, so do not call it live. | Yes |
| Sentinel-1 and Sentinel-2 | Satellite image archive / Earth Engine or Copernicus Data Space | Register and select matching Karachi scenes. Process images; they are not a ready-made live flood REST endpoint. | Sentinel-1/2 comparison: later |
| NASA GPM IMERG | Satellite precipitation files / Earth Engine | NASA Earthdata access may be needed for direct downloads. The guide uses Earth Engine collection `NASA/GPM_L3/IMERG_V07`. | Later |
| JRC Global Surface Water | Historical raster / Earth Engine | Use for permanent/historical water masking, not as a flood probability layer. | Later |
| NASA SMAP, ISRIC SoilGrids | Satellite/soil datasets or service | Optional soil inputs; first build can use available Open-Meteo modeled soil moisture with missing-value handling. | Later |
| WorldPop | Population raster dataset | Download or use a supported cloud catalog, then align with risk grid. | Later |
| Historical flood labels | Curated scenes, reports, field data | Locate Karachi event observations and validate them manually. There is no turnkey labeled training API in the guide. | Required for ML only |
| Gemini | Hosted API | Obtain an API key and choose a currently available vision/tool-capable model. | Only for AI/reporting features |

### Accounts and software to obtain

**For the first build:** install Python, Node.js/npm, Git, and a local PostgreSQL/PostGIS setup if persisting geospatial data. Install dependencies through the eventual project manifests; the guide mentions FastAPI, requests, rasterio, geopandas, numpy, scipy, pysheds, osmnx, networkx, and frontend mapping packages. Download or export Karachi DEM, WorldCover, and OSM layers. Open-Meteo needs no key in the guide.

**For satellite features:** register for Google Earth Engine, select a Google Cloud project, and authenticate the Earth Engine client. Alternatively use Copernicus Data Space for Sentinel downloads. NASA Earthdata is useful for direct IMERG/DEM access. Earth Engine access and project setup are separate from a Gemini API key.

**For optional features:** create a Google AI Studio key for Gemini; use a Firebase project (Auth + Cloud Firestore + Storage) or local PostGIS database; set up Redis for cache/jobs; obtain WorldPop and historical flood labels for exposure/ML; set up Firebase Cloud Messaging if push notifications are implemented. SWMM, PySWMM, ANUGA, HEC-RAS, and WhiteboxTools are optional advanced modeling tools, not first-build requirements.

## Configuration

Copy `.env.example` to `.env` and fill only the integrations being implemented. Keep backend secrets out of browser-exposed `NEXT_PUBLIC_*` variables and out of Git. Earth Engine interactive authentication normally uses local credentials; `GOOGLE_CLOUD_PROJECT` identifies the project, while `GOOGLE_APPLICATION_CREDENTIALS` is only for a service-account workflow. Dataset files belong in the data directory, not in `.env`.

## Validation and safety gates

- Check missing weather variables, imagery availability, scene dates, cloud cover, matching Sentinel-1 orbit/polarization, raster alignment, and coverage before generating results.
- Calibrate flood-detection thresholds and risk weights against known Karachi observations. Split any ML evaluation by whole events and preferably regions, not neighboring cells at random.
- Mark citizen images as unverified until reviewed; handle GPS consent, duplicate reports, and face/plate privacy.
- Show data age and uncertainty in routing and emergency screens. Never claim a route is safe or autonomously dispatch resources.
- Do not use demonstration numbers in the guide as real current Karachi conditions.
