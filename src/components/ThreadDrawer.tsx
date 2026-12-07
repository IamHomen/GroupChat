"use client";

import { FormEvent, useMemo, useState } from "react";
import type { Message, UserProfile } from "@/lib/types";
import { sendMessage } from "@/lib/db";
import { friendlyError } from "@/lib/errors";
import Avatar from "./Avatar";
import RichMessageContent from "./RichMessageContent";
import { CloseIcon, SendIcon } from "./icons";

interface Props {
  groupId: string;
  rootMessage: Message;
  allMessages: Message[];
  me: UserProfile;
  isMuted: boolean;
  onClose: () => void;
}

export default function ThreadDrawer({
  groupId,
  rootMessage,
  allMessages,
  me,
  isMuted,
  onClose,
}: Props) {
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const replies = useMemo(
    () => allMessages.filter((m) => m.threadRootId === rootMessage.id),
    [allMessages, rootMessage.id]
  );

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!replyText.trim() || isMuted || sending) return;
    setSending(true);
    setError("");
    try {
      await sendMessage(groupId, me, replyText, {
        threadRootId: rootMessage.id,
        replyTo: {
          messageId: rootMessage.id,
          senderUsername: rootMessage.senderUsername,
          snippet: rootMessage.text.slice(0, 90),
        },
      });
      setReplyText("");
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <aside className="thread-drawer" aria-label="Message thread">
      <header className="panel-head">
        <div>
          <h3>Thread</h3>
          <span className="muted small">
            {replies.length} {replies.length === 1 ? "reply" : "replies"}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-quiet icon-btn"
          onClick={onClose}
          aria-label="Close thread drawer"
        >
          <CloseIcon />
        </button>
      </header>

      <div className="thread-body">
        <div className="thread-root-card">
          <div className="thread-msg-head">
            <Avatar name={rootMessage.senderUsername} size={28} />
            <strong>@{rootMessage.senderUsername}</strong>
          </div>
          <RichMessageContent
            text={rootMessage.text}
            deleted={rootMessage.deleted}
            myUsername={me.username}
            attachment={rootMessage.attachment}
          />
        </div>

        <div className="thread-divider">
          <span>Replies</span>
        </div>

        {replies.length === 0 ? (
          <p className="muted small">No replies yet. Start the thread below.</p>
        ) : (
          <ul className="thread-reply-list">
            {replies.map((r) => (
              <li key={r.id} className="thread-reply-item">
                <div className="thread-msg-head">
                  <Avatar name={r.senderUsername} size={24} />
                  <span className="small">
                    <strong>@{r.senderUsername}</strong>
                  </span>
                </div>
                <RichMessageContent
                  text={r.text}
                  deleted={r.deleted}
                  myUsername={me.username}
                  attachment={r.attachment}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="error composer-error" role="alert">
          {error}
        </p>
      )}

      <form className="thread-composer" onSubmit={handleSendReply}>
        <input
          className="input input-compact grow"
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          placeholder={isMuted ? "You are muted in this room" : "Reply in thread…"}
          disabled={isMuted || sending}
          maxLength={2000}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!replyText.trim() || isMuted || sending}
          aria-label="Send thread reply"
        >
          <SendIcon width={15} height={15} />
        </button>
      </form>
    </aside>
  );
}
