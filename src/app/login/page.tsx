"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  deleteUser,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { auth } from "@/lib/firebase";
import { claimUsername, validateUsername } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import { useAuth } from "@/context/AuthContext";
import { BubbleIcon } from "@/components/icons";

function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, profile, loading, refreshProfile } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const rawNext = searchParams.get("next") || "";
  const safeNext =
    rawNext.startsWith("/chat") && !rawNext.startsWith("//") ? rawNext : "/chat";

  useEffect(() => {
    if (!loading && user && profile) router.replace(safeNext);
  }, [loading, user, profile, router, safeNext]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "signup") {
        const name = validateUsername(username);
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        try {
          await claimUsername(cred.user.uid, name);
        } catch (err) {
          await deleteUser(cred.user);
          throw err;
        }
        await refreshProfile();
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <section className="stage">
        <div className="stage-brand">
          <span className="stage-mark">
            <BubbleIcon width={20} height={20} />
          </span>
          PulseChat
        </div>

        <div>
          <h1 className="stage-title">Private rooms for your people.</h1>
          <p className="stage-sub">
            Create a group, invite friends by username, and keep the conversation
            with the people you chose.
          </p>
        </div>

        <div className="demo" aria-hidden="true">
          <div className="demo-ticket">
            <span>
              <strong>@maya</strong> invited you to Sunday plans
            </span>
            <span className="demo-chip">Join</span>
          </div>
          <div className="demo-row">
            <span className="demo-avatar">M</span>
            <span className="demo-bubble">Sunday at 4? I&apos;ll bring the speakers.</span>
          </div>
          <div className="demo-row mine">
            <span className="demo-bubble">I&apos;m on snacks.</span>
          </div>
        </div>

        <span className="at-glyph" aria-hidden="true">
          @
        </span>
      </section>

      <section className="auth-panel">
        <form className="auth-form" onSubmit={onSubmit}>
          <h2>{mode === "signup" ? "Create your account" : "Welcome back"}</h2>

          <div className="seg" role="tablist" aria-label="Account">
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={mode === "signin"}
              onClick={() => setMode("signin")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              className="seg-btn"
              aria-selected={mode === "signup"}
              onClick={() => setMode("signup")}
            >
              Create account
            </button>
          </div>

          {mode === "signup" && (
            <label className="field">
              Username
              <input
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alex_99"
                autoComplete="username"
                autoCapitalize="none"
                required
              />
              <span className="field-hint">
                3–20 characters: letters, numbers or underscores. Friends use it to invite you.
              </span>
            </label>
          )}

          <label className="field">
            Email
            <input
              className="input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <label className="field">
            Password
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              minLength={6}
              required
            />
          </label>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="center muted">Loading…</div>}>
      <LoginInner />
    </Suspense>
  );
}
