-- 0000/0001 already provide these objects on new installations. A legacy
-- ledger can be newer than both files. Never infer scores from today's rules.
DO $reconcile$
DECLARE
  previous_path text := current_setting('search_path');
  previous_timeout text := current_setting('lock_timeout');
  spec record;
  actual text;
  namespace oid := current_schema::regnamespace;
BEGIN
  PERFORM set_config('lock_timeout', '5s', true);
  IF (SELECT count(*) FROM pg_class
      WHERE relnamespace = namespace AND relkind = 'r'
        AND relname IN ('events','scans','team_members','organization_assets','organizations')) <> 5 THEN
    RAISE EXCEPTION 'Missing prerequisite tables in current schema';
  END IF;
  -- Resolve every unqualified DDL target inside this installation.
  PERFORM set_config('search_path', quote_ident(current_schema) || ', pg_temp', true);
  IF EXISTS (SELECT FROM pg_class WHERE relnamespace = namespace
      AND relname IN ('event_pauses','email_verifications') AND relkind <> 'r') THEN
    RAISE EXCEPTION 'Unexpected relation kind';
  END IF;
  LOCK TABLE scans, team_members IN ACCESS EXCLUSIVE MODE;

  IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'scans'::regclass
                 AND attname = 'points_awarded' AND NOT attisdropped) THEN
    IF EXISTS (SELECT FROM scans) THEN
      RAISE EXCEPTION 'Historical scans require an audited scoring backfill';
    END IF;
    ALTER TABLE scans ADD COLUMN points_awarded integer DEFAULT 10 NOT NULL;
  END IF;

  IF EXISTS (SELECT FROM team_members WHERE is_verified
             GROUP BY lower(gitam_email) HAVING lower(gitam_email) IS NULL OR count(*) > 1) THEN
    RAISE EXCEPTION 'Verified email history needs review';
  END IF;

  CREATE TABLE IF NOT EXISTS event_pauses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id uuid NOT NULL,
    paused_at timestamptz DEFAULT now() NOT NULL,
    resumed_at timestamptz
  );
  CREATE TABLE IF NOT EXISTS email_verifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    team_member_id uuid NOT NULL,
    email text NOT NULL,
    otp_hash text NOT NULL,
    expires_at timestamptz NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    consumed_at timestamptz,
    created_at timestamptz DEFAULT now() NOT NULL
  );

  -- Compare type, nullability and default, including the untouched asset table.
  FOR spec IN SELECT * FROM (VALUES
    ('scans', 'points_awarded:int4:true:10'),
    ('team_members', 'gitam_email:text:false:,is_verified:bool:true:false'),
    ('event_pauses', 'event_id:uuid:true:,id:uuid:true:gen_random_uuid(),paused_at:timestamptz:true:now(),resumed_at:timestamptz:false:'),
    ('email_verifications', 'attempts:int4:true:0,consumed_at:timestamptz:false:,created_at:timestamptz:true:now(),email:text:true:,expires_at:timestamptz:true:,id:uuid:true:gen_random_uuid(),otp_hash:text:true:,team_member_id:uuid:true:'),
    ('organization_assets', 'asset_type:text:true:,content_type:text:true:,created_at:timestamptz:true:now(),data:bytea:true:,id:uuid:true:gen_random_uuid(),organization_id:uuid:true:')
  ) AS columns_required(tbl, definition) LOOP
    SELECT string_agg(format('%s:%s:%s:%s', a.attname, t.typname, a.attnotnull::text,
                        pg_get_expr(d.adbin, d.adrelid)), ',' ORDER BY a.attname COLLATE "C")
    INTO actual
    FROM pg_attribute a JOIN pg_type t ON t.oid = a.atttypid
    LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = spec.tbl::regclass AND a.attnum > 0 AND NOT a.attisdropped
      AND t.typnamespace = 'pg_catalog'::regnamespace AND a.atttypmod = -1
      AND a.attidentity = '' AND a.attgenerated = ''
      AND (spec.tbl <> 'scans' OR a.attname = 'points_awarded')
      AND (spec.tbl <> 'team_members' OR a.attname IN ('gitam_email','is_verified'));
    IF actual IS DISTINCT FROM spec.definition THEN
      RAISE EXCEPTION 'Incompatible columns on %', spec.tbl;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT FROM pg_constraint
    WHERE (conrelid IN ('event_pauses'::regclass, 'email_verifications'::regclass)
           AND contype IN ('f','c','u','x')
           AND pg_get_constraintdef(oid) NOT IN (
             'FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT',
             'CHECK (((resumed_at IS NULL) OR (resumed_at >= paused_at)))',
             'FOREIGN KEY (team_member_id) REFERENCES team_members(id) ON DELETE CASCADE',
             'CHECK ((attempts >= 0))'))
       OR (conrelid = 'scans'::regclass AND contype = 'c'
           AND pg_get_constraintdef(oid) LIKE '%points_awarded%'
           AND pg_get_constraintdef(oid) <> 'CHECK ((points_awarded >= 0))')
  ) THEN
    RAISE EXCEPTION 'Unexpected gameplay constraint';
  END IF;

  -- Match definitions as well as names. A conflicting named object must
  -- never silently pass IF NOT EXISTS. Leave compatible legacy names intact.
  FOR spec IN SELECT * FROM (VALUES
    ('organization_assets','organization_assets_pkey','PRIMARY KEY (id)'),
    ('organization_assets','organization_assets_organization_id_fkey','FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE'),
    ('event_pauses','event_pauses_pkey','PRIMARY KEY (id)'),
    ('event_pauses','event_pauses_order_check','CHECK (((resumed_at IS NULL) OR (resumed_at >= paused_at)))'),
    ('event_pauses','event_pauses_event_id_events_id_fk','FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE RESTRICT'),
    ('scans','scans_points_check','CHECK ((points_awarded >= 0))'),
    ('email_verifications','email_verifications_pkey','PRIMARY KEY (id)'),
    ('email_verifications','email_verifications_attempts_check','CHECK ((attempts >= 0))'),
    ('email_verifications','email_verifications_team_member_id_team_members_id_fk','FOREIGN KEY (team_member_id) REFERENCES team_members(id) ON DELETE CASCADE'),
    ('team_members','team_members_verified_email_check','CHECK (((NOT is_verified) OR (gitam_email IS NOT NULL)))')
  ) AS required(tbl, cname, definition) LOOP
    SELECT pg_get_constraintdef(oid) INTO actual FROM pg_constraint
      WHERE conrelid = spec.tbl::regclass AND (conname = spec.cname OR pg_get_constraintdef(oid) = spec.definition)
      ORDER BY (conname = spec.cname) DESC LIMIT 1;
    IF actual IS NULL AND spec.tbl <> 'organization_assets' THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s', spec.tbl, spec.cname, spec.definition);
    ELSIF actual IS DISTINCT FROM spec.definition THEN
      RAISE EXCEPTION 'Incompatible or missing constraint %', spec.cname;
    END IF;
  END LOOP;

  FOR spec IN SELECT * FROM (VALUES
    ('organization_assets','organization_assets_org_idx',false,'(organization_id)'),
    ('event_pauses','event_pauses_one_open_idx',true,'(event_id) WHERE (resumed_at IS NULL)'),
    ('email_verifications','email_verifications_one_active_idx',true,'(team_member_id) WHERE (consumed_at IS NULL)'),
    ('email_verifications','email_verifications_member_time_idx',false,'(team_member_id, created_at)'),
    ('team_members','team_members_verified_email_idx',true,'(lower(gitam_email)) WHERE is_verified')
  ) AS required(tbl, iname, is_unique, keys) LOOP
    SELECT CASE WHEN i.indisvalid AND i.indisready AND i.indisunique = spec.is_unique
                      AND i.indrelid = spec.tbl::regclass THEN split_part(pg_get_indexdef(c.oid), ' USING ', 2)
                ELSE 'incompatible' END
    INTO actual FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid
    WHERE c.relnamespace = namespace AND (c.relname = spec.iname OR
      (i.indrelid = spec.tbl::regclass AND i.indisunique = spec.is_unique
       AND split_part(pg_get_indexdef(c.oid), ' USING ', 2) = 'btree ' || spec.keys))
    ORDER BY (c.relname = spec.iname) DESC LIMIT 1;
    IF actual IS NULL AND spec.tbl <> 'organization_assets' THEN
      EXECUTE format('CREATE %s INDEX %I ON %I USING btree %s',
                     CASE WHEN spec.is_unique THEN 'UNIQUE' ELSE '' END, spec.iname, spec.tbl, spec.keys);
    ELSIF actual IS DISTINCT FROM 'btree ' || spec.keys THEN
      RAISE EXCEPTION 'Incompatible or missing index %', spec.iname;
    END IF;
  END LOOP;
  PERFORM set_config('search_path', previous_path, true);
  PERFORM set_config('lock_timeout', previous_timeout, true);
END
$reconcile$;
