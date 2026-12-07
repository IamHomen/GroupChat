"use client";

import type { AttachmentMeta } from "./types";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

export function validateAttachmentFile(file: File): string | null {
  if (!ALLOWED_MIME.has(file.type)) {
    return "Unsupported image type. Use PNG, JPEG, WEBP, or GIF.";
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return "Image must be under 8 MB.";
  }
  return null;
}

export async function uploadImageToR2(
  groupId: string,
  file: File
): Promise<AttachmentMeta> {
  const validationError = validateAttachmentFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const res = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      groupId,
      fileName: file.name,
      contentType: file.type,
      size: file.size,
    }),
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || "Failed to request R2 upload URL.");
  }

  const { uploadUrl, publicUrl, key } = (await res.json()) as {
    uploadUrl: string;
    publicUrl: string;
    key: string;
  };

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
    },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error("Direct upload to Cloudflare R2 failed. Check bucket CORS.");
  }

  return {
    url: publicUrl,
    key,
    mimeType: file.type,
    size: file.size,
    fileName: file.name,
  };
}
