import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { assetUrl, type Branding } from "@/lib/branding";
import { organizations, organizationAssets as assets, themeConfigs as themes } from "@/db/schema";

export const brandingFields = {
  name: organizations.name, logo: organizations.logoUrl, banner: organizations.bannerUrl,
};

// Check ownership in one batch, even when the registration list contains many teams.
export async function resolveBranding(rows: { organizationId: string; branding: Branding }[],
  database: Pick<typeof db, "select"> = db) {
  const ids = new Set<string>();
  for (const { branding } of rows) {
    for (const kind of ["logo", "banner"] as const) {
      const url = assetUrl(branding[kind]);
      if (url) ids.add(url.slice("/api/assets/".length));
    }
  }
  const matches = ids.size ? await database.select({
    id: assets.id, owner: assets.organizationId, kind: assets.assetType,
  }).from(assets).where(inArray(assets.id, [...ids])) : [];
  const published = new Set(matches.map(a => a.owner + ":" + a.kind + ":/api/assets/" + a.id));
  return rows.map(({ organizationId, branding }) => ({
    name: branding.name,
    logo: published.has(organizationId + ":logo:" + branding.logo) ? branding.logo : null,
    banner: published.has(organizationId + ":banner:" + branding.banner) ? branding.banner : null,
  }));
}

// Never select raw CSS, asset metadata or admin fields into the presentation model.
export const themeFields = {
  preset_id: themes.presetId,
  primary_color: themes.primaryColor,
  secondary_color: themes.secondaryColor,
  accent_color: themes.accentColor,
  background_color: themes.backgroundColor,
  card_color: themes.cardColor,
  text_color: themes.textColor,
  border_radius: themes.borderRadius,
  font_family: themes.fontFamily,
};

export async function readOrganizationTheme(organizationId: string, database: Pick<typeof db, "select"> = db) {
  const [row] = await database.select({
    organization: brandingFields,
    theme: themeFields,
  }).from(organizations)
    .leftJoin(themes, eq(themes.organizationId, organizations.id))
    .where(eq(organizations.id, organizationId)).limit(1);
  if (row) {
    [row.organization] = await resolveBranding([{ organizationId, branding: row.organization }], database);
  }
  return row;
}
