"use client";

import { useState } from "react";
import { HAZARD_META, type CitizenReport, type HazardCategory } from "@/lib/types";

type EditValues = Pick<CitizenReport, "title" | "description" | "primary_category" | "categories" | "severity" | "passability">;

export function ReportEditor({ report, onCancel, onSave }: { report: CitizenReport; onCancel: () => void; onSave: (values: EditValues) => Promise<void> }) {
  const [title, setTitle] = useState(report.title);
  const [description, setDescription] = useState(report.description);
  const [primary, setPrimary] = useState<HazardCategory>(report.primary_category);
  const [categories, setCategories] = useState<HazardCategory[]>(report.categories);
  const [severity, setSeverity] = useState(report.severity);
  const [passability, setPassability] = useState(report.passability || "slow_single_lane");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div role="dialog" aria-modal="true" aria-label="Edit your report" className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/50 p-4">
      <form onSubmit={async (event) => { event.preventDefault(); if (!title.trim()) return; setSaving(true); setError(null); try { await onSave({ title: title.trim(), description: description.trim(), primary_category: primary, categories: [...new Set([primary, ...categories])], severity, passability }); } catch { setError("Could not save this report. Please try again."); } finally { setSaving(false); } }} className="max-h-[90dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div><h2 className="font-display text-xl font-bold text-[#0F172A]">Edit your report</h2><p className="mt-1 text-xs text-[#64748B]">You can correct the details. To replace location or evidence photos, delete this report and post a new one.</p></div>
        <label className="block text-xs font-semibold text-[#334155]">Title<input value={title} maxLength={140} required onChange={(event) => setTitle(event.target.value)} className="mt-1 w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-[#334155]">Description<textarea value={description} maxLength={990} rows={3} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm" /></label>
        <label className="block text-xs font-semibold text-[#334155]">Main hazard<select value={primary} onChange={(event) => { const next = event.target.value as HazardCategory; setPrimary(next); setCategories((current) => [...new Set([next, ...current])]); }} className="mt-1 w-full rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm">{Object.entries(HAZARD_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}</select></label>
        <div><p className="text-xs font-semibold text-[#334155]">Other hazards</p><div className="mt-1 grid grid-cols-2 gap-1.5">{Object.entries(HAZARD_META).map(([key, meta]) => <label key={key} className="flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-2 py-1.5 text-xs"><input type="checkbox" checked={categories.includes(key as HazardCategory)} disabled={key === primary} onChange={(event) => setCategories((current) => event.target.checked ? [...new Set([...current, key as HazardCategory])] : current.filter((item) => item !== key))} />{meta.label}</label>)}</div></div>
        <div className="grid grid-cols-2 gap-2"><label className="text-xs font-semibold text-[#334155]">Severity<select value={severity} onChange={(event) => setSeverity(event.target.value as typeof severity)} className="mt-1 w-full rounded-xl border border-[#CBD5E1] px-2 py-2 text-sm"><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select></label><label className="text-xs font-semibold text-[#334155]">Passability<select value={passability} onChange={(event) => setPassability(event.target.value as typeof passability)} className="mt-1 w-full rounded-xl border border-[#CBD5E1] px-2 py-2 text-sm"><option value="all_vehicles">All vehicles</option><option value="slow_single_lane">Slow / single lane</option><option value="cars_only_bikes_risk">Bikes at high risk</option><option value="impassable_estimate">Impassable estimate</option></select></label></div>
        {error && <p className="text-xs text-[#B91C1C]">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={saving} className="rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button></div>
      </form>
    </div>
  );
}
