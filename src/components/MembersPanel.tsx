"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import type { Group, UserProfile } from "@/lib/types";
import { useGroupInvites, useMembers } from "@/lib/hooks";
import { deleteInvite, leaveGroup, sendInvite } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import Avatar from "./Avatar";
import { CloseIcon } from "./icons";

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
      setNotice(`Invite sent to @${sent}.`);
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
    <aside className="panel" aria-label="Members">
      <header className="panel-head">
        <h3>Members</h3>
        <button className="btn btn-quiet icon-btn" onClick={onClose} aria-label="Close members">
          <CloseIcon />
        </button>
      </header>

      <div className="panel-body">
        <section className="panel-section">
          <h4>In this group ({group.memberIds.length})</h4>
          <ul>
            {members.map((m) => (
              <li key={m.uid} className="member">
                <Avatar name={m.username} size={32} />
                <span className="member-name">
                  @{m.username}
                  {m.uid === me.uid ? " (you)" : ""}
                </span>
                {m.uid === group.ownerId && <span className="badge">Owner</span>}
              </li>
            ))}
          </ul>
        </section>

        {isOwner ? (
          <section className="panel-section">
            <h4>Invite someone</h4>
            <form className="invite-form" onSubmit={onInvite}>
              <label className="prefix-field">
                <span aria-hidden="true">@</span>
                <input
                  className="bare"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="username"
                  aria-label="Username to invite"
                  autoCapitalize="none"
                  required
                />
              </label>
              <button className="btn btn-primary" disabled={busy}>
                {busy ? "Sending…" : "Send invite"}
              </button>
            </form>
            {notice && <p className="success">{notice}</p>}
          </section>
        ) : (
          <p className="muted small">Only the group owner can invite people.</p>
        )}

        {isOwner && pending.length > 0 && (
          <section className="panel-section">
            <h4>Waiting for a reply</h4>
            <ul>
              {pending.map((p) => (
                <li key={p.id} className="member">
                  <Avatar name={p.toUsername} size={32} />
                  <span className="member-name grow">@{p.toUsername}</span>
                  <button className="btn btn-quiet btn-sm" onClick={() => onCancel(p.id)}>
                    Cancel invite
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {!isOwner && (
          <button className="btn btn-danger btn-block" onClick={onLeave}>
            Leave group
          </button>
        )}
      </div>
    </aside>
  );
}
