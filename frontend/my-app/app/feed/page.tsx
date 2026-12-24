"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Clock3, MapPin, MessageCircle, Pencil, Share2, ThumbsUp, Trash2 } from "lucide-react";
import {
  addDoc, collection, doc, getDocs, increment, onSnapshot, orderBy, query,
  runTransaction, serverTimestamp, updateDoc, writeBatch,
} from "firebase/firestore";
import { Navbar } from "@/components/Navbar";
import { ClusterDrawer } from "@/components/ClusterDrawer";
import { HazardIcon } from "@/components/HazardIcon";
import { useAuth } from "@/context/AuthContext";
import { db } from "@/lib/firebase";
import { storage } from "@/lib/firebase";
import { deleteObject, ref } from "firebase/storage";
import { buildReportClusters } from "@/lib/clustering";
import { HAZARD_META, type CitizenReport, type ReportFeedbackItem } from "@/lib/types";
import { ReportPhotos } from "@/components/ReportPhotos";
import { ReportEditor } from "@/components/ReportEditor";

type SortMode = "latest" | "popular";
type StatusFilter = "all" | "open" | "in_progress" | "resolved" | "mine";

function priority(report: CitizenReport) {
  return report.report_method === "gps_photo" ? 1 : report.report_method === "map_pin" ? 2 : 3;
}

function readableDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function FeedPage() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const [backendReports, setBackendReports] = useState<CitizenReport[]>([]);
  const [liveReports, setLiveReports] = useState<CitizenReport[]>([]);
  const [sort, setSort] = useState<SortMode>("latest");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedFeedback, setSelectedFeedback] = useState<ReportFeedbackItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingReport, setEditingReport] = useState<CitizenReport | null>(null);
  const [feedMessage, setFeedMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/reports")
      .then((res) => res.ok ? res.json() : { reports: [] })
      .then((data) => setBackendReports((data.reports || []).map((report: CitizenReport) => ({ ...report, source_origin: "backend_seed" }))))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!db) return;
    const reportsQuery = query(collection(db, "citizen_reports"), orderBy("created_at", "desc"));
    return onSnapshot(reportsQuery, (snapshot) => {
      setLiveReports(snapshot.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          reporter_uid: data.reporter_uid || "anonymous",
          reporter_name: data.reporter_name || "Karachi Contributor",
          reporter_avatar_url: data.reporter_avatar_url || null,
          primary_category: data.primary_category || "standing_water",
          categories: data.categories || [data.primary_category || "standing_water"],
          title: data.title || "Road hazard reported",
          description: data.description || "",
          area: data.area || "Karachi",
          lat: Number(data.lat), lng: Number(data.lng),
          photo_url: data.photo_url || null,
          photo_urls: Array.isArray(data.photo_urls) ? data.photo_urls : [],
          storage_paths: Array.isArray(data.storage_paths) ? data.storage_paths : data.storage_path ? [data.storage_path] : [],
          report_method: data.report_method || undefined,
          severity: data.severity || "medium",
          passability: data.passability || "slow_single_lane",
          helpful_count: Number(data.helpful_count || 0),
          feedback_count: Number(data.feedback_count || 0),
          verification_status: data.verification_status || "unverified",
          status: data.status || "open",
          created_at: data.created_at?.toDate?.()?.toISOString?.() || new Date().toISOString(),
          source_origin: "firestore" as const,
        } as CitizenReport;
      }));
    }, () => {});
  }, []);

  useEffect(() => {
    const reportId = new URLSearchParams(window.location.search).get("report");
    if (reportId) queueMicrotask(() => setSelectedId(reportId));
  }, []);

  const reports = useMemo(() => {
    const byId = new Map<string, CitizenReport>();
    for (const report of backendReports) byId.set(report.id, report);
    for (const report of liveReports) byId.set(report.id, report);
    return [...byId.values()];
  }, [backendReports, liveReports]);

  const areaCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const report of reports) counts.set(report.area, (counts.get(report.area) || 0) + 1);
    return counts;
  }, [reports]);

  const visibleReports = useMemo(() => {
    return reports.filter((report) => status === "all" || (status === "mine" ? report.reporter_uid === user?.uid : report.status === status))
      .sort((a, b) => {
        const rank = priority(a) - priority(b);
        if (rank) return rank;
        if (sort === "popular") {
          const scoreA = (a.helpful_count || 0) * 2 + (a.feedback_count || 0);
          const scoreB = (b.helpful_count || 0) * 2 + (b.feedback_count || 0);
          if (scoreA !== scoreB) return scoreB - scoreA;
        }
        return (b.created_at || "").localeCompare(a.created_at || "");
      });
  }, [reports, sort, status, user?.uid]);

  const selected = reports.find((report) => report.id === selectedId) || null;
  const selectedSource = selected?.source_origin;
  const detailReport = selected ? { ...selected, feedback: selected.source_origin === "firestore" ? selectedFeedback : selected.feedback } : null;
  const detailCluster = detailReport ? buildReportClusters([detailReport], 180, true)[0] : null;

  useEffect(() => {
    if (!db || !selectedId || selectedSource !== "firestore") return;
    const feedbackQuery = query(collection(db, "citizen_reports", selectedId, "feedback"), orderBy("created_at", "desc"));
    return onSnapshot(feedbackQuery, (snapshot) => {
      setSelectedFeedback(snapshot.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          author_uid: data.author_uid || "",
          author_name: data.author_name || "Community member",
          author_avatar_url: data.author_avatar_url || null,
          comment: data.comment || "",
          status_hint: data.status_hint || "still_here",
          created_at: data.created_at?.toDate?.()?.toISOString?.() || "",
        } as ReportFeedbackItem;
      }));
    }, () => {});
  }, [selectedId, selectedSource]);

  const voteHelpful = async (report: CitizenReport) => {
    if (!user) { router.push("/login?next=/feed"); return; }
    if (report.source_origin === "firestore" && db) {
      const reportRef = doc(db, "citizen_reports", report.id);
      const voteRef = doc(db, "citizen_reports", report.id, "votes", user.uid);
      await runTransaction(db, async (transaction) => {
        const vote = await transaction.get(voteRef);
        const current = await transaction.get(reportRef);
        if (vote.exists() || !current.exists()) return;
        transaction.set(voteRef, { uid: user.uid, helpful: true, created_at: serverTimestamp() });
        transaction.update(reportRef, { helpful_count: Number(current.data().helpful_count || 0) + 1, updated_at: serverTimestamp() });
      });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/vote`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voter_uid: user.uid }),
      });
      if (res.ok) {
        const next = await res.json();
        setBackendReports((prev) => prev.map((item) => item.id === report.id ? { ...next, source_origin: "backend_seed" } : item));
      }
    }
  };

  const addFeedback = async (report: CitizenReport, comment: string, statusHint: "still_here" | "worse" | "clearing") => {
    if (!user) { router.push("/login?next=/feed"); return; }
    if (report.source_origin === "firestore" && db) {
      await addDoc(collection(db, "citizen_reports", report.id, "feedback"), {
        author_uid: user.uid,
        author_name: profile?.full_name || user.displayName || "Karachi Citizen",
        author_avatar_url: profile?.avatar_url || user.photoURL || null,
        comment, status_hint: statusHint, created_at: serverTimestamp(),
      });
      await updateDoc(doc(db, "citizen_reports", report.id), { feedback_count: increment(1), updated_at: serverTimestamp() });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}/feedback`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author_uid: user.uid, author_name: profile?.full_name || user.displayName || "Karachi Citizen", comment, status_hint: statusHint }),
      });
      if (res.ok) {
        const next = await res.json();
        setBackendReports((prev) => prev.map((item) => item.id === report.id ? { ...next, source_origin: "backend_seed" } : item));
      }
    }
  };

  const markFixed = async (report: CitizenReport) => {
    if (!user) return;
    if (report.source_origin === "firestore" && db) {
      await updateDoc(doc(db, "citizen_reports", report.id), {
        status: "resolved", resolved_by_uid: user.uid, resolved_at: serverTimestamp(), updated_at: serverTimestamp(),
      });
    } else {
      const res = await fetch(`/api/reports/${encodeURIComponent(report.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "resolved", actor_uid: user.uid, actor_role: profile?.role || "citizen" }),
      });
      if (res.ok) setBackendReports((prev) => prev.map((item) => item.id === report.id ? { ...item, status: "resolved" } : item));
    }
  };

  const shareReport = async (report: CitizenReport) => {
    const url = `${window.location.origin}/feed?report=${encodeURIComponent(report.id)}`;
    try {
      if (navigator.share) await navigator.share({ title: report.title, url });
      else { await navigator.clipboard.writeText(url); setFeedMessage("Report link copied."); }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setFeedMessage("Could not share this report. Please try again.");
    }
  };

  const deleteReport = async (report: CitizenReport) => {
    if (!user || report.reporter_uid !== user.uid || report.source_origin !== "firestore" || !db) return;
    if (!window.confirm("Delete your report? Its photos and feed post will be removed. This cannot be undone.")) return;
    setBusyId(report.id);
    setFeedMessage(null);
    try {
      const reportRef = doc(db, "citizen_reports", report.id);
      const [votes, feedback] = await Promise.all([
        getDocs(collection(db, "citizen_reports", report.id, "votes")),
        getDocs(collection(db, "citizen_reports", report.id, "feedback")),
      ]);
      if (votes.size + feedback.size + 1 > 500) {
        setFeedMessage("This report has too many community responses for self-service deletion. Contact a manager for cleanup.");
        return;
      }
      const batch = writeBatch(db);
      votes.docs.forEach((item) => batch.delete(item.ref));
      feedback.docs.forEach((item) => batch.delete(item.ref));
      batch.delete(reportRef);
      await batch.commit();
      const reportStorage = storage;
      if (reportStorage) await Promise.allSettled((report.storage_paths || []).map((path) => deleteObject(ref(reportStorage, path))));
      if (selectedId === report.id) setSelectedId(null);
      setFeedMessage("Report deleted.");
    } catch {
      setFeedMessage("Could not delete your report. Please try again.");
    } finally { setBusyId(null); }
  };

  return (
    <div className="content-page min-h-[100dvh] pb-24 lg:pb-10">
      <Navbar />
      <main className="relative mx-auto max-w-6xl px-4 py-8 md:py-12">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#0284C7]">From people on the road</p>
            <h1 className="mt-2 font-display text-3xl font-bold text-[#0F172A] md:text-4xl">Community feed</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#64748B]">See road reports, helpful votes, community updates, and the latest status from the person who posted.</p>
          </div>
          <Link href="/report" className="inline-flex items-center gap-2 rounded-xl bg-[#0F172A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1E293B]"><Camera className="h-4 w-4" />Add a report</Link>
        </div>
        {feedMessage && <div role="status" className="mb-4 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-4 py-2 text-xs text-[#075985]">{feedMessage}</div>}

        <div className="mb-5 rounded-2xl border border-[#DCE6EF] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2 text-xs font-medium text-[#475569]">
            <span className="rounded-full bg-[#E0F2FE] px-3 py-1.5 text-[#0369A1]"><strong>Priority 1</strong> · live GPS + uploaded photo</span>
            <span className="rounded-full bg-[#F1F5F9] px-3 py-1.5"><strong>Priority 2</strong> · manually placed map pin</span>
            <span className="px-1 py-1.5">Earlier reports follow both groups.</span>
          </div>
        </div>

        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
            {(["all", "open", "in_progress", "resolved", "mine"] as StatusFilter[]).map((value) => (
              <button key={value} type="button" onClick={() => setStatus(value)} className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${status === value ? "bg-[#0F172A] text-white" : "border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F1F5F9]"}`}>{value === "all" ? "All" : value === "in_progress" ? "In progress" : value === "resolved" ? "Fixed" : value === "mine" ? "My reports" : "Open"}</button>
            ))}
          </div>
          <select aria-label="Sort reports" value={sort} onChange={(event) => setSort(event.target.value as SortMode)} className="w-full sm:w-auto rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-semibold text-[#0F172A]">
            <option value="latest">Latest first</option><option value="popular">Most popular</option>
          </select>
        </div>

        {visibleReports.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center text-sm text-[#64748B]">No reports in this view yet.</div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleReports.map((report) => {
              const category = HAZARD_META[report.primary_category] || HAZARD_META.standing_water;
              const isOwner = user?.uid === report.reporter_uid;
              return (
                <article key={report.id} className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white shadow-[0_6px_24px_rgba(15,23,42,0.04)]">
                  <ReportPhotos key={report.id} urls={report.photo_urls?.length ? report.photo_urls : report.photo_url ? [report.photo_url] : []} title={report.title} />
                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                      <span className={`rounded-full px-2.5 py-1 ${priority(report) === 1 ? "bg-[#E0F2FE] text-[#0369A1]" : "bg-[#F1F5F9] text-[#475569]"}`}>{priority(report) === 1 ? "Priority 1 · GPS + photo" : priority(report) === 2 ? "Priority 2 · Map pin" : "Earlier report"}</span>
                      <span className={`rounded-full px-2.5 py-1 ${report.status === "resolved" ? "bg-[#ECFDF5] text-[#047857]" : report.status === "in_progress" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[#F1F5F9] text-[#475569]"}`}>{report.status === "resolved" ? "Fixed" : report.status === "in_progress" ? "In progress" : "Open"}</span>
                      {report.verification_status === "verified" && <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[#047857]">Verified</span>}
                    </div>
                    <div className="mt-4 flex items-start gap-3">
                      <span style={{ backgroundColor: category.bg, color: category.color }} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl"><HazardIcon category={report.primary_category} className="h-5 w-5" /></span>
                      <div className="min-w-0 flex-1"><h2 className="font-display text-base sm:text-lg font-bold leading-snug text-[#0F172A] break-words">{report.title}</h2><p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-[#64748B]"><MapPin className="h-3.5 w-3.5 shrink-0" /><span className="truncate max-w-[180px] sm:max-w-none">{report.area}</span><span className="rounded-full bg-[#F1F5F9] px-1.5 py-0.5 font-semibold text-[#334155]">{areaCounts.get(report.area) || 1} in area</span></p></div>
                    </div>
                    {report.description && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-[#475569]">{report.description}</p>}
                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#F1F5F9] pt-4 text-xs text-[#64748B]">
                      <div className="flex min-w-0 items-center gap-2">
                        {report.reporter_avatar_url ? <img src={report.reporter_avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="grid h-7 w-7 place-items-center rounded-full bg-[#E0F2FE] font-bold text-[#0369A1]">{report.reporter_name[0]}</span>}
                        <span className="truncate font-semibold text-[#0F172A]">{report.reporter_name}{isOwner ? " · You" : ""}</span>
                      </div>
                      <span className="flex shrink-0 items-center gap-1"><Clock3 className="h-3.5 w-3.5" />{readableDate(report.created_at)}</span>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <button type="button" disabled={busyId === report.id} onClick={async () => { setBusyId(report.id); try { await voteHelpful(report); } finally { setBusyId(null); } }} className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0284C7]"><ThumbsUp className="h-3.5 w-3.5" />{report.helpful_count} Helpful</button>
                      <button type="button" onClick={() => { setSelectedFeedback([]); setSelectedId(report.id); }} className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0284C7]"><MessageCircle className="h-3.5 w-3.5" />{report.feedback_count} updates</button>
                      <button type="button" onClick={() => void shareReport(report)} className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0284C7]"><Share2 className="h-3.5 w-3.5" />Share</button>
                      {isOwner && report.source_origin === "firestore" && <button type="button" onClick={() => setEditingReport(report)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#0369A1]"><Pencil className="h-3.5 w-3.5" />Edit</button>}
                      {isOwner && report.source_origin === "firestore" && <button type="button" disabled={busyId === report.id} onClick={() => void deleteReport(report)} className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C]"><Trash2 className="h-3.5 w-3.5" />Delete</button>}
                      {isOwner && report.status !== "resolved" && <button type="button" onClick={() => { setSelectedFeedback([]); setSelectedId(report.id); }} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#047857]"><CheckCircle2 className="h-3.5 w-3.5" />Manage status</button>}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <ClusterDrawer cluster={detailCluster || null} onClose={() => setSelectedId(null)} onVoteHelpful={voteHelpful} onAddFeedback={addFeedback} onMarkFixed={markFixed} />
        {editingReport && <ReportEditor report={editingReport} onCancel={() => setEditingReport(null)} onSave={async (values) => { if (!db || !user || editingReport.reporter_uid !== user.uid) throw new Error("Not allowed"); await updateDoc(doc(db, "citizen_reports", editingReport.id), { ...values, updated_at: serverTimestamp() }); setEditingReport(null); setFeedMessage("Report updated."); }} />}
      </main>
    </div>
  );
}
