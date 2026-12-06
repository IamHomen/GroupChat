"use client";

import Link from "next/link";
import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useGroup, useMessages } from "@/lib/hooks";
import { sendMessage } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import MembersPanel from "./MembersPanel";

function formatTime(ts: { toDate: () => Date } | null) {
  if (!ts) return "";
  return ts.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function ChatRoom({ groupId }: { groupId: string }) {
  const { profile } = useAuth();
  const { group, status } = useGroup(groupId);
  const messages = useMessages(status === "ok" ? groupId : undefined);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [showPanel, setShowPanel] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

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

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  if (status === "loading") return <div className="empty muted">Loading…</div>;

  if (status === "denied" || !group || !profile) {
    return (
      <div className="empty">
        <h2>Group unavailable</h2>
        <p className="muted">
          This group doesn&apos;t exist, or you haven&apos;t been invited to it.
        </p>
        <Link href="/chat" className="btn">
          Back
        </Link>
      </div>
    );
  }

  return (
    <div className="room">
      <section className="room-main">
        <header className="room-head">
          <Link href="/chat" className="btn ghost small back">
            ←
          </Link>
          <div className="grow">
            <strong>{group.name}</strong>
            <div className="muted small">
              {group.memberIds.length} member{group.memberIds.length === 1 ? "" : "s"} · private
            </div>
          </div>
          <button className="btn small" onClick={() => setShowPanel((v) => !v)}>
            {showPanel ? "Close" : "Members"}
          </button>
        </header>

        <div className="messages">
          {messages.length === 0 && (
            <p className="muted center-text">No messages yet. Say hi 👋</p>
          )}
          {messages.map((m, i) => {
            const mine = m.senderId === profile.uid;
            const showName = i === 0 || messages[i - 1].senderId !== m.senderId;
            return (
              <div key={m.id} className={mine ? "msg mine" : "msg"}>
                {showName && !mine && <div className="msg-name">@{m.senderUsername}</div>}
                <div className="bubble">
                  <span className="msg-text">{m.text}</span>
                  <span className="msg-time">{formatTime(m.createdAt)}</span>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {error && <p className="error pad">{error}</p>}

        <form className="composer" onSubmit={onSubmit}>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Write a message…  (Enter to send, Shift+Enter for new line)"
            rows={1}
            maxLength={2000}
          />
          <button className="btn primary" disabled={!text.trim()}>
            Send
          </button>
        </form>
      </section>

      {showPanel && (
        <MembersPanel group={group} me={profile} onClose={() => setShowPanel(false)} />
      )}
    </div>
  );
}
