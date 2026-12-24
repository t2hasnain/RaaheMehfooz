export type HazardCategory =
  | "standing_water"
  | "pothole_khadda"
  | "road_construction"
  | "blocked_drain"
  | "street_safety"
  | "water_point_fault";

export type VehicleType = "motorbike" | "car" | "walk";

export interface UserProfile {
  uid: string;
  full_name: string;
  avatar_url: string | null;
  primary_area: string;
  vehicle_type: VehicleType;
  preferred_language: "en" | "ur";
  role: "citizen" | "responder" | "manager";
  reports_count: number;
  helpful_votes_received: number;
  resolved_count: number;
  onboarding_complete?: boolean;
}

export interface AiMemoryFact {
  id: string;
  key: string;
  value: string;
  source: "explicit" | "inferred";
  updated_at?: string;
}

export interface ReportFeedbackItem {
  id: string;
  author_uid: string;
  author_name: string;
  author_avatar_url?: string | null;
  comment: string;
  status_hint: "still_here" | "worse" | "clearing";
  created_at: string;
}

export interface CitizenReport {
  id: string;
  reporter_uid: string;
  reporter_name: string;
  reporter_avatar_url?: string | null;
  primary_category: HazardCategory;
  categories: HazardCategory[];
  title: string;
  description: string;
  area: string;
  lat: number;
  lng: number;
  photo_url?: string | null;
  photo_urls?: string[];
  storage_paths?: string[];
  report_method?: "gps_photo" | "map_pin";
  severity: "low" | "medium" | "high" | "critical";
  passability?: "all_vehicles" | "cars_only_bikes_risk" | "slow_single_lane" | "impassable_estimate";
  helpful_count: number;
  feedback_count: number;
  voted_uids?: string[];
  feedback?: ReportFeedbackItem[];
  verification_status: "unverified" | "verified" | "dismissed";
  status: "open" | "in_progress" | "resolved";
  assigned_to?: string | null;
  created_at: string;
  resolved_at?: string | null;
  source_origin?: "firestore" | "backend_seed";
}

export interface ReportCluster {
  cluster_id: string;
  lat: number;
  lng: number;
  area: string;
  report_count: number;
  badge_label: string; // "+1", "+2", "+5"
  primary_category: HazardCategory;
  categories: HazardCategory[];
  top_contributor: {
    name: string;
    avatar_url?: string | null;
    helpful_count: number;
    feedback_count: number;
  };
  total_helpful: number;
  total_feedback: number;
  top_report: CitizenReport;
  reports: CitizenReport[];
}

export interface RouteHazardIcon {
  cluster_id: string;
  lat: number;
  lng: number;
  category: HazardCategory;
  categories: HazardCategory[];
  icon: "water" | "khadda" | "construction" | "drain" | "safety" | "water_point";
  title: string;
  badge_label: string;
}

export interface RouteSummary {
  geometry: {
    type: "LineString";
    coordinates: [number, number][];
  };
  distance_km: number;
  eta_min: number;
  road_names?: string[];
  hazard_icons: RouteHazardIcon[];
  exposure: {
    peak_flood_factor: number;
    peak_safety_factor: number;
    peak_road_hazard_factor: number;
    flags: string[];
  };
}

export interface RouteCompareResponse {
  status: string;
  message?: string;
  vehicle_type?: VehicleType;
  disclaimer?: string;
  fastest_route: RouteSummary | null;
  safer_alternative: RouteSummary | null;
  reasons: string[];
}

export interface RiskZone {
  id: string;
  name: string;
  lat: number;
  lng: number;
  already_water_reported: boolean;
  active_water_reports: number;
  post_rain_susceptibility: number;
  susceptibility_label: "low" | "moderate" | "high";
  street_safety_risk: number;
  street_safety_label: "low" | "moderate" | "high";
  rain_next_24h_mm: number;
  reasons: string[];
}

export interface VisionAutofillResponse {
  is_road_scene: boolean;
  primary_category: HazardCategory;
  categories: HazardCategory[];
  suggested_title: string;
  suggested_description: string;
  severity: "low" | "medium" | "high" | "critical";
  passability: "all_vehicles" | "cars_only_bikes_risk" | "slow_single_lane" | "impassable_estimate";
  visual_water_level: string;
  likely_cause: string;
  suggested_action: string;
  confidence: number;
  source: string;
}

export const HAZARD_META: Record<
  HazardCategory,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  standing_water: {
    label: "Standing Water / Flood",
    shortLabel: "Water",
    color: "#0284C7",
    bg: "#E0F2FE",
    border: "#7DD3FC",
  },
  pothole_khadda: {
    label: "Pothole (Khadda)",
    shortLabel: "Khadda",
    color: "#D97706",
    bg: "#FEF3C7",
    border: "#FCD34D",
  },
  road_construction: {
    label: "Road Construction",
    shortLabel: "Construction",
    color: "#EA580C",
    bg: "#FFEDD5",
    border: "#FDBA74",
  },
  blocked_drain: {
    label: "Blocked Drain",
    shortLabel: "Drain",
    color: "#0369A1",
    bg: "#E0F2FE",
    border: "#38BDF8",
  },
  street_safety: {
    label: "Street Safety / Chori Risk",
    shortLabel: "Safety",
    color: "#DC2626",
    bg: "#FEE2E2",
    border: "#FCA5A5",
  },
  water_point_fault: {
    label: "Water Point Fault",
    shortLabel: "Water Point",
    color: "#0F766E",
    bg: "#CCFBF1",
    border: "#5EEAD4",
  },
};

export const KARACHI_AREAS: { name: string; lat: number; lng: number }[] = [
  { name: "North Karachi / Surjani", lat: 24.9800, lng: 67.0600 },
  { name: "North Nazimabad", lat: 24.9380, lng: 67.0390 },
  { name: "Azizabad / Federal B Area", lat: 24.9301, lng: 67.0588 },
  { name: "Gulshan-e-Iqbal", lat: 24.9182, lng: 67.0971 },
  { name: "Gulistan-e-Johar", lat: 24.9200, lng: 67.1340 },
  { name: "Nursery / Shahrah-e-Faisal", lat: 24.8615, lng: 67.0731 },
  { name: "PECHS / Tariq Road", lat: 24.8715, lng: 67.0595 },
  { name: "Saddar / I.I. Chundrigar", lat: 24.8535, lng: 67.0151 },
  { name: "Clifton / Boat Basin", lat: 24.8195, lng: 67.0285 },
  { name: "DHA Karachi", lat: 24.8050, lng: 67.0550 },
  { name: "Korangi / Landhi", lat: 24.8350, lng: 67.1180 },
  { name: "Malir / Model Colony", lat: 24.8890, lng: 67.1850 },
  { name: "Nazimabad / Liaquatabad", lat: 24.9080, lng: 67.0330 },
  { name: "SITE / Orangi Town", lat: 24.9250, lng: 66.9950 },
  { name: "Lyari / Agra Taj / Bihar Colony", lat: 24.8675, lng: 66.9935 },
  { name: "Naya Nazimabad", lat: 24.9595, lng: 67.0165 },
];
