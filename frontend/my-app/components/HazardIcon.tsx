"use client";

import {
  CircleAlert,
  Construction,
  Droplets,
  ShieldAlert,
  Waves,
  Wrench,
} from "lucide-react";
import type { HazardCategory } from "@/lib/types";

export function HazardIcon({
  category,
  className = "h-4 w-4",
}: {
  category: HazardCategory | string;
  className?: string;
}) {
  switch (category) {
    case "standing_water":
    case "water":
      return <Droplets className={className} strokeWidth={1.8} />;
    case "pothole_khadda":
    case "khadda":
      return <CircleAlert className={className} strokeWidth={1.8} />;
    case "road_construction":
    case "construction":
      return <Construction className={className} strokeWidth={1.8} />;
    case "blocked_drain":
    case "drain":
      return <Waves className={className} strokeWidth={1.8} />;
    case "street_safety":
    case "safety":
      return <ShieldAlert className={className} strokeWidth={1.8} />;
    case "water_point_fault":
    case "water_point":
      return <Wrench className={className} strokeWidth={1.8} />;
    default:
      return <Droplets className={className} strokeWidth={1.8} />;
  }
}
