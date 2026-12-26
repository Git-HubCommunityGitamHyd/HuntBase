import type { NextRequest } from "next/server";
import { uploadAsset } from "./handler";

export function POST(request: NextRequest) {
  return uploadAsset(request);
}
