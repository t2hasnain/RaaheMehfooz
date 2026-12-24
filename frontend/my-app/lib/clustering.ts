import type { CitizenReport, HazardCategory, ReportCluster } from "./types";

function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Groups nearby active reports (~180m) and promotes the Top Contributor
 * (highest helpful_count * 2 + feedback_count) to lead the map pill:
 * - Solo report: [Avatar] +1
 * - Multiple reports: [Top-Liked Avatar] +N
 */
export function buildReportClusters(
  reports: CitizenReport[],
  radiusMeters = 180,
  includeResolved = false
): ReportCluster[] {
  const active = includeResolved
    ? reports
    : reports.filter((r) => r.status !== "resolved");

  const groups: CitizenReport[][] = [];
  for (const r of active) {
    let placed = false;
    for (const g of groups) {
      if (haversineMeters(g[0].lat, g[0].lng, r.lat, r.lng) <= radiusMeters) {
        g.push(r);
        placed = true;
        break;
      }
    }
    if (!placed) groups.push([r]);
  }

  return groups.map((group, idx) => {
    const ranked = [...group].sort((a, b) => {
      const scoreA = (a.helpful_count || 0) * 2 + (a.feedback_count || 0);
      const scoreB = (b.helpful_count || 0) * 2 + (b.feedback_count || 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return (b.created_at || "").localeCompare(a.created_at || "");
    });
    const top = ranked[0];
    const cats = Array.from(
      new Set<HazardCategory>(
        ranked.flatMap((x) =>
          x.categories?.length ? x.categories : [x.primary_category]
        )
      )
    );
    const count = ranked.length;
    return {
      cluster_id: `clu-${idx + 1}-${top.id.slice(0, 8)}`,
      lat: ranked.reduce((s, x) => s + x.lat, 0) / count,
      lng: ranked.reduce((s, x) => s + x.lng, 0) / count,
      area: top.area || "Karachi",
      report_count: count,
      badge_label: `+${count}`,
      primary_category: top.primary_category || "standing_water",
      categories: cats,
      top_contributor: {
        name: top.reporter_name || "Karachi Contributor",
        avatar_url: top.reporter_avatar_url || null,
        helpful_count: top.helpful_count || 0,
        feedback_count: top.feedback_count || 0,
      },
      total_helpful: ranked.reduce((s, x) => s + (x.helpful_count || 0), 0),
      total_feedback: ranked.reduce((s, x) => s + (x.feedback_count || 0), 0),
      top_report: top,
      reports: ranked,
    };
  });
}
