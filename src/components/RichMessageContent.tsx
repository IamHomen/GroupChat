"use client";

import { Fragment, useState } from "react";
import type { AttachmentMeta } from "@/lib/types";
import { CheckIcon, CloseIcon, CopyIcon } from "./icons";

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  function onCopy() {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="code-block-wrap">
      <div className="code-block-head">
        <span className="code-lang">{lang || "snippet"}</span>
        <button
          type="button"
          className="code-copy-btn"
          onClick={onCopy}
          aria-label="Copy code snippet"
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="code-block-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function InlineFormattedText({
  text,
  myUsername,
}: {
  text: string;
  myUsername?: string;
}) {
  const tokenRegex = /(`[^`\n]+`|https?:\/\/[^\s]+|@[a-z0-9_]{3,20})/gi;
  const parts = text.split(tokenRegex);

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
          return (
            <code key={idx} className="inline-code">
              {part.slice(1, -1)}
            </code>
          );
        }
        if (/^https?:\/\//i.test(part)) {
          return (
            <a
              key={idx}
              href={part}
              target="_blank"
              rel="noreferrer"
              className="msg-link"
            >
              {part}
            </a>
          );
        }
        if (/^@[a-z0-9_]{3,20}$/i.test(part)) {
          const isMe =
            myUsername && part.slice(1).toLowerCase() === myUsername.toLowerCase();
          return (
            <span
              key={idx}
              className={`mention-chip ${isMe ? "is-me" : ""}`}
            >
              {part}
            </span>
          );
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </>
  );
}

export default function RichMessageContent({
  text,
  deleted,
  myUsername,
  attachment,
}: {
  text: string;
  deleted?: boolean;
  myUsername?: string;
  attachment?: AttachmentMeta | null;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);

  if (deleted) {
    return <span className="bubble-text is-deleted">{text}</span>;
  }

  const showImage =
    !!attachment &&
    typeof attachment.url === "string" &&
    attachment.mimeType?.startsWith("image/");

  const isCaptionPlaceholder =
    showImage &&
    text.trim() === `📷 ${attachment?.fileName || "Image attachment"}`;

  const fenceRegex = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
  const segments: Array<
    { type: "text"; value: string } | { type: "code"; lang: string; value: string }
  > = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: text.slice(lastIndex, match.index) });
    }
    segments.push({
      type: "code",
      lang: match[1] || "",
      value: match[2].replace(/\n$/, ""),
    });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({ type: "text", value: text.slice(lastIndex) });
  }

  const renderedText = isCaptionPlaceholder ? null : segments.length === 0 ? (
    <span className="bubble-text">
      <InlineFormattedText text={text} myUsername={myUsername} />
    </span>
  ) : (
    <div className="bubble-rich-body">
      {segments.map((seg, i) =>
        seg.type === "code" ? (
          <CodeBlock key={i} lang={seg.lang} code={seg.value} />
        ) : (
          <span key={i} className="bubble-text">
            <InlineFormattedText text={seg.value} myUsername={myUsername} />
          </span>
        )
      )}
    </div>
  );

  return (
    <div className="rich-msg-stack">
      {showImage && attachment && (
        <>
          <button
            type="button"
            className="r2-image-btn"
            onClick={() => setLightboxOpen(true)}
            title="View full image"
          >
            <img
              src={attachment.url}
              alt={attachment.fileName || "Uploaded room image"}
              className="r2-inline-img"
              loading="lazy"
            />
          </button>
          {lightboxOpen && (
            <div
              className="r2-lightbox"
              role="dialog"
              aria-modal="true"
              aria-label={attachment.fileName || "Image preview"}
              onClick={() => setLightboxOpen(false)}
            >
              <div
                className="r2-lightbox-card"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="r2-lightbox-head">
                  <span className="small">
                    {attachment.fileName || "Attachment"} (
                    {Math.max(1, Math.round(attachment.size / 1024))} KB)
                  </span>
                  <button
                    type="button"
                    className="btn btn-quiet icon-btn"
                    onClick={() => setLightboxOpen(false)}
                    aria-label="Close image preview"
                  >
                    <CloseIcon width={16} height={16} />
                  </button>
                </div>
                <img
                  src={attachment.url}
                  alt={attachment.fileName || "Full size preview"}
                  className="r2-lightbox-img"
                />
              </div>
            </div>
          )}
        </>
      )}
      {renderedText}
    </div>
  );
}
