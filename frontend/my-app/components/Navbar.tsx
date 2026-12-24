"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Camera,
  ListFilter,
  LayoutDashboard,
  LogIn,
  Map as MapIcon,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function Navbar() {
  const pathname = usePathname();
  const { user, profile, loading } = useAuth();

  const navLinks = [
    { href: "/", label: "Explore Map", icon: MapIcon },
    { href: "/feed", label: "Community Feed", icon: ListFilter },
    { href: "/report", label: "Report Hazard", icon: Camera },
    ...(profile?.role === "responder" || profile?.role === "manager"
      ? [{ href: "/dashboard", label: "Staff Operations", icon: LayoutDashboard }]
      : []),
  ];

  return (
    <>
      <header className="sticky top-0 z-40 h-16 w-full shrink-0 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-md">
        <div className="flex h-full w-full items-center justify-between px-4 lg:px-6">
          {/* Brand Lockup */}
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <img
              src="/brand/raahemehfooz-logo.jpg"
              alt="RaaheMehfooz"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-slate-900/10"
            />
            <span className="font-display text-[18px] font-bold tracking-[-0.03em]">
              <span className="text-[#0F172A]">Raahe</span>
              <span className="text-[#0284C7]">Mehfooz</span>
            </span>
          </Link>

          {/* Center Segmented Nav (Desktop) */}
          <nav className="hidden lg:flex items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] p-1.5">
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition-all ${
                    active
                      ? "bg-white text-[#0F172A] shadow-sm ring-1 ring-slate-900/5"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-[#0284C7]" : ""}`} strokeWidth={1.9} />
                  {label}
                </Link>
              );
            })}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <Link
              href="/report"
              className="inline-flex items-center gap-2 rounded-full bg-[#0F172A] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:bg-[#1E293B] transition-colors"
            >
              <Camera className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span className="hidden sm:inline">Report Hazard</span>
              <span className="sm:hidden">Report</span>
            </Link>

            {!loading && user ? (
              <Link
                href="/profile"
                className="flex items-center gap-2 rounded-full border border-[#E2E8F0] bg-white pl-1.5 pr-3.5 py-1.5 hover:bg-[#F8FAFC] transition-colors"
                title="Profile, Impact Stats & AI Memory"
              >
                {profile?.avatar_url || user.photoURL ? (
                  <img
                    src={profile?.avatar_url || user.photoURL || ""}
                    alt={profile?.full_name || "Profile"}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0284C7] text-xs font-bold text-white">
                    {(profile?.full_name || user.email || "U")[0].toUpperCase()}
                  </span>
                )}
                <span className="hidden sm:inline max-w-[100px] truncate text-xs font-semibold text-[#0F172A]">
                  {profile?.full_name || user.displayName || "Profile"}
                </span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-[13px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
              >
                <LogIn className="h-3.5 w-3.5" strokeWidth={1.9} />
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex lg:hidden items-center justify-around border-t border-[#E2E8F0] bg-white/95 backdrop-blur-lg py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {navLinks.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold ${
                active ? "text-[#0284C7]" : "text-[#64748B]"
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={1.8} />
              {label.split(" ")[0]}
            </Link>
          );
        })}
        <Link
          href={user ? "/profile" : "/login"}
          className={`flex flex-col items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold ${
            pathname === "/profile" || pathname === "/login"
              ? "text-[#0284C7]"
              : "text-[#64748B]"
          }`}
        >
          <UserIcon className="h-5 w-5" strokeWidth={1.8} />
          {user ? "Profile" : "Sign In"}
        </Link>
      </nav>
    </>
  );
}
