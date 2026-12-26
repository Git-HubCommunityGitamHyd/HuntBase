import type { NextRequest } from "next/server";
import { handleTheme } from "./handler";

export function GET(request: NextRequest) {
  return handleTheme(request);
}

export function PUT(request: NextRequest) {
  return handleTheme(request);
}
