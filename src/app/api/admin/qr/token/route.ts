import { runtimeOrigin } from "@/lib/admin/app-origin";
import { invalidInput, isId } from "@/lib/requests";
import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { clues, events, qrCodes } from "@/db/schema";
import { generateQRToken } from "@/lib/utils/helpers";
import { requireAdmin } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const clueId = request.nextUrl.searchParams.get("clue_id");
    if (clueId !== null && !isId(clueId)) return invalidInput();
    if (!clueId) return NextResponse.json({ success: false, message: "Clue ID is required" }, { status: 400 });

    const [clue] = await db
      .select({ id: clues.id, eventId: clues.eventId, organizationId: events.organizationId })
      .from(clues)
      .innerJoin(events, eq(events.id, clues.eventId))
      .where(eq(clues.id, clueId))
      .limit(1);

    if (!clue) return NextResponse.json({ success: false, message: "Clue not found" }, { status: 404 });

    if (auth.role !== "super_admin" && auth.organizationId !== clue.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You do not have permission to view tokens for this event" },
        { status: 403 }
      );
    }

    const [existing] = await db.select({ qrToken: qrCodes.qrToken }).from(qrCodes).where(and(eq(qrCodes.clueId, clueId),eq(qrCodes.eventId,clue.eventId),eq(qrCodes.isFake,false))).limit(1);
    return NextResponse.json({
      success: true,
      origin: runtimeOrigin(),
      token: existing?.qrToken ?? generateQRToken(),
      exists: !!existing,
      message: existing ? undefined : "Preview token generated (not saved to database)",
    });
  } catch (error) {
    console.error("QR token error:", error);
    return NextResponse.json({ success: false, message: "An error occurred" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  const body = await request.json().catch(() => null);
  if (!isId(body?.clue_id) || body.confirm !== true) return invalidInput();
  return db.transaction(async tx => {
    const [event] = await tx.select({id:events.id,org:events.organizationId,started:events.huntStartedAt,status:events.huntStatus})
      .from(events).innerJoin(clues,eq(clues.eventId,events.id)).where(eq(clues.id,body.clue_id)).for("update",{of:events});
    if (!event || auth.role !== "super_admin" && event.org !== auth.organizationId)
      return NextResponse.json({success:false},{status:403});
    if (event.started || event.status === "completed") return NextResponse.json({success:false,message:"Hunt already initialized"},{status:409});
    const [updated] = await tx.update(qrCodes).set({qrToken:generateQRToken()})
      .where(and(eq(qrCodes.eventId,event.id),eq(qrCodes.clueId,body.clue_id),eq(qrCodes.isFake,false))).returning({id:qrCodes.id});
    return NextResponse.json({success:!!updated,message:updated ? "Re-export the ZIP before distributing codes" : "Generate codes first"},{status:updated ? 200 : 409});
  });
}
