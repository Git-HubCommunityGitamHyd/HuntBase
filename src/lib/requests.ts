import { NextResponse } from "next/server";
import { uuidPattern } from "./branding";

export const isId = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);
export const invalidInput = () =>
  NextResponse.json({ success: false, message: "Invalid request or identifier" }, { status: 400 });

export function validBody(body: unknown): boolean {
  return (
    !!body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    Object.entries(body).every(([key, value]) => {
      if (key.endsWith("_ids")) return Array.isArray(value) && value.every(isId);
      if (key === "id" || key.endsWith("_id") || key === "teamId" || key === "playerId") return isId(value);
      return true;
    })
  );
}

export { isUniqueViolation as duplicate } from "./db-errors";
