"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { auth, db, googleProvider } from "@/lib/firebase";
import type { AiMemoryFact, UserProfile, VehicleType } from "@/lib/types";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  memoryFacts: AiMemoryFact[];
  loading: boolean;
  isVerified: boolean;
  signInWithGoogle: () => Promise<User | null>;
  signOutUser: () => Promise<void>;
  resendVerification: () => Promise<void>;
  updateUserProfile: (patch: Partial<Pick<UserProfile, "full_name" | "avatar_url" | "primary_area" | "vehicle_type" | "preferred_language" | "onboarding_complete">>) => Promise<void>;
  saveMemoryFact: (key: string, value: string, source?: "explicit" | "inferred") => Promise<void>;
  deleteMemoryFact: (memoryId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memoryFacts, setMemoryFacts] = useState<AiMemoryFact[]>([]);
  const [loading, setLoading] = useState(true);

  const ensureProfile = useCallback(async (fbUser: User) => {
    if (!db) return;
    const ref = doc(db, "users", fbUser.uid);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        const defaultProfile = {
          uid: fbUser.uid,
          full_name: fbUser.displayName || fbUser.email?.split("@")[0] || "Karachi Commuter",
          avatar_url: fbUser.photoURL || null,
          primary_area: "Shahrah-e-Faisal",
          vehicle_type: "motorbike" as VehicleType,
          preferred_language: "en" as const,
          role: "citizen" as const,
          reports_count: 0,
          helpful_votes_received: 0,
          resolved_count: 0,
          created_at: serverTimestamp(),
          updated_at: serverTimestamp(),
        };
        await setDoc(ref, defaultProfile);
        setProfile(defaultProfile);
      } else {
        setProfile({ uid: fbUser.uid, ...(snap.data() as Omit<UserProfile, "uid">) });
      }
    } catch {
      // Fallback local profile object if Firestore rules haven't been deployed yet
      setProfile({
        uid: fbUser.uid,
        full_name: fbUser.displayName || fbUser.email?.split("@")[0] || "Karachi Commuter",
        avatar_url: fbUser.photoURL || null,
        primary_area: "Shahrah-e-Faisal",
        vehicle_type: "motorbike",
        preferred_language: "en",
        role: "citizen",
        reports_count: 0,
        helpful_votes_received: 0,
        resolved_count: 0,
      });
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return;
    }
    let unsubProfile: (() => void) | null = null;
    let unsubMemory: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (unsubProfile) unsubProfile();
      if (unsubMemory) unsubMemory();

      if (fbUser && db) {
        await ensureProfile(fbUser);
        unsubProfile = onSnapshot(
          doc(db, "users", fbUser.uid),
          (snap) => {
            if (snap.exists()) {
              setProfile({ uid: fbUser.uid, ...(snap.data() as Omit<UserProfile, "uid">) });
            }
          },
          () => {}
        );
        unsubMemory = onSnapshot(
          collection(db, "users", fbUser.uid, "ai_memory"),
          (snap) => {
            const items: AiMemoryFact[] = snap.docs.map((d) => ({
              id: d.id,
              key: String(d.data().key || ""),
              value: String(d.data().value || ""),
              source: d.data().source === "explicit" ? "explicit" : "inferred",
            }));
            setMemoryFacts(items);
          },
          () => {}
        );
      } else {
        setProfile(null);
        setMemoryFacts([]);
      }
      setLoading(false);
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubMemory) unsubMemory();
    };
  }, [ensureProfile]);

  const isVerified = Boolean(
    user &&
      (user.emailVerified ||
        user.providerData.some((p) => p.providerId === "google.com"))
  );

  const signInWithGoogle = async () => {
    if (!auth) throw new Error("Firebase Auth is not configured.");
    const res = await signInWithPopup(auth, googleProvider);
    await ensureProfile(res.user);
    return res.user;
  };

  const signOutUser = async () => {
    if (!auth) return;
    await signOut(auth);
  };

  const resendVerification = async () => {
    if (!auth?.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const updateUserProfile = async (
    patch: Partial<
      Pick<
        UserProfile,
        "full_name" | "avatar_url" | "primary_area" | "vehicle_type" | "preferred_language" | "onboarding_complete"
      >
    >
  ) => {
    if (!user || !db) return;
    const ref = doc(db, "users", user.uid);
    await updateDoc(ref, {
      ...patch,
      updated_at: serverTimestamp(),
    });
  };

  const saveMemoryFact = async (
    key: string,
    value: string,
    source: "explicit" | "inferred" = "explicit"
  ) => {
    if (!user || !db) return;
    const safeId = key.toLowerCase().replace(/[^a-z0-9_-]/g, "_").slice(0, 48) || "pref";
    await setDoc(doc(db, "users", user.uid, "ai_memory", safeId), {
      key: key.slice(0, 64),
      value: value.slice(0, 300),
      source,
      updated_at: serverTimestamp(),
    });
  };

  const deleteMemoryFact = async (memoryId: string) => {
    if (!user || !db) return;
    await deleteDoc(doc(db, "users", user.uid, "ai_memory", memoryId));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        memoryFacts,
        loading,
        isVerified,
        signInWithGoogle,
        signOutUser,
        resendVerification,
        updateUserProfile,
        saveMemoryFact,
        deleteMemoryFact,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
