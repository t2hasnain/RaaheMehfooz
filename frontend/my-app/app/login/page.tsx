"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signInWithEmailAndPassword, sendPasswordResetEmail } from "firebase/auth";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { useAuth } from "@/context/AuthContext";
import { auth } from "@/lib/firebase";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/";
  const { signInWithGoogle, resendVerification } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [needsVerify, setNeedsVerify] = useState(false);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth) {
      setError("Firebase Auth is not configured.");
      return;
    }
    setLoading(true);
    setError(null);
    setInfo(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        setNeedsVerify(true);
        setInfo("Your email is not verified yet. Please check your inbox or resend the link below.");
        return;
      }
      router.push(nextPath.startsWith("/") ? nextPath : "/");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Sign in failed.";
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
      router.push(nextPath.startsWith("/") ? nextPath : "/");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Google sign-in failed.";
      setError(msg.replace("Firebase: ", ""));
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (!auth || !email.trim()) {
      setError("Enter your email first to receive a password reset link.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfo("Password reset link sent to your email.");
    } catch {
      setError("Could not send password reset email.");
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-10">
      <div className="w-full rounded-2xl border border-[#E2E8F0] bg-white p-6 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <img
            src="/brand/raahemehfooz-logo.jpg"
            alt="RaaheMehfooz"
            className="h-12 w-12 rounded-xl border border-[#E2E8F0] object-cover"
          />
          <h1 className="mt-3 font-display text-xl font-bold tracking-[-0.02em] text-[#0F172A]">
            Sign in to Raahe<span className="text-[#0284C7]">Mehfooz</span>
          </h1>
          <p className="mt-1 text-xs text-[#64748B]">
            Report road hazards, earn helpful impact, and sync your AI travel memory
          </p>
        </div>

        {/* Continue with Google */}
        <button
          type="button"
          disabled={loading}
          onClick={handleGoogle}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white py-2.5 text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC] disabled:opacity-50 transition-colors"
        >
          <span className="text-base font-bold text-[#0284C7]">G</span>
          Continue with Google
        </button>

        <div className="my-4 flex items-center gap-3 text-[11px] text-[#64748B]">
          <div className="h-px flex-1 bg-[#E2E8F0]" />
          or sign in with email
          <div className="h-px flex-1 bg-[#E2E8F0]" />
        </div>

        <form onSubmit={handleEmailLogin} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#0F172A]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-semibold text-[#0F172A]">Password</label>
              <button
                type="button"
                onClick={handleReset}
                className="text-[11px] font-medium text-[#0284C7] hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 pr-10 text-sm text-[#0F172A] focus:border-[#0284C7] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-2.5 text-[#64748B]"
                aria-label="Toggle password visibility"
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-[#FCA5A5] bg-[#FEE2E2] px-3 py-2 text-xs text-[#DC2626]">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-xl border border-[#7DD3FC] bg-[#E0F2FE] px-3 py-2 text-xs text-[#0369A1] space-y-2">
              <div className="flex items-start gap-1.5">
                <MailCheck className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
              {needsVerify && (
                <button
                  type="button"
                  onClick={async () => {
                    await resendVerification();
                    setInfo("Verification email resent! Please check your inbox and spam folder.");
                  }}
                  className="rounded-lg bg-[#0284C7] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Resend Verification Email
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F172A] py-2.5 text-sm font-semibold text-white hover:bg-[#1E293B] disabled:opacity-50"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Sign In
          </button>
        </form>

        <div className="mt-5 text-center text-xs text-[#475569]">
          New to RaaheMehfooz?{" "}
          <Link href="/signup" className="font-semibold text-[#0284C7] hover:underline">
            Create an account
          </Link>
        </div>

        <div className="mt-4 border-t border-[#E2E8F0] pt-3 text-center text-[11px] text-[#64748B]">
          Protected by Firebase Auth • Free email verification & Google sign-in
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="content-page flex min-h-[100dvh] flex-col pb-20 lg:pb-0">
      <Navbar />
      <Suspense fallback={<div className="p-8 text-center text-sm text-[#64748B]">Loading...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
