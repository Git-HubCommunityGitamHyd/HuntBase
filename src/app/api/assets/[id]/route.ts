import type { NextRequest } from "next/server";
import { serveAsset } from "../serve";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return serveAsset((await params).id);
}
