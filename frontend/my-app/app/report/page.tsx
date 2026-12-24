"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addDoc,
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { HazardIcon } from "@/components/HazardIcon";
import { useAuth } from "@/context/AuthContext";
import { db, storage } from "@/lib/firebase";
import {
  HAZARD_META,
  KARACHI_AREAS,
  type HazardCategory,
  type VisionAutofillResponse,
} from "@/lib/types";

const ALL_CATEGORIES: HazardCategory[] = [
  "standing_water",
  "pothole_khadda",
  "road_construction",
  "blocked_drain",
  "street_safety",
  "water_point_fault",
];
const MAX_PHOTOS = 4;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
type PhotoItem = { id: string; file: File; preview: string };

function nearestAreaIndex(lat: number, lng: number) {
  return KARACHI_AREAS.reduce((best, area, index) => {
    const distance = Math.hypot(area.lat - lat, area.lng - lng);
    const bestArea = KARACHI_AREAS[best];
    return distance < Math.hypot(bestArea.lat - lat, bestArea.lng - lng) ? index : best;
  }, 0);
}

async function resizedPhoto(file: File, maxDimension: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!compressed) throw new Error("Could not prepare the photo for analysis.");
    return compressed;
  } finally {
    bitmap.close();
  }
}

const ReportLocationMap = dynamic(() => import("@/components/ReportLocationMap"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-xl bg-[#E2E8F0]" />,
});

export default function ReportPage() {
  const router = useRouter();
  const { user, profile, isVerified } = useAuth();

  const [selectedCategories, setSelectedCategories] = useState<HazardCategory[]>([
    "standing_water",
  ]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [areaIdx, setAreaIdx] = useState(5);
  const [lockedGpsArea, setLockedGpsArea] = useState<string | null>(null);
  const [gpsConfirmed, setGpsConfirmed] = useState(false);
  const [mapPickedArea, setMapPickedArea] = useState<string | null>(null);
  const [gpsRoadHint, setGpsRoadHint] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [lat, setLat] = useState(KARACHI_AREAS[5].lat);
  const [lng, setLng] = useState(KARACHI_AREAS[5].lng);
  const [areaReportCount, setAreaReportCount] = useState<number | null>(null);
  const [severity, setSeverity] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [passability, setPassability] = useState<
    "all_vehicles" | "cars_only_bikes_risk" | "slow_single_lane" | "impassable_estimate"
  >("slow_single_lane");

  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const photosRef = useRef<PhotoItem[]>([]);
  const visionAbort = useRef<AbortController | null>(null);
  const visionRequest = useRef(0);
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<VisionAutofillResponse | null>(null);
  const [photoReviews, setPhotoReviews] = useState<Record<string, "checking" | "accepted" | "rejected" | "unavailable">>({});
  const reviewControllers = useRef(new Map<string, AbortController>());

  // Optional Street Safety / Robbery / Snatching FIR & Incident details
  const [incidentType, setIncidentType] = useState("Mobile / Cash Snatching");
  const [firNumber, setFirNumber] = useState("");
  const [policeStation, setPoliceStation] = useState("");
  const [incidentTime, setIncidentTime] = useState("Evening / Night");

  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const hasSafetyCategory = selectedCategories.includes("street_safety");
  const isSafetyOnly = selectedCategories.length === 1 && selectedCategories[0] === "street_safety";
  const photoRequired = !isSafetyOnly;
  const visionRejectedRoadPhoto = photoRequired && photos.some((photo) => photoReviews[photo.id] === "rejected");
  const areaName = KARACHI_AREAS[areaIdx].name;

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => () => {
    visionAbort.current?.abort();
    reviewControllers.current.forEach((controller) => controller.abort());
    photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.preview));
  }, []);

  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, "citizen_reports"), where("area", "==", areaName), orderBy("created_at", "desc"));
    return onSnapshot(q, (snapshot) => setAreaReportCount(snapshot.size), () => setAreaReportCount(null));
  }, [areaName]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("method") !== "map_pin") return;
    const nextLat = Number(params.get("lat"));
    const nextLng = Number(params.get("lng"));
    if (nextLat >= 24.55 && nextLat <= 25.35 && nextLng >= 66.55 && nextLng <= 67.6) {
      // URL pin coordinates become available after hydration in this client page.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLat(nextLat);
      setLng(nextLng);
      setAreaIdx(nearestAreaIndex(nextLat, nextLng));
      void fetch(`/api/geocode/reverse?lat=${nextLat}&lng=${nextLng}`)
        .then((res) => res.ok ? res.json() : null)
        .then((data) => { if (data?.area) setMapPickedArea(data.area); })
        .catch(() => {});
    }
  }, []);

  const handleMapPick = async (nextLat: number, nextLng: number) => {
    setLat(nextLat);
    setLng(nextLng);
    setAreaIdx(nearestAreaIndex(nextLat, nextLng));
    setGpsConfirmed(false);
    setLockedGpsArea(null);
    setGpsRoadHint(null);
    setMapPickedArea(null);
    try {
      const res = await fetch(`/api/geocode/reverse?lat=${nextLat}&lng=${nextLng}`);
      if (res.ok) {
        const data = await res.json();
        if (data?.area) setMapPickedArea(data.area);
      }
    } catch {}
  };

  const toggleCategory = (cat: HazardCategory) => {
    setSelectedCategories((prev) => {
      if (prev.includes(cat)) {
        return prev.length > 1 ? prev.filter((c) => c !== cat) : prev;
      }
      return [...prev, cat];
    });
  };

  const reviewPhoto = async (photo: PhotoItem, primary: boolean) => {
    if (isSafetyOnly) return;
    reviewControllers.current.get(photo.id)?.abort();
    const controller = new AbortController();
    reviewControllers.current.set(photo.id, controller);
    const request = primary ? ++visionRequest.current : visionRequest.current;
    if (primary) {
      visionAbort.current = controller;
      setVisionLoading(true);
      setVisionResult(null);
    }
    setPhotoReviews((current) => ({ ...current, [photo.id]: "checking" }));
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const prepared = await resizedPhoto(photo.file, 1280, 0.72);
      if (controller.signal.aborted) return;
      const fd = new FormData();
      fd.append("file", prepared, "road-photo.jpg");
      fd.append("language", profile?.preferred_language || "en");
      const res = await fetch("/api/vision/autofill", { method: "POST", body: fd, signal: controller.signal });
      if (!res.ok) throw new Error("Vision service unavailable");
      const data: VisionAutofillResponse = await res.json();
      if (!data.source?.startsWith("gemini:")) {
        setPhotoReviews((current) => ({ ...current, [photo.id]: "unavailable" }));
        return;
      }
      setPhotoReviews((current) => ({ ...current, [photo.id]: data.is_road_scene ? "accepted" : "rejected" }));
      if (primary && request === visionRequest.current) setVisionResult(data);
      if (primary && request === visionRequest.current && data.is_road_scene) {
        if (data.categories?.length) setSelectedCategories(data.categories);
        if (data.suggested_title) setTitle(data.suggested_title);
        if (data.suggested_description) setDescription(data.suggested_description);
        if (data.severity) setSeverity(data.severity);
        if (data.passability) setPassability(data.passability);
      }
    } catch {
      if (!controller.signal.aborted || reviewControllers.current.get(photo.id) === controller) {
        setPhotoReviews((current) => ({ ...current, [photo.id]: "unavailable" }));
      }
    } finally {
      window.clearTimeout(timeout);
      if (reviewControllers.current.get(photo.id) === controller) reviewControllers.current.delete(photo.id);
      if (primary && request === visionRequest.current) setVisionLoading(false);
    }
  };

  const addPhotos = (files: FileList | null) => {
    if (!files?.length) return;
    const incoming = Array.from(files);
    if (photos.length + incoming.length > MAX_PHOTOS) {
      setError(`Choose up to ${MAX_PHOTOS} photos per report.`);
      return;
    }
    if (incoming.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_PHOTO_BYTES)) {
      setError("Each photo must be JPEG, PNG, or WebP and 5 MB or smaller.");
      return;
    }
    setError(null);
    const next = incoming.map((file) => ({ id: crypto.randomUUID(), file, preview: URL.createObjectURL(file) }));
    const all = [...photos, ...next];
    photosRef.current = all;
    setPhotos(all);
    if (photoRequired) next.forEach((photo, index) => { void reviewPhoto(photo, photos.length === 0 && index === 0); });
  };

  const removePhoto = (id: string) => {
    const next = photos.filter((photo) => photo.id !== id);
    const removed = photos.find((photo) => photo.id === id);
    if (removed) URL.revokeObjectURL(removed.preview);
    reviewControllers.current.get(id)?.abort();
    reviewControllers.current.delete(id);
    photosRef.current = next;
    setPhotos(next);
    setPhotoReviews((current) => { const updated = { ...current }; delete updated[id]; return updated; });
    if (photos[0]?.id === id) {
      visionAbort.current?.abort();
      visionRequest.current += 1;
      setVisionLoading(false);
      setVisionResult(null);
      if (next.length && photoRequired) void reviewPhoto(next[0], true);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("GPS not supported in this browser.");
      return;
    }
    setGpsLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(5));
        const nextLng = Number(pos.coords.longitude.toFixed(5));
        if (nextLat < 24.5 || nextLat > 25.5 || nextLng < 66.5 || nextLng > 67.8) {
          setGpsLoading(false);
          setGpsConfirmed(false);
          setError("GPS is outside the Karachi reporting area. Place a map pin instead.");
          return;
        }
        setLat(nextLat);
        setLng(nextLng);
        setAreaIdx(nearestAreaIndex(nextLat, nextLng));
        setGpsConfirmed(true);
        setMapPickedArea(null);
        setLockedGpsArea("Karachi (GPS detected)");
        try {
          const res = await fetch(`/api/geocode/reverse?lat=${nextLat}&lng=${nextLng}`);
          if (res.ok) {
            const data = await res.json();
            if (data.area) {
              setLockedGpsArea(data.area);
              setGpsRoadHint(data.road || null);
            }
          }
        } catch {
          setLockedGpsArea("Karachi (GPS Detected)");
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        setGpsConfirmed(false);
        setError("Could not read GPS location. Select your Karachi area below.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError("Please enter a short title for this hazard.");
      return;
    }
    if (!user || !isVerified || !db) {
      setError("Sign in with a verified account to publish a report.");
      return;
    }
    if (photoRequired && photos.length === 0) {
      setError(
        "A real road photo is compulsory for standing water, khadda, construction, drain, or water point reports. (Photo is optional only for Street Safety / Snatching reports.)"
      );
      return;
    }
    if (photoRequired && photos.some((photo) => photoReviews[photo.id] !== "accepted")) {
      setError("Every road photo needs a successful scene review. Remove unrelated photos, or retry photos whose review was unavailable.");
      return;
    }
    visionAbort.current?.abort();
    visionRequest.current += 1;
    setVisionLoading(false);
    setSubmitting(true);
    setUploadProgress(0);
    setError(null);

    try {
      const primaryCat = selectedCategories[0] || "standing_water";
      const photoUrls: string[] = [];
      const storagePaths: string[] = [];

      if (photos.length && !storage) {
        throw new Error("Photo uploads are unavailable right now.");
      }

      if (photos.length && storage) {
        const reportKey = `rpt_${Date.now()}`;
        for (const [index, photo] of photos.entries()) {
          setUploadProgress(index + 1);
          let upload: Blob = photo.file;
          if (photoRequired && photo.file.size > 1.5 * 1024 * 1024) {
            try {
              const smaller = await resizedPhoto(photo.file, 1600, 0.82);
              if (smaller.size < photo.file.size) upload = smaller;
            } catch {
              // The original valid photo can still be uploaded.
            }
          }
          const mime = upload.type;
          const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
          const path = `reports/${user.uid}/${reportKey}/photo-${index + 1}.${ext}`;
          const storageRef = ref(storage, path);
          await uploadBytes(storageRef, upload, { contentType: mime });
          storagePaths.push(path);
          photoUrls.push(await getDownloadURL(storageRef));
        }
      }

      const firMetaParts: string[] = [];
      if (hasSafetyCategory) {
        firMetaParts.push(`Incident: ${incidentType} (${incidentTime})`);
        if (firNumber.trim()) firMetaParts.push(`FIR/CPLC Ref: ${firNumber.trim()}`);
        if (policeStation.trim()) firMetaParts.push(`Police Station: ${policeStation.trim()}`);
      }
      const combinedDescription = [description.trim(), firMetaParts.join(" • ")]
        .filter(Boolean)
        .join("\n")
        .slice(0, 990);

      const reportMethod = gpsConfirmed && photoUrls.length ? "gps_photo" : "map_pin";
      await addDoc(collection(db, "citizen_reports"), {
          reporter_uid: user.uid,
          reporter_name: profile?.full_name || user.displayName || "Karachi Contributor",
          reporter_avatar_url: profile?.avatar_url || user.photoURL || null,
          primary_category: primaryCat,
          categories: selectedCategories,
          title: title.trim(),
          description: combinedDescription,
          area: areaName,
          lat,
          lng,
          photo_url: photoUrls[0] || null,
          storage_path: storagePaths[0] || null,
          photo_urls: photoUrls,
          storage_paths: storagePaths,
          report_method: reportMethod,
          severity,
          passability,
          ai_vision: visionResult
            ? {
                confidence: visionResult.confidence,
                visual_water_level: visionResult.visual_water_level,
                source: visionResult.source,
              }
            : null,
          helpful_count: 0,
          feedback_count: 0,
          verification_status: "unverified",
          status: "open",
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
      });

      try {
        await updateDoc(doc(db, "users", user.uid), {
          reports_count: increment(1),
          updated_at: serverTimestamp(),
        });
      } catch {
        // The report remains published even if the profile counter is unavailable.
      }

      setSuccess(true);
      setTimeout(() => router.push("/feed"), 1400);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to submit report.";
      setError(msg);
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
    }
  };

  return (
    <div className="content-page flex min-h-[100dvh] flex-col pb-20 lg:pb-10">
      <Navbar />
      <div className="mx-auto w-full max-w-2xl px-4 py-8 md:py-12">
        <div className="mb-7">
          <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-[#0284C7]">Community reporting</p>
          <h1 className="font-display text-3xl font-bold text-[#0F172A]">
            Report a road hazard
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#64748B]">
            Help others navigate Karachi. Choose an area, place the exact pin, and add up to four photos.
          </p>
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#7DD3FC] bg-[#E0F2FE]/60 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0369A1]">Physical Hazards · Photo Compulsory</div>
            <p className="mt-1 text-xs leading-relaxed text-[#334155]">
              Water, khadda, construction, drain & water point reports require a real outdoor road photo. Vision can suggest details.
            </p>
          </div>
          <div className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2]/70 p-4">
            <div className="text-xs font-bold uppercase tracking-wider text-[#DC2626]">Robbery / Snatching · Photo Optional</div>
            <p className="mt-1 text-xs leading-relaxed text-[#475569]">
              No photo required for Street Safety alerts. You can optionally add FIR / CPLC reference, police station & incident timing.
            </p>
          </div>
        </div>

        {!user && (
          <div className="mb-4 flex items-center justify-between rounded-xl border border-[#7DD3FC] bg-[#E0F2FE]/70 px-3.5 py-2.5 text-xs text-[#0369A1]">
            <span>Sign in to publish a report and manage its status in the feed.</span>
            <Link
              href="/login?next=/report"
              className="shrink-0 rounded-lg bg-[#0284C7] px-2.5 py-1 font-semibold text-white"
            >
              Sign In
            </Link>
          </div>
        )}

        {user && !isVerified && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E]">
            <span>Verify your email before publishing a report.</span>
            <Link href="/profile" className="shrink-0 font-bold underline">Open profile</Link>
          </div>
        )}

        {success ? (
          <div className="rounded-2xl border border-[#10B981] bg-[#ECFDF5] p-6 text-center space-y-2">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#059669]" />
            <h2 className="font-display text-lg font-bold text-[#0F172A]">
              Report Published Live!
            </h2>
            <p className="text-xs text-[#475569]">
              Opening the community feed so you can see the report and its updates.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Step 1: Multi-Select Hazard Categories FIRST so photo requirement adapts cleanly */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#0F172A]">
                1. Select Hazard Type(s) — Multiple Allowed
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ALL_CATEGORIES.map((cat) => {
                  const active = selectedCategories.includes(cat);
                  const meta = HAZARD_META[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => toggleCategory(cat)}
                      style={
                        active
                          ? {
                              borderColor: meta.color,
                              backgroundColor: meta.bg,
                              color: meta.color,
                            }
                          : undefined
                      }
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                        active
                          ? ""
                          : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-white"
                      }`}
                    >
                      <HazardIcon category={cat} className="h-4 w-4 shrink-0" />
                      <span className="leading-tight">{meta.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional FIR / CPLC Incident Details (Shown when Street Safety / Robbery / Snatching is selected) */}
            {hasSafetyCategory && (
              <div className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2]/50 p-4 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#B91C1C]">
                  <ShieldAlert className="h-4 w-4" />
                  Street Safety / Snatching Incident & FIR Details (Optional)
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0F172A]">Incident Type</label>
                    <select
                      value={incidentType}
                      onChange={(e) => setIncidentType(e.target.value)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#0F172A]"
                    >
                      <option value="Mobile / Cash Snatching">Mobile / Cash Snatching</option>
                      <option value="Bike / Vehicle Theft">Bike / Vehicle Theft</option>
                      <option value="Unlit / Isolated Stretch">Unlit / Isolated Stretch</option>
                      <option value="Suspicious Activity / Unsafe Area">Suspicious Activity / Unsafe Area</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0F172A]">Time of Incident</label>
                    <select
                      value={incidentTime}
                      onChange={(e) => setIncidentTime(e.target.value)}
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-2 text-xs text-[#0F172A]"
                    >
                      <option value="Morning (6 AM – 12 PM)">Morning (6 AM – 12 PM)</option>
                      <option value="Afternoon (12 PM – 5 PM)">Afternoon (12 PM – 5 PM)</option>
                      <option value="Evening / Night (5 PM – 12 AM)">Evening / Night (5 PM – 12 AM)</option>
                      <option value="Late Night (12 AM – 6 AM)">Late Night (12 AM – 6 AM)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#0F172A]">
                      <FileText className="h-3 w-3 text-[#64748B]" />
                      FIR / CPLC Report No. (Optional)
                    </label>
                    <input
                      type="text"
                      value={firNumber}
                      onChange={(e) => setFirNumber(e.target.value)}
                      placeholder="e.g. FIR #124/2026 or CPLC Ref"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#0F172A]">
                      Police Station / Thana (Optional)
                    </label>
                    <input
                      type="text"
                      value={policeStation}
                      onChange={(e) => setPoliceStation(e.target.value)}
                      placeholder="e.g. Gulshan-e-Iqbal PS"
                      className="w-full rounded-xl border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Evidence photos */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                  <Camera className="h-4 w-4 text-[#0284C7]" />
                  {photoRequired
                    ? "2. Add road photos (at least one required)"
                    : "2. Add photos or FIR receipt (optional)"}
                </span>
                {visionLoading && (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0284C7]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Suggesting details...
                  </span>
                )}
              </div>
              <p className="text-xs text-[#64748B]">{photos.length}/{MAX_PHOTOS} photos · JPEG, PNG or WebP · 5 MB each. Road photos are reviewed at reduced size before upload; unrelated photos cannot be published.</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#7DD3FC] bg-[#F0F9FF] px-3 py-3 text-xs font-semibold text-[#0369A1]">
                  <Camera className="h-4 w-4" /> Take photo
                  <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] px-3 py-3 text-xs font-semibold text-[#334155]">
                  <Upload className="h-4 w-4" /> Choose photos
                  <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={photos.length >= MAX_PHOTOS} onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
                </label>
              </div>
              {photos.length > 0 && (
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {photos.map((photo, index) => (
                    <div key={photo.id} className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                      <img src={photo.preview} alt={`Report photo ${index + 1}`} className="h-24 w-full object-cover" />
                      <span className="absolute bottom-1 left-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold">{index === 0 ? "Primary" : `Photo ${index + 1}`}</span>
                      <button type="button" onClick={() => removePhoto(photo.id)} aria-label={`Remove photo ${index + 1}`} className="absolute right-1 top-1 rounded-full bg-white px-1.5 py-0.5 text-xs font-bold text-[#B91C1C]">×</button>
                      {photoRequired && <div className={`px-1.5 py-1 text-[10px] font-semibold ${photoReviews[photo.id] === "accepted" ? "text-[#047857]" : photoReviews[photo.id] === "rejected" ? "text-[#B91C1C]" : "text-[#92400E]"}`}>{photoReviews[photo.id] === "accepted" ? "Road scene reviewed" : photoReviews[photo.id] === "rejected" ? "Unrelated photo" : photoReviews[photo.id] === "checking" ? "Reviewing…" : "Review unavailable"}</div>}
                    </div>
                  ))}
                </div>
              )}
              {photoRequired && photos.some((photo) => photoReviews[photo.id] === "unavailable" || !photoReviews[photo.id]) && (
                <button type="button" onClick={() => photos.filter((photo) => photoReviews[photo.id] === "unavailable" || !photoReviews[photo.id]).forEach((photo) => { void reviewPhoto(photo, photos[0].id === photo.id); })} className="rounded-lg border border-[#0284C7] px-3 py-1.5 text-xs font-semibold text-[#0369A1]">Retry photo review</button>
              )}

              {visionResult && (
                <div
                  className={`rounded-xl border p-3 text-xs space-y-1 ${
                    visionRejectedRoadPhoto
                      ? "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]"
                      : "border-[#7DD3FC] bg-[#E0F2FE]/50 text-[#0369A1]"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {visionRejectedRoadPhoto
                        ? "One or more photos do not appear to show a road hazard"
                        : `AI suggested ${visionResult.categories.length} hazard(s)`}
                    </span>
                    <span className="font-mono-num text-[11px]">
                      {Math.round((visionResult.confidence || 0) * 100)}% conf • {visionResult.source}
                    </span>
                  </div>
                  <p className="text-[#0F172A]">{visionResult.suggested_action}</p>
                  {visionRejectedRoadPhoto && <p className="pt-1 font-semibold">Remove the unrelated photo and add a clear road hazard image.</p>}
                </div>
              )}
            </div>

            {/* Step 3: Location & Details */}
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0F172A]">3. Pin the location & add details</span>
                <button
                  type="button"
                  disabled={gpsLoading}
                  onClick={handleUseGps}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#0284C7]/40 bg-[#E0F2FE]/50 px-2.5 py-1 text-[11px] font-semibold text-[#0284C7] hover:bg-[#E0F2FE] disabled:opacity-50"
                >
                  {gpsLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
                  {gpsLoading ? "Detecting Area..." : "Use Current GPS"}
                </button>
              </div>

              {(lockedGpsArea || mapPickedArea) && (
                <div className="rounded-xl border border-[#7DD3FC] bg-[#F0F9FF] px-3 py-2.5 text-xs text-[#075985]">
                  {gpsConfirmed ? "Live GPS pin captured" : "Map pin selected"} near {lockedGpsArea || mapPickedArea}{gpsRoadHint ? ` · ${gpsRoadHint}` : ""}.
                  {gpsConfirmed && " A successful photo upload gives this report priority 1 in the feed."}
                </div>
              )}
              <div>
                <label htmlFor="report-area" className="mb-1 block text-xs font-semibold text-[#0F172A]">Area for community grouping</label>
                <select
                  id="report-area"
                  value={areaIdx}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setAreaIdx(i);
                    setLat(KARACHI_AREAS[i].lat);
                    setLng(KARACHI_AREAS[i].lng);
                    setMapPickedArea(null);
                    setGpsConfirmed(false);
                    setLockedGpsArea(null);
                    setGpsRoadHint(null);
                  }}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5 text-sm font-semibold text-[#0F172A]"
                >
                  {KARACHI_AREAS.map((a, i) => (
                    <option key={a.name} value={i}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-[#64748B]">
                  {areaReportCount === null ? "Loading area reports…" : `${areaReportCount} community report${areaReportCount === 1 ? "" : "s"} in ${areaName}.`} Nearby pins can also appear together as +N on the map.
                </p>
              </div>

              <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                <ReportLocationMap lat={lat} lng={lng} onChange={handleMapPick} />
              </div>
              <p className="text-xs leading-relaxed text-[#64748B]">Zoom in and click the road, or drag the blue pin to refine the location. Moving the pin switches this report to map pin priority.</p>

              <div className="grid grid-cols-2 gap-2 font-mono-num text-xs text-[#64748B]">
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
                  Lat: <span className="font-semibold text-[#0F172A]">{lat}</span>
                </div>
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5">
                  Lng: <span className="font-semibold text-[#0F172A]">{lng}</span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Standing water + deep khadda near Nursery bus stop"
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as typeof severity)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Passability</label>
                  <select
                    value={passability}
                    onChange={(e) => setPassability(e.target.value as typeof passability)}
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs"
                  >
                    <option value="all_vehicles">All Vehicles</option>
                    <option value="slow_single_lane">Slow / Single Lane</option>
                    <option value="cars_only_bikes_risk">Bikes at High Risk</option>
                    <option value="impassable_estimate">Impassable (Estimate)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">
                  Short Note (English or Roman Urdu)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Masla mukhtasar likhein (avoid faces or license plates in photos)..."
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A]"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#DC2626]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || (photoRequired && photos.some((photo) => photoReviews[photo.id] !== "accepted"))}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0284C7] py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#0369A1] disabled:opacity-50"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {submitting
                ? uploadProgress ? `Uploading photo ${uploadProgress} of ${photos.length}...` : "Publishing Report..."
                : visionRejectedRoadPhoto
                ? "Replace Unrelated Photo"
                : "Submit Hazard Report"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
