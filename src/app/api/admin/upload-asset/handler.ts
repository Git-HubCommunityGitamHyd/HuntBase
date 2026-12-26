import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";
import { requireAdmin, type SessionResolver } from "@/lib/auth/session";
import { imageTypes, maxImageBytes, uuidPattern, type AssetType } from "@/lib/branding";
import { storeAsset } from "@/db/assets";

const bodyLimit = maxImageBytes + 64 * 1024;

function failure(status: number, message: string) {
  return NextResponse.json({ success: false, message }, { status });
}

// Limit streamed requests too, before the multipart parser buffers the body.
async function readForm(request: NextRequest) {
  if (!request.body || Number(request.headers.get("content-length")) > bodyLimit) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > bodyLimit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), { headers: request.headers }).formData();
}

async function decode(file: File, kind: AssetType) {
  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = bytes.subarray(0, 12).toString("hex");
  const format = signature.startsWith("89504e470d0a1a0a") ? "png"
    : signature.startsWith("ffd8ff") ? "jpeg"
    : /^52494646.{8}57454250$/.test(signature) ? "webp" : null;
  if (!format || file.type !== "image/" + format) return null;

  const image = sharp(bytes, { limitInputPixels: 16_000_000, failOn: "warning" });
  const metadata = await image.metadata();
  if (metadata.format !== format || (metadata.pages ?? 1) !== 1) return null;
  const width = kind === "logo" ? 1024 : 2400;
  // Full decode + fresh encoding discards metadata, filenames and trailing payloads.
  return image.rotate().resize({ width, height: 1024, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 }).toBuffer();
}

export async function uploadAsset(request: NextRequest, resolve?: SessionResolver, store = storeAsset) {
  try {
    const auth = await requireAdmin(request, resolve);
    if (auth instanceof NextResponse) return auth;
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") return failure(403, "Cross-origin upload denied.");
    if (!/^multipart\/form-data\s*;/i.test(request.headers.get("content-type") ?? "")) {
      return failure(415, "Expected multipart form data.");
    }
    const form = await readForm(request).catch(() => undefined);
    if (form === undefined) return failure(400, "Malformed upload.");
    if (!form) return failure(413, "Upload exceeds the 5 MiB file limit.");
    if (form.getAll("file").length !== 1 || form.getAll("asset_type").length > 1 ||
        form.getAll("organization_id").length > 1 ||
        [...form.keys()].some(key => !["file", "asset_type", "organization_id"].includes(key))) {
      return failure(400, "Expected one branding image.");
    }

    // Preserve explicit superadmin targeting. Club admins never choose the owner.
    const target = form.get("organization_id");
    const owner = auth.role === "super_admin" ? target ?? auth.organizationId : auth.organizationId;
    if (typeof owner !== "string" || !uuidPattern.test(owner) || (target !== null && target !== owner)) {
      return failure(403, "Invalid organization for this session.");
    }

    const file = form.get("file");
    const kind = form.get("asset_type") ?? "logo";
    if (kind !== "logo" && kind !== "banner") return failure(400, "Choose logo or banner.");
    if (!(file instanceof File) || !file.size) return failure(400, "Select a non-empty image.");
    if (file.size > maxImageBytes) return failure(413, "Image exceeds 5 MiB.");
    if (!imageTypes.includes(file.type)) return failure(415, "Choose a PNG, JPEG or WebP image.");
    const data = await decode(file, kind).catch(() => null);
    if (!data) return failure(422, "Invalid image. Choose a static PNG, JPEG or WebP up to 16 megapixels.");

    const id = await store(owner, kind, data);
    if (!id) return failure(404, "Organization not found.");
    return NextResponse.json({ success: true, publicUrl: "/api/assets/" + id });
  } catch {
    return failure(500, "Upload failed. Please try again.");
  }
}
