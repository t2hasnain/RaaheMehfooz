"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  MessageSquare,
  Share2,
  ShieldCheck,
  ThumbsUp,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { HAZARD_META, type CitizenReport, type ReportCluster } from "@/lib/types";
import { ReportPhotos } from "@/components/ReportPhotos";
import { HazardIcon } from "./HazardIcon";

interface ClusterDrawerProps {
  cluster: ReportCluster | null;
  onClose: () => void;
  onVoteHelpful: (report: CitizenReport) => Promise<void>;
  onAddFeedback: (
    report: CitizenReport,
    comment: string,
    statusHint: "still_here" | "worse" | "clearing"
  ) => Promise<void>;
  onMarkFixed: (report: CitizenReport) => Promise<void>;
  onViewContributor?: (uid: string, name: string, avatarUrl?: string | null) => void;
}

export function ClusterDrawer({
  cluster,
  onClose,
  onVoteHelpful,
  onAddFeedback,
  onMarkFixed,
  onViewContributor,
}: ClusterDrawerProps) {
  const { user, profile } = useAuth();
  const [comment, setComment] = useState("");
  const [statusHint, setStatusHint] = useState<"still_here" | "worse" | "clearing">("still_here");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  if (!cluster) return null;

  const top = cluster.top_report;
  const canMarkFixed = (rpt: CitizenReport) =>
    Boolean(
      user &&
        (rpt.reporter_uid === user.uid ||
          profile?.role === "responder" ||
          profile?.role === "manager")
    );

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;
    if (!user) {
      setActionMsg("Please sign in to post community feedback.");
      return;
    }
    setBusyId(top.id);
    setActionMsg(null);
    try {
      await onAddFeedback(top, comment.trim(), statusHint);
      setComment("");
      setActionMsg("Feedback added.");
    } catch {
      setActionMsg("Could not submit feedback.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {/* Subtle tap-to-close backdrop so drawer works cleanly on both /feed and mobile */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-40 bg-slate-900/30 backdrop-blur-[1px] lg:hidden"
        aria-hidden="true"
      />
      <aside className="pointer-events-auto fixed inset-x-0 bottom-0 z-50 flex max-h-[84dvh] flex-col overflow-hidden rounded-t-3xl bg-white/98 pb-[env(safe-area-inset-bottom)] shadow-2xl shadow-slate-900/25 ring-1 ring-slate-900/10 backdrop-blur-xl lg:inset-x-auto lg:bottom-4 lg:right-4 lg:top-16 lg:max-h-[calc(100dvh-5rem)] lg:w-[390px] lg:rounded-2xl">
      {/* Drag handle on mobile */}
      <div className="flex justify-center pt-2 lg:hidden">
        <div className="h-1 w-10 rounded-full bg-slate-300" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between border-b border-[#E2E8F0] px-4 py-3">
        <div className="pr-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#0F172A] px-2 py-0.5 font-mono-num text-[10px] font-bold text-white">
              {cluster.badge_label} {cluster.report_count === 1 ? "Report" : "Reports"}
            </span>
            <span className="text-[11px] font-medium text-[#64748B]">{cluster.area}</span>
          </div>
          <h3 className="mt-1 font-display text-sm font-bold text-[#0F172A] leading-snug">
            {top.title}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-[#F1F5F9] p-1.5 text-[#475569] hover:bg-[#E2E8F0] hover:text-[#0F172A]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
        {/* Clickable Top Contributor Card */}
        <button
          type="button"
          onClick={() =>
            onViewContributor?.(
              top.reporter_uid,
              cluster.top_contributor.name,
              cluster.top_contributor.avatar_url
            )
          }
          className="flex w-full items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-left hover:border-[#0284C7] hover:bg-[#E0F2FE]/30 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            {cluster.top_contributor.avatar_url ? (
              <img
                src={cluster.top_contributor.avatar_url}
                alt={cluster.top_contributor.name}
                className="h-9 w-9 rounded-full object-cover ring-1 ring-slate-900/10"
              />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#0284C7] text-sm font-bold text-white">
                {(cluster.top_contributor.name || "C")[0].toUpperCase()}
              </div>
            )}
            <div>
              <div className="text-xs font-bold text-[#0F172A] underline-offset-2 hover:underline">
                {cluster.top_contributor.name}
              </div>
              <div className="text-[11px] text-[#0284C7] font-medium">
                {cluster.report_count > 1 ? "Top contributor • View profile" : "View contributor profile"}
              </div>
            </div>
          </div>
          <div className="text-right font-mono-num text-[11px] font-semibold text-[#475569]">
            <div>{top.helpful_count} helpful</div>
            <div className="text-[#64748B] font-normal">{top.feedback_count} notes</div>
          </div>
        </button>

        {/* Multi-hazard badges */}
        <div className="flex flex-wrap gap-1.5">
          {(top.categories?.length ? top.categories : [top.primary_category]).map((cat) => {
            const meta = HAZARD_META[cat] || HAZARD_META.standing_water;
            return (
              <span
                key={cat}
                style={{ color: meta.color, backgroundColor: meta.bg, borderColor: meta.border }}
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
              >
                <HazardIcon category={cat} className="h-3 w-3" />
                {meta.shortLabel}
              </span>
            );
          })}
          <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#475569]">
            {top.severity}
          </span>
          {top.verification_status === "verified" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
              <ShieldCheck className="h-3 w-3" />
              Verified
            </span>
          )}
        </div>

        <ReportPhotos key={top.id} urls={top.photo_urls?.length ? top.photo_urls : top.photo_url ? [top.photo_url] : []} title={top.title} compact />

        {top.description && (
          <p className="text-xs leading-relaxed text-[#475569]">{top.description}</p>
        )}

        {/* Action Row: Helpful + Owner-Only Mark Fixed */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={async () => { const url = `${window.location.origin}/feed?report=${encodeURIComponent(top.id)}`; try { if (navigator.share) await navigator.share({ title: top.title, url }); else { await navigator.clipboard.writeText(url); setActionMsg("Report link copied."); } } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setActionMsg("Could not share report."); } }} className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#334155]"><Share2 className="h-3.5 w-3.5" />Share</button>
          {user?.uid === top.reporter_uid && top.source_origin === "firestore" && <Link href={`/feed?report=${encodeURIComponent(top.id)}`} className="rounded-full border border-[#E2E8F0] px-3 py-1.5 text-xs font-semibold text-[#0369A1]">Edit or delete in feed</Link>}
          <button
            type="button"
            disabled={busyId === top.id}
            onClick={async () => {
              if (!user) {
                setActionMsg("Sign in to mark this report as helpful.");
                return;
              }
              setBusyId(top.id);
              setActionMsg(null);
              try {
                await onVoteHelpful(top);
              } finally {
                setBusyId(null);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F172A] hover:border-[#0284C7] hover:text-[#0284C7] transition-colors"
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            Helpful ({top.helpful_count})
          </button>

          {top.status === "resolved" ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857]"><CheckCircle2 className="h-3.5 w-3.5" />Fixed</span>
          ) : canMarkFixed(top) ? (
            <button
              type="button"
              disabled={busyId === top.id}
              onClick={async () => {
                setBusyId(top.id);
                try {
                  await onMarkFixed(top);
                  setActionMsg("Marked as fixed.");
                } finally {
                  setBusyId(null);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Fixed
            </button>
          ) : (
            <span className="text-[11px] text-[#64748B]">
              Reporter or authorized responder can mark fixed
            </span>
          )}
        </div>

        {actionMsg && (
          <div className="rounded-xl bg-[#F1F5F9] px-3 py-1.5 text-[11px] font-medium text-[#0F172A]">
            {actionMsg}
          </div>
        )}

        {/* Community Feedback Form */}
        <form onSubmit={handleFeedbackSubmit} className="space-y-2 border-t border-[#E2E8F0] pt-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
              <MessageSquare className="h-3.5 w-3.5 text-[#0284C7]" />
              Community Updates ({top.feedback?.length || 0})
            </span>
            <select
              value={statusHint}
              onChange={(e) => setStatusHint(e.target.value as "still_here" | "worse" | "clearing")}
              className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#475569]"
            >
              <option value="still_here">Still here</option>
              <option value="worse">Getting worse</option>
              <option value="clearing">Clearing up</option>
            </select>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={280}
              placeholder="Add ground update..."
              className="flex-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!comment.trim() || busyId === top.id}
              className="rounded-xl bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-40"
            >
              Post
            </button>
          </div>
        </form>

        {(top.feedback?.length || 0) > 0 && (
          <div className="space-y-2">
            {top.feedback?.map((fb) => (
              <div key={fb.id} className="rounded-xl border border-[#E2E8F0] bg-white p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">{fb.author_name}</span>
                  <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-medium text-[#475569]">
                    {fb.status_hint.replace("_", " ")}
                  </span>
                </div>
                <p className="mt-1 text-[#475569]">{fb.comment}</p>
              </div>
            ))}
          </div>
        )}

        {cluster.reports.length > 1 && (
          <div className="border-t border-[#E2E8F0] pt-3 space-y-2">
            <div className="text-xs font-bold text-[#0F172A]">
              Corroborating Reports ({cluster.reports.length - 1})
            </div>
            {cluster.reports.slice(1).map((r) => (
              <div key={r.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#0F172A]">{r.reporter_name}</span>
                  <span className="font-mono-num text-[10px] text-[#64748B]">
                    {r.helpful_count} helpful
                  </span>
                </div>
                <div className="mt-0.5 text-[#475569]">{r.title}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
    </>
  );
}
