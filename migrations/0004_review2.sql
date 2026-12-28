ALTER TABLE teams DROP CONSTRAINT IF EXISTS teams_registration_status_check;
--> statement-breakpoint
ALTER TABLE teams ALTER COLUMN registration_status SET DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE teams ADD CONSTRAINT teams_registration_status_check CHECK (registration_status IN ('pending','open','full','closed'));
--> statement-breakpoint
UPDATE teams t SET registration_status='pending' FROM events e WHERE e.id=t.event_id AND NOT e.is_active AND e.hunt_started_at IS NULL AND t.registration_status='open';
--> statement-breakpoint
ALTER TABLE host_users ADD CONSTRAINT club_admin_org CHECK (role <> 'club_admin' OR organization_id IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX host_email_ci ON host_users(lower(email));
--> statement-breakpoint
CREATE UNIQUE INDEX host_username_ci ON host_users(lower(username));
--> statement-breakpoint
CREATE UNIQUE INDEX member_username_ci ON team_members(lower(username));
--> statement-breakpoint
CREATE UNIQUE INDEX event_name_ci ON events(organization_id, lower(name));
--> statement-breakpoint
CREATE UNIQUE INDEX real_qr_unique ON qr_codes(event_id,clue_id) WHERE NOT is_fake;
--> statement-breakpoint
ALTER TABLE theme_configs DROP CONSTRAINT IF EXISTS theme_configs_preset_check;
--> statement-breakpoint
ALTER TABLE theme_configs DROP CONSTRAINT IF EXISTS preset_id_check;
--> statement-breakpoint
UPDATE theme_configs SET preset_id='neon-pulse' WHERE preset_id='neon-kahoot';
--> statement-breakpoint
ALTER TABLE theme_configs ADD CONSTRAINT theme_configs_preset_check CHECK (preset_id IN ('cyber-matrix','neon-pulse','parchment-quest','arcade-80s','minimalist-mono','custom'));
--> statement-breakpoint
CREATE TABLE auth_limits (bucket text PRIMARY KEY, attempts integer NOT NULL, expires_at timestamptz NOT NULL);
--> statement-breakpoint
CREATE INDEX auth_limits_expiry ON auth_limits(expires_at);
--> statement-breakpoint
ALTER TABLE organization_assets ADD COLUMN managed boolean NOT NULL DEFAULT false;
