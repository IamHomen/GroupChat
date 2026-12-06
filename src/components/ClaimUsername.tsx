"use client";

import { FormEvent, useState } from "react";
import { claimUsername } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import { useAuth } from "@/context/AuthContext";

/** Shown when a signed-in user has no username yet (e.g. sign-up was interrupted). */
export default function ClaimUsername() {
  const { user, refreshProfile, logout } = useAuth();
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError("");
    setBusy(true);
    try {
      await claimUsername(user.uid, username);
      await refreshProfile();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="center">
      <form className="auth-solo auth-form" onSubmit={onSubmit}>
        <h2>Pick a username</h2>
        <p className="muted">Friends use it to invite you to their groups.</p>

        <label className="field">
          Username
          <input
            className="input"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="alex_99"
            autoCapitalize="none"
            required
          />
          <span className="field-hint">3–20 characters: letters, numbers or underscores.</span>
        </label>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button className="btn btn-primary btn-block" disabled={busy}>
          {busy ? "Saving…" : "Continue"}
        </button>
        <button type="button" className="btn btn-quiet btn-block" onClick={() => logout()}>
          Sign out
        </button>
      </form>
    </div>
  );
}
