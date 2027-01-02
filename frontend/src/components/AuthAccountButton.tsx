"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import "./AuthControls.css";

export default function AuthAccountButton() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    setBusy(true);
    setError(null);

    try {
      await signOut();
      router.replace("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  if (!user) return null;

  return (
    <div className="auth-account-wrap">
      <div className="auth-account-pill" title={user.email ?? "Signed in"}>
        <span className="auth-account-dot" />
        <span className="auth-account-email">{user.email}</span>
        <button
          type="button"
          className="auth-signout-button"
          onClick={handleSignOut}
          disabled={busy}
          aria-label="Sign out"
        >
          <LogOut size={14} />
          <span>{busy ? "Signing out" : "Sign out"}</span>
        </button>
      </div>
      {error && <span className="auth-signout-error">{error}</span>}
    </div>
  );
}
