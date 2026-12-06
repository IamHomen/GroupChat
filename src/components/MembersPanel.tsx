"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { Group, UserProfile } from "@/lib/types";
import { useGroupInvites, useMembers } from "@/lib/hooks";
import { deleteInvite, leaveGroup, sendInvite } from "@/lib/db";
import { friendlyError } from "@/lib/errors";

interface Props {
  group: Group;
  me: UserProfile;
  onClose: () => void;
}

export default function MembersPanel({ group, me, onClose }: Props) {
  const router = useRouter();
  const isOwner = group.ownerId === me.uid;
  const members = useMembers(group.memberIds);
  const pending = useGroupInvites(isOwner ? group.id : undefined, me.uid);

  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function onInvite(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const sent = await sendInvite(group, me, username);
      setUsername("");
      setNotice(`Invitation sent to @${sent}.`);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCancel(inviteId: string) {
    setError("");
    try {
      await deleteInvite(inviteId);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onLeave() {
    if (!confirm(`Leave "${group.name}"? You'll need a new invite to rejoin.`)) return;
    try {
      await leaveGroup(group.id, me.uid);
      router.push("/chat");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <aside className="panel">
      <header className="panel-head">
        <strong>Members</strong>
        <button className="btn ghost small" onClick={onClose}>
          ✕
        </button>
      </header>

      <ul className="list">
        {members.map((m) => (
          <li key={m.uid} className="member">
            <span className="avatar small">{m.username.slice(0, 1).toUpperCase()}</span>
            <span>@{m.username}</span>
            {m.uid === group.ownerId && <span className="badge">owner</span>}
            {m.uid === me.uid && <span className="muted small">(you)</span>}
          </li>
        ))}
      </ul>

      {isOwner && (
        <>
          <h4>Invite by username</h4>
          <form className="row" onSubmit={onInvite}>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="@username"
              required
            />
            <button className="btn primary small" disabled={busy}>
              Invite
            </button>
          </form>
          {notice && <p className="success">{notice}</p>}

          {pending.length > 0 && (
            <>
              <h4>Pending invitations</h4>
              <ul className="list">
                {pending.map((p) => (
                  <li key={p.id} className="member">
                    <span className="grow">@{p.toUsername}</span>
                    <button className="btn ghost small" onClick={() => onCancel(p.id)}>
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {error && <p className="error">{error}</p>}

      {!isOwner && (
        <button className="btn danger" onClick={onLeave}>
          Leave group
        </button>
      )}
    </aside>
  );
}
