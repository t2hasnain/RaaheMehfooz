"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpDown,
  Bike,
  Car,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Crosshair,
  Footprints,
  Layers,
  LocateFixed,
  MapPin,
  Navigation,
  Sparkles,
  X,
} from "lucide-react";
import {
  addDoc,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { Navbar } from "@/components/Navbar";
import { TopAiCommandBar } from "@/components/TopAiCommandBar";
import { ClusterDrawer } from "@/components/ClusterDrawer";
import { ContributorProfileModal } from "@/components/ContributorProfileModal";
import { HazardIcon } from "@/components/HazardIcon";
import type { BasemapMode } from "@/components/KarachiMap";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { buildReportClusters } from "@/lib/clustering";
import {
  HAZARD_META,
  KARACHI_AREAS,
  type CitizenReport,
  type RiskZone,
  type RouteCompareResponse,
  type VehicleType,
} from "@/lib/types";

const KarachiMap = dynamic(() => import("@/components/KarachiMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#E9EEF5] text-sm font-medium text-[#64748B]">
      Loading Karachi map...
    </div>
  ),
});

function ToggleSwitch({
  checked,
  onChange,
  label,
  accent = "#0284C7",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  accent?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
    >
      <span>{label}</span>
      <span
        style={{ backgroundColor: checked ? accent : "#CBD5E1" }}
        className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors"
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export default function HomePage() {
  const { user, profile } = useAuth();
  const [basemap, setBasemap] = useState<BasemapMode>("street");
  const [activeTab, setActiveTab] = useState<"route" | "layers">("route");
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [reportPinMode, setReportPinMode] = useState(false);
  const [reportPin, setReportPin] = useState<{ lat: number; lng: number } | null>(null);

  // Map layers
  const [showReports, setShowReports] = useState(true);
  const [showFloodZones, setShowFloodZones] = useState(true);
  const [showSafetyZones, setShowSafetyZones] = useState(true);

  // Data state
  const [backendReports, setBackendReports] = useState<CitizenReport[]>([]);
  const [firestoreReports, setFirestoreReports] = useState<CitizenReport[]>([]);
  const [zones, setZones] = useState<RiskZone[]>([]);
  const [weatherSummary, setWeatherSummary] = useState<{
    "1h": number;
    "6h": number;
    "24h": number;
  } | null>(null);

  // Routing state
  const [originIdx, setOriginIdx] = useState(0);
  const [destIdx, setDestIdx] = useState(1);
  const [vehicle, setVehicle] = useState<VehicleType>("motorbike");
  const [avoidFlood, setAvoidFlood] = useState(true);
  const [avoidCrime, setAvoidCrime] = useState(true);
  const [avoidRoadHazards, setAvoidRoadHazards] = useState(true);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeResult, setRouteResult] = useState<RouteCompareResponse | null>(null);

  // Selection, user GPS & viewport
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [viewingContributor, setViewingContributor] = useState<{
    uid: string;
    name: string;
    avatar_url?: string | null;
  } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [focusTarget, setFocusTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    ts?: number;
  } | null>(null);
  const [viewportBbox, setViewportBbox] = useState<[number, number, number, number] | null>(null);

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(loc);
        setFocusTarget({ ...loc, zoom: 14, ts: Date.now() });
      },
      () => {
        // Fallback recenter to Karachi if permission denied
        setFocusTarget({ lat: 24.885, lng: 67.07, zoom: 12, ts: Date.now() });
      }
    );
  };

  useEffect(() => {
    if (profile?.vehicle_type) queueMicrotask(() => setVehicle(profile.vehicle_type));
  }, [profile?.vehicle_type]);

  // Fetch weather, risk map, and baseline reports
  useEffect(() => {
    (async () => {
      try {
        const [wRes, rRes, repRes] = await Promise.all([
          fetch("/api/weather"),
          fetch("/api/flood-risk"),
          fetch("/api/reports"),
        ]);
        if (wRes.ok) {
          const w = await wRes.json();
          const rr = w?.summary?.rolling_rain_mm;
          if (rr) setWeatherSummary({ "1h": rr["1h"], "6h": rr["6h"], "24h": rr["24h"] });
        }
        if (rRes.ok) {
          const rm = await rRes.json();
          setZones(rm.zones || []);
        }
        if (repRes.ok) {
          const rp = await repRes.json();
          setBackendReports(
            (rp.reports || []).map((x: CitizenReport) => ({ ...x, source_origin: "backend_seed" }))
          );
        }
      } catch {
        // Backend offline handled gracefully
      }
    })();
  }, []);

  // Real-time Firestore listener
  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, "citizen_reports"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live: CitizenReport[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            reporter_uid: data.reporter_uid || "anonymous",
            reporter_name: data.reporter_name || "Karachi Contributor",
            reporter_avatar_url: data.reporter_avatar_url || null,
            primary_category: data.primary_category || "standing_water",
            categories: Array.isArray(data.categories)
              ? data.categories
              : [data.primary_category || "standing_water"],
            title: data.title || "Road hazard reported",
            description: data.description || "",
            area: data.area || "Karachi",
            lat: Number(data.lat),
            lng: Number(data.lng),
            photo_url: data.photo_url || null,
            photo_urls: Array.isArray(data.photo_urls) ? data.photo_urls : [],
            report_method: data.report_method || undefined,
            severity: data.severity || "medium",
            passability: data.passability || "slow_single_lane",
            helpful_count: Number(data.helpful_count || 0),
            feedback_count: Number(data.feedback_count || 0),
            verification_status: data.verification_status || "unverified",
            status: data.status || "open",
            created_at: data.created_at?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            source_origin: "firestore",
          };
        });
        setFirestoreReports(live);
      },
      () => {}
    );
    return () => unsub();
  }, []);

  const mergedReports = useMemo(() => {
    const byId = new Map<string, CitizenReport>();
    for (const r of backendReports) byId.set(r.id, r);
    for (const r of firestoreReports) byId.set(r.id, r);
    return Array.from(byId.values());
  }, [backendReports, firestoreReports]);

  const clusters = useMemo(() => buildReportClusters(mergedReports, 180, false), [mergedReports]);

  const selectedCluster = useMemo(
    () => clusters.find((c) => c.cluster_id === selectedClusterId) || null,
    [clusters, selectedClusterId]
  );

  const computeRoute = useCallback(async (startIdx: number, endIdx: number, mode: VehicleType): Promise<RouteCompareResponse | null> => {
    const origin = KARACHI_AREAS[startIdx];
    const dest = KARACHI_AREAS[endIdx];
    if (!origin || !dest || startIdx === endIdx) return null;
    setRouteLoading(true);
    try {
      const corridor = clusters.map((cluster) => ({
        cluster,
        distance: Math.abs((dest.lng - origin.lng) * (origin.lat - cluster.lat) - (origin.lng - cluster.lng) * (dest.lat - origin.lat)) /
          (Math.hypot(dest.lng - origin.lng, dest.lat - origin.lat) || 1),
      })).sort((a, b) => a.distance - b.distance).slice(0, 25).map(({ cluster }) => ({
        cluster_id: cluster.cluster_id,
        lat: cluster.lat,
        lng: cluster.lng,
        area: cluster.area,
        report_count: cluster.report_count,
        badge_label: cluster.badge_label,
        primary_category: cluster.primary_category,
        categories: cluster.categories,
        top_report: { title: cluster.top_report.title, severity: cluster.top_report.severity, status: cluster.top_report.status },
      }));
      const res = await fetch("/api/routes/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origin: [origin.lat, origin.lng],
          destination: [dest.lat, dest.lng],
          vehicle_type: mode,
          avoid_flood: avoidFlood,
          avoid_crime_risk: avoidCrime,
          avoid_potholes_construction: avoidRoadHazards,
          live_clusters: corridor,
        }),
      });
      if (res.ok) {
        const result: RouteCompareResponse = await res.json();
        setRouteResult(result);
        return result;
      }
      setRouteResult(null);
      return null;
    } catch {
      setRouteResult(null);
      return null;
    } finally {
      setRouteLoading(false);
    }
  }, [avoidFlood, avoidCrime, avoidRoadHazards, clusters]);

  const handleCompareRoutes = useCallback(() => {
    void computeRoute(originIdx, destIdx, vehicle);
  }, [computeRoute, originIdx, destIdx, vehicle]);

  useEffect(() => {
    if (!routeResult && clusters.length > 0) {
      queueMicrotask(handleCompareRoutes);
    }
  }, [clusters.length, routeResult, handleCompareRoutes]);

  const handleVoteHelpful = async (rpt: CitizenReport) => {
    if (!user) return;
    if (rpt.source_origin === "firestore" && db) {
      const reportRef = doc(db, "citizen_reports", rpt.id);
      const voteRef = doc(db, "citizen_reports", rpt.id, "votes", user.uid);
      await runTransaction(db, async (transaction) => {
        const vote = await transaction.get(voteRef);
        const current = await transaction.get(reportRef);
        if (vote.exists() || !current.exists()) return;
        transaction.set(voteRef, { uid: user.uid, helpful: true, created_at: serverTimestamp() });
        transaction.update(reportRef, {
          helpful_count: Number(current.data().helpful_count || 0) + 1,
          updated_at: serverTimestamp(),
        });
      });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(rpt.id)}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voter_uid: user.uid }),
      });
      if (res.ok) {
        const updated = await res.json();
        setBackendReports((prev) =>
          prev.map((x) => (x.id === rpt.id ? { ...updated, source_origin: "backend_seed" } : x))
        );
      }
    }
  };

  const handleAddFeedback = async (
    rpt: CitizenReport,
    comment: string,
    statusHint: "still_here" | "worse" | "clearing"
  ) => {
    if (!user) return;
    const authorName = profile?.full_name || user.displayName || "Karachi Citizen";
    if (rpt.source_origin === "firestore" && db) {
      await addDoc(collection(db, "citizen_reports", rpt.id, "feedback"), {
        author_uid: user.uid,
        author_name: authorName,
        author_avatar_url: profile?.avatar_url || user.photoURL || null,
        comment,
        status_hint: statusHint,
        created_at: serverTimestamp(),
      });
      await updateDoc(doc(db, "citizen_reports", rpt.id), {
        feedback_count: increment(1),
        updated_at: serverTimestamp(),
      });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(rpt.id)}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          author_uid: user.uid,
          author_name: authorName,
          comment,
          status_hint: statusHint,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setBackendReports((prev) =>
          prev.map((x) => (x.id === rpt.id ? { ...updated, source_origin: "backend_seed" } : x))
        );
      }
    }
  };

  const handleMarkFixed = async (rpt: CitizenReport) => {
    if (!user) return;
    if (rpt.source_origin === "firestore" && db) {
      await updateDoc(doc(db, "citizen_reports", rpt.id), {
        status: "resolved",
        resolved_by_uid: user.uid,
        resolved_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(rpt.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "resolved",
          actor_uid: user.uid,
          actor_role: profile?.role || "citizen",
        }),
      });
      if (res.ok) {
        setBackendReports((prev) => prev.map((x) => (x.id === rpt.id ? { ...x, status: "resolved" } : x)));
      }
    }
    setSelectedClusterId(null);
  };

  const panelBody = (
    <div className="route-panel flex-1 overflow-y-auto px-5 pb-8 pt-5 space-y-5">
      {activeTab === "route" ? (
        <>
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">Journey planner</p>
            <h2 className="font-display text-[22px] font-bold leading-tight tracking-[-0.03em] text-[#0F172A]">Find your way through Karachi.</h2>
            <p className="text-sm leading-relaxed text-[#64748B]">Compare travel time with nearby road and rain reports.</p>
          </div>
          {/* Vehicle Segmented Pill */}
          <div className="grid grid-cols-3 rounded-2xl bg-[#EEF3F7] p-1.5">
            {(
              [
                { id: "motorbike", label: "Bike", icon: Bike },
                { id: "car", label: "Car", icon: Car },
                { id: "walk", label: "Walk", icon: Footprints },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setVehicle(id)}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition-all ${
                  vehicle === id
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Icon className={`h-4 w-4 ${vehicle === id ? "text-[#0284C7]" : ""}`} />
                {label}
              </button>
            ))}
          </div>

          {/* Apple-Style Origin → Destination Card */}
          <div className="relative rounded-2xl border border-[#DFE7EF] bg-white p-4 shadow-[0_5px_24px_rgba(15,23,42,0.04)]">
            <div className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748B]">Your journey</div>
            <div className="flex items-stretch gap-3">
              <div className="flex flex-col items-center justify-between py-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0284C7] ring-4 ring-[#E0F2FE]" />
                <span className="w-px flex-1 bg-dashed border-l border-dashed border-[#94A3B8] my-1" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#059669] ring-4 ring-[#ECFDF5]" />
              </div>
              <div className="flex-1 space-y-2 min-w-0">
                <select
                  value={originIdx}
                  onChange={(e) => setOriginIdx(Number(e.target.value))}
                  aria-label="Starting area"
                  className="w-full truncate rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3 text-sm font-semibold text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                >
                  {KARACHI_AREAS.map((a, i) => (
                    <option key={a.name} value={i}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={destIdx}
                  onChange={(e) => setDestIdx(Number(e.target.value))}
                  aria-label="Destination area"
                  className="w-full truncate rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-3 text-sm font-semibold text-[#0F172A] focus:border-[#0284C7] focus:outline-none"
                >
                  {KARACHI_AREAS.map((a, i) => (
                    <option key={a.name} value={i}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOriginIdx(destIdx);
                  setDestIdx(originIdx);
                }}
                className="self-center rounded-xl border border-[#E2E8F0] bg-white p-2 text-[#475569] shadow-sm hover:bg-[#F1F5F9]"
                title="Swap locations"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Clean Apple Pill Switches */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-1.5 divide-y divide-[#F1F5F9]">
            <ToggleSwitch
              checked={avoidFlood}
              onChange={setAvoidFlood}
              label="Avoid standing water & flood zones"
              accent="#0284C7"
            />
            <ToggleSwitch
              checked={avoidRoadHazards}
              onChange={setAvoidRoadHazards}
              label="Avoid khaddas & road construction"
              accent="#D97706"
            />
            <ToggleSwitch
              checked={avoidCrime}
              onChange={setAvoidCrime}
              label="Avoid street-safety / chori risk"
              accent="#DC2626"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              handleCompareRoutes();
              setMobileSheetOpen(false);
            }}
            disabled={routeLoading || originIdx === destIdx}
            className="w-full rounded-xl bg-[#0F172A] py-3.5 text-sm font-semibold text-white shadow-[0_8px_18px_rgba(15,23,42,0.16)] hover:bg-[#1E293B] disabled:opacity-40 transition-colors"
          >
            {routeLoading ? "Computing Safer Route..." : "Compare Routes"}
          </button>

          {/* Route Results */}
          {routeResult && routeResult.status !== "ok" && <div className="rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">{routeResult.message || "A mapped route is unavailable for these areas."}</div>}
          {routeResult?.fastest_route && (
            <div className="space-y-2.5">
              {routeResult.safer_alternative && (
                <div className="rounded-2xl border border-[#7DD3FC] bg-[#F0F9FF] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-xs font-bold text-[#0F172A]">
                      Lower-Exposure Route
                    </span>
                    <span className="rounded-full bg-[#0284C7] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      Recommended
                    </span>
                  </div>
                  <div className="mt-1 font-mono-num text-base font-bold text-[#0284C7]">
                    {routeResult.safer_alternative.eta_min} min{" "}
                    <span className="text-xs font-medium text-[#475569]">
                      ({routeResult.safer_alternative.distance_km} km)
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#475569]">{routeResult.safer_alternative.hazard_icons?.length || 0} reported hazard clusters near this route. Follow current road closures and local conditions.</p>
                </div>
              )}

              <div className="rounded-2xl border border-[#E2E8F0] bg-white p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#475569]">Fastest route · light dashed line</span>
                  <span className="font-mono-num text-xs font-bold text-[#0F172A]">
                    {routeResult.fastest_route.eta_min} min • {routeResult.fastest_route.distance_km} km
                  </span>
                </div>
                {routeResult.fastest_route.hazard_icons?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {routeResult.fastest_route.hazard_icons.map((h) => {
                      const meta = HAZARD_META[h.category] || HAZARD_META.standing_water;
                      return (
                        <span
                          key={h.cluster_id}
                          style={{ color: meta.color, backgroundColor: meta.bg }}
                          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        >
                          <HazardIcon category={h.category} className="h-3 w-3" />
                          {meta.shortLabel} {h.badge_label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {routeResult.reasons?.length > 0 && (
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                    <Sparkles className="h-3.5 w-3.5 text-[#0284C7]" />
                    Why this route
                  </div>
                  <ul className="space-y-1 text-xs leading-relaxed text-[#475569]">
                    {routeResult.reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                  <p className="pt-1 text-[10px] text-[#64748B]">
                    OSM Major Roads • Open-Meteo • Relative exposure, not a 100% guarantee
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#0284C7]">Live conditions</p>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.03em] text-[#0F172A]">Know what is ahead.</h2>
            <p className="text-sm text-[#64748B]">Choose the information you want to see on the map.</p>
          </div>
          {/* Open-Meteo Rain Card */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
              <CloudRain className="h-4 w-4 text-[#0284C7]" />
              Karachi Rain Forecast
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center font-mono-num">
              {(["1h", "6h", "24h"] as const).map((k) => (
                <div key={k} className="rounded-xl bg-white p-2.5 border border-[#E2E8F0]">
                  <div className="text-[10px] text-[#64748B]">Next {k}</div>
                  <div className="mt-0.5 text-sm font-bold text-[#0284C7]">
                    {weatherSummary ? `${weatherSummary[k]} mm` : "--"}
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-[#64748B]">
              Open-Meteo 4×4 coarse grid (~14 km) • Not a street-level sensor
            </p>
          </div>

          {/* Layer Switches */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-1.5 divide-y divide-[#F1F5F9]">
            <ToggleSwitch
              checked={showReports}
              onChange={setShowReports}
              label={`Live Hazard Clusters (${clusters.length})`}
              accent="#0284C7"
            />
            <ToggleSwitch
              checked={showFloodZones}
              onChange={setShowFloodZones}
              label="Post-Rain Flood Susceptibility (0–100)"
              accent="#0284C7"
            />
            <ToggleSwitch
              checked={showSafetyZones}
              onChange={setShowSafetyZones}
              label="Street Safety / Chori-Risk Zones"
              accent="#DC2626"
            />
          </div>

          {/* Clean Legend */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
            <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Hazard Legend
            </div>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(HAZARD_META).map(([key, meta]) => (
                <div key={key} className="flex items-center gap-2 text-xs text-[#475569]">
                  <span
                    style={{ color: meta.color, backgroundColor: meta.bg }}
                    className="flex h-6 w-6 items-center justify-center rounded-full shrink-0"
                  >
                    <HazardIcon category={key} className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate font-medium">{meta.shortLabel}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#F8FAFC]">
      <Navbar />

      {/* Main Split Workspace: Fixed Left Sidebar on Desktop (lg+) + Full Unobstructed Map */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Desktop Sidebar (NEVER overlaps the map!) */}
        <aside className="hidden lg:flex w-[390px] xl:w-[410px] shrink-0 flex-col border-r border-[#E2E8F0] bg-[#FBFCFE] z-20">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-[#0F172A]">Explore Karachi</span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#047857]"><span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />Live map</span>
            </div>
            <div className="grid grid-cols-2 rounded-xl bg-[#EEF3F7] p-1">
              <button
                type="button"
                onClick={() => setActiveTab("route")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-[13px] font-semibold transition-all ${
                  activeTab === "route"
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Navigation className="h-3.5 w-3.5 text-[#059669]" />
                Safe Route
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("layers")}
                className={`flex items-center justify-center gap-2 rounded-lg py-2 text-[13px] font-semibold transition-all ${
                  activeTab === "layers"
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                <Layers className="h-3.5 w-3.5 text-[#0284C7]" />
                Layers & Rain
              </button>
            </div>
          </div>
          {panelBody}
        </aside>

        {/* Map Canvas Container (100% unobstructed!) */}
        <main className="relative flex-1 overflow-hidden">
          <KarachiMap
            basemap={basemap}
            clusters={clusters}
            zones={zones}
            routeResult={routeResult}
            showReports={showReports}
            showFloodZones={showFloodZones}
            showSafetyZones={showSafetyZones}
            userLocation={userLocation}
            focusTarget={focusTarget}
            onSelectCluster={(c) => {
              setSelectedClusterId(c.cluster_id);
              setMobileSheetOpen(false);
            }}
            reportPinMode={reportPinMode}
            reportPin={reportPin}
            onPickReportPin={(lat, lng) => setReportPin({ lat, lng })}
            onViewportChange={setViewportBbox}
          />

          {/* Clean Top Floating Row INSIDE the Map Pane (Zero overlap with sidebar!) */}
          <div className="pointer-events-none absolute left-3 right-3 top-3 z-30 flex flex-col gap-2 sm:left-5 sm:right-5 sm:top-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="flex-1 flex justify-start xl:justify-center">
              <TopAiCommandBar
                viewportBbox={viewportBbox}
                clusters={clusters}
                activeRoute={routeResult}
                originIdx={originIdx}
                destIdx={destIdx}
                vehicle={vehicle}
                onRouteRequest={async ({ originIdx: nextOrigin, destIdx: nextDest, vehicle: nextVehicle }) => {
                  setOriginIdx(nextOrigin);
                  setDestIdx(nextDest);
                  setVehicle(nextVehicle);
                  setActiveTab("route");
                  setMobileSheetOpen(false);
                  return computeRoute(nextOrigin, nextDest, nextVehicle);
                }}
                onFlyTo={(lat, lng, zoom) => setFocusTarget({ lat, lng, zoom, ts: Date.now() })}
                onChangeBasemap={setBasemap}
              />
            </div>

            {/* Compact Apple-Style Map Switcher + Recenter */}
            <div className="pointer-events-auto flex items-center self-end xl:self-auto gap-1.5 shrink-0">
              <div className="flex items-center rounded-full bg-white/95 p-1 shadow-[0_8px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/10 backdrop-blur-xl">
                {(["street", "satellite", "hybrid"] as BasemapMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBasemap(mode)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                      basemap === mode
                        ? "bg-[#0F172A] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    {mode === "street" ? "Map" : mode}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setReportPinMode((v) => !v);
                  setReportPin(null);
                }}
                title="Zoom in and click the map to report a hazard"
                aria-pressed={reportPinMode}
                className={`flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold shadow-[0_8px_24px_rgba(15,23,42,0.12)] ${reportPinMode ? "bg-[#0F172A] text-white" : "bg-white text-[#0F172A]"}`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">Report here</span>
              </button>
              <button
                type="button"
                onClick={handleLocateMe}
                title="Show my live GPS location"
                className="flex h-8 items-center gap-1 rounded-full bg-[#0284C7] px-2.5 text-[11px] font-semibold text-white shadow-[0_8px_24px_rgba(2,132,199,0.3)] hover:bg-[#0369A1]"
              >
                <LocateFixed className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">My Location</span>
              </button>
              <button
                type="button"
                onClick={() => setFocusTarget({ lat: 24.885, lng: 67.07, zoom: 12, ts: Date.now() })}
                title="Recenter Karachi"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#0F172A] shadow-[0_8px_24px_rgba(15,23,42,0.12)] ring-1 ring-slate-900/10 backdrop-blur-xl hover:bg-white"
              >
                <Crosshair className="h-4 w-4" />
              </button>
            </div>
          </div>

          {reportPinMode && (
            <div className="pointer-events-auto absolute left-3 right-3 top-[128px] z-30 max-w-sm rounded-2xl border border-[#E2E8F0] bg-white/95 p-4 shadow-xl backdrop-blur-md sm:left-5 sm:right-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-display text-sm font-bold text-[#0F172A]">Place a report pin</p>
                  <p className="mt-1 text-xs leading-relaxed text-[#475569]">Zoom to the road, then click its location. Map pin reports appear as priority 2 in the feed.</p>
                </div>
                <button type="button" onClick={() => { setReportPinMode(false); setReportPin(null); }} aria-label="Close report pin mode" className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F5F9]"><X className="h-4 w-4" /></button>
              </div>
              {reportPin && (
                <Link href={`/report?method=map_pin&lat=${reportPin.lat}&lng=${reportPin.lng}`} className="mt-3 flex items-center justify-center rounded-xl bg-[#0284C7] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0369A1]">Continue with this location</Link>
              )}
            </div>
          )}

          {/* Clean Beginner-Friendly Map Legend (Bottom-Left on Desktop) */}
          <div className="pointer-events-none hidden lg:flex absolute bottom-4 left-4 z-20 items-center gap-3 rounded-full bg-white/92 px-3.5 py-1.5 text-[11px] font-medium text-[#475569] shadow-md ring-1 ring-slate-900/10 backdrop-blur-md">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0284C7]" />
              Start (A) / You
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#059669]" />
              Safer Route (B)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t-2 border-dashed border-[#DC2626]" />
              Fastest (Risky)
            </span>
          </div>

          {/* Cluster Detail Drawer */}
          <ClusterDrawer
            cluster={selectedCluster}
            onClose={() => setSelectedClusterId(null)}
            onVoteHelpful={handleVoteHelpful}
            onAddFeedback={handleAddFeedback}
            onMarkFixed={handleMarkFixed}
            onViewContributor={(uid, name, avatar_url) =>
              setViewingContributor({ uid, name, avatar_url })
            }
          />

          {/* Public Contributor Profile Modal */}
          <ContributorProfileModal
            contributor={viewingContributor}
            allReports={mergedReports}
            onClose={() => setViewingContributor(null)}
            onFocusLocation={(lat, lng) => setFocusTarget({ lat, lng, zoom: 15, ts: Date.now() })}
          />
        </main>

        {/* Mobile / Tablet Apple-Maps-Style Collapsible Bottom Sheet (< lg) */}
        <div
          className={`fixed inset-x-0 bottom-[64px] z-30 flex flex-col rounded-t-3xl bg-white/97 shadow-[0_-10px_40px_rgba(15,23,42,0.16)] ring-1 ring-slate-900/10 backdrop-blur-xl transition-all duration-300 lg:hidden ${
            mobileSheetOpen ? "h-[76dvh]" : "h-[72px]"
          }`}
        >
          <button
            type="button"
            onClick={() => {
              setSelectedClusterId(null);
              setMobileSheetOpen((v) => !v);
            }}
            className="flex w-full items-center justify-between px-4 py-3 text-left"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
                <Navigation className="h-4 w-4" />
              </span>
              <div>
                <div className="font-display text-xs font-bold text-[#0F172A]">
                  Safe Route & Live Layers
                </div>
                <div className="font-mono-num text-[11px] text-[#64748B]">
                  {clusters.length} active clusters • 24h rain{" "}
                  {weatherSummary ? `${weatherSummary["24h"]}mm` : "--"}
                </div>
              </div>
            </div>
            <span className="rounded-full bg-[#F1F5F9] p-1.5 text-[#475569]">
              {mobileSheetOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </span>
          </button>

          {mobileSheetOpen && (
            <>
              <div className="px-4 pb-2">
                <div className="grid grid-cols-2 rounded-xl bg-[#F1F5F9] p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("route")}
                    className={`rounded-lg py-1.5 text-xs font-semibold ${
                      activeTab === "route" ? "bg-white text-[#0F172A] shadow-sm" : "text-[#64748B]"
                    }`}
                  >
                    Safe Route
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("layers")}
                    className={`rounded-lg py-1.5 text-xs font-semibold ${
                      activeTab === "layers" ? "bg-white text-[#0F172A] shadow-sm" : "text-[#64748B]"
                    }`}
                  >
                    Layers & Rain
                  </button>
                </div>
              </div>
              {panelBody}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
