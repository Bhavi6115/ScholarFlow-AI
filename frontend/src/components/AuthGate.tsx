"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/AuthProvider";

export default function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user, loading, configurationError } = useAuth();

  useEffect(() => {
    if (!loading && !configurationError && !user) {
      router.replace("/login");
    }
  }, [loading, configurationError, user, router]);

  if (configurationError) {
    return (
      <main className="auth-status-screen">
        <div className="auth-status-card">
          <strong>Supabase configuration needed</strong>
          <p>{configurationError}</p>
        </div>
      </main>
    );
  }

  if (loading || !user) {
    return (
      <main className="auth-status-screen">
        <div className="auth-status-card">
          <span className="auth-status-mark">S</span>
          <strong>Opening your research workspace</strong>
          <p>Checking your secure session…</p>
          <span className="auth-loading-line" />
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
