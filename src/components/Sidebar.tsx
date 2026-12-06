"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMyGroups, useMyInvites } from "@/lib/hooks";
import { acceptInvite, createGroup, deleteInvite } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import Avatar from "./Avatar";
import { CloseIcon, LogoutIcon, PlusIcon } from "./icons";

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
      <header className="side-head">
        <h1 className="side-title">Chats</h1>
        <button
          className="btn btn-quiet icon-btn"
          onClick={() => {
            setCreating((v) => !v);
            setError("");
          }}
          aria-label={creating ? "Cancel new group" : "New group"}
          aria-expanded={creating}
        >
          {creating ? <CloseIcon /> : <PlusIcon />}
        </button>
      </header>

      <div className="side-body">
        {creating && (
          <form className="new-form" onSubmit={onCreate}>
            <input
              className="input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group name"
              aria-label="Group name"
              maxLength={60}
            />
            <button className="btn btn-primary">Create group</button>
          </form>
        )}

        {error && (
          <p className="error side-note" role="alert">
            {error}
          </p>
        )}

        {invites.length > 0 && (
          <ul className="invites" aria-label="Invitations">
            {invites.map((inv) => (
              <li key={inv.id} className="invite-card">
                <strong>{inv.groupName}</strong>
                <span className="small">@{inv.fromUsername} invited you</span>
                <div className="invite-actions">
                  <button
                    className="btn btn-primary btn-sm"
                    disabled={busyId === inv.id}
                    onClick={() => onAccept(inv.id)}
                  >
                    Join
                  </button>
                  <button
                    className="btn btn-quiet btn-sm"
                    disabled={busyId === inv.id}
                    onClick={() => onDecline(inv.id)}
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {loading ? (
          <p className="muted small side-note">Loading chats…</p>
        ) : groups.length === 0 ? (
          <p className="muted side-note">
            No chats yet. Create a group, or ask a friend to invite you.
          </p>
        ) : (
          <ul className="group-list">
            {groups.map((g) => {
              const active = g.id === params.groupId;
              return (
                <li key={g.id}>
                  <Link
                    href={`/chat/${g.id}`}
                    className={active ? "group-item active" : "group-item"}
                    aria-current={active ? "page" : undefined}
                  >
                    <Avatar name={g.name} size={44} square />
                    <span className="grow">
                      <span className="group-name" style={{ display: "block" }}>
                        {g.name}
                      </span>
                      <span className="group-sub">
                        {g.memberIds.length} member{g.memberIds.length === 1 ? "" : "s"}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="side-foot">
        <Avatar name={profile?.username ?? "?"} size={36} />
        <span className="grow me-name">@{profile?.username}</span>
        <button className="btn btn-quiet icon-btn" onClick={() => logout()} aria-label="Sign out">
          <LogoutIcon />
        </button>
      </footer>
    </aside>
  );
}
