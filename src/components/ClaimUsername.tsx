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
      <form className="card auth-card" onSubmit={onSubmit}>
        <h1>Pick a username</h1>
        <p className="muted">Others will use it to invite you to groups.</p>
        <label>
          Username
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. alex_99"
            required
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Saving…" : "Continue"}
        </button>
        <button type="button" className="btn ghost" onClick={() => logout()}>
          Sign out
        </button>
      </form>
    </div>
  );
}
