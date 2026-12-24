"use client";

import { useState, useRef } from "react";
import {
  Brain,
  Compass,
  Loader2,
  MapPin,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { KARACHI_AREAS, type ReportCluster, type RouteCompareResponse, type VehicleType } from "@/lib/types";
import { parseRouteIntent } from "@/lib/routeIntent";
import type { BasemapMode } from "./KarachiMap";

interface MapAction {
  type: "fly_to" | "toggle_view";
  label: string;
  lat?: number;
  lng?: number;
  zoom?: number;
  view?: BasemapMode;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  provider?: string;
  actions?: MapAction[];
  suggestedFacts?: { key: string; value: string; source: "explicit" | "inferred" }[];
  route?: RouteCompareResponse | null;
  routeLabel?: string;
}

export function TopAiCommandBar({
  viewportBbox,
  clusters,
  activeRoute,
  originIdx,
  destIdx,
  vehicle,
  onRouteRequest,
  onFlyTo,
  onChangeBasemap,
}: {
  viewportBbox: [number, number, number, number] | null;
  clusters: ReportCluster[];
  activeRoute: RouteCompareResponse | null;
  originIdx: number;
  destIdx: number;
  vehicle: VehicleType;
  onRouteRequest: (request: { originIdx: number; destIdx: number; vehicle: VehicleType }) => Promise<RouteCompareResponse | null>;
  onFlyTo: (lat: number, lng: number, zoom?: number) => void;
  onChangeBasemap: (mode: BasemapMode) => void;
}) {
  const { user, memoryFacts, saveMemoryFact } = useAuth();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [savedFactKeys, setSavedFactKeys] = useState<Record<string, boolean>>({});
  const sessionIdRef = useRef<string>("");

  const getSessionId = () => {
    if (!sessionIdRef.current) {
      sessionIdRef.current = `rm-sess-${Math.random().toString(36).slice(2, 10)}`;
    }
    return sessionIdRef.current;
  };

  const quickPrompts = [
    "Where should I go from Nursery to Gulshan?",
    "Kya Shahrah-e-Faisal pe paani ya khadda hai?",
    "Bike ke liye safer route batao",
  ];

  const handleAsk = async (textOverride?: string) => {
    const q = (textOverride ?? query).trim();
    if (!q || loading) return;
    setOpen(true);
    setQuery("");
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setLoading(true);

    try {
      const routeIntent = parseRouteIntent(q, originIdx, destIdx, vehicle);
      const comparedRoute = routeIntent ? await onRouteRequest(routeIntent) : null;
      if (routeIntent && (!comparedRoute || comparedRoute.status !== "ok")) {
        setMessages((prev) => [...prev, { role: "assistant", content: comparedRoute?.message || "A mapped route comparison is unavailable for those areas right now. Choose two other areas or try again shortly." }]);
        return;
      }
      const routeForContext = routeIntent ? comparedRoute : activeRoute;
      const routeLabel = routeIntent ? `${KARACHI_AREAS[routeIntent.originIdx].name} → ${KARACHI_AREAS[routeIntent.destIdx].name}` : undefined;
      const routeCoords = routeForContext?.safer_alternative?.geometry?.coordinates || routeForContext?.fastest_route?.geometry?.coordinates || [];
      const relevantClusters = routeCoords.length
        ? [...clusters].sort((a, b) => {
            const distance = (cluster: ReportCluster) => Math.min(...routeCoords.map(([lng, lat]) => Math.hypot(cluster.lat - lat, cluster.lng - lng)));
            return distance(a) - distance(b);
          })
        : clusters;
      const cappedClusters = relevantClusters.slice(0, 15).map((c) => ({
        cluster_id: c.cluster_id,
        area: c.area,
        lat: c.lat,
        lng: c.lng,
        report_count: c.report_count,
        primary_category: c.primary_category,
        categories: c.categories,
        total_helpful: c.total_helpful,
        total_feedback: c.total_feedback,
        top_report: {
          title: c.top_report.title,
          severity: c.top_report.severity,
          status: c.top_report.status,
          created_at: c.top_report.created_at,
        },
      }));

      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          session_id: getSessionId(),
          viewport_bbox: viewportBbox,
          active_route: routeForContext
            ? {
                vehicle_type: routeForContext.vehicle_type,
                route_label: routeLabel,
                status: routeForContext.status,
                reasons: routeForContext.reasons,
                fastest_km: routeForContext.fastest_route?.distance_km,
                fastest_min: routeForContext.fastest_route?.eta_min,
                fastest_hazards: routeForContext.fastest_route?.hazard_icons?.map((h) => h.title).slice(0, 5),
                recommended_km: routeForContext.safer_alternative?.distance_km,
                recommended_min: routeForContext.safer_alternative?.eta_min,
                recommended_hazards: routeForContext.safer_alternative?.hazard_icons?.map((h) => h.title).slice(0, 5),
              }
            : null,
          long_term_memory: memoryFacts.map((m) => ({ key: m.key, value: m.value })),
          nearby_clusters: cappedClusters,
        }),
      });
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.answer || "I could not generate extra guidance. The calculated route comparison is shown below.",
          provider: data.provider,
          actions: data.map_actions || [],
          suggestedFacts: data.suggested_memory_facts || [],
          route: comparedRoute,
          routeLabel,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Could not reach the route and AI service. Please try again shortly.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pointer-events-auto relative w-full max-w-xl">
      {/* Apple Spotlight-Style Floating AI Search Pill */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk();
        }}
        className="flex h-12 items-center gap-2.5 rounded-full bg-white/95 pl-4 pr-2 shadow-[0_10px_32px_rgba(15,23,42,0.15)] ring-1 ring-slate-900/10 backdrop-blur-xl transition-shadow focus-within:ring-2 focus-within:ring-[#0284C7]"
      >
        <Sparkles className="h-4 w-4 shrink-0 text-[#0284C7]" strokeWidth={2} />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask about routes, rain or road hazards..."
          aria-label="Ask RaaheMehfooz about routes and hazards"
          className="w-full bg-transparent text-sm font-medium text-[#0F172A] placeholder:font-normal placeholder:text-[#64748B] focus:outline-none"
        />
        {memoryFacts.length > 0 && (
          <span
            title={`Long-term AI Memory active (${memoryFacts.length} facts)`}
            className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#E0F2FE] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-[#0284C7] shrink-0"
          >
            <Brain className="h-3 w-3" />
            {memoryFacts.length}
          </span>
        )}
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-white hover:bg-[#1E293B] disabled:opacity-35 transition-colors"
          aria-label="Ask AI"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </button>
      </form>

      {/* Expandable Conversation Sheet */}
      {open && (
        <div className="mt-2 overflow-hidden rounded-2xl bg-white/97 shadow-2xl shadow-slate-900/15 ring-1 ring-slate-900/10 backdrop-blur-xl">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2">
            <div className="flex items-center gap-2 text-xs">
              <Compass className="h-3.5 w-3.5 text-[#0284C7]" />
              <span className="font-display font-bold text-[#0F172A]">RaaheMehfooz AI</span>
              <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 font-mono-num text-[10px] text-[#64748B]">
                ≤15 nearby clusters
              </span>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                  title="Clear session chat"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                aria-label="Close AI panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto p-3 space-y-2.5">
            {messages.length === 0 ? (
              <div className="space-y-2">
                <p className="text-[11px] text-[#64748B]">
                  Ask in English or Roman Urdu. Answers use the selected route, map view, and nearby community reports.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleAsk(p)}
                      className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#0284C7] hover:bg-[#E0F2FE]/50 transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.role === "user"
                      ? "ml-10 bg-[#0F172A] text-white"
                      : "mr-4 border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]"
                  }`}
                >
                  <div className="whitespace-pre-wrap">{m.content}</div>
                  {m.route && (
                    <div className="mt-2 rounded-xl border border-[#BAE6FD] bg-white p-2.5 text-[11px] text-[#334155]">
                      <p className="font-semibold text-[#0F172A]">{m.routeLabel || "Selected journey"}</p>
                      {m.route.safer_alternative && m.route.status === "ok" ? (
                        <>
                          <p className="mt-1 font-bold text-[#0284C7]">Blue line · recommended lower-exposure route · {m.route.safer_alternative.eta_min} min · {m.route.safer_alternative.distance_km} km</p>
                          {m.route.safer_alternative.road_names && m.route.safer_alternative.road_names.length > 0 && (
                            <p className="mt-0.5 text-[#0F172A]">
                              <span className="font-semibold">Via:</span> {m.route.safer_alternative.road_names.slice(0, 6).join(" → ")}
                            </p>
                          )}
                          <p className="text-[#64748B]">Light dashed line · fastest route · {m.route.fastest_route?.eta_min} min · {m.route.fastest_route?.distance_km} km</p>
                          {m.route.reasons?.map((reason, i) => <p key={i} className="mt-1">• {reason}</p>)}
                          <p className="mt-1 text-[#64748B]">Source: mapped major roads, current risk layers, and nearby community reports. This is relative exposure, not a safety guarantee.</p>
                        </>
                      ) : <p className="mt-1">A mapped route comparison is unavailable for these points. Select nearby areas on the route panel.</p>}
                    </div>
                  )}
                  {m.role === "assistant" && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {m.provider && (
                        <span className="rounded-full bg-white px-2 py-0.5 font-mono-num text-[10px] text-[#64748B] border border-[#E2E8F0]">
                          {m.provider}
                        </span>
                      )}
                      {m.actions?.map((act, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (act.type === "fly_to" && act.lat && act.lng) {
                              onFlyTo(act.lat, act.lng, act.zoom);
                            } else if (act.type === "toggle_view" && act.view) {
                              onChangeBasemap(act.view);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#0284C7] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#0369A1]"
                        >
                          <MapPin className="h-3 w-3" />
                          {act.label}
                        </button>
                      ))}
                      {user &&
                        m.suggestedFacts?.map((fact) => {
                          const keyId = `${fact.key}:${fact.value}`;
                          const alreadySaved = savedFactKeys[keyId];
                          return (
                            <button
                              key={keyId}
                              type="button"
                              disabled={alreadySaved}
                              onClick={async () => {
                                await saveMemoryFact(fact.key, fact.value, "inferred");
                                setSavedFactKeys((prev) => ({ ...prev, [keyId]: true }));
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#0284C7]/40 bg-[#E0F2FE]/60 px-2.5 py-0.5 text-[10px] font-semibold text-[#0284C7] disabled:opacity-60"
                            >
                              <Brain className="h-3 w-3" />
                              {alreadySaved ? `Remembered: ${fact.key}` : `Remember ${fact.key}`}
                            </button>
                          );
                        })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
