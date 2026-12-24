"use client";

import { useState } from "react";

export function ReportPhotos({ urls, title, compact = false }: { urls: string[]; title: string; compact?: boolean }) {
  const [selected, setSelected] = useState(0);
  if (!urls.length) return null;
  const index = Math.min(selected, urls.length - 1);
  return (
    <div>
      <div className="relative">
        <img src={urls[index]} alt={`${title} · photo ${index + 1}`} className={`w-full object-cover ${compact ? "h-44 rounded-xl border border-[#E2E8F0]" : "h-48"}`} />
        {urls.length > 1 && <span className="absolute bottom-2 right-2 rounded-full bg-[#0F172A]/85 px-2 py-1 text-[11px] font-semibold text-white">{index + 1}/{urls.length} photos</span>}
      </div>
      {urls.length > 1 && (
        <div className={`flex gap-1.5 overflow-x-auto ${compact ? "mt-2" : "p-2"}`}>
          {urls.map((url, i) => <button type="button" key={`${i}-${url}`} onClick={() => setSelected(i)} aria-label={`Show photo ${i + 1}`} className={`shrink-0 overflow-hidden rounded-lg border-2 ${i === index ? "border-[#0284C7]" : "border-transparent"}`}><img src={url} alt="" className="h-12 w-14 object-cover" /></button>)}
        </div>
      )}
    </div>
  );
}
