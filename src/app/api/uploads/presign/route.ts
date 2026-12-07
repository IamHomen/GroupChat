import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import crypto from "crypto";

const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_SIZE = 8 * 1024 * 1024;

function getR2Client() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      groupId?: string;
      fileName?: string;
      contentType?: string;
      size?: number;
    };

    const groupId = (body.groupId || "").replace(/[^a-zA-Z0-9_-]/g, "");
    const contentType = body.contentType || "";
    const size = Number(body.size || 0);
    const rawName = body.fileName || "upload.png";

    if (!groupId) {
      return NextResponse.json({ error: "Missing valid groupId." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(contentType)) {
      return NextResponse.json(
        { error: "Only PNG, JPEG, WEBP, and GIF images are allowed." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(size) || size <= 0 || size > MAX_SIZE) {
      return NextResponse.json(
        { error: "File size must be between 1 byte and 8 MB." },
        { status: 400 }
      );
    }

    const bucket = process.env.R2_BUCKET;
    const publicBaseUrl = (process.env.R2_PUBLIC_BASE_URL || "").replace(/\/+$/, "");
    const client = getR2Client();

    if (!client || !bucket || !publicBaseUrl) {
      return NextResponse.json(
        {
          error:
            "Cloudflare R2 environment variables are not configured on the server (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL).",
        },
        { status: 500 }
      );
    }

    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64);
    const id = crypto.randomUUID();
    const key = `rooms/${groupId}/${id}-${safeName}`;

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn: 120 });
    const publicUrl = `${publicBaseUrl}/${key}`;

    return NextResponse.json({ uploadUrl, publicUrl, key });
  } catch (err) {
    console.error("R2 presign error:", err);
    return NextResponse.json(
      { error: "Could not generate R2 presigned URL." },
      { status: 500 }
    );
  }
}
