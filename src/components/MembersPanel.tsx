"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Group, Message, RoomThemeId, UserProfile } from "@/lib/types";
import { getPresenceState, useGroupInvites, useMembers } from "@/lib/hooks";
import {
  deleteGroup,
  deleteInvite,
  kickMemberFromGroup,
  leaveGroup,
  renameGroup,
  sendInvite,
  setGroupSlowMode,
  setGroupTheme,
  toggleMemberMod,
  toggleMemberMute,
  transferGroupOwnership,
} from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import Avatar from "./Avatar";
import { CloseIcon, CopyIcon, EditIcon, TrashIcon } from "./icons";

interface Props {
  group: Group;
  me: UserProfile;
  messages?: Message[];
  onClose: () => void;
}

const ROOM_THEMES: Array<{ id: RoomThemeId; label: string; swatch: string }> = [
  { id: "violet", label: "Violet Pulse", swatch: "#8b5cf6" },
  { id: "cyan", label: "Cyan Surge", swatch: "#06b6d4" },
  { id: "rose", label: "Rose Neon", swatch: "#f43f5e" },
  { id: "emerald", label: "Emerald Glow", swatch: "#10b981" },
  { id: "amber", label: "Amber Spark", swatch: "#f59e0b" },
];

const SLOW_MODES = [
  { sec: 0, label: "Off" },
  { sec: 5, label: "5s" },
  { sec: 15, label: "15s" },
  { sec: 30, label: "30s" },
];

export default function MembersPanel({ group, me, messages = [], onClose }: Props) {
  const router = useRouter();
  const isOwner = group.ownerId === me.uid;
  const isMod = isOwner || (group.modIds ?? []).includes(me.uid);
  const members = useMembers(group.memberIds);
  const pending = useGroupInvites(isOwner ? group.id : undefined, me.uid);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [username, setUsername] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const [renaming, setRenaming] = useState(false);
  const [roomNameDraft, setRoomNameDraft] = useState(group.name);
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const sharedAttachments = useMemo(() => {
    const items: Array<{ id: string; url: string; fileName: string }> = [];
    for (const m of messages) {
      if (m.deleted || !m.attachment?.url) continue;
      items.push({
        id: m.id,
        url: m.attachment.url,
        fileName: m.attachment.fileName || "Image",
      });
    }
    return items.slice(-6).reverse();
  }, [messages]);

  const extractedLinks = useMemo(() => {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const found: string[] = [];
    for (const m of messages) {
      if (m.deleted) continue;
      const matches = m.text.match(urlRegex);
      if (matches) {
        for (const u of matches) {
          if (!found.includes(u)) found.push(u);
        }
      }
    }
    return found.slice(-6).reverse();
  }, [messages]);

  function copyHandle(handle: string) {
    const formatted = `@${handle}`;
    void navigator.clipboard?.writeText(formatted);
    setCopiedHandle(handle);
    setTimeout(() => setCopiedHandle(null), 1600);
  }

  async function onSelectTheme(theme: RoomThemeId) {
    if (!isOwner) return;
    setError("");
    try {
      await setGroupTheme(group.id, theme);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onSelectSlowMode(sec: number) {
    if (!isOwner) return;
    setError("");
    try {
      await setGroupSlowMode(group.id, sec);
      setNotice(sec === 0 ? "Slow mode disabled." : `Slow mode set to ${sec}s.`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onToggleMod(target: UserProfile, makeMod: boolean) {
    setError("");
    try {
      await toggleMemberMod(group.id, target.uid, makeMod);
      setNotice(
        makeMod
          ? `@${target.username} is now a Moderator.`
          : `Removed Moderator from @${target.username}.`
      );
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onToggleMute(target: UserProfile, mute: boolean) {
    setError("");
    try {
      await toggleMemberMute(group.id, target.uid, mute);
      setNotice(mute ? `Muted @${target.username}.` : `Unmuted @${target.username}.`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onKick(target: UserProfile) {
    if (!confirm(`Remove @${target.username} from "${group.name}"?`)) return;
    setError("");
    try {
      await kickMemberFromGroup(group.id, target.uid);
      setNotice(`Removed @${target.username} from room.`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onRename(e: FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await renameGroup(group.id, roomNameDraft);
      setRenaming(false);
      setNotice("Room name updated.");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  async function onTransferOwner(target: UserProfile) {
    if (
      !confirm(
        `Transfer ownership of "${group.name}" to @${target.username}? You will become a regular member.`
      )
    )
      return;
    setError("");
    try {
      await transferGroupOwnership(group.id, target.uid);
      setNotice(`Ownership transferred to @${target.username}.`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onDeleteRoom() {
    if (!confirm(`Permanently delete "${group.name}" for all members?`)) return;
    setError("");
    try {
      await deleteGroup(group.id);
      router.push("/chat");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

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

  const currentTheme = group.theme || "violet";
  const currentSlow = group.slowModeSec ?? 0;

  return (
    <aside className="panel" aria-label="Room details and members">
      <header className="panel-head">
        <h3>Room Info</h3>
        <button className="btn btn-quiet icon-btn" onClick={onClose} aria-label="Close panel">
          <CloseIcon />
        </button>
      </header>

      <div className="panel-body">
        <div className="inspector-hero">
          <div className="inspector-avatar-ring">
            <Avatar name={group.name} size={76} square />
            <span className="inspector-status-badge" aria-hidden="true" />
          </div>

          {renaming ? (
            <form className="rename-inline-form" onSubmit={onRename}>
              <input
                className="input input-compact"
                value={roomNameDraft}
                onChange={(e) => setRoomNameDraft(e.target.value)}
                maxLength={60}
                autoFocus
              />
              <div className="rename-inline-actions">
                <button className="btn btn-primary btn-sm" disabled={busy}>
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => setRenaming(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="inspector-title-row">
              <div className="inspector-title">{group.name}</div>
              {isOwner && (
                <button
                  type="button"
                  className="btn btn-quiet icon-btn"
                  title="Rename room"
                  aria-label="Rename room"
                  onClick={() => {
                    setRoomNameDraft(group.name);
                    setRenaming(true);
                  }}
                >
                  <EditIcon />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="copy-handle-pill"
            onClick={() => copyHandle(me.username)}
            title="Copy your username to share"
          >
            <span>@{me.username}</span>
            <CopyIcon />
            <span className="copy-hint">{copiedHandle === me.username ? "Copied!" : "Copy"}</span>
          </button>

          <p className="inspector-bio">
            {me.bio ||
              `Private neon room · ${messages.length} message${
                messages.length === 1 ? "" : "s"
              } shared`}
          </p>
        </div>

        {isOwner && (
          <section className="panel-section">
            <div className="panel-section-head">
              <h4>Room Theme &amp; Slow Mode</h4>
              <span className="muted small">
                {ROOM_THEMES.find((t) => t.id === currentTheme)?.label}
              </span>
            </div>
            <div className="theme-swatch-row">
              {ROOM_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`theme-swatch-btn ${currentTheme === t.id ? "active" : ""}`}
                  style={{ background: t.swatch }}
                  title={t.label}
                  aria-label={t.label}
                  onClick={() => void onSelectTheme(t.id)}
                />
              ))}
            </div>
            <div className="slow-mode-row">
              <span className="small muted">Slow mode:</span>
              {SLOW_MODES.map((sm) => (
                <button
                  key={sm.sec}
                  type="button"
                  className={`status-chip ${currentSlow === sm.sec ? "active" : ""}`}
                  onClick={() => void onSelectSlowMode(sm.sec)}
                >
                  {sm.label}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="panel-section">
          <div className="panel-section-head">
            <h4>Shared Media (R2)</h4>
            <span className="muted small">{sharedAttachments.length}</span>
          </div>
          {sharedAttachments.length > 0 ? (
            <div className="shared-media-grid">
              {sharedAttachments.map((item) => (
                <a
                  key={item.id}
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="shared-media-thumb-link"
                  title={item.fileName}
                >
                  <img
                    src={item.url}
                    alt={item.fileName}
                    className="shared-media-thumb"
                    loading="lazy"
                  />
                </a>
              ))}
            </div>
          ) : (
            <div className="media-grid-placeholder">
              <div className="media-tile"><span>✨</span></div>
              <div className="media-tile"><span>⚡</span></div>
              <div className="media-tile"><span>💜</span></div>
              <div className="media-tile"><span>🔥</span></div>
              <div className="media-tile"><span>🎮</span></div>
              <div className="media-tile"><span>📚</span></div>
            </div>
          )}
        </section>

        <section className="panel-section">
          <div className="panel-section-head">
            <h4>Shared Links</h4>
            <span className="muted small">{extractedLinks.length}</span>
          </div>
          {extractedLinks.length === 0 ? (
            <p className="muted small">No links shared yet.</p>
          ) : (
            <ul className="link-list">
              {extractedLinks.map((url) => (
                <li key={url}>
                  <a href={url} target="_blank" rel="noreferrer" className="link-card">
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel-section">
          <h4>Members ({group.memberIds.length})</h4>
          <ul>
            {members.map((m) => {
              const memberIsOwner = m.uid === group.ownerId;
              const memberIsMod = (group.modIds ?? []).includes(m.uid);
              const memberIsMuted = (group.mutedIds ?? []).includes(m.uid);
              const canModerate = isMod && !memberIsOwner && m.uid !== me.uid;
              const presence = getPresenceState(m, nowMs);

              return (
                <li key={m.uid} className="member-block-item">
                  <div className="member">
                    <Avatar name={m.username} size={32} />
                    <div className="grow member-meta">
                      <div className="member-name">
                        <span className={`presence-dot is-${presence.state}`} aria-hidden="true" />
                        @{m.username}
                        {m.uid === me.uid ? " (you)" : ""}
                      </div>
                      <div className="member-sub">
                        {memberIsMuted ? "🔇 Muted" : presence.label}
                        {m.bio ? ` · ${m.bio}` : ""}
                      </div>
                    </div>
                    {memberIsOwner ? (
                      <span className="badge">Owner</span>
                    ) : memberIsMod ? (
                      <span className="badge mod-badge">Mod</span>
                    ) : null}
                  </div>

                  {canModerate && (
                    <div className="mod-controls-row">
                      {isOwner && (
                        <>
                          <button
                            type="button"
                            className="mod-mini-btn"
                            onClick={() => void onToggleMod(m, !memberIsMod)}
                          >
                            {memberIsMod ? "Unmod" : "Make Mod"}
                          </button>
                          <button
                            type="button"
                            className="mod-mini-btn"
                            onClick={() => void onTransferOwner(m)}
                          >
                            Owner
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="mod-mini-btn"
                        onClick={() => void onToggleMute(m, !memberIsMuted)}
                      >
                        {memberIsMuted ? "Unmute" : "Mute"}
                      </button>
                      <button
                        type="button"
                        className="mod-mini-btn danger"
                        onClick={() => void onKick(m)}
                      >
                        Kick
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {isOwner ? (
          <section className="panel-section">
            <h4>Invite by username</h4>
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
            <h4>Pending invites</h4>
            <ul>
              {pending.map((p) => (
                <li key={p.id} className="member">
                  <Avatar name={p.toUsername} size={32} />
                  <span className="member-name grow">@{p.toUsername}</span>
                  <button className="btn btn-quiet btn-sm" onClick={() => onCancel(p.id)}>
                    Cancel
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

        {isOwner ? (
          <button className="btn btn-danger btn-block" onClick={() => void onDeleteRoom()}>
            <TrashIcon />
            Delete room
          </button>
        ) : (
          <button className="btn btn-danger btn-block" onClick={() => void onLeave()}>
            Leave group
          </button>
        )}
      </div>
    </aside>
  );
}
