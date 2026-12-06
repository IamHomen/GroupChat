"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMyGroups, useMyInvites } from "@/lib/hooks";
import { acceptInvite, createGroup, deleteInvite } from "@/lib/db";
import { friendlyError } from "@/lib/errors";

export default function Sidebar() {
  const { user, profile, logout } = useAuth();
  const router = useRouter();
  const params = useParams<{ groupId?: string }>();
  const { groups, loading } = useMyGroups(user?.uid);
  const invites = useMyInvites(user?.uid);

  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError("");
    try {
      const id = await createGroup(name, user.uid);
      setName("");
      setCreating(false);
      router.push(`/chat/${id}`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onAccept(inviteId: string) {
    if (!user) return;
    const invite = invites.find((i) => i.id === inviteId);
    if (!invite) return;
    setBusyId(inviteId);
    setError("");
    try {
      await acceptInvite(invite, user.uid);
      router.push(`/chat/${invite.groupId}`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function onDecline(inviteId: string) {
    setBusyId(inviteId);
    setError("");
    try {
      await deleteInvite(inviteId);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <aside className="sidebar">
      <header className="sidebar-head">
        <div>
          <strong>@{profile?.username}</strong>
          <div className="muted small">Signed in</div>
        </div>
        <button className="btn ghost small" onClick={() => logout()}>
          Sign out
        </button>
      </header>

      {invites.length > 0 && (
        <section className="section">
          <h3>Invitations ({invites.length})</h3>
          <ul className="list">
            {invites.map((inv) => (
              <li key={inv.id} className="invite">
                <div>
                  <strong>{inv.groupName}</strong>
                  <div className="muted small">from @{inv.fromUsername}</div>
                </div>
                <div className="row">
                  <button
                    className="btn primary small"
                    disabled={busyId === inv.id}
                    onClick={() => onAccept(inv.id)}
                  >
                    Join
                  </button>
                  <button
                    className="btn ghost small"
                    disabled={busyId === inv.id}
                    onClick={() => onDecline(inv.id)}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section grow">
        <div className="section-head">
          <h3>Your groups</h3>
          <button className="btn small" onClick={() => setCreating((v) => !v)}>
            {creating ? "Cancel" : "+ New"}
          </button>
        </div>

        {creating && (
          <form className="row" onSubmit={onCreate}>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name"
              maxLength={60}
            />
            <button className="btn primary small">Create</button>
          </form>
        )}

        {error && <p className="error">{error}</p>}

        {loading ? (
          <p className="muted small">Loading…</p>
        ) : groups.length === 0 ? (
          <p className="muted small">No groups yet. Create one or ask for an invite.</p>
        ) : (
          <ul className="list">
            {groups.map((g) => (
              <li key={g.id}>
                <Link
                  href={`/chat/${g.id}`}
                  className={g.id === params.groupId ? "group-link active" : "group-link"}
                >
                  <span className="avatar">{g.name.slice(0, 1).toUpperCase()}</span>
                  <span className="group-name">{g.name}</span>
                  <span className="muted small">{g.memberIds.length}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </aside>
  );
}
