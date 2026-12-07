"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  getEffectiveStatusText,
  useLiveUserProfile,
  useMyGroups,
  useMyInvites,
  usePresenceHeartbeat,
} from "@/lib/hooks";
import {
  acceptInvite,
  createGroup,
  deleteInvite,
  markAllGroupsRead,
  toggleUserBookmark,
  updateProfileDetails,
  updateUserPreferences,
} from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import { requestDesktopNotificationPermission } from "@/lib/soundAndNotify";
import Avatar from "./Avatar";
import {
  BellIcon,
  BookmarkIcon,
  BubbleIcon,
  CheckDoubleIcon,
  CloseIcon,
  CrownIcon,
  HomeIcon,
  LogoutIcon,
  PlusIcon,
  SparkleIcon,
  TrashIcon,
  UsersIcon,
} from "./icons";

type NavTab = "chats" | "invites" | "rooms" | "saved";

const STATUS_PRESETS: Array<{ label: string; ttlMinutes: number | null }> = [
  { label: "Online", ttlMinutes: null },
  { label: "Reading Manga", ttlMinutes: 60 },
  { label: "In a Match", ttlMinutes: 30 },
  { label: "AFK", ttlMinutes: 15 },
];

export default function Sidebar() {
  const { user, profile, refreshProfile, logout } = useAuth();
  const liveProfile = useLiveUserProfile(user?.uid);
  const activeProfile = liveProfile ?? profile;

  usePresenceHeartbeat(user?.uid);

  const router = useRouter();
  const params = useParams<{ groupId?: string }>();
  const { groups, loading } = useMyGroups(user?.uid);
  const invites = useMyInvites(user?.uid);

  const [activeTab, setActiveTab] = useState<NavTab>("chats");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showProBanner, setShowProBanner] = useState(false);

  const [editingProfile, setEditingProfile] = useState(false);
  const [bioDraft, setBioDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState("Online");
  const [ttlMinutes, setTtlMinutes] = useState<number | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const bookmarks = activeProfile?.bookmarks ?? [];
  const prefs = activeProfile?.preferences ?? {};
  const soundEnabled = prefs.soundEnabled !== false;
  const notificationsEnabled = !!prefs.notificationsEnabled;
  const doNotDisturb = !!prefs.doNotDisturb;

  const effectiveStatus = activeProfile ? getEffectiveStatusText(activeProfile) : "Online";

  const visibleGroups = useMemo(() => {
    if (activeTab === "rooms") {
      return groups.filter((g) => g.memberIds.length > 2);
    }
    return groups;
  }, [groups, activeTab]);

  const unreadGroups = useMemo(() => {
    const lastReadMap = activeProfile?.lastRead ?? {};
    return groups.filter((g) => {
      if (g.id === params.groupId) return false;
      if (!g.lastMessageAt || !g.lastMessageSender) return false;
      if (g.lastMessageSender === activeProfile?.username) return false;
      const seen = lastReadMap[g.id];
      if (!seen) return true;
      return g.lastMessageAt.toMillis() > seen.toMillis();
    });
  }, [groups, activeProfile, params.groupId]);

  const unreadCount = unreadGroups.length;

  function openProfileEditor() {
    setBioDraft(activeProfile?.bio ?? "Chat · Connect · Share");
    setStatusDraft(effectiveStatus);
    setTtlMinutes(null);
    setEditingProfile((v) => !v);
    setError("");
  }

  async function onSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    setError("");
    try {
      const expiresAt = ttlMinutes ? Date.now() + ttlMinutes * 60_000 : null;
      await updateProfileDetails(user.uid, {
        bio: bioDraft,
        statusText: statusDraft,
        statusExpiresAtMs: expiresAt,
      });
      await refreshProfile();
      setEditingProfile(false);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSavingProfile(false);
    }
  }

  async function onToggleSound() {
    if (!user) return;
    try {
      await updateUserPreferences(user.uid, { soundEnabled: !soundEnabled });
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onToggleDnd() {
    if (!user) return;
    try {
      await updateUserPreferences(user.uid, { doNotDisturb: !doNotDisturb });
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onToggleNotifications() {
    if (!user) return;
    try {
      if (!notificationsEnabled) {
        const perm = await requestDesktopNotificationPermission();
        if (perm !== "granted") {
          setError("Browser notification permission was not granted.");
          return;
        }
      }
      await updateUserPreferences(user.uid, {
        notificationsEnabled: !notificationsEnabled,
      });
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function onMarkAllRead() {
    if (!user || unreadGroups.length === 0) return;
    try {
      await markAllGroupsRead(
        user.uid,
        unreadGroups.map((g) => g.id)
      );
    } catch (err) {
      setError(friendlyError(err));
    }
  }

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
        <div className="brand-block">
          <span className="brand-logo" aria-hidden="true">
            <BubbleIcon width={22} height={22} />
          </span>
          <div>
            <h1 className="side-title">PulseChat</h1>
            <p className="brand-tagline">Chat · Connect · Share · v6</p>
          </div>
        </div>
      </header>

      <div className="side-cta-wrap">
        <button
          type="button"
          className="btn btn-primary btn-block new-chat-cta"
          onClick={() => {
            setCreating((v) => !v);
            setError("");
          }}
          aria-expanded={creating}
        >
          {creating ? <CloseIcon width={18} height={18} /> : <SparkleIcon width={18} height={18} />}
          {creating ? "Cancel" : "New Chat"}
        </button>
      </div>

      <nav className="side-nav" aria-label="Primary navigation">
        <Link
          href="/chat"
          className={`nav-link ${!params.groupId && activeTab === "chats" ? "active" : ""}`}
          onClick={() => setActiveTab("chats")}
        >
          <HomeIcon width={18} height={18} />
          <span>Home</span>
        </Link>

        <button
          type="button"
          className={`nav-link ${activeTab === "chats" && params.groupId ? "active" : ""}`}
          onClick={() => setActiveTab("chats")}
        >
          <BubbleIcon width={18} height={18} />
          <span className="grow">Chats</span>
          {unreadCount > 0 ? (
            <span className="nav-pill alert" title="Unread rooms">
              {unreadCount}
            </span>
          ) : (
            groups.length > 0 && <span className="nav-pill">{groups.length}</span>
          )}
        </button>

        <button
          type="button"
          className={`nav-link ${activeTab === "rooms" ? "active" : ""}`}
          onClick={() => setActiveTab("rooms")}
        >
          <UsersIcon width={18} height={18} />
          <span className="grow">Crew Rooms</span>
        </button>

        <button
          type="button"
          className={`nav-link ${activeTab === "saved" ? "active" : ""}`}
          onClick={() => setActiveTab("saved")}
        >
          <BookmarkIcon width={18} height={18} filled={activeTab === "saved"} />
          <span className="grow">Saved</span>
          {bookmarks.length > 0 && <span className="nav-pill">{bookmarks.length}</span>}
        </button>

        <button
          type="button"
          className={`nav-link ${activeTab === "invites" ? "active" : ""}`}
          onClick={() => setActiveTab("invites")}
        >
          <BellIcon width={18} height={18} />
          <span className="grow">Invites</span>
          {invites.length > 0 && <span className="nav-pill alert">{invites.length}</span>}
        </button>
      </nav>

      <div className="side-body">
        {creating && (
          <form className="new-form" onSubmit={onCreate}>
            <input
              className="input input-compact"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Group or room name…"
              aria-label="Group name"
              maxLength={60}
            />
            <button className="btn btn-primary btn-sm">
              <PlusIcon width={16} height={16} />
              Create
            </button>
          </form>
        )}

        {error && (
          <p className="error side-note" role="alert">
            {error}
          </p>
        )}

        {activeTab === "saved" ? (
          <div className="section-block grow">
            <div className="section-label">Saved Messages ({bookmarks.length})</div>
            {bookmarks.length === 0 ? (
              <p className="muted small side-note">
                Click the bookmark icon on any message bubble to save notes, links, or code snippets here.
              </p>
            ) : (
              <ul className="bookmark-list">
                {bookmarks.map((bm) => (
                  <li key={bm.id} className="bookmark-card">
                    <div className="bookmark-card-top">
                      <Link
                        href={`/chat/${bm.groupId}`}
                        className="bookmark-room-link grow"
                        onClick={() => setActiveTab("chats")}
                      >
                        {bm.groupName} · @{bm.senderUsername}
                      </Link>
                      {user && (
                        <button
                          type="button"
                          className="btn btn-quiet icon-btn"
                          title="Remove bookmark"
                          aria-label="Remove bookmark"
                          onClick={() => void toggleUserBookmark(user.uid, bookmarks, bm)}
                        >
                          <TrashIcon />
                        </button>
                      )}
                    </div>
                    <Link
                      href={`/chat/${bm.groupId}`}
                      className="bookmark-snippet"
                      onClick={() => setActiveTab("chats")}
                    >
                      {bm.text}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            {invites.length > 0 && (
              <div className="section-block">
                <div className="section-label">Pending Invites</div>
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
              </div>
            )}

            <div className="section-block grow">
              <div className="section-label-row">
                <span className="section-label">
                  {activeTab === "rooms" ? "Crew Rooms (3+)" : "Your Rooms"}
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="mark-read-btn"
                    title="Mark all rooms as read"
                    onClick={() => void onMarkAllRead()}
                  >
                    <CheckDoubleIcon />
                    <span>Mark read</span>
                  </button>
                )}
              </div>

              {loading ? (
                <p className="muted small side-note">Loading chats…</p>
              ) : visibleGroups.length === 0 ? (
                <p className="muted small side-note">
                  No chats yet. Click <strong>New Chat</strong> to create a room or ask a friend to invite you.
                </p>
              ) : (
                <ul className="group-list">
                  {visibleGroups.map((g) => {
                    const active = g.id === params.groupId;
                    const lastReadAt = activeProfile?.lastRead?.[g.id];
                    const isUnread =
                      !active &&
                      !!g.lastMessageAt &&
                      !!g.lastMessageText &&
                      g.lastMessageSender !== activeProfile?.username &&
                      (!lastReadAt || g.lastMessageAt.toMillis() > lastReadAt.toMillis());

                    return (
                      <li key={g.id}>
                        <Link
                          href={`/chat/${g.id}`}
                          className={`${active ? "group-item active" : "group-item"} ${
                            isUnread ? "unread" : ""
                          }`}
                          aria-current={active ? "page" : undefined}
                        >
                          <Avatar name={g.name} size={40} square />
                          <span className="grow min-w-0">
                            <span className="group-name" style={{ display: "block" }}>
                              {g.name}
                            </span>
                            <span className="group-sub" style={{ display: "block" }}>
                              {g.lastMessageText
                                ? `${
                                    g.lastMessageSender === activeProfile?.username
                                      ? "You"
                                      : `@${g.lastMessageSender}`
                                  }: ${g.lastMessageText}`
                                : `${g.memberIds.length} member${g.memberIds.length === 1 ? "" : "s"}`}
                            </span>
                          </span>
                          {isUnread ? (
                            <span className="unread-badge" title="New messages">
                              NEW
                            </span>
                          ) : (
                            <span className="status-dot" title="Active room" />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        )}

        <div className="promo-card">
          <div className="promo-top">
            <span className="promo-crown">
              <CrownIcon width={16} height={16} />
            </span>
            <div>
              <div className="promo-title">Neon v6 Suite</div>
              <div className="promo-sub">R2 media, threads &amp; alerts</div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setShowProBanner((v) => !v)}
            >
              {showProBanner ? "Active" : "Try"}
            </button>
          </div>
          {showProBanner && (
            <p className="promo-note">
              Upload images directly to Cloudflare R2, open side threads, track live presence, and tune sound or desktop alerts.
            </p>
          )}
        </div>
      </div>

      {editingProfile && (
        <form className="profile-editor-card" onSubmit={onSaveProfile}>
          <div className="profile-editor-head">
            <span>Edit Profile &amp; Alerts</span>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => setEditingProfile(false)}
            >
              Close
            </button>
          </div>
          <label className="field">
            <span className="small">Status</span>
            <div className="status-preset-row">
              {STATUS_PRESETS.map((st) => (
                <button
                  key={st.label}
                  type="button"
                  className={`status-chip ${statusDraft === st.label ? "active" : ""}`}
                  onClick={() => {
                    setStatusDraft(st.label);
                    setTtlMinutes(st.ttlMinutes);
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </label>
          <label className="field">
            <span className="small">Auto-clear duration</span>
            <div className="status-preset-row">
              {[
                { m: null, label: "Permanent" },
                { m: 30, label: "30m" },
                { m: 60, label: "1h" },
                { m: 120, label: "2h" },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`status-chip ${ttlMinutes === opt.m ? "active" : ""}`}
                  onClick={() => setTtlMinutes(opt.m)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </label>
          <label className="field">
            <span className="small">Bio</span>
            <input
              className="input input-compact"
              value={bioDraft}
              onChange={(e) => setBioDraft(e.target.value)}
              placeholder="Write a short bio…"
              maxLength={160}
            />
          </label>
          <div className="pref-toggles-row">
            <button
              type="button"
              className={`status-chip ${soundEnabled ? "active" : ""}`}
              onClick={() => void onToggleSound()}
            >
              {soundEnabled ? "🔊 Sound On" : "🔇 Sound Off"}
            </button>
            <button
              type="button"
              className={`status-chip ${notificationsEnabled ? "active" : ""}`}
              onClick={() => void onToggleNotifications()}
            >
              {notificationsEnabled ? "🔔 Desktop On" : "🔕 Desktop Off"}
            </button>
            <button
              type="button"
              className={`status-chip ${doNotDisturb ? "active" : ""}`}
              onClick={() => void onToggleDnd()}
            >
              {doNotDisturb ? "⛔ DND On" : "DND Off"}
            </button>
          </div>
          <button className="btn btn-primary btn-sm btn-block" disabled={savingProfile}>
            {savingProfile ? "Saving…" : "Save Profile"}
          </button>
        </form>
      )}

      <footer className="side-foot">
        <button
          type="button"
          className="me-profile-btn grow"
          onClick={openProfileEditor}
          title="Click to edit bio, status & alert prefs"
        >
          <Avatar name={activeProfile?.username ?? "?"} size={36} />
          <div className="grow me-meta">
            <div className="me-name">@{activeProfile?.username}</div>
            <div className="me-status">
              ● {doNotDisturb ? "Do Not Disturb" : effectiveStatus}
            </div>
          </div>
        </button>
        <button className="btn btn-quiet icon-btn" onClick={() => logout()} aria-label="Sign out">
          <LogoutIcon />
        </button>
      </footer>
    </aside>
  );
}
