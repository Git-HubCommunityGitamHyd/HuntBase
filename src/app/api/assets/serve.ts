import { readPublishedAsset } from "@/db/assets";
import { imageTypes, uuidPattern } from "@/lib/branding";

export async function serveAsset(id: string, read = readPublishedAsset) {
  try {
    const asset = uuidPattern.test(id) ? await read(id) : null;
    if (!asset || !imageTypes.includes(asset.contentType) || !asset.data.length) {
      return new Response(null, { status: 404 });
    }
    return new Response(new Uint8Array(asset.data), {
      headers: {
        "Content-Type": asset.contentType,
        "Cache-Control": "public, no-cache, must-revalidate",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(null, { status: 500 });
  }
}
