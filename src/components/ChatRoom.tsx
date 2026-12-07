"use client";

import Link from "next/link";
import {
  ChangeEvent,
  ClipboardEvent,
  FormEvent,
  Fragment,
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import {
  useGroup,
  useLiveUserProfile,
  useMembers,
  useMessages,
  useMyGroups,
} from "@/lib/hooks";
import {
  editMessageText,
  markGroupRead,
  sendMessage,
  setPinnedMessage,
  setRoomTyping,
  softDeleteMessage,
  toggleMessageReaction,
  toggleUserBookmark,
  voteOnPoll,
} from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import { uploadImageToR2, validateAttachmentFile } from "@/lib/r2";
import { playMessageCue, showDesktopNotification } from "@/lib/soundAndNotify";
import type { AttachmentMeta, Message, PollData, ReplyReference } from "@/lib/types";
import Avatar from "./Avatar";
import MembersPanel from "./MembersPanel";
import RichMessageContent from "./RichMessageContent";
import ThreadDrawer from "./ThreadDrawer";
import {
  BackIcon,
  BarChartIcon,
  BookmarkIcon,
  CheckDoubleIcon,
  CloseIcon,
  CodeIcon,
  EditIcon,
  ForwardIcon,
  GiftIcon,
  ImageIcon,
  MoreVerticalIcon,
  PhoneIcon,
  PinIcon,
  ReplyIcon,
  SearchIcon,
  SendIcon,
  SmileIcon,
  TrashIcon,
  UsersIcon,
  VideoIcon,
} from "./icons";

const QUICK_EMOJIS = ["🔥", "😂", "⚡", "💜", "👋", "👍", "✨", "🎉"];
const REACTION_CHOICES = ["🔥", "😂", "💜", "👍", "⚡"];

const toDate = (m: Message) => (m.createdAt ? m.createdAt.toDate() : new Date());
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayLabel(d: Date) {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(d) === dayKey(today)) return "Today";
  if (dayKey(d) === dayKey(yesterday)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
}

const formatTime = (d: Date) =>
  d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function ChatRoom({ groupId }: { groupId: string }) {
  const { profile } = useAuth();
  const liveProfile = useLiveUserProfile(profile?.uid);
  const activeProfile = liveProfile ?? profile;

  const { group, status } = useGroup(groupId);
  const { groups: myGroups } = useMyGroups(activeProfile?.uid);
  const members = useMembers(group?.memberIds ?? []);
  const { messages, loadOlder, hasMore } = useMessages(status === "ok" ? groupId : undefined);

  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [showPanel, setShowPanel] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [mentionsOnly, setMentionsOnly] = useState(false);
  const [showEmojiBar, setShowEmojiBar] = useState(false);
  const [pickerMsgId, setPickerMsgId] = useState<string | null>(null);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyReference | null>(null);
  const [activeThreadRoot, setActiveThreadRoot] = useState<Message | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [lastSentAtMs, setLastSentAtMs] = useState<number>(0);

  const [enteredLastReadMs, setEnteredLastReadMs] = useState<number | null>(null);
  const [showJumpLatest, setShowJumpLatest] = useState(false);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [pollMultiple, setPollMultiple] = useState(false);

  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  const messagesBoxRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevLenRef = useRef<number>(0);
  const lastTypingSentRef = useRef<number>(0);

  const isOwner = !!group && !!activeProfile && group.ownerId === activeProfile.uid;
  const isMod =
    !!group &&
    !!activeProfile &&
    (isOwner || (group.modIds ?? []).includes(activeProfile.uid));
  const isMuted =
    !!group &&
    !!activeProfile &&
    !isOwner &&
    (group.mutedIds ?? []).includes(activeProfile.uid);

  const slowModeSec = !isMod ? (group?.slowModeSec ?? 0) : 0;
  const slowRemainingSec =
    slowModeSec > 0 && lastSentAtMs > 0
      ? Math.max(0, Math.ceil((lastSentAtMs + slowModeSec * 1000 - nowMs) / 1000))
      : 0;

  const bookmarks = activeProfile?.bookmarks ?? [];

  useEffect(() => {
    setEnteredLastReadMs(null);
    setActiveThreadRoot(null);
    prevLenRef.current = 0;
  }, [groupId]);

  useEffect(() => {
    if (enteredLastReadMs === null && activeProfile?.lastRead && groupId in activeProfile.lastRead) {
      const ts = activeProfile.lastRead[groupId];
      setEnteredLastReadMs(ts ? ts.toMillis() : 0);
    }
  }, [enteredLastReadMs, activeProfile?.lastRead, groupId]);

  useEffect(() => {
    const iv = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    };
  }, [pendingPreviewUrl]);

  const remoteTypers = useMemo(() => {
    if (!group?.typing || !activeProfile) return [];
    return Object.entries(group.typing)
      .filter(
        ([uid, entry]) =>
          uid !== activeProfile.uid &&
          entry &&
          typeof entry.updatedAtMs === "number" &&
          nowMs - entry.updatedAtMs < 6500
      )
      .map(([, entry]) => entry.username);
  }, [group?.typing, activeProfile, nowMs]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return members
      .filter((m) => m.username.toLowerCase().startsWith(q))
      .slice(0, 6);
  }, [mentionQuery, members]);

  const myMentionCount = useMemo(() => {
    if (!activeProfile) return 0;
    const tag = `@${activeProfile.username.toLowerCase()}`;
    return messages.filter(
      (m) => !m.deleted && m.text.toLowerCase().includes(tag)
    ).length;
  }, [messages, activeProfile]);

  const filteredMessages = useMemo(() => {
    let list = messages;
    if (mentionsOnly && activeProfile) {
      const tag = `@${activeProfile.username.toLowerCase()}`;
      list = list.filter((m) => !m.deleted && m.text.toLowerCase().includes(tag));
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        m.senderUsername.toLowerCase().includes(q) ||
        (m.attachment?.fileName && m.attachment.fileName.toLowerCase().includes(q)) ||
        (m.poll && m.poll.question.toLowerCase().includes(q))
    );
  }, [messages, searchQuery, mentionsOnly, activeProfile]);

  const unreadDividerMsgId = useMemo(() => {
    if (enteredLastReadMs === null || !activeProfile) return null;
    for (const m of filteredMessages) {
      if (m.senderId === activeProfile.uid) continue;
      const createdMs = m.createdAt ? m.createdAt.toMillis() : 0;
      if (createdMs > enteredLastReadMs) {
        return m.id;
      }
    }
    return null;
  }, [enteredLastReadMs, filteredMessages, activeProfile]);

  useEffect(() => {
    if (status === "ok" && activeProfile?.uid && groupId) {
      void markGroupRead(activeProfile.uid, groupId).catch(() => {});
    }
  }, [status, activeProfile?.uid, groupId, messages.length]);

  useEffect(() => {
    if (status !== "ok" || !activeProfile || !groupId || isMuted) return;
    const hasText = text.trim().length > 0;
    if (!hasText) {
      if (lastTypingSentRef.current > 0) {
        lastTypingSentRef.current = 0;
        void setRoomTyping(groupId, activeProfile.uid, activeProfile.username, false).catch(
          () => {}
        );
      }
      return;
    }

    const now = Date.now();
    if (now - lastTypingSentRef.current > 2500) {
      lastTypingSentRef.current = now;
      void setRoomTyping(groupId, activeProfile.uid, activeProfile.username, true).catch(
        () => {}
      );
    }

    const idleTimer = setTimeout(() => {
      lastTypingSentRef.current = 0;
      void setRoomTyping(groupId, activeProfile.uid, activeProfile.username, false).catch(
        () => {}
      );
    }, 4500);

    return () => clearTimeout(idleTimer);
  }, [text, status, activeProfile, groupId, isMuted]);

  useEffect(() => {
    if (messages.length > prevLenRef.current) {
      const diff = messages.length - prevLenRef.current;
      if (prevLenRef.current > 0 && diff > 0 && activeProfile && group) {
        const latest = messages[messages.length - 1];
        if (latest && latest.senderId !== activeProfile.uid && !latest.deleted) {
          const prefs = activeProfile.preferences ?? {};
          const dnd = !!prefs.doNotDisturb;
          const isMention = latest.text
            .toLowerCase()
            .includes(`@${activeProfile.username.toLowerCase()}`);

          if (!dnd) {
            if (prefs.soundEnabled !== false) {
              playMessageCue(isMention ? "mention" : "message");
            }
            if (prefs.notificationsEnabled) {
              showDesktopNotification(
                isMention
                  ? `Mention in ${group.name} (@${latest.senderUsername})`
                  : `${group.name} · @${latest.senderUsername}`,
                latest.text,
                `msg-${latest.id}`
              );
            }
          }
        }
      }

      if (diff <= 5 || prevLenRef.current === 0) {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }
    }
    prevLenRef.current = messages.length;
  }, [messages, activeProfile, group]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  useEffect(() => {
    if (!actionToast) return;
    const t = setTimeout(() => setActionToast(""), 2400);
    return () => clearTimeout(t);
  }, [actionToast]);

  useEffect(() => {
    if (!highlightedId) return;
    const t = setTimeout(() => setHighlightedId(null), 1800);
    return () => clearTimeout(t);
  }, [highlightedId]);

  useEffect(() => {
    const onKey = (e: { key: string }) => {
      if (e.key === "Escape") {
        if (activeThreadRoot) setActiveThreadRoot(null);
        else if (mentionQuery !== null) setMentionQuery(null);
        else if (forwardMsg) setForwardMsg(null);
        else if (pollOpen) setPollOpen(false);
        else if (editingMsgId) setEditingMsgId(null);
        else if (pickerMsgId) setPickerMsgId(null);
        else if (replyTarget) setReplyTarget(null);
        else if (searchOpen) setSearchOpen(false);
        else if (showEmojiBar) setShowEmojiBar(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    activeThreadRoot,
    mentionQuery,
    forwardMsg,
    pollOpen,
    editingMsgId,
    pickerMsgId,
    replyTarget,
    searchOpen,
    showEmojiBar,
  ]);

  function handleMessagesScroll() {
    const box = messagesBoxRef.current;
    if (!box) return;
    const distanceFromBottom = box.scrollHeight - box.scrollTop - box.clientHeight;
    setShowJumpLatest(distanceFromBottom > 220);
  }

  function stageAttachmentFile(file: File) {
    const errMsg = validateAttachmentFile(file);
    if (errMsg) {
      setError(errMsg);
      return;
    }
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setError("");
    setPendingFile(file);
    setPendingPreviewUrl(URL.createObjectURL(file));
    inputRef.current?.focus();
  }

  function clearPendingAttachment() {
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setPendingFile(null);
    setPendingPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function onFileInputChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) stageAttachmentFile(file);
  }

  function onComposerPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          stageAttachmentFile(file);
          return;
        }
      }
    }
  }

  function handleComposerChange(val: string) {
    setText(val);
    const cursor = inputRef.current?.selectionStart ?? val.length;
    const beforeCursor = val.slice(0, cursor);
    const match = beforeCursor.match(/(?:^|\s)@([a-z0-9_]*)$/i);
    if (match) {
      setMentionQuery(match[1]);
    } else {
      setMentionQuery(null);
    }
  }

  function applyMention(username: string) {
    const cursor = inputRef.current?.selectionStart ?? text.length;
    const beforeCursor = text.slice(0, cursor);
    const afterCursor = text.slice(cursor);
    const replaced = beforeCursor.replace(/(^|\s)@[a-z0-9_]*$/i, `$1@${username} `);
    setText(replaced + afterCursor);
    setMentionQuery(null);
    inputRef.current?.focus();
  }

  function jumpToMessage(messageId: string) {
    const el = document.getElementById(`msg-${messageId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedId(messageId);
    } else {
      setActionToast("Original message is further up — click Load earlier messages");
    }
  }

  function startReply(msg: Message) {
    setReplyTarget({
      messageId: msg.id,
      senderUsername: msg.senderUsername,
      snippet: msg.poll
        ? `Poll: ${msg.poll.question}`
        : msg.attachment
        ? `📷 ${msg.attachment.fileName || "Image"}`
        : msg.text.slice(0, 90),
    });
    inputRef.current?.focus();
  }

  function startEdit(msg: Message) {
    setEditingMsgId(msg.id);
    setEditDraft(msg.text);
    setPickerMsgId(null);
  }

  async function saveEdit(msgId: string) {
    try {
      await editMessageText(groupId, msgId, editDraft);
      setEditingMsgId(null);
      setActionToast("Message updated");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleSoftDelete(msg: Message) {
    if (!confirm("Remove this message for everyone in the room?")) return;
    try {
      await softDeleteMessage(groupId, msg.id);
      setActionToast("Message removed");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleToggleBookmark(msg: Message) {
    if (!activeProfile || !group) return;
    try {
      const added = await toggleUserBookmark(activeProfile.uid, bookmarks, {
        id: `${groupId}_${msg.id}`,
        groupId,
        groupName: group.name,
        messageId: msg.id,
        senderUsername: msg.senderUsername,
        text: (msg.poll ? `Poll: ${msg.poll.question}` : msg.text).slice(0, 240),
        savedAtMs: Date.now(),
      });
      setActionToast(added ? "Saved to bookmarks" : "Removed from bookmarks");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handlePin(msg: Message) {
    if (!isMod || !activeProfile) return;
    try {
      const alreadyPinned = group?.pinnedMessage?.messageId === msg.id;
      await setPinnedMessage(
        groupId,
        alreadyPinned
          ? null
          : {
              messageId: msg.id,
              text: (msg.poll ? `Poll: ${msg.poll.question}` : msg.text).slice(0, 140),
              senderUsername: msg.senderUsername,
              pinnedBy: activeProfile.username,
            }
      );
      setActionToast(alreadyPinned ? "Announcement unpinned" : "Pinned to room banner");
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleForwardToRoom(targetGroupId: string, targetGroupName: string) {
    if (!activeProfile || !group || !forwardMsg) return;
    setError("");
    try {
      await sendMessage(targetGroupId, activeProfile, forwardMsg.text, {
        attachment: forwardMsg.attachment ?? null,
        forwardedFrom: {
          groupId: group.id,
          groupName: group.name,
          senderUsername: forwardMsg.senderUsername,
        },
      });
      setForwardMsg(null);
      setActionToast(`Forwarded to ${targetGroupName}`);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleCreatePoll(e: FormEvent) {
    e.preventDefault();
    if (!activeProfile || isMuted || slowRemainingSec > 0) return;
    const q = pollQuestion.trim();
    const cleanedOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!q) {
      setError("Enter a poll question.");
      return;
    }
    if (cleanedOpts.length < 2) {
      setError("Add at least 2 poll options.");
      return;
    }
    const poll: PollData = {
      question: q.slice(0, 180),
      allowMultiple: pollMultiple,
      options: cleanedOpts.slice(0, 6).map((label, idx) => ({
        id: `opt_${idx}_${Date.now()}`,
        label: label.slice(0, 80),
        voterIds: [],
      })),
    };
    setError("");
    try {
      await sendMessage(groupId, activeProfile, q, { poll });
      setLastSentAtMs(Date.now());
      setPollQuestion("");
      setPollOptions(["", ""]);
      setPollMultiple(false);
      setPollOpen(false);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleVote(msgId: string, optionId: string) {
    if (!activeProfile || isMuted) return;
    try {
      await voteOnPoll(groupId, msgId, activeProfile.uid, optionId);
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  async function handleToggleReaction(msg: Message, emoji: string) {
    if (!activeProfile) return;
    const usersForEmoji = msg.reactions?.[emoji] ?? [];
    const alreadyReacted = usersForEmoji.includes(activeProfile.uid);
    setPickerMsgId(null);
    try {
      await toggleMessageReaction(
        groupId,
        msg.id,
        activeProfile.uid,
        emoji,
        alreadyReacted
      );
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  function insertSnippet(snippet: string) {
    setText((prev) => (prev ? `${prev} ${snippet}` : snippet));
    inputRef.current?.focus();
  }

  function insertCodeFence() {
    const block = "```ts\n// code here\n```";
    setText((prev) => (prev ? `${prev}\n${block}` : block));
    inputRef.current?.focus();
  }

  async function send() {
    if (!activeProfile || isMuted || slowRemainingSec > 0 || uploadingMedia) return;
    const hasText = !!text.trim();
    const hasFile = !!pendingFile;
    if (!hasText && !hasFile) return;

    const value = text;
    const fileToUpload = pendingFile;
    const currentReply = replyTarget;

    setText("");
    setMentionQuery(null);
    setReplyTarget(null);
    setError("");
    setShowEmojiBar(false);
    lastTypingSentRef.current = 0;

    try {
      let attachment: AttachmentMeta | null = null;
      if (fileToUpload) {
        setUploadingMedia(true);
        attachment = await uploadImageToR2(groupId, fileToUpload);
        clearPendingAttachment();
      }

      await sendMessage(groupId, activeProfile, value, {
        replyTo: currentReply,
        attachment,
      });
      setLastSentAtMs(Date.now());
      void setRoomTyping(groupId, activeProfile.uid, activeProfile.username, false).catch(
        () => {}
      );
    } catch (err) {
      setText(value);
      setReplyTarget(currentReply);
      setError(friendlyError(err));
    } finally {
      setUploadingMedia(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      if (mentionCandidates.length > 0 && mentionQuery !== null) {
        e.preventDefault();
        applyMention(mentionCandidates[0].username);
        return;
      }
      e.preventDefault();
      void send();
    }
  }

  if (status === "loading") return <div className="empty muted">Loading…</div>;

  if (status === "denied" || !group || !activeProfile) {
    return (
      <div className="empty">
        <h2>Group not available</h2>
        <p className="muted">
          This group doesn&apos;t exist, or you haven&apos;t been invited to it yet.
        </p>
        <Link href="/chat" className="btn btn-outline">
          Back to chats
        </Link>
      </div>
    );
  }

  const memberCount = group.memberIds.length;
  const canSend = (!!text.trim() || !!pendingFile) && slowRemainingSec === 0 && !uploadingMedia;

  return (
    <div className="room" data-theme={group.theme || "violet"}>
      <section className="room-main">
        <header className="room-head">
          <Link href="/chat" className="btn btn-quiet icon-btn back" aria-label="Back to chats">
            <BackIcon />
          </Link>
          <div className="head-avatar-wrap">
            <Avatar name={group.name} size={42} square />
            <span className="head-online-dot" aria-hidden="true" />
          </div>
          <div className="grow">
            <div className="room-title">{group.name}</div>
            <div className="room-sub">
              <span className="online-label">Online</span> · {memberCount} member
              {memberCount === 1 ? "" : "s"}
              {(group.slowModeSec ?? 0) > 0 && (
                <span className="slow-pill"> · Slow mode {group.slowModeSec}s</span>
              )}
            </div>
          </div>

          <div className="head-actions">
            {myMentionCount > 0 && (
              <button
                type="button"
                className={`btn btn-quiet btn-sm mention-filter-btn ${
                  mentionsOnly ? "is-active" : ""
                }`}
                onClick={() => setMentionsOnly((v) => !v)}
                title="Filter messages mentioning you"
              >
                @{myMentionCount}
              </button>
            )}
            <button
              type="button"
              className="btn btn-quiet icon-btn"
              title="Voice huddle"
              aria-label="Voice huddle"
              onClick={() => setActionToast("Voice huddle link copied for this room")}
            >
              <PhoneIcon width={18} height={18} />
            </button>
            <button
              type="button"
              className="btn btn-quiet icon-btn"
              title="Video stage"
              aria-label="Video stage"
              onClick={() => setActionToast("Video stage ready for room members")}
            >
              <VideoIcon width={18} height={18} />
            </button>
            <button
              type="button"
              className={`btn btn-quiet icon-btn ${searchOpen ? "is-active" : ""}`}
              title="Search messages"
              aria-label="Search messages"
              aria-pressed={searchOpen}
              onClick={() => {
                setSearchOpen((v) => !v);
                setSearchQuery("");
              }}
            >
              <SearchIcon width={18} height={18} />
            </button>
            <button
              type="button"
              className={`btn btn-quiet icon-btn ${showPanel ? "is-active" : ""}`}
              title="Toggle room inspector"
              aria-label="Toggle room inspector"
              aria-expanded={showPanel}
              onClick={() => setShowPanel((v) => !v)}
            >
              <MoreVerticalIcon width={18} height={18} />
            </button>
            <button
              type="button"
              className="btn btn-quiet panel-toggle-chip"
              onClick={() => setShowPanel((v) => !v)}
              aria-expanded={showPanel}
            >
              <UsersIcon width={16} height={16} />
              <span>Info</span>
            </button>
          </div>
        </header>

        {group.pinnedMessage && (
          <div className="pinned-banner">
            <button
              type="button"
              className="pinned-jump grow"
              onClick={() => jumpToMessage(group.pinnedMessage!.messageId)}
            >
              <span className="pinned-icon">
                <PinIcon />
              </span>
              <span className="pinned-copy">
                <span className="pinned-label">
                  Pinned by @{group.pinnedMessage.pinnedBy} · @{group.pinnedMessage.senderUsername}
                </span>
                <span className="pinned-text">{group.pinnedMessage.text}</span>
              </span>
            </button>
            {isMod && (
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => void setPinnedMessage(groupId, null)}
                aria-label="Unpin announcement"
              >
                Unpin
              </button>
            )}
          </div>
        )}

        {searchOpen && (
          <div className="search-bar">
            <SearchIcon width={16} height={16} />
            <input
              type="search"
              className="search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search messages, polls, files, or @username…"
              autoFocus
            />
            <span className="muted small">
              {filteredMessages.length}/{messages.length}
            </span>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery("");
              }}
            >
              Clear
            </button>
          </div>
        )}

        {actionToast && (
          <div className="toast-banner" role="status">
            {actionToast}
          </div>
        )}

        {forwardMsg && (
          <div className="forward-modal-bar">
            <div className="forward-modal-head">
              <span>
                Forward message from <strong>@{forwardMsg.senderUsername}</strong> to:
              </span>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => setForwardMsg(null)}
              >
                Cancel
              </button>
            </div>
            <div className="forward-room-chips">
              {myGroups.map((target) => (
                <button
                  key={target.id}
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => void handleForwardToRoom(target.id, target.name)}
                >
                  {target.name}
                  {target.id === groupId ? " (here)" : ""}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          ref={messagesBoxRef}
          className="messages"
          onScroll={handleMessagesScroll}
        >
          {hasMore && !searchQuery && !mentionsOnly && (
            <div className="load-more-wrap">
              <button type="button" className="btn btn-outline btn-sm" onClick={loadOlder}>
                Load earlier messages
              </button>
            </div>
          )}

          {filteredMessages.length === 0 && (
            <div className="messages-empty">
              <h3>
                {searchQuery || mentionsOnly ? "No matching messages" : "It's quiet in here"}
              </h3>
              <p className="muted">
                {searchQuery || mentionsOnly
                  ? "Try clearing your search or mention filter."
                  : "Send the first message, share an R2 image, or launch a poll."}
              </p>
            </div>
          )}

          {filteredMessages.map((m, i) => {
            const date = toDate(m);
            const prev = filteredMessages[i - 1];
            const next = filteredMessages[i + 1];
            const newDay = !prev || dayKey(toDate(prev)) !== dayKey(date);
            const joinsPrev = !!prev && !newDay && prev.senderId === m.senderId;
            const joinsNext =
              !!next && next.senderId === m.senderId && dayKey(toDate(next)) === dayKey(date);
            const mine = m.senderId === activeProfile.uid;
            const isHighlighted = highlightedId === m.id;
            const isBookmarked = bookmarks.some((b) => b.id === `${groupId}_${m.id}`);
            const isEditing = editingMsgId === m.id;
            const senderIsMod = (group.modIds ?? []).includes(m.senderId);
            const senderIsOwner = group.ownerId === m.senderId;
            const showUnreadDivider = unreadDividerMsgId === m.id;

            const reactionEntries = Object.entries(m.reactions ?? {}).filter(
              ([, uids]) => Array.isArray(uids) && uids.length > 0
            );

            const poll = m.poll;
            const uniqueVoters = poll
              ? new Set(poll.options.flatMap((o) => o.voterIds)).size
              : 0;
            const totalVotes = poll
              ? poll.options.reduce((acc, o) => acc + o.voterIds.length, 0)
              : 0;

            const cls = [
              "msg",
              mine ? "mine" : "theirs",
              joinsPrev ? "joins-prev" : "",
              joinsNext ? "joins-next" : "",
              isHighlighted ? "is-highlighted" : "",
            ]
              .filter(Boolean)
              .join(" ");

            const actionCluster = !m.deleted && !isEditing && (
              <div className="msg-actions-cluster">
                <button
                  type="button"
                  className="react-trigger"
                  title="Reply"
                  aria-label="Reply to message"
                  onClick={() => startReply(m)}
                >
                  <ReplyIcon />
                </button>
                {!poll && (
                  <button
                    type="button"
                    className="react-trigger"
                    title="Open thread"
                    aria-label="Open message thread"
                    onClick={() => setActiveThreadRoot(m)}
                  >
                    🧵
                  </button>
                )}
                {!poll && (
                  <button
                    type="button"
                    className="react-trigger"
                    title="Forward to room"
                    aria-label="Forward message"
                    onClick={() => setForwardMsg(m)}
                  >
                    <ForwardIcon />
                  </button>
                )}
                <button
                  type="button"
                  className="react-trigger"
                  title="React"
                  aria-label="React to message"
                  onClick={() => setPickerMsgId((id) => (id === m.id ? null : m.id))}
                >
                  +😊
                </button>
                <button
                  type="button"
                  className={`react-trigger ${isBookmarked ? "is-bookmarked" : ""}`}
                  title={isBookmarked ? "Remove bookmark" : "Save bookmark"}
                  aria-label="Bookmark message"
                  onClick={() => void handleToggleBookmark(m)}
                >
                  <BookmarkIcon filled={isBookmarked} />
                </button>
                {mine && !poll && (
                  <button
                    type="button"
                    className="react-trigger"
                    title="Edit message"
                    aria-label="Edit message"
                    onClick={() => startEdit(m)}
                  >
                    <EditIcon />
                  </button>
                )}
                {mine && (
                  <button
                    type="button"
                    className="react-trigger"
                    title="Remove message"
                    aria-label="Remove message"
                    onClick={() => void handleSoftDelete(m)}
                  >
                    <TrashIcon />
                  </button>
                )}
                {isMod && (
                  <button
                    type="button"
                    className="react-trigger"
                    title="Pin announcement"
                    aria-label="Pin announcement"
                    onClick={() => void handlePin(m)}
                  >
                    <PinIcon />
                  </button>
                )}
              </div>
            );

            return (
              <Fragment key={m.id}>
                {showUnreadDivider && (
                  <div className="unread-divider" role="separator">
                    <span>New messages</span>
                  </div>
                )}
                {newDay && (
                  <div className="day">
                    <span>{dayLabel(date)}</span>
                  </div>
                )}
                <div id={`msg-${m.id}`} className={cls}>
                  {!mine && (
                    <div className="msg-slot">
                      {!joinsNext && <Avatar name={m.senderUsername} size={34} />}
                    </div>
                  )}
                  <div className="msg-body">
                    {!mine && !joinsPrev && (
                      <div className="msg-name">
                        @{m.senderUsername}
                        {senderIsOwner && <span className="role-tag owner">Owner</span>}
                        {!senderIsOwner && senderIsMod && (
                          <span className="role-tag mod">Mod</span>
                        )}
                      </div>
                    )}
                    <div className="msg-row-inner">
                      {mine && actionCluster}
                      <div className="bubble">
                        {m.forwardedFrom && !m.deleted && (
                          <div className="forwarded-tag">
                            <ForwardIcon width={12} height={12} />
                            <span>
                              Forwarded from <strong>{m.forwardedFrom.groupName}</strong> (@
                              {m.forwardedFrom.senderUsername})
                            </span>
                          </div>
                        )}

                        {m.replyTo && !m.deleted && (
                          <button
                            type="button"
                            className="reply-quote"
                            onClick={() => jumpToMessage(m.replyTo!.messageId)}
                          >
                            <span className="reply-quote-author">
                              @{m.replyTo.senderUsername}
                            </span>
                            <span className="reply-quote-snippet">{m.replyTo.snippet}</span>
                          </button>
                        )}

                        {isEditing ? (
                          <div className="inline-edit-box">
                            <textarea
                              className="input input-compact"
                              rows={2}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              maxLength={2000}
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => void saveEdit(m.id)}
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                className="btn btn-quiet btn-sm"
                                onClick={() => setEditingMsgId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : poll && !m.deleted ? (
                          <div className="poll-card">
                            <div className="poll-question">📊 {poll.question}</div>
                            <div className="poll-options">
                              {poll.options.map((opt) => {
                                const voted = opt.voterIds.includes(activeProfile.uid);
                                const pct =
                                  totalVotes > 0
                                    ? Math.round((opt.voterIds.length / totalVotes) * 100)
                                    : 0;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    className={`poll-option-btn ${voted ? "voted" : ""}`}
                                    disabled={isMuted}
                                    onClick={() => void handleVote(m.id, opt.id)}
                                  >
                                    <span
                                      className="poll-fill"
                                      style={{ width: `${pct}%` }}
                                      aria-hidden="true"
                                    />
                                    <span className="poll-opt-label">
                                      {voted ? "✓ " : ""}
                                      {opt.label}
                                    </span>
                                    <span className="poll-opt-stat">
                                      {opt.voterIds.length} ({pct}%)
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="poll-foot">
                              <span>
                                {uniqueVoters} voter{uniqueVoters === 1 ? "" : "s"} ·{" "}
                                {poll.allowMultiple ? "Multiple choice" : "Single choice"}
                              </span>
                              <span className="bubble-time">{formatTime(date)}</span>
                            </div>
                          </div>
                        ) : (
                          <div className="bubble-main-line">
                            <RichMessageContent
                              text={m.text}
                              deleted={m.deleted}
                              myUsername={activeProfile.username}
                              attachment={m.attachment}
                            />
                            <span className="bubble-meta">
                              {!m.deleted && (m.replyCount ?? 0) > 0 && (
                                <button
                                  type="button"
                                  className="thread-count-pill"
                                  onClick={() => setActiveThreadRoot(m)}
                                >
                                  🧵 {m.replyCount} {m.replyCount === 1 ? "reply" : "replies"}
                                </button>
                              )}
                              {m.editedAt && !m.deleted && (
                                <span className="edited-tag">(edited)</span>
                              )}
                              <span className="bubble-time">{formatTime(date)}</span>
                              {mine && (
                                <span className="read-check" aria-label="Sent">
                                  <CheckDoubleIcon />
                                </span>
                              )}
                            </span>
                          </div>
                        )}
                      </div>
                      {!mine && actionCluster}
                    </div>

                    {pickerMsgId === m.id && (
                      <div className="msg-react-bar" role="toolbar" aria-label="Choose reaction">
                        {REACTION_CHOICES.map((em) => (
                          <button
                            key={em}
                            type="button"
                            className="emoji-choice"
                            onClick={() => void handleToggleReaction(m, em)}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}

                    {reactionEntries.length > 0 && (
                      <div className="reaction-pills">
                        {reactionEntries.map(([emoji, uids]) => {
                          const active = uids.includes(activeProfile.uid);
                          return (
                            <button
                              key={emoji}
                              type="button"
                              className={`reaction-pill ${active ? "mine-react" : ""}`}
                              onClick={() => void handleToggleReaction(m, emoji)}
                            >
                              <span>{emoji}</span>
                              <span>{uids.length}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  {mine && (
                    <div className="msg-slot">
                      {!joinsNext && <Avatar name={m.senderUsername} size={34} />}
                    </div>
                  )}
                </div>
              </Fragment>
            );
          })}

          {remoteTypers.length > 0 && (
            <div className="typing-chip" aria-live="polite">
              <span className="typing-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>
                {remoteTypers.map((u) => `@${u}`).join(", ")}{" "}
                {remoteTypers.length === 1 ? "is" : "are"} typing…
              </span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {showJumpLatest && (
          <button
            type="button"
            className="jump-latest-btn"
            onClick={() => {
              bottomRef.current?.scrollIntoView({ behavior: "smooth" });
              setShowJumpLatest(false);
            }}
          >
            ↓ Jump to latest
          </button>
        )}

        {error && (
          <p className="error composer-error" role="alert">
            {error}
          </p>
        )}

        {pendingPreviewUrl && pendingFile && (
          <div className="upload-preview-bar">
            <img
              src={pendingPreviewUrl}
              alt={pendingFile.name}
              className="upload-preview-thumb"
            />
            <div className="grow min-w-0">
              <div className="small">
                <strong>{pendingFile.name}</strong> ·{" "}
                {Math.max(1, Math.round(pendingFile.size / 1024))} KB (Cloudflare R2)
              </div>
              <div className="muted small">Add an optional caption below or send directly.</div>
            </div>
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={clearPendingAttachment}
              disabled={uploadingMedia}
            >
              Remove
            </button>
          </div>
        )}

        {showEmojiBar && (
          <div className="emoji-popover" role="toolbar" aria-label="Quick emojis">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                className="emoji-choice"
                onClick={() => insertSnippet(em)}
              >
                {em}
              </button>
            ))}
          </div>
        )}

        {pollOpen && (
          <form className="poll-creator-card" onSubmit={handleCreatePoll}>
            <div className="poll-creator-head">
              <span>Create Room Poll</span>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => setPollOpen(false)}
              >
                Close
              </button>
            </div>
            <input
              className="input input-compact"
              placeholder="Ask a question…"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              maxLength={180}
              autoFocus
            />
            <div className="poll-creator-opts">
              {pollOptions.map((opt, idx) => (
                <div key={idx} className="poll-opt-input-row">
                  <input
                    className="input input-compact grow"
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) =>
                      setPollOptions((prev) =>
                        prev.map((v, i) => (i === idx ? e.target.value : v))
                      )
                    }
                    maxLength={80}
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      className="btn btn-quiet icon-btn"
                      onClick={() =>
                        setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label="Remove option"
                    >
                      <CloseIcon width={14} height={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <div className="poll-creator-foot">
              {pollOptions.length < 6 && (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={() => setPollOptions((prev) => [...prev, ""])}
                >
                  + Add option
                </button>
              )}
              <label className="poll-multi-toggle">
                <input
                  type="checkbox"
                  checked={pollMultiple}
                  onChange={(e) => setPollMultiple(e.target.checked)}
                />
                <span>Allow multiple</span>
              </label>
              <button className="btn btn-primary btn-sm">Launch Poll</button>
            </div>
          </form>
        )}

        <form className="composer" onSubmit={onSubmit}>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={onFileInputChange}
            className="sr-only-input"
            aria-label="Upload image to Cloudflare R2"
          />

          {mentionCandidates.length > 0 && (
            <div className="mention-popover" role="listbox" aria-label="Mention member">
              {mentionCandidates.map((cand) => (
                <button
                  key={cand.uid}
                  type="button"
                  className="mention-item"
                  onClick={() => applyMention(cand.username)}
                >
                  <Avatar name={cand.username} size={24} />
                  <span className="grow">@{cand.username}</span>
                  <span className="muted small">{cand.statusText || "Online"}</span>
                </button>
              ))}
            </div>
          )}

          {replyTarget && (
            <div className="reply-composer-bar">
              <div className="grow min-w-0">
                <div className="reply-composer-label">
                  Replying to <strong>@{replyTarget.senderUsername}</strong>
                </div>
                <div className="reply-composer-snippet">{replyTarget.snippet}</div>
              </div>
              <button
                type="button"
                className="btn btn-quiet icon-btn"
                aria-label="Cancel reply"
                onClick={() => setReplyTarget(null)}
              >
                <CloseIcon width={16} height={16} />
              </button>
            </div>
          )}

          {isMuted ? (
            <div className="muted-banner">
              You are muted in this room by an owner or moderator.
            </div>
          ) : (
            <div className="composer-box">
              <button
                type="button"
                className="composer-tool"
                aria-label="Toggle emoji bar"
                onClick={() => setShowEmojiBar((v) => !v)}
              >
                <SmileIcon width={20} height={20} />
              </button>
              <textarea
                ref={inputRef}
                className="composer-input"
                value={text}
                onChange={(e) => handleComposerChange(e.target.value)}
                onKeyDown={onKeyDown}
                onPaste={onComposerPaste}
                placeholder={
                  uploadingMedia
                    ? "Uploading to Cloudflare R2…"
                    : slowRemainingSec > 0
                    ? `Slow mode active — wait ${slowRemainingSec}s…`
                    : replyTarget
                    ? `Reply to @${replyTarget.senderUsername}…`
                    : "Type a message, paste an image, @mention, or ```code```…"
                }
                aria-label="Message"
                rows={1}
                maxLength={2000}
              />
              <button
                type="button"
                className="composer-tool"
                title="Create room poll"
                aria-label="Create room poll"
                onClick={() => setPollOpen((v) => !v)}
              >
                <BarChartIcon />
              </button>
              <button
                type="button"
                className="composer-tool"
                title="Insert code block"
                aria-label="Insert code block"
                onClick={insertCodeFence}
              >
                <CodeIcon />
              </button>
              <button
                type="button"
                className="composer-tool"
                title="Upload image via Cloudflare R2"
                aria-label="Upload image via Cloudflare R2"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImageIcon width={19} height={19} />
              </button>
              <button
                type="button"
                className="composer-tool"
                title="Insert celebration"
                aria-label="Insert celebration"
                onClick={() => insertSnippet("🎉")}
              >
                <GiftIcon width={19} height={19} />
              </button>
              <button
                className="send-btn"
                disabled={!canSend}
                title={
                  uploadingMedia
                    ? "Uploading…"
                    : slowRemainingSec > 0
                    ? `Slow mode: ${slowRemainingSec}s`
                    : "Send message"
                }
                aria-label="Send message"
              >
                {slowRemainingSec > 0 ? (
                  <span className="slow-countdown">{slowRemainingSec}s</span>
                ) : (
                  <SendIcon width={18} height={18} />
                )}
              </button>
            </div>
          )}
        </form>
      </section>

      {activeThreadRoot && (
        <ThreadDrawer
          groupId={groupId}
          rootMessage={activeThreadRoot}
          allMessages={messages}
          me={activeProfile}
          isMuted={isMuted}
          onClose={() => setActiveThreadRoot(null)}
        />
      )}

      {showPanel && !activeThreadRoot && (
        <>
          <div className="scrim" onClick={() => setShowPanel(false)} aria-hidden="true" />
          <MembersPanel
            group={group}
            me={activeProfile}
            messages={messages}
            onClose={() => setShowPanel(false)}
          />
        </>
      )}
    </div>
  );
}
