import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { organizations, organizationAssets as assets, themeConfigs } from "@/db/schema";
import type { AssetType } from "@/lib/branding";

export async function storeAsset(organizationId: string, assetType: AssetType, data: Buffer) {
  return db.transaction(async tx => {
    // Serialize replacements for this club, including simultaneous logo/banner saves.
    const [owner] = await tx.select({ id: organizations.id }).from(organizations)
      .where(eq(organizations.id, organizationId)).for("update");
    if (!owner) return null;

    const [created] = await tx.insert(assets).values({
      organizationId, assetType, data, contentType: "image/webp",
    }).returning({ id: assets.id });
    const url = "/api/assets/" + created.id;
    const updatedAt = new Date();
    const change = assetType === "logo" ? { logoUrl: url } : { bannerUrl: url };
    await tx.update(organizations).set({ ...change, updatedAt }).where(eq(organizations.id, organizationId));
    if (assetType === "banner") {
      await tx.insert(themeConfigs).values({ organizationId, bannerUrl: url })
        .onConflictDoUpdate({ target: themeConfigs.organizationId, set: { bannerUrl: url, updatedAt } });
    }
    return created.id;
  });
}

export async function readPublishedAsset(id: string): Promise<{ contentType: string; data: Buffer } | null> {
  const url = "/api/assets/" + id;
  const [asset] = await db.select({ contentType: assets.contentType, data: assets.data })
    .from(assets).innerJoin(organizations, eq(organizations.id, assets.organizationId))
    .where(and(eq(assets.id, id), or(
      and(eq(assets.assetType, "logo"), eq(organizations.logoUrl, url)),
      and(eq(assets.assetType, "banner"), eq(organizations.bannerUrl, url)),
    ))).limit(1);
  return asset ?? null;
}
