"use client";

import Link from "next/link";
import {
  FormEvent,
  Fragment,
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { useGroup, useMessages } from "@/lib/hooks";
import { sendMessage } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import type { Message } from "@/lib/types";
import Avatar from "./Avatar";
import MembersPanel from "./MembersPanel";
import { BackIcon, SendIcon, UsersIcon } from "./icons";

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
  const { group, status } = useGroup(groupId);
  const messages = useMessages(status === "ok" ? groupId : undefined);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [showPanel, setShowPanel] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Grow the input with its content, up to a limit.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  useEffect(() => {
    if (!showPanel) return;
    const onKey = (e: { key: string }) => {
      if (e.key === "Escape") setShowPanel(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPanel]);

  async function send() {
    if (!profile || !text.trim()) return;
    const value = text;
    setText("");
    setError("");
    try {
      await sendMessage(groupId, profile, value);
    } catch (err) {
      setText(value);
      setError(friendlyError(err));
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send();
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  if (status === "loading") return <div className="empty muted">Loading…</div>;

  if (status === "denied" || !group || !profile) {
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

  return (
    <div className="room">
      <section className="room-main">
        <header className="room-head">
          <Link href="/chat" className="btn btn-quiet icon-btn back" aria-label="Back to chats">
            <BackIcon />
          </Link>
          <Avatar name={group.name} size={40} square />
          <div className="grow">
            <div className="room-title">{group.name}</div>
            <div className="muted small">
              {memberCount} member{memberCount === 1 ? "" : "s"} · invite only
            </div>
          </div>
          <button
            className="btn btn-quiet"
            onClick={() => setShowPanel((v) => !v)}
            aria-expanded={showPanel}
          >
            <UsersIcon />
            Members
          </button>
        </header>

        <div className="messages">
          {messages.length === 0 && (
            <div className="messages-empty">
              <h3>It&apos;s quiet in here</h3>
              <p className="muted">Send the first message to get things going.</p>
            </div>
          )}

          {messages.map((m, i) => {
            const date = toDate(m);
            const prev = messages[i - 1];
            const next = messages[i + 1];
            const newDay = !prev || dayKey(toDate(prev)) !== dayKey(date);
            const joinsPrev = !!prev && !newDay && prev.senderId === m.senderId;
            const joinsNext =
              !!next && next.senderId === m.senderId && dayKey(toDate(next)) === dayKey(date);
            const mine = m.senderId === profile.uid;

            const cls = [
              "msg",
              mine ? "mine" : "theirs",
              joinsPrev ? "joins-prev" : "",
              joinsNext ? "joins-next" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <Fragment key={m.id}>
                {newDay && (
                  <div className="day">
                    <span>{dayLabel(date)}</span>
                  </div>
                )}
                <div className={cls}>
                  {!mine && (
                    <div className="msg-slot">
                      {!joinsNext && <Avatar name={m.senderUsername} size={32} />}
                    </div>
                  )}
                  <div className="msg-body">
                    {!mine && !joinsPrev && <div className="msg-name">@{m.senderUsername}</div>}
                    <div className="bubble">
                      <span className="bubble-text">{m.text}</span>
                      <span className="bubble-time">{formatTime(date)}</span>
                    </div>
                  </div>
                </div>
              </Fragment>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {error && (
          <p className="error composer-error" role="alert">
            {error}
          </p>
        )}

        <form className="composer" onSubmit={onSubmit}>
          <div className="composer-box">
            <textarea
              ref={inputRef}
              className="composer-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={`Message ${group.name}`}
              aria-label="Message"
              rows={1}
              maxLength={2000}
            />
            <button className="send-btn" disabled={!text.trim()} aria-label="Send message">
              <SendIcon />
            </button>
          </div>
        </form>
      </section>

      {showPanel && (
        <>
          <div className="scrim" onClick={() => setShowPanel(false)} aria-hidden="true" />
          <MembersPanel group={group} me={profile} onClose={() => setShowPanel(false)} />
        </>
      )}
    </div>
  );
}
