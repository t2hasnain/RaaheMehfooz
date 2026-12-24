"use client";

import { CheckCircle2, MapPin, MessageSquare, ThumbsUp, X } from "lucide-react";
import { HAZARD_META, type CitizenReport } from "@/lib/types";
import { HazardIcon } from "./HazardIcon";

interface ContributorProfileModalProps {
  contributor: {
    uid: string;
    name: string;
    avatar_url?: string | null;
  } | null;
  allReports: CitizenReport[];
  onClose: () => void;
  onFocusLocation?: (lat: number, lng: number) => void;
}

export function ContributorProfileModal({
  contributor,
  allReports,
  onClose,
  onFocusLocation,
}: ContributorProfileModalProps) {
  if (!contributor) return null;

  const authoredReports = allReports.filter(
    (r) => r.reporter_uid === contributor.uid || r.reporter_name === contributor.name
  );
  const totalHelpful = authoredReports.reduce((s, r) => s + Number(r.helpful_count || 0), 0);
  const totalFixed = authoredReports.filter((r) => r.status === "resolved").length;
  const feedbackGivenCount = allReports.reduce((s, r) => {
    const matches = (r.feedback || []).filter(
      (f) => f.author_uid === contributor.uid || f.author_name === contributor.name
    );
    return s + matches.length;
  }, 0);
  const feedbackReceivedCount = authoredReports.reduce(
    (s, r) => s + Number(r.feedback_count || r.feedback?.length || 0),
    0
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-900/10">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4">
          <div className="flex items-center gap-3">
            {contributor.avatar_url ? (
              <img
                src={contributor.avatar_url}
                alt={contributor.name}
                className="h-12 w-12 rounded-full object-cover ring-2 ring-[#E0F2FE]"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0284C7] text-lg font-bold text-white">
                {(contributor.name || "C")[0].toUpperCase()}
              </div>
            )}
            <div>
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                {contributor.name}
              </h3>
              <p className="text-xs text-[#64748B]">Karachi Community Contributor</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#F1F5F9] p-1.5 text-[#475569] hover:bg-[#E2E8F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Public Contribution Stats */}
        <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
            <div className="font-mono-num text-lg font-bold text-[#0F172A]">
              {authoredReports.length}
            </div>
            <div className="text-[10px] font-medium text-[#64748B]">Reports</div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-[#0284C7]">
              <ThumbsUp className="h-3.5 w-3.5" />
              {totalHelpful}
            </div>
            <div className="text-[10px] font-medium text-[#64748B]">Helpful Likes</div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-[#059669]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {totalFixed}
            </div>
            <div className="text-[10px] font-medium text-[#64748B]">Fixed</div>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-[#D97706]">
              <MessageSquare className="h-3.5 w-3.5" />
              {feedbackGivenCount + feedbackReceivedCount}
            </div>
            <div className="text-[10px] font-medium text-[#64748B]">Feedback</div>
          </div>
        </div>

        {/* Recent Public Reports */}
        <div className="max-h-64 overflow-y-auto border-t border-[#E2E8F0] p-4 space-y-2">
          <div className="text-xs font-bold text-[#0F172A]">
            Public Hazard Contributions ({authoredReports.length})
          </div>
          {authoredReports.length === 0 ? (
            <p className="text-xs text-[#64748B]">No public reports available yet.</p>
          ) : (
            authoredReports.map((r) => {
              const meta = HAZARD_META[r.primary_category] || HAZARD_META.standing_water;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onFocusLocation?.(r.lat, r.lng);
                    onClose();
                  }}
                  className="flex w-full items-start justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-3 text-left hover:border-[#0284C7] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        style={{ color: meta.color, backgroundColor: meta.bg }}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full shrink-0"
                      >
                        <HazardIcon category={r.primary_category} className="h-3 w-3" />
                      </span>
                      <span className="truncate text-xs font-semibold text-[#0F172A]">
                        {r.title}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#64748B]">
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-3 w-3" />
                        {r.area}
                      </span>
                      <span>• {r.helpful_count} helpful</span>
                      <span>• {r.feedback_count} notes</span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      r.status === "resolved"
                        ? "bg-[#ECFDF5] text-[#059669]"
                        : "bg-[#F1F5F9] text-[#475569]"
                    }`}
                  >
                    {r.status}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
