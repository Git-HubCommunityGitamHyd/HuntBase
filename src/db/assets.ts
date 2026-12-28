import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { organizations, organizationAssets as assets } from "@/db/schema";
import { assetUrl, type AssetType } from "@/lib/branding";

export async function storeAsset(organizationId: string, assetType: AssetType, data: Buffer) {
  return replaceAsset(organizationId, assetType, data);
}

export async function replaceAsset(organizationId: string, assetType: AssetType, data: Buffer | null) {
  return db.transaction(async (tx) => {
    // Serialize replacements for this club, including simultaneous logo/banner saves.
    const [owner] = await tx
      .select({ logo: organizations.logoUrl, banner: organizations.bannerUrl })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .for("update");
    if (!owner) return null;

    const previous = assetUrl(owner[assetType]);
    const [created] = data
      ? await tx
          .insert(assets)
          .values({
            organizationId,
            assetType,
            data,
            managed: true,
            contentType: "image/webp",
          })
          .returning({ id: assets.id })
      : [];
    const url = created ? "/api/assets/" + created.id : null;
    const change = assetType === "logo" ? { logoUrl: url } : { bannerUrl: url };
    await tx
      .update(organizations)
      .set({ ...change, updatedAt: new Date() })
      .where(eq(organizations.id, organizationId));
    // Never collect legacy assets, unrelated slots or another tenant's files.
    if (previous)
      await tx
        .delete(assets)
        .where(
          and(
            eq(assets.managed, true),
            eq(assets.organizationId, organizationId),
            eq(assets.assetType, assetType),
            eq(assets.id, previous.slice("/api/assets/".length)),
          ),
        );
    return created?.id ?? organizationId;
  });
}

export async function readPublishedAsset(id: string): Promise<{ contentType: string; data: Buffer } | null> {
  const url = "/api/assets/" + id;
  const [asset] = await db
    .select({ contentType: assets.contentType, data: assets.data })
    .from(assets)
    .innerJoin(organizations, eq(organizations.id, assets.organizationId))
    .where(
      and(
        eq(assets.id, id),
        or(
          and(eq(assets.assetType, "logo"), eq(organizations.logoUrl, url)),
          and(eq(assets.assetType, "banner"), eq(organizations.bannerUrl, url)),
        ),
      ),
    )
    .limit(1);
  return asset ?? null;
}
