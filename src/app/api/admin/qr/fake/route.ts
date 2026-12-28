import { runtimeOrigin } from "@/lib/admin/app-origin";
import { validBody, invalidInput, isId } from "@/lib/requests";
import { asc, and, eq } from "drizzle-orm";
import { decoyDestination } from "@/lib/auth/redirects";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, qrCodes, fakeQrScans } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/session";

const apiQr = (q: typeof qrCodes.$inferSelect) => ({
  id: q.id,
  event_id: q.eventId,
  clue_id: q.clueId,
  qr_token: q.qrToken,
  is_fake: q.isFake,
  redirect_url: decoyDestination(q.redirectUrl, process.env.DECOY_HTTPS_HOSTS ?? ""),
  fake_label: q.fakeLabel,
  created_at: q.createdAt.toISOString(),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const eventId = request.nextUrl.searchParams.get("event_id");
    if (eventId !== null && !isId(eventId)) return invalidInput();
    if (!eventId) return NextResponse.json({ success: false, message: "Event ID required" }, { status: 400 });

    const [event] = await db.select().from(events).where(eq(events.id, eventId)).limit(1);
    if (!event) return NextResponse.json({ success: false, message: "Event not found" }, { status: 404 });

    if (auth.role !== "super_admin" && auth.organizationId !== event.organizationId) {
      return NextResponse.json(
        { success: false, message: "Forbidden: You do not have permission to access this event's QR codes" },
        { status: 403 }
      );
    }

    const rows = await db.select().from(qrCodes).where(and(eq(qrCodes.eventId, eventId), eq(qrCodes.isFake, true))).orderBy(asc(qrCodes.createdAt));
    return NextResponse.json({ success: true, origin:runtimeOrigin(), data: rows.map(apiQr) });
  } catch (error) {
    console.error("Fetch fake QRs error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch fake QR codes" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const { event_id, label, redirect_url } = body;
    if (!event_id || !label || !redirect_url) return NextResponse.json({ success: false, message: "Missing required fields" }, { status: 400 });

    return await db.transaction(async tx => {
      const [event] = await tx.select().from(events).where(eq(events.id, event_id)).limit(1).for("update");
      if (!event) return NextResponse.json({ success: false, message: "Event not found" }, { status: 404 });

      if (auth.role !== "super_admin" && auth.organizationId !== event.organizationId) {
        return NextResponse.json(
          { success: false, message: "Forbidden: You do not have permission to create QR codes for this event" },
          { status: 403 }
        );
      }

      if (event.huntStartedAt || event.huntStatus === "completed") return locked();
      if (typeof label !== "string" || !label.trim() || label.length > 100) return invalidInput();
      const destination = decoyDestination(redirect_url, process.env.DECOY_HTTPS_HOSTS ?? "");
      if (!destination) return NextResponse.json({ success: false, message: "Invalid redirect destination" }, { status: 400 });
      const qrToken = `FAKE_${crypto.randomUUID()}`;
      const [row] = await tx.insert(qrCodes).values({ eventId: event_id, qrToken, isFake: true, fakeLabel: label, redirectUrl: destination }).returning();
      return NextResponse.json({ success: true, data: apiQr(row) });
    });
  } catch (error) {
    console.error("Create fake QR error:", error);
    return NextResponse.json({ success: false, message: "Failed to create fake QR code" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (auth instanceof NextResponse) return auth;

    const id = request.nextUrl.searchParams.get("id");
    if (id !== null && !isId(id)) return invalidInput();
    if (!id) return NextResponse.json({ success: false, message: "QR code ID required" }, { status: 400 });

    return await db.transaction(async tx => {
      const [qr] = await tx
        .select({ id: qrCodes.id, eventId: qrCodes.eventId, organizationId: events.organizationId })
        .from(qrCodes)
        .innerJoin(events, eq(events.id, qrCodes.eventId))
        .where(and(eq(qrCodes.id, id), eq(qrCodes.isFake, true)))
        .limit(1);

      if (!qr) return NextResponse.json({ success: false, message: "Fake QR not found" }, { status: 404 });

      if (auth.role !== "super_admin" && auth.organizationId !== qr.organizationId) {
        return NextResponse.json(
          { success: false, message: "Forbidden: You do not have permission to delete this QR code" },
          { status: 403 }
        );
      }

      const [event] = await tx.select().from(events).where(eq(events.id,qr.eventId)).for("update");
      if (!event || event.huntStartedAt || event.huntStatus === "completed") return locked();
      const [scan] = await tx.select().from(fakeQrScans).where(eq(fakeQrScans.qrCodeId,id)).limit(1);
      if (scan) return locked();
      await tx.delete(qrCodes).where(eq(qrCodes.id, id));
      return NextResponse.json({ success: true });
    });
  } catch (error) {
    console.error("Delete fake QR error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete fake QR code" }, { status: 500 });
  }
}
function locked() {
  return NextResponse.json({success:false,message:"Initialized hunts and scan history are protected"},{status:409});
}
