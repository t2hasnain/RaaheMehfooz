"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  ShieldCheck,
  ThumbsUp,
  AlertTriangle,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { HazardIcon } from "@/components/HazardIcon";
import { useAuth } from "@/context/AuthContext";
import { HAZARD_META, type CitizenReport } from "@/lib/types";

interface AnalyticsData {
  total_reports: number;
  open_count: number;
  resolved_count: number;
  verified_count: number;
  total_helpful_votes: number;
  avg_resolution_hours: number | null;
  top_categories: { category: string; count: number }[];
}

export default function DashboardPage() {
  const router = useRouter();
  const { user, profile, loading } = useAuth();

  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [filterCat, setFilterCat] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/dashboard");
    }
  }, [loading, user, router]);

  const loadData = async () => {
    try {
      const [rRes, aRes] = await Promise.all([
        fetch("/api/reports"),
        fetch("/api/analytics"),
      ]);
      if (rRes.ok) {
        const d = await rRes.json();
        setReports(d.reports || []);
      }
      if (aRes.ok) {
        setAnalytics(await aRes.json());
      }
    } catch {
      // Backend offline
    }
  };

  useEffect(() => {
    if (user && (profile?.role === "responder" || profile?.role === "manager")) {
      void Promise.resolve().then(loadData);
    }
  }, [user, profile?.role]);

  const updateStatus = async (
    id: string,
    patch: { verification_status?: string; status?: string }
  ) => {
    if (!user || (profile?.role !== "responder" && profile?.role !== "manager")) return;
    setBusyId(id);
    try {
      await fetch(`/api/reports/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...patch,
          actor_uid: user.uid,
          actor_role: profile?.role || "responder",
        }),
      });
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[#F8FAFC]">
        <Navbar />
        <div className="flex flex-1 items-center justify-center text-sm text-[#64748B]">
          Loading operations dashboard...
        </div>
      </div>
    );
  }

  if (profile?.role !== "responder" && profile?.role !== "manager") {
    return (
      <div className="content-page min-h-[100dvh] bg-[#F8FAFC]">
        <Navbar />
        <main className="mx-auto max-w-2xl px-4 py-14">
          <div className="rounded-3xl border border-[#E2E8F0] bg-white p-7 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0284C7]">RaaheMehfooz community</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-[#0F172A]">Your community is in the feed</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#475569]">See reports from across Karachi, browse latest or popular, follow status updates, add feedback and helpful votes, and manage your own reports there. The operations dashboard is for responders and managers.</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/feed" className="rounded-xl bg-[#0284C7] px-4 py-2.5 text-sm font-semibold text-white">Open community feed</Link>
              <Link href="/report" className="rounded-xl border border-[#CBD5E1] px-4 py-2.5 text-sm font-semibold text-[#0F172A]">Report a hazard</Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const filtered =
    filterCat === "all"
      ? reports
      : reports.filter(
          (r) => r.primary_category === filterCat || r.categories?.includes(filterCat as never)
        );

  return (
    <div className="content-page flex min-h-[100dvh] flex-col pb-20 lg:pb-8">
      <Navbar />
      <div className="mx-auto w-full max-w-6xl px-4 py-8 md:py-12 space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">
            Karachi operations
          </h1>
          <p className="mt-2 text-sm text-[#64748B]">
            Staff queue for verifying reports, tracking resolution times, and monitoring active flood and safety hotspots. Community discussion lives in the feed.
          </p>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#DC2626]" />
              Open Hazards
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#0F172A]">
              {analytics?.open_count ?? "--"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#0284C7]" />
              Verified Reports
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#0284C7]">
              {analytics?.verified_count ?? "--"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
              <ThumbsUp className="h-3.5 w-3.5 text-[#059669]" />
              Community Helpful Votes
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#059669]">
              {analytics?.total_helpful_votes ?? "--"}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
              <Clock className="h-3.5 w-3.5 text-[#D97706]" />
              Avg Resolution
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#0F172A]">
              {analytics?.avg_resolution_hours != null
                ? `${analytics.avg_resolution_hours}h`
                : "N/A"}
            </div>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {["all", ...Object.keys(HAZARD_META)].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterCat(k)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                filterCat === k
                  ? "border-[#0F172A] bg-[#0F172A] text-white"
                  : "border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]"
              }`}
            >
              {k === "all" ? "All Hazards" : HAZARD_META[k as keyof typeof HAZARD_META].shortLabel}
            </button>
          ))}
        </div>

        {/* Triage Queue Table */}
        <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Hazard & Area</th>
                <th className="px-4 py-3 font-semibold">Types</th>
                <th className="px-4 py-3 font-semibold">Helpful</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-[#F8FAFC]/60">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0F172A]">{r.title}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {r.area} • by {r.reporter_name}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(r.categories?.length ? r.categories : [r.primary_category]).map((c) => {
                        const meta = HAZARD_META[c] || HAZARD_META.standing_water;
                        return (
                          <span
                            key={c}
                            style={{ color: meta.color, backgroundColor: meta.bg }}
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          >
                            <HazardIcon category={c} className="h-3 w-3" />
                            {meta.shortLabel}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono-num font-semibold text-[#0F172A]">
                    {r.helpful_count}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        r.status === "resolved"
                          ? "bg-[#ECFDF5] text-[#059669]"
                          : r.verification_status === "verified"
                          ? "bg-[#E0F2FE] text-[#0284C7]"
                          : "bg-[#FEF3C7] text-[#D97706]"
                      }`}
                    >
                      {r.status} • {r.verification_status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {r.verification_status !== "verified" && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => updateStatus(r.id, { verification_status: "verified" })}
                        className="rounded-lg border border-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] hover:bg-[#E0F2FE]"
                      >
                        Verify
                      </button>
                    )}
                    {r.status !== "resolved" && (
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => updateStatus(r.id, { status: "resolved" })}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#047857]"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Resolve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="text-[11px] text-[#64748B]">
          Data provenance: Open-Meteo • OpenStreetMap • Copernicus GLO-30 • ESA WorldCover 2021 • Demo seed records labeled clearly.
        </div>
      </div>
    </div>
  );
}
