import type { NextRequest } from "next/server";
import { getPlayerTheme } from "./handler";

export function GET(request: NextRequest) {
  return getPlayerTheme(request);
}
