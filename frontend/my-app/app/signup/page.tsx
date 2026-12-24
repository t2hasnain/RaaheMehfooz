"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  updateProfile,
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { Loader2, MailCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useAuth } from "@/context/AuthContext";
import { auth, db } from "@/lib/firebase";
import { KARACHI_AREAS, type VehicleType } from "@/lib/types";

export default function SignupPage() {
  const router = useRouter();
  const { signInWithGoogle } = useAuth();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [area, setArea] = useState(KARACHI_AREAS[0].name);
  const [vehicle, setVehicle] = useState<VehicleType>("motorbike");
  const [language, setLanguage] = useState<"en" | "ur">("en");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth || !db) {
      setError("Firebase is not configured.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });

      // Create user profile document in Firestore (locked to role='citizen' by firestore.rules)
      await setDoc(doc(db, "users", cred.user.uid), {
        uid: cred.user.uid,
        full_name: fullName.trim(),
        avatar_url: null,
        primary_area: area,
        vehicle_type: vehicle,
        preferred_language: language,
        role: "citizen",
        reports_count: 0,
        helpful_votes_received: 0,
        resolved_count: 0,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      // Seed initial long-term AI memory facts
      await setDoc(doc(db, "users", cred.user.uid, "ai_memory", "vehicle_type"), {
        key: "vehicle_type",
        value: vehicle,
        source: "explicit",
        updated_at: serverTimestamp(),
      });
      await setDoc(doc(db, "users", cred.user.uid, "ai_memory", "home_area"), {
        key: "home_area",
        value: area,
        source: "explicit",
        updated_at: serverTimestamp(),
      });

      // Free built-in Firebase email verification
      await sendEmailVerification(cred.user);
      setVerificationSent(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Could not create account.";
      setError(msg.replace("Firebase: ", ""));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
      router.push("/profile?onboarding=1");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Google sign-in failed.";
      setError(msg.replace("Firebase: ", ""));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="content-page flex min-h-[100dvh] flex-col pb-20 lg:pb-0">
      <Navbar />
      <div className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-8">
        <div className="w-full rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
          {verificationSent ? (
            <div className="space-y-4 text-center py-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E0F2FE] text-[#0284C7]">
                <MailCheck className="h-6 w-6" />
              </div>
              <h1 className="font-display text-lg font-bold text-[#0F172A]">
                Verify your email address
              </h1>
              <p className="text-xs leading-relaxed text-[#475569]">
                We sent a free verification link to <strong>{email}</strong>. Click the link in your inbox, then sign in or open your profile to upload your avatar and start reporting hazards.
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <Link
                  href="/profile?onboarding=1"
                  className="rounded-xl bg-[#0F172A] py-2.5 text-sm font-semibold text-white hover:bg-[#1E293B]"
                >
                  Continue to Profile Setup
                </Link>
                <Link
                  href="/login"
                  className="rounded-xl border border-[#E2E8F0] py-2 text-xs font-semibold text-[#475569]"
                >
                  Back to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center text-center">
                <img
                  src="/brand/raahemehfooz-logo.jpg"
                  alt="RaaheMehfooz"
                  className="h-11 w-11 rounded-xl border border-[#E2E8F0] object-cover"
                />
                <h1 className="mt-2.5 font-display text-xl font-bold tracking-[-0.02em] text-[#0F172A]">
                  Create your Raahe<span className="text-[#0284C7]">Mehfooz</span> account
                </h1>
                <p className="mt-1 text-xs text-[#64748B]">
                  Track your road reports, helpful impact, and personalized safer routes
                </p>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogle}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC]"
              >
                <span className="text-base font-bold text-[#0284C7]">G</span>
                Continue with Google
              </button>

              <div className="my-4 flex items-center gap-3 text-[11px] text-[#64748B]">
                <div className="h-px flex-1 bg-[#E2E8F0]" />
                or register with email
                <div className="h-px flex-1 bg-[#E2E8F0]" />
              </div>

              <form onSubmit={handleSignup} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Muhammad Hasnain"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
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
                  <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Primary Karachi Area</label>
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

                {error && (
                  <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#DC2626]">
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] py-2.5 text-sm font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create Account & Verify Email
                </button>
              </form>

              <div className="mt-4 text-center text-xs text-[#475569]">
                Already have an account?{" "}
                <Link href="/login" className="font-semibold text-[#0284C7] hover:underline">
                  Sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
