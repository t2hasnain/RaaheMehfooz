"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import {
  Camera,
  CheckCircle2,
  Loader2,
  LogOut,
  ThumbsUp,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useAuth } from "@/context/AuthContext";
import { db, storage } from "@/lib/firebase";
import { KARACHI_AREAS, type CitizenReport, type VehicleType } from "@/lib/types";

export default function ProfilePage() {
  const router = useRouter();
  const {
    user,
    profile,
    loading,
    isVerified,
    resendVerification,
    signOutUser,
    updateUserProfile,
  } = useAuth();

  const [fullName, setFullName] = useState("");
  const [area, setArea] = useState(KARACHI_AREAS[0].name);
  const [vehicle, setVehicle] = useState<VehicleType>("motorbike");
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [myReports, setMyReports] = useState<CitizenReport[]>([]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/profile");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || "");
      setArea(profile.primary_area || KARACHI_AREAS[0].name);
      setVehicle(profile.vehicle_type || "motorbike");
      setLanguage(profile.preferred_language || "en");
    }
  }, [profile]);

  // Listen to reports created by this user
  useEffect(() => {
    if (!user || !db) return;
    const q = query(collection(db, "citizen_reports"), where("reporter_uid", "==", user.uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CitizenReport[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<CitizenReport, "id">),
        }));
        setMyReports(list);
      },
      () => {}
    );
    return () => unsub();
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateUserProfile({
        full_name: fullName.trim(),
        primary_area: area,
        vehicle_type: vehicle,
        preferred_language: language,
      });
      setStatusMsg("Profile and commute preferences updated.");
    } catch {
      setStatusMsg("Could not update profile. Verify Firestore rules are deployed.");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (file: File) => {
    if (!user || !storage) return;
    if (file.size > 2 * 1024 * 1024) {
      setStatusMsg("Avatar must be <= 2 MB (JPEG, PNG, or WebP).");
      return;
    }
    setUploadingAvatar(true);
    setStatusMsg(null);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const storageRef = ref(storage, `avatars/${user.uid}/avatar_${Date.now()}.${ext}`);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);
      await updateUserProfile({ avatar_url: url });
      setStatusMsg("Profile photo updated via Firebase Storage.");
    } catch {
      setStatusMsg("Avatar upload failed. Ensure Firebase Storage rules are deployed.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleOwnerMarkFixed = async (reportId: string) => {
    if (!user || !db) return;
    await updateDoc(doc(db, "citizen_reports", reportId), {
      status: "resolved",
      resolved_by_uid: user.uid,
      resolved_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  };

  const totalHelpfulFromMyReports = myReports.reduce((s, r) => s + Number(r.helpful_count || 0), 0);
  const totalFixedMyReports = myReports.filter((r) => r.status === "resolved").length;

  if (loading || !user) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[#F8FAFC]">
        <Navbar />
        <div className="flex flex-1 items-center justify-center text-sm text-[#64748B]">
          Loading profile...
        </div>
      </div>
    );
  }

  return (
    <div className="content-page flex min-h-[100dvh] flex-col pb-20 lg:pb-8">
      <Navbar />
      <div className="mx-auto w-full max-w-5xl px-4 py-8 md:py-12 space-y-6">
        {!isVerified && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FCD34D] bg-[#FEF3C7] px-4 py-3 text-xs text-[#92400E]">
            <span>Your email is not verified yet. Verify your inbox to post live reports.</span>
            <button
              type="button"
              onClick={async () => {
                await resendVerification();
                setStatusMsg("Verification link resent.");
              }}
              className="rounded-lg bg-[#92400E] px-3 py-1 font-semibold text-white"
            >
              Resend Link
            </button>
          </div>
        )}

        {/* Top Impact Stats Row */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="text-xs font-medium text-[#64748B]">Reports Submitted</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#0F172A]">
              {Math.max(myReports.length, profile?.reports_count || 0)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1 text-xs font-medium text-[#64748B]">
              <ThumbsUp className="h-3.5 w-3.5 text-[#0284C7]" />
              Helpful Likes
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#0284C7]">
              {Math.max(totalHelpfulFromMyReports, profile?.helpful_votes_received || 0)}
            </div>
          </div>
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center gap-1 text-xs font-medium text-[#64748B]">
              <CheckCircle2 className="h-3.5 w-3.5 text-[#059669]" />
              Marked Fixed
            </div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-[#059669]">
              {Math.max(totalFixedMyReports, profile?.resolved_count || 0)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {/* Profile Details & Avatar Upload */}
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                Contributor Profile
              </h2>
              <button
                type="button"
                onClick={async () => {
                  await signOutUser();
                  router.push("/");
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] px-2.5 py-1 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>

            <div className="flex items-center gap-4">
              {profile?.avatar_url || user.photoURL ? (
                <img
                  src={profile?.avatar_url || user.photoURL || ""}
                  alt="Avatar"
                  className="h-16 w-16 rounded-full object-cover border border-[#E2E8F0]"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#0284C7] text-xl font-bold text-white">
                  {(fullName || user.email || "U")[0].toUpperCase()}
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#0284C7]">
                {uploadingAvatar ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-[#0284C7]" />
                )}
                {uploadingAvatar ? "Uploading..." : "Upload Photo (≤2MB)"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAvatarUpload(f);
                  }}
                />
              </label>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Travel Mode</label>
                <select
                  value={vehicle}
                  onChange={(e) => setVehicle(e.target.value as VehicleType)}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs text-[#0F172A]"
                >
                  <option value="motorbike">Motorbike</option>
                  <option value="car">Car</option>
                  <option value="walk">Walking</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Language</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as "en" | "ur")}
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs text-[#0F172A]"
                >
                  <option value="en">English</option>
                  <option value="ur">Roman Urdu / اردو</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Primary Area</label>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs text-[#0F172A]"
              >
                {KARACHI_AREAS.map((a) => (
                  <option key={a.name} value={a.name}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>

            {statusMsg && (
              <div className="rounded-xl bg-[#E0F2FE] px-3 py-2 text-xs text-[#0369A1]">
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#0F172A] py-2.5 text-xs font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Profile & Preferences"}
            </button>
          </form>

          {/* My Reports (Owner-Only Mark Fixed Management) */}
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#0F172A]">
                My Submitted Reports ({myReports.length})
              </h2>
              <Link
                href="/report"
                className="shrink-0 rounded-xl bg-[#0284C7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0369A1]"
              >
                + New Report
              </Link>
            </div>

            {myReports.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                You haven&apos;t submitted any live reports yet. Upload a road photo in Vision Mode to help Karachi commuters!
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {myReports.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A]">{r.title}</div>
                      <div className="text-[#64748B]">
                        {r.area} • {r.helpful_count} helpful • Status:{" "}
                        <span className="font-semibold uppercase">{r.status}</span>
                      </div>
                    </div>
                    {r.status !== "resolved" ? (
                      <button
                        type="button"
                        onClick={() => handleOwnerMarkFixed(r.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#047857]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Mark Fixed (Owner)
                      </button>
                    ) : (
                      <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 font-semibold text-[#059669]">
                        Fixed
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
