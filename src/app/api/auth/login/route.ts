import { throttle } from "@/lib/auth/limits";
import { validBody, invalidInput } from "@/lib/requests";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { events, teamMembers, teams } from "@/db/schema";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { verifyPasswordAndUpgrade } from "@/lib/auth/password";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!validBody(body)) return invalidInput();
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!username || !password) {
      return NextResponse.json(
        { success: false, message: "Username and password required" },
        { status: 400 }
      );
    }

    const blocked = await throttle(request,"login",username);
    if (blocked) return blocked;
    const [record] = await db
      .select({
        id: teamMembers.id,
        teamId: teamMembers.teamId,
        playerName: teamMembers.playerName,
        username: teamMembers.username,
        passwordHash: teamMembers.passwordHash,
        createdAt: teamMembers.createdAt,
        isVerified: teamMembers.isVerified,
        teamName: teams.teamName,
        organizationId: teams.organizationId,
        eventId: teams.eventId,
        score: teams.score,
        isDisqualified: teams.isDisqualified,
        currentStep: teams.currentStep,
        minPlayers: teams.minPlayers,
        maxPlayers: teams.maxPlayers,
        registrationStatus: teams.registrationStatus,
        huntFinishedAt: teams.huntFinishedAt,
        eventName: events.name,
        eventIsActive: events.isActive,
        huntStatus: events.huntStatus,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .innerJoin(events, and(eq(events.id, teams.eventId), eq(events.organizationId, teams.organizationId)))
      .where(eq(sql`lower(${teamMembers.username})`, username))
      .limit(1);

    if (!record) {
      return NextResponse.json(
        { success: false, message: "Invalid username or password" },
        { status: 401 }
      );
    }

    const passwordCheck = await verifyPasswordAndUpgrade(password, record.passwordHash);
    if (!passwordCheck.valid) {
      return NextResponse.json(
        { success: false, message: "Invalid username or password" },
        { status: 401 }
      );
    }


    if (record.isDisqualified) {
      return NextResponse.json(
        { success: false, message: "Your team has been disqualified" },
        { status: 403 }
      );
    }

    if (!record.eventIsActive && record.huntStatus !== "completed") {
      return NextResponse.json(
        { success: false, message: `The event "${record.eventName}" is not currently active` },
        { status: 403 }
      );
    }

    // Serialize issuance with password resets, including legacy hash upgrades.
    const sessionToken = await db.transaction(async tx => {
      const [current] = await tx.select({ hash: teamMembers.passwordHash }).from(teamMembers)
        .where(eq(teamMembers.id, record.id)).for("update");
      if (current?.hash !== record.passwordHash) return null;
      if (passwordCheck.upgradedHash) {
        await tx.update(teamMembers).set({ passwordHash: passwordCheck.upgradedHash }).where(eq(teamMembers.id, record.id));
      }
      return createSession({ teamMemberId: record.id }, tx);
    });
    if (!sessionToken) return NextResponse.json({ success: false, message: "Please sign in again" }, { status: 401 });
    const response = NextResponse.json({
      success: true,
      message: "Login successful",
      player: {
        id: record.id,
        team_id: record.teamId,
        player_name: record.playerName,
        is_verified: record.isVerified,
        username: record.username,
        created_at: record.createdAt.toISOString(),
      },
      team: {
        id: record.teamId,
        organization_id: record.organizationId,
        event_id: record.eventId,
        team_name: record.teamName,
        username: null,
        password_hash: null,
        score: record.score,
        is_disqualified: record.isDisqualified,
        current_step: record.currentStep,
        is_admin: false,
        created_at: record.createdAt.toISOString(),
        min_players: record.minPlayers,
        max_players: record.maxPlayers,
        registration_status: record.registrationStatus,
        hunt_finished_at: record.huntFinishedAt?.toISOString() ?? null,
      },
    });

    return setSessionCookie(response, sessionToken, 'player');
  } catch {
    return NextResponse.json(
      { success: false, message: "An error occurred" },
      { status: 500 }
    );
  }
}
