import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { replaceAsset } from "@/db/assets";
import { invalidInput, isId } from "@/lib/requests";
import type { NextRequest } from "next/server";
import { uploadAsset } from "./handler";

export function POST(request: NextRequest) {
  return uploadAsset(request);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const site = request.headers.get("sec-fetch-site");
  const body = await request.json().catch(() => null);
  if (!body || !["logo", "banner"].includes(body.asset_type)) return invalidInput();
  const owner = auth.role === "super_admin" ? body.organization_id : auth.organizationId;
  if (
    !isId(owner) ||
    (body.organization_id && body.organization_id !== owner) ||
    (site && !["none", "same-origin"].includes(site))
  )
    return NextResponse.json({ success: false }, { status: 403 });
  const removed = await replaceAsset(owner, body.asset_type, null);
  return NextResponse.json({ success: !!removed }, { status: removed ? 200 : 404 });
}
