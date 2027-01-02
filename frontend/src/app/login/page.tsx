"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, BookOpen, Fingerprint, LockKeyhole, Mail } from "lucide-react";

import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase";
import "./auth.css";

type AuthMode = "signin" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, configurationError } = useAuth();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!isSupabaseConfigured()) {
      setError(
        "Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to frontend/.env.local first."
      );
      return;
    }

    if (password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }

    setBusy(true);

    try {
      const supabase = getSupabaseBrowserClient();

      if (mode === "signup") {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
          },
        });

        if (signUpError) throw signUpError;

        if (data.session) {
          router.replace("/");
        } else {
          setNotice(
            "Your account has been created. Check your inbox and confirm your email before signing in."
          );
          setMode("signin");
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) throw signInError;
        router.replace("/");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setBusy(false);
    }
  }

  if (loading && !configurationError) {
    return (
      <main className="auth-page">
        <div className="auth-card auth-card-loading">Checking your session…</div>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <div className="auth-ambient auth-ambient-one" />
      <div className="auth-ambient auth-ambient-two" />

      <section className="auth-layout">
        <div className="auth-intro">
          <a className="auth-brand" href="/" aria-label="ScholarFlow home">
            <span className="auth-brand-icon"><BookOpen size={20} /></span>
            <span>ScholarFlow <b>AI</b></span>
          </a>

          <div className="auth-intro-copy">
            <span className="auth-eyebrow">YOUR RESEARCH, IN ONE PLACE</span>
            <h1>Turn research questions into <em>clearer discoveries.</em></h1>
            <p>
              Discover academic literature, investigate papers and keep your
              evidence organised in one secure workspace.
            </p>
          </div>

          <div className="auth-feature-list">
            <div><Fingerprint size={17} /><span>Your research stays with your account</span></div>
            <div><LockKeyhole size={17} /><span>Private workspace with secure sign-in</span></div>
          </div>
          <span className="auth-footer-note">Autonomous Academic Research Intelligence</span>
        </div>

        <div className="auth-card">
          <div className="auth-card-heading">
            <span className="auth-card-kicker">WELCOME TO SCHOLARFLOW</span>
            <h2>{mode === "signin" ? "Sign in to continue" : "Create your account"}</h2>
            <p>
              {mode === "signin"
                ? "Pick up where your research left off."
                : "Create a free account to start your research workspace."}
            </p>
          </div>

          {(configurationError || !isSupabaseConfigured()) && (
            <div className="auth-alert auth-alert-error">
              {configurationError ||
                "Supabase environment variables are missing. Configure the frontend public URL and anon/publishable key."}
            </div>
          )}
          {error && <div className="auth-alert auth-alert-error">{error}</div>}
          {notice && <div className="auth-alert auth-alert-success">{notice}</div>}

          <form className="auth-form" onSubmit={handleSubmit}>
            <label htmlFor="auth-email">Email address</label>
            <div className="auth-input-wrap">
              <Mail size={17} />
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            <label htmlFor="auth-password">Password</label>
            <div className="auth-input-wrap">
              <LockKeyhole size={17} />
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="At least 8 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </div>

            <button
              className="auth-submit"
              type="submit"
              disabled={busy || !isSupabaseConfigured()}
            >
              <span>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create free account"}</span>
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="auth-mode-switch">
            <span>{mode === "signin" ? "New to ScholarFlow?" : "Already have an account?"}</span>
            <button
              type="button"
              onClick={() => {
                setMode(mode === "signin" ? "signup" : "signin");
                setError(null);
                setNotice(null);
              }}
            >
              {mode === "signin" ? "Create account" : "Sign in"}
            </button>
          </div>
          <p className="auth-security-note">
            Your account is free. Your research data is separated by your signed-in account.
          </p>
        </div>
      </section>
    </main>
  );
}
