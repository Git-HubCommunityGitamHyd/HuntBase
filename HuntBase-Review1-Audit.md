# HuntBase Review 1 · Development reconciliation and issue tracker

26 December 2026 · Final teammate review. 67 fixed and verified, 3 partially fixed, zero still present and zero pending product decisions. Staging candidate pending review. Production release remains on hold.

## Evidence and scope

Git branch `staging-build-v1` at `ade364274d2ac5d94ea7c615c7d8f45573d27c75` matches the reports. Before reconciliation the checkout already had 22 modified tracked files plus untracked theme, asset, administration and support files. The audit includes these files. A refers to HuntBase_staging-build-v1_E2E_Findings.pdf (7 pages), B to HuntBase-E2E-Test-Report.pdf (3 pages, unnumbered findings identified by page and subject). Their test counts describe the older checkout. The reconciliation baseline passed 27/27. No app fixes were made during reconciliation.

## Development database

HuntBase project `icy-salad-88036237`, development `br-plain-cloud-a766q7cy`, database `neondb`. PostgreSQL settings and database name matched before execution and from independent Node processes after commit. Production was untouched.

The fresh custom-format backup at `%LOCALAPPDATA%\HuntBase\backups\before-gameplay-20261225-083600.dump.dpapi` is encrypted for the current Windows user. The archive listing covered all 14 public tables and the drizzle ledger. pg_restore parsed the full stream and the encrypted file decrypted byte-for-byte. No restore was performed.

| Public catalog | Before | After | Delta |
|---|---:|---:|---|
| Tables | 14 | 16 | event_pauses and email_verifications |
| Columns | 132 | 145 | 4 pause fields, 8 verification fields, 1 scan field |
| Indexes | 42 | 48 | Two primary keys and four application indexes |
| Constraints including NOT NULL | 140 | 159 | 11 NOT NULL, 2 primary keys, 2 foreign keys, 4 checks |
| Drizzle ledger rows | 3 | 4 | Genuine row 8 only |

All original column metadata, index definitions and constraint definitions compared unchanged. The full ordered row digest matched before, inside the migration, after commit and after regression cleanup. One organization, one host user and two sessions survived. All other original tables, including assets and scans, started empty. No backfill occurred. No test schemas or fixture rows remained.

Drizzle Kit generated `migrations/0003_gameplay_reconciliation.sql`, `migrations/meta/0003_snapshot.json` and journal entry 3 in `migrations/meta/_journal.json`. The migration-specific .gitattributes rule keeps its hash stable. Drizzle's PostgreSQL dialect ran the journal under an outer transaction with an exclusive ledger lock and a nested savepoint. Rows 5–7 match the earlier migration lineage and were preserved. Their timestamps supersede current files 0000–0002. Only 0003 was pending. Row 8 has timestamp `1798187846347` and SHA-256 `9fd5a3646bd1aad3a2f27b878e485c95861781faa204f1e33e4635ede09dca46`. A separate run allowed savepoint release and verified no migration SQL or ledger insert was attempted.

* event_pauses has a generated UUID key, required event reference with restrictive deletion, required pause time defaulting to now, optional resume time, chronological check and one open pause per event.
* scans.points_awarded is integer NOT NULL DEFAULT 10 with a nonnegative check. Unscored historical rows abort migration.
* email_verifications has a generated UUID key, required member reference with cascading deletion, required email, OTP hash and expiry, nonnegative attempts defaulting to zero, optional consumption time and required creation time defaulting to now. It has a unique active record per member and a member/time index. Verified team members must have an email unique by lowercase value among verified users.
* Independent inspection confirmed all eight key, foreign key and check constraints validated and all six new indexes valid. Existing asset storage was checked without recreation. The original asset DDL was applied separately in Phase 3 and has no matching standalone ledger row. No history was invented.

### Compatibility and runtime evidence

Before applying, isolated schemas on the confirmed development database reproduced the legacy structure using LIKE INCLUDING ALL plus foreign keys, and the current installation using 0000–0002 with public references redirected to the isolated namespace. These were empty schema fixtures, not separate Neon branches. The fresh installation retained the same 63 relation identities and constraint counts. The legacy clone went from 56 to 64 relations. Both skipped a second application. Simulated ledger insertion failure rolled back DDL. Historical scans, a wrong score type and a conflicting index each aborted. All temporary schemas rolled back.

The first live preflight rejected an overly specific text cast before DDL. The original catalog confirmed pending is varchar(50), and the corrected check required that exact existing definition. No default was changed.

* **G** denotes real route-handler tests with temporary development data and savepoints. Password logins and /auth/me succeeded for both admin roles. Stats returned 200 for superadmin and 403 for club admin. Cross-club pause returned 403. Bulk creation and password reset returned 200. No existing credentials were used.
* **O** denotes the player route test. Unverified scan returned 403. Development-only email transport delivered a generated code in memory with a process-local secret. A wrong code and replay returned 400. Confirmation returned 200. Negative attempts, duplicate active codes, missing verified email and case-insensitive duplicate verified email failed at the database. No external delivery was attempted.
* **P** denotes the gameplay test. Pause and resume returned 200, with a persisted interval read back in the transaction. A paused scan returned 403. Duplicate open and backward pauses failed. Regular and hinted scans stored 10 and 5, total 15. Repeat scan returned 400. A duplicate team/clue insert and negative score failed. The separate lifecycle simulation passed 17/17, including elapsed time and ranking.
* **W** denotes Chromium against a production build with rollback fixtures. Five presets, color editing, reset, save, invalid image rejection, multipart logo and banner upload, replacement and retired URL, player theme switching, registration branding and fresh-process image decoding passed. The second process read through the fixture transaction. This run did not commit assets or retest committed durability across independent connections.
* **T** means relevant npm test coverage, with subject indicated. **S** means source review only with no targeted automated or runtime result. **D** means catalog or migration tests. **Bld** means TypeScript and production build. G/O/P/W are one-off checks, not permanent additions to npm test. Lint passed with five warnings in scripts/test-gameplay-e2e.ts (two), scripts/test-gameplay.ts, admin QR generation and AuthContext.

## Deduplicated findings

The Phase 3.3 update below provides the previous classifications, original causes and regression evidence for revised rows.

Paths use UI for src/app/{path}/page.tsx and API for src/app/api/{path}/route.ts. Other paths are relative to src unless rooted at scripts, migrations or package.json. M3 is migration 0003. Severity reflects current release impact or original impact for resolved items. The last column includes dependencies and proposed verification or action.

| Report and issue | Severity | Status | Current evidence and coverage | Action and dependency |
|---|---|---|---|---|
| A C1 connection | Critical | FIXED AND VERIFIED | db/index.ts 6–22 now defines connectionString. G/O/P/W worked. | Keep a configured database smoke test. |
| A C1 proxy scope | High | FIXED AND VERIFIED | Protected matcher and deferred session import. Build and browser navigations exercised the proxy. Public proxy bypass tested. | See Phase 3.3 evidence below. |
| A C2 compilation | Critical | FIXED AND VERIFIED | scripts/test-session.ts 3, API admin/teams/generate 1–7, admin/players/reset-password 1–7. Bld passed both commands. | Keep both CI checks. |
| A C2 bulk imports | High | FIXED AND VERIFIED | API admin/teams/generate 1–24. G generated a team. | Retain authorized route test. |
| A C2 reset imports | High | FIXED AND VERIFIED | API admin/players/reset-password 1–49. G reset succeeded. | Retest session revocation separately. |
| A C2 session smoke script | Medium | FIXED AND VERIFIED | Valid UUID fixture and assertions reject tampering and expiry. Standalone check passed. | See Phase 3.3 evidence below. |
| A C2 bulk UI | Medium | FIXED AND VERIFIED | Option 2 approved. UI admin/teams and API admin/teams/generate create empty teams. Chromium and rollback tests confirmed no credential response or new captain. Existing fixture membership survived. Self-registration followed by development OTP succeeded. | See final review. |
| A C2 numbering | High | FIXED AND VERIFIED | Event row lock, case-insensitive occupied names and one batch insert. With Team 2 present the rollback test created Team 1 and Team 3. Invalid count and late generation rejected. | See final review. |
| A C2 order policy | Medium | FIXED AND VERIFIED | Removed provisional shuffled assignments. API admin/events/start-hunt applies the shared policy once. Temporary tables with three teams and two clues produced six assignments and two starting positions. | See final review. |
| B p2 seeded first event | Critical | FIXED AND VERIFIED | scripts/seed.ts 38, UI admin/events 143–174 sends no organization. UI super-admin/events 14–30 lists only. API admin/events 53–59 requires organization. S | See Phase 3.5 tests and limitations below. |
| A C3 + B p2 player verification | Critical | FIXED AND VERIFIED | Chromium verified registration, domain prompt, wrong code, confirmation, replay refusal and persistence. Development delivery only. | See Phase 3.3 evidence below. |
| A C4 + B p3 first hint | Critical | FIXED AND VERIFIED | UI hunt 348 requires hint_text withheld by API hunt/current-clue 101–102 until viewed. P tested API only. | See Phase 3.4 evidence and limits below. |
| A C4 zero delay | High | FIXED AND VERIFIED | UI hunt 128–140,357 treats zero as missing. API hints/view 96 accepts zero. P passed. | See Phase 3.4 evidence and limits below. |
| A C5 + B p2 waiting room | Critical | FIXED AND VERIFIED | API hunt/current-clue 62–70 returns 404 without order. UI hunt 35–60,204–213 spins without event. S | See Phase 3.4 evidence and limits below. |
| A C5 + ML-2 late teams | High | FIXED AND VERIFIED | API admin/teams 61–86 inserts without a running-hunt order. API hunt/current-clue 69 fails. S | See Phase 3.5 tests and limitations below. |
| A C6 progress field | Medium | FIXED AND VERIFIED | API progress 141–144 exposes clues without totalClues. UI progress 38 derives length. S | See Phase 3.4 evidence and limits below. |
| A C6 + B p3 completed journey | Critical | FIXED AND VERIFIED | UI progress 38,86–100 now uses sanitized clue count. W confirmed Your Journey after navigation and refresh using a completed fixture. | See Phase 3.4 evidence and limits below. |
| A H1 stale admin redirect | High | FIXED AND VERIFIED | Removed cache prerequisite. Chromium signed in with stale storage. | See Phase 3.3 evidence below. |
| A H1 redirect target | High | FIXED AND VERIFIED | Return path tests and browser query preservation passed. | See Phase 3.3 evidence below. |
| A H2 shared cookie | High | FIXED AND VERIFIED | Distinct HttpOnly cookies and scoped logout. Swapped claims rejected in unit tests. Both roles authenticated together. | See Phase 3.3 evidence below. |
| A H2 player session | High | FIXED AND VERIFIED | Server identity replaces stored player and team. Chromium ignored stale storage. Revoked and expired rows denied. | See Phase 3.3 evidence below. |
| A H2 lost QR | High | FIXED AND VERIFIED | Safe return tests and Chromium verified original token after registration and OTP. | See Phase 3.3 evidence below. |
| A H2 team reassignment | High | FIXED AND VERIFIED | Session lookup follows current membership. Integration changed team and denied the old ID. Refresh on navigation, visibility and 15-second polling. | See Phase 3.3 evidence below. |
| A H3 team disclosure | High | FIXED AND VERIFIED | Scoped server reads and explicit fields. Integration denied anonymous, other-team and cross-club requests. | See Phase 3.3 evidence below. |
| A H3 leaderboard audience | High | FIXED AND VERIFIED | Explicit organization and event pairs only. Unit and integration checks covered private default, invalid configuration, wrong organization and completed public event. Only team_name, rank and score are public. | See Phase 3.4 evidence and limits below. |
| A H3 leaderboard caching | High | FIXED AND VERIFIED | Removed shared response cache. Private no-store responses. Integration checked different audiences sequentially. | See Phase 3.4 evidence and limits below. |
| A H4 deletion | High | FIXED AND VERIFIED | API admin/events 143–151 maps failures to 500. D legacy teams cascade while current references and pause history can restrict. No live deletes tested. | See Phase 3.5 tests and limitations below. |
| A H4 + H6 errors | High | FIXED AND VERIFIED | UI admin/events 296–304 ignores DELETE response and 343 displays errors inside dialog. S | See Phase 3.5 tests and limitations below. |
| A H5 reorder | High | FIXED AND VERIFIED | UI admin/clues 141–171 issues sequential updates. D live step index nonunique, fresh schema unique. Collision risk differs. | See Phase 3.5 tests and limitations below. |
| A H5 structural edits | High | FIXED AND VERIFIED | API admin/clues 75,115,153 lacks active or paused event lock. S | See Phase 3.5 tests and limitations below. |
| A H6 + B p3 stopped hunt | High | FIXED AND VERIFIED | UI admin/events 569–594,644–682 and hunt 212–244 infer state from time. API admin/events/start-hunt 44–51 rejects restart. API hunt/current-clue 80–102 gates timer only. P simulation covers backend. | See Phase 3.5 tests and limitations below. |
| A H6 monitor end | High | FIXED AND VERIFIED | UI admin/monitor 186–194 sends is_active false instead of stop-hunt. S | See Phase 3.5 tests and limitations below. |
| A H6 pause controls | High | FIXED AND VERIFIED | UI admin/events 644–682 lacks pause/resume. G/P verified API admin/events/pause-hunt 30–79. | See Phase 3.5 tests and limitations below. |
| A H6 clocks | High | FIXED AND VERIFIED | API and UI admin/monitor share gameplay clocks. Prior HTTP pause agreement and Chromium paused snapshot holding clue time at 1:22 across ticks passed. | See final review. |
| A H7 SVG uploads | High | FIXED AND VERIFIED | app/api/admin/upload-asset/handler.ts 30–48 validates and re-encodes. T upload tests 33–83 and W. | Retain content and size checks. |
| A H7 asset delivery | High | FIXED AND VERIFIED | app/api/assets/serve.ts 6–17 validates IDs, limits types and adds sandbox, nosniff and revalidation. T upload test 91 and W replacement. | Retain invalid-ID and retired-URL regressions. |
| A H7 fake redirects | High | FIXED AND VERIFIED | Validated writes and stored destinations. Unit tests covered malformed URLs and exact hostnames. Integration rejected script URLs and accepted local paths. | See Phase 3.4 evidence and limits below. |
| A H8 camera lifecycle | High | FIXED AND VERIFIED | UI scan 137–165 cleanup depends on stateful callback. S. W visited scanner without camera. | See Phase 3.4 evidence and limits below. |
| A H8 retry | High | FIXED AND VERIFIED | UI scan 302–308 restarts while changing lock state. S | See Phase 3.4 evidence and limits below. |
| A H9 configuration | High | FIXED AND VERIFIED | Documented required secrets and startup checks. Real provider delivery pending. | See Phase 3.3 evidence below. |
| A H9 fallback | High | FIXED AND VERIFIED | Missing secret rejected by unit test. Production build passed. | See Phase 3.3 evidence below. |
| A ML-1 status | Medium | FIXED AND VERIFIED | API admin/players/[id] 33 and admin/players/[id]/move 48–53 omit registration updates. S | See Phase 3.5 tests and limitations below. |
| A ML-1 capacity | High | FIXED AND VERIFIED | API admin/players/[id]/move 48–53 separates count and write. S | See Phase 3.5 tests and limitations below. |
| A ML-1 event scope | High | FIXED AND VERIFIED | API admin/players/[id]/move 23–53 does not require same event. S | See Phase 3.5 tests and limitations below. |
| A ML-2 limits | Medium | FIXED AND VERIFIED | API admin/teams 56–84,119–120 and UI admin/teams 366–385 lack joint bounds checks. S | See Phase 3.5 tests and limitations below. |
| A ML-2 duplicate names | Medium | FIXED AND VERIFIED | API admin/teams 77–86 lacks duplicate response. D live missing fresh event/name uniqueness. | See Phase 3.5 tests and limitations below. |
| A ML-3 date and duration | Medium | FIXED AND VERIFIED | API admin/events 47–77,104–115 converts without range validation. S | See Phase 3.5 tests and limitations below. |
| A ML-3 timezone | Medium | FIXED AND VERIFIED | UI admin/events. Asia/Kolkata editor preserved 00:05 and zero delay through save and API readback. Offset and invalid date unit tests passed. | See final review. |
| A ML-3 direct lifecycle changes | High | FIXED AND VERIFIED | API admin/events 108–111 accepts status and timestamps. S | See Phase 3.5 tests and limitations below. |
| A ML-4 QR origin | Medium | FIXED AND VERIFIED | API admin/qr/generate and UI admin/qr-codes use configuredAppOrigin. Missing origin returned 503. Both ZIP images matched expected event tokens encoded under the configured HTTPS origin byte for byte. | See final review. |
| A ML-5 password reset | High | FIXED AND VERIFIED | Atomic revocation and serialized login. Integration denied both previous sessions and old password. No reset-token redemption route exists. | See Phase 3.3 evidence below. |
| A ML-6 early hint | High | FIXED AND VERIFIED | Team lock and current-step filter protect hint access. Integration rejected a future step. | See Phase 3.4 evidence and limits below. |
| A ML-6 early start | Medium | FIXED AND VERIFIED | Team lock and current-step filter protect timer access. Integration rejected a future step. | See Phase 3.4 evidence and limits below. |
| A ML-7 concurrent timer | Medium | FIXED AND VERIFIED | API hunt/current-clue 82–87 checks start time before update. S | See Phase 3.4 evidence and limits below. |
| A ML-8 delivery failure | Medium | PARTIALLY FIXED | Simulated provider failure preserved the previous code. Two independent PostgreSQL transactions produced one accepted send and one cooldown rejection. Confirmation passed. | External email delivery remains unverified. See final review. |
| A ML-9 presets | Medium | FIXED AND VERIFIED | lib/theme.ts 93–99 and app/api/admin/theme/handler.ts 44 translate legacy preset ID both ways. W saved and loaded Neon Pulse. | Keep round-trip tests on both schemas. |
| A ML-9 data types | Medium | FIXED AND VERIFIED | src/lib/types.ts now describes pending membership, nullable player QR references, hint availability and awarded points. Obsolete captain response removed. TypeScript, runtime scan and registration checks passed. | See final review. |
| A ML-9 legacy map | Low | FIXED AND VERIFIED | Removed unused legacy Database map from src/lib/types.ts. No import consumers in repo. TypeScript and build passed. | See final review. |
| A ML-9 admin type | Low | FIXED AND VERIFIED | Admin identity now uses username and role. TypeScript and Chromium checked the layout. | See Phase 3.3 evidence below. |
| A ML-9 logout | Low | FIXED AND VERIFIED | Async return type and scoped player logout. TypeScript and role checks passed. | See Phase 3.3 evidence below. |
| A ML-10 missing routes | Low | FIXED AND VERIFIED | UI super-admin/events 14–30 and API super-admin/stats 8 now exist. Bld lists dashboard, admins, organizations, monitor and events. G role check passed. | Exercise each dashboard action separately. |
| A ML-11 old branding | Low | FIXED AND VERIFIED | UI login 86 and register 129 use HuntBase and selected branding. Active source search clean. W verified player branding. | Repeat branding scan and two-club UI tests. |
| A ML-12 dependencies | Low | FIXED AND VERIFIED | No imports or dynamic references found. Removed next-themes and sonner in package.json and package-lock.json. npm tests and build passed. | See final review. |
| Review organization isolation | High | PARTIALLY FIXED | Two organizations and three teams tested. Other admin mutations require separate review. | See Phase 3.5 tests and limitations below. |
| Review admin role checks | High | FIXED AND VERIFIED | Removed seed credential fallback from login. Anonymous, player, club, superadmin and tamper tests covered stats. Anonymous checks covered all three superadmin routes. | See Phase 3.3 evidence below. |
| Review pauses | Critical | FIXED AND VERIFIED | M3 38–43,96–142. D and P verified persistence, order and unique open pause. | See Phase 3.4 evidence and limits below. |
| Review scoring | Critical | FIXED AND VERIFIED | M3 25–30,96–116. D and P verified points and duplicate rejection. | See Phase 3.4 evidence and limits below. |
| Review OTP storage | Critical | FIXED AND VERIFIED | Serialized member operations and retained existing database constraints. Verification and replay tested. | See Phase 3.3 evidence below. |
| Review registration default | High | FIXED AND VERIFIED | db/schema/teams.ts 30,42 expects open. API teams/available 26 excludes pending. D preserved pending on legacy. | See Phase 3.5 tests and limitations below. |
| Review asset ledger | Medium | PARTIALLY FIXED | migrations/0002_organization_assets.sql 1–10, M3 56–75,96–142. D storage compatible, old hash absent. W passed. | Document historical direct apply. Never invent old rows. |

## Deferred schema work and release sequence

The current schema snapshot still differs from development. Legacy teams retains is_admin, username and password_hash. Nineteen existing columns permit null where the snapshot requires values. Type lengths, defaults, check constraints, event deletion actions, uniqueness and indexes differ. Journal ancestry still differs. No remaining missing table blocks the tested paths. This is scoped reconciliation, not schema parity.

1. Resolve first-event organization choice, pending registration policy and provider configuration. Cover a clean install from seed through verified first scan without manual API calls.
2. Verify configured production email delivery and review remaining administrative authorization paths.
3. Decide late-team admission and verify physical camera behavior. See Phase 3.4 for player checks.
4. Protect mutations and test parallel moves, reorder conflicts, timer races and invalid input against both schema lineages. Review each remaining database discrepancy separately before changing constraints.
5. Repeat CI, real provider delivery in an authorized test environment, mobile camera checks and multi-tenant browser tests before release. No Phase 4 work or unrelated remediation was started.

## Phase 3.3 authentication and security

Phase 3.3 counts across 70 findings were 34 fixed and verified, 7 partially fixed, 27 still present and 2 requiring product decisions. The earlier sections describe the reconciliation baseline. The original cause for each revised row is recorded below.

The interim publication policy uses PUBLIC_LEADERBOARDS as a comma-separated list of organization UUID:event UUID pairs. Empty or malformed configuration keeps events private. Publication is independent of lifecycle. The public response has just leaderboard entries with team_name, rank and score. Event participants and scoped administrators retain detailed access. When both roles are present, team and progress requests use player scope first. Administrator monitoring uses the admin cookie.

Decoys allow local player routes and exact HTTPS hostnames configured in DECOY_HTTPS_HOSTS. The default external list is empty. Stored links are checked again on use. The default destination is /hunt. Existing single-cookie sessions require a new login. Seed credentials are used only for provisioning. The reset operation is an authenticated administrator action. The unused password_reset_tokens table has no redemption path to exercise.

The nine new tests in src/lib/auth/security.test.ts bring npm test to 36/36. TypeScript, production build, 17/17 lifecycle simulations and the repaired session script passed. Lint reported eight warnings and zero errors. The standalone scripts/test-security.mjs checks the confirmed Neon development identity before using rollback-only fixtures. Chromium used the production build with the actual send handler running in development mode for console delivery. The initial webpack development runner failed on node:crypto. The successful run used the production client and server with development delivery isolated to the send request. An unbound superadmin was verified through Platform Overview and a club admin through the theme page.

The local environment has SESSION_SECRET. Configure a distinct OTP_SECRET, RESEND_API_KEY, verified EMAIL_FROM and the intended GITAM_EMAIL_DOMAIN before real delivery. The default domain is student.gitam.edu. Production startup checks the secrets and provider configuration. Delivery failures use a separate ten-second cooldown and five failures per hour. The five successful sends per hour and one-minute cooldown remain independent. A bounded provider call runs under a member lock. A provider acceptance followed by database failure can still produce an unusable email. No live external email was sent.

| Finding | Previous | Updated | Files | Evidence and limitations |
|---|---|---|---|---|
| A C1 proxy scope | STILL PRESENT | FIXED AND VERIFIED | proxy.ts | Protected matcher and deferred session import. Build and browser navigations exercised the proxy. Public proxy bypass tested. |
| A C2 session smoke script | PARTIALLY FIXED | FIXED AND VERIFIED | scripts/test-session.ts | Valid UUID fixture and assertions reject tampering and expiry. Standalone check passed. |
| A C3 + B p2 player verification | STILL PRESENT | FIXED AND VERIFIED | app/verify/page.tsx, API auth/player, auth/login, auth/verify/send and confirm | Chromium verified registration, domain prompt, wrong code, confirmation, replay refusal and persistence. Development delivery only. |
| A H1 stale admin redirect | FIXED AND VERIFIED | FIXED AND VERIFIED | app/admin/layout.tsx, app/admin-login/page.tsx, app/super-admin/layout.tsx | Removed cache prerequisite. Chromium signed in with stale storage. |
| A H1 redirect target | PARTIALLY FIXED | FIXED AND VERIFIED | proxy.ts, lib/auth/redirects.ts, UI admin-login | Return path tests and browser query preservation passed. |
| A H2 shared cookie | STILL PRESENT | FIXED AND VERIFIED | lib/auth/session.ts, API auth/login, auth/admin-login and auth/logout, both admin layouts | Distinct HttpOnly cookies and scoped logout. Swapped claims rejected in unit tests. Both roles authenticated together. |
| A H2 player session | STILL PRESENT | FIXED AND VERIFIED | contexts/AuthContext.tsx, API auth/player, contexts/ThemeContext.tsx | Server identity replaces stored player and team. Chromium ignored stale storage. Revoked and expired rows denied. |
| A H2 lost QR | STILL PRESENT | FIXED AND VERIFIED | UI login, register, verify, scan, lib/auth/redirects.ts | Safe return tests and Chromium verified original token after registration and OTP. |
| A H2 team reassignment | STILL PRESENT | FIXED AND VERIFIED | contexts/AuthContext.tsx, API auth/player, UI hunt, scan and progress | Session lookup follows current membership. Integration changed team and denied the old ID. Refresh on navigation, visibility and 15-second polling. |
| A H3 team disclosure | STILL PRESENT | FIXED AND VERIFIED | API teams/[id], progress, auth/player | Scoped server reads and explicit fields. Integration denied anonymous, other-team and cross-club requests. |
| A H3 leaderboard audience | REQUIRES PRODUCT DECISION | FIXED AND VERIFIED | API hunt/leaderboard, lib/auth/publication.ts, .env.template | Explicit organization and event pairs only. Unit and integration checks covered private default, invalid configuration, wrong organization and completed public event. Only team_name, rank and score are public. |
| A H3 leaderboard caching | STILL PRESENT | FIXED AND VERIFIED | API hunt/leaderboard | Removed shared response cache. Private no-store responses. Integration checked different audiences sequentially. |
| A H7 fake redirects | STILL PRESENT | FIXED AND VERIFIED | lib/auth/redirects.ts, API admin/qr/fake, app/api/scan/handler.ts, UI scan and admin/qr-codes | Validated writes and stored destinations. Unit tests covered malformed URLs and exact hostnames. Integration rejected script URLs and accepted local paths. |
| A H9 configuration | STILL PRESENT | FIXED AND VERIFIED | .env.template, instrumentation.ts, lib/auth/otp.ts | Documented required secrets and startup checks. Real provider delivery pending. |
| A H9 fallback | STILL PRESENT | FIXED AND VERIFIED | lib/auth/session-token.ts, instrumentation.ts | Missing secret rejected by unit test. Production build passed. |
| A ML-5 password reset | STILL PRESENT | FIXED AND VERIFIED | API admin/players/reset-password, auth/login, lib/auth/session.ts | Atomic revocation and serialized login. Integration denied both previous sessions and old password. No reset-token redemption route exists. |
| A ML-6 early hint | STILL PRESENT | FIXED AND VERIFIED | API hints/view | Team lock and current-step filter protect hint access. Integration rejected a future step. |
| A ML-6 early start | STILL PRESENT | FIXED AND VERIFIED | API hints/start-clue | Team lock and current-step filter protect timer access. Integration rejected a future step. |
| A ML-8 delivery failure | STILL PRESENT | PARTIALLY FIXED | API auth/verify/send and confirm, lib/auth/otp.ts | Separate failure throttling, serialized replacement and confirmation. Provider failure simulation preserved previous code. Real concurrent delivery remains untested. |
| A ML-9 data types | STILL PRESENT | PARTIALLY FIXED | lib/types.ts, API auth/player | Added verification field. Other gameplay types remain deferred. |
| A ML-9 admin type | STILL PRESENT | FIXED AND VERIFIED | app/admin/layout.tsx | Admin identity now uses username and role. TypeScript and Chromium checked the layout. |
| A ML-9 logout | STILL PRESENT | FIXED AND VERIFIED | contexts/AuthContext.tsx | Async return type and scoped player logout. TypeScript and role checks passed. |
| Review organization isolation | PARTIALLY FIXED | PARTIALLY FIXED | API admin/monitor, auth/register, hunt/current-clue, progress, teams/[id], app/api/scan/handler.ts | Two organizations and three teams tested. Other admin mutations require separate review. |
| Review admin role checks | FIXED AND VERIFIED | FIXED AND VERIFIED | proxy.ts, lib/auth/session.ts, API auth/admin-login | Removed seed credential fallback from login. Anonymous, player, club, superadmin and tamper tests covered stats. Anonymous checks covered all three superadmin routes. |
| Review OTP storage | FIXED AND VERIFIED | FIXED AND VERIFIED | API auth/verify/send and confirm | Serialized member operations and retained existing database constraints. Verification and replay tested. |

### Original causes

- **A C1 proxy scope** — proxy.ts 1–19 imports auth/session eagerly with no matcher. lib/auth/session.ts imports db. S
- **A C2 session smoke script** — scripts/test-session.ts 3–22 calls current helpers but printed decoded null and exited zero. Its short jti fails lib/auth/session-token.ts 109.
- **A C3 + B p2 player verification** — UI login 26–55 and register 100–137 have no OTP flow. API auth/login 29,85–92 omits selected verification state. app/api/scan/handler.ts 31 enforces it. T access and O confirm gate.
- **A H1 stale admin redirect** — UI admin-login 37–66 checks /me before redirect. app/admin/layout.tsx 34–69 still detours through login if cache is absent. W stale cache and /admin/theme redirect passed.
- **A H1 redirect target** — UI admin-login 12–18,99–100 reads redirect. proxy.ts 27–30 preserves only pathname. W stale cache and /admin/theme redirect passed.
- **A H2 shared cookie** — lib/auth/session.ts 17 uses a single cookie. contexts/AuthContext.tsx 31–46 loads independent player state. G tested roles independently.
- **A H2 player session** — contexts/AuthContext.tsx 31–66 trusts cached identity. API auth/me 8–14 is admin only. T checks server guards only.
- **A H2 lost QR** — UI scan 147–151 writes redirect, UI login 26,55 always routes to hunt. S
- **A H2 team reassignment** — contexts/AuthContext.tsx 88–96 refreshes old team ID. UI progress 34–38 updates local cache. S
- **A H3 team disclosure** — API teams/[id] 6–38 reads score and status by ID alone. S
- **A H3 leaderboard audience** — API hunt/leaderboard 16–32 takes event ID without auth. S
- **A H3 leaderboard caching** — API hunt/leaderboard 12–14,29–32,134–140 shares event cache and public headers. S
- **A H7 fake redirects** — API admin/qr/fake 50–64 stores unchecked destination. UI scan 99–102 assigns it to location. S
- **A H9 configuration** — .env.template omits SESSION_SECRET. lib/auth/session-token.ts 47–56 validates production configuration. S
- **A H9 fallback** — lib/auth/session-token.ts 47–56 still permits predictable nonproduction fallback. S
- **A ML-5 password reset** — API admin/players/reset-password 48–51 changes hash only. G tested update, not revocation.
- **A ML-6 early hint** — API hints/view 70–74 filters by assignment without current step. P tested correct step only.
- **A ML-6 early start** — API hints/start-clue 77–93 lacks current-step predicate. S
- **A ML-8 delivery failure** — API auth/verify/send 51–76,95–106 counts consumed delivery failures. T provider timeout only. O used dev delivery.
- **A ML-9 data types** — lib/types.ts 103–122,148–180 omits verification, hint availability and score fields. S
- **A ML-9 admin type** — app/admin/layout.tsx 21 types admin as Team. S
- **A ML-9 logout** — contexts/AuthContext.tsx 13,75 types async logout as void. S
- **Review organization isolation** — G cross-club pause rejected, W switching cleared prior assets, T cross-club upload rejected. H3 still open.
- **Review admin role checks** — lib/auth/session.ts 202–225, API super-admin/stats 8. G and T exercised role separation.
- **Review OTP storage** — M3 44–53,96–142. D and O verified constraints and confirmation.

### Phase 3.3 file inventory

Created `src/lib/auth/redirects.ts`, `src/instrumentation.ts`, `src/app/api/auth/player/route.ts`, `src/lib/auth/publication.ts`, `src/app/verify/page.tsx`, `src/lib/auth/security.test.ts`, `scripts/test-security.mjs`.

Modified `src/app/super-admin/layout.tsx`, `src/contexts/ThemeContext.tsx`, `.env.template`, `package.json`, `scripts/test-gameplay.ts`, `scripts/test-session.ts`, `src/app/admin-login/page.tsx`, `src/app/admin/layout.tsx`, `src/app/admin/qr-codes/page.tsx`, `src/app/api/admin/monitor/route.ts`, `src/app/api/admin/players/reset-password/route.ts`, `src/app/api/admin/qr/fake/route.ts`, `src/app/api/auth/admin-login/route.ts`, `src/app/api/auth/login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/me/route.ts`, `src/app/api/auth/register/route.ts`, `src/app/api/auth/verify/confirm/route.ts`, `src/app/api/auth/verify/send/route.ts`, `src/app/api/hints/start-clue/route.ts`, `src/app/api/hints/view/route.ts`, `src/app/api/hunt/current-clue/route.ts`, `src/app/api/hunt/leaderboard/route.ts`, `src/app/api/progress/route.ts`, `src/app/api/scan/handler.ts`, `src/app/api/teams/[id]/route.ts`, `src/app/hunt/page.tsx`, `src/app/login/page.tsx`, `src/app/progress/page.tsx`, `src/app/register/page.tsx`, `src/app/scan/page.tsx`, `src/contexts/AuthContext.tsx`, `src/lib/auth/otp.ts`, `src/lib/auth/session-token.ts`, `src/lib/auth/session.ts`, `src/lib/types.ts`, `src/proxy.ts`.

Updated this tracker alongside the code. The branch remains staging-build-v1. The existing development migration ledger and pending registration default were preserved.

## Phase 3.4 player gameplay

The main table retains historical causes. The following evidence updates the affected rows.

| Finding | Previous | Current | Files | Cause and change | Verification and limits |
|---|---|---|---|---|---|
| A C4 + B p3 first hint | STILL PRESENT | FIXED AND VERIFIED | Hunt, hints | UI required withheld hint text. Availability now uses has_hint and only authorized reveal returns content. | Clock and API tests. Browser revealed and retained the hint after refresh. |
| A C4 zero delay | STILL PRESENT | FIXED AND VERIFIED | Hunt, hints | A truthy check dropped zero. Shared delay computation accepts zero and rejects blank hints. | Clock and API tests. Immediate browser reveal. |
| A C5 + B p2 waiting room | STILL PRESENT | FIXED AND VERIFIED | Hunt | Order lookup ran before state selection. Waiting now returns team progress without clue content. | Clock tests. Verified waiting refresh and automatic start with two authenticated players. |
| A C5 + ML-2 late teams | STILL PRESENT | PARTIALLY FIXED | Hunt | Active teams can lack an order. The player now sees a recoverable state with automatic polling. | API test covers missing order. No browser test of late registration. Admin admission remains undecided. |
| A C6 progress field | STILL PRESENT | FIXED AND VERIFIED | Progress | Missing totalClues forced client inference. API now returns the count. | API count and locked future text assertions. Two-clue browser journey. |
| A C6 + B p3 completed journey | FIXED AND VERIFIED | FIXED AND VERIFIED | Progress, Hunt | Previously fixed count handling retained with server completion state. | Clock test and completed journey navigation and refresh. |
| A H3 leaderboard audience | FIXED AND VERIFIED | FIXED AND VERIFIED | Rankings | Existing event and organization publication allowlist retained. | Security script and browser requests checked published fields and denied private reads. |
| A H3 leaderboard caching | FIXED AND VERIFIED | FIXED AND VERIFIED | Rankings | Retained private no-store API. Rankings refresh only while expanded. | Audience checks with separate browser contexts. No shared proxy tested. |
| A H6 + B p3 stopped hunt | STILL PRESENT | PARTIALLY FIXED | Hunt, Progress, Scan | Time-only inference could keep stopped hunts live. Server state gates gameplay and hides the clue. | Stopped incomplete player saw no clue and received 403 on scan. Clock and stopped API tests. Administrator controls remain open. |
| A H6 clocks | PARTIALLY FIXED | PARTIALLY FIXED | Hunt, Progress, hints | Client wall time ignored pauses. Server computes active elapsed time and client interpolates while active. | Clock tests and frozen browser timer with denied scan then resume. Admin monitor deferred. |
| A H7 fake redirects | FIXED AND VERIFIED | FIXED AND VERIFIED | Scan | Retained local path and exact HTTPS hostname validation. | Destination tests and browser API decoy request without progression. |
| A H8 camera lifecycle | STILL PRESENT | FIXED AND VERIFIED | Scan | A changing callback triggered teardown. Lifecycle cleanup and serialized camera operations now use an instance guard. | Simulated Chromium stream started and tracks ended on pause. Physical and Strict Mode checks remain. |
| A H8 retry | STILL PRESENT | FIXED AND VERIFIED | Scan | Restart overlapped teardown. Retry now waits for camera operations and guards duplicate submissions. | Simulated initial permission failure followed by successful retry. Device checks remain. |
| A ML-6 early hint | FIXED AND VERIFIED | FIXED AND VERIFIED | Hunt, hints | Current-step restriction retained. Delay and pause checks use shared timing. | API rejects future and absent hints. Browser request rejected before deadline. |
| A ML-6 early start | FIXED AND VERIFIED | FIXED AND VERIFIED | hints | Timer initialization retains the current-step filter inside the locked transaction. | Future timer request denied in rollback fixture. |
| A ML-7 concurrent timer | STILL PRESENT | FIXED AND VERIFIED | Hunt, hints | Read before write could race. Lock event then team before timer initialization. | Concurrent HTTP requests returned the same clue start time. Backend PIDs were not captured. |
| Review pauses | FIXED AND VERIFIED | FIXED AND VERIFIED | Hunt, hints, Scan | Existing persisted pauses now also drive player timers. | Multiple intervals simulated. Browser pause and resume tested. |
| Review scoring | FIXED AND VERIFIED | FIXED AND VERIFIED | Scan, Progress | Existing transactional award retained with event locking before team locking. | Lifecycle simulations and concurrent teammate scan. One hinted award, one rejection, then normal award. |

### File and evidence key

- Hunt covers `src/app/hunt/page.tsx` and `src/app/api/hunt/current-clue/route.ts`. Hints covers `src/app/api/hints/{start-clue,view}/route.ts`.
- Progress covers `src/app/progress/page.tsx` and `src/app/api/progress/route.ts`. Scan covers `src/app/scan/page.tsx` and `src/app/api/scan/handler.ts`. Rankings is `src/components/Rankings.tsx`.
- Shared logic lives in `src/lib/gameplay/hunt-lifecycle.ts` and `src/lib/gameplay/use-game.ts`. Each screen polls four seconds after the last response, with a 15-second timeout, reconnect retry and cancellation. Expanded rankings refresh every ten seconds. The existing event end date remains an independent cutoff even when pauses extend the active-time budget.
- `package.json` includes `src/lib/gameplay/clock.test.ts`. All 40 tests and 17 lifecycle simulations passed. Session smoke, expanded `scripts/test-security.mjs` with rollback, TypeScript and production build passed. ESLint had zero errors and eight warnings.
- Local production build, Chromium at 390 CSS pixels, two isolated organizations on the confirmed Neon development branch. Registration, login, development OTP confirmation for both players, separate administrator and player sessions, waiting refresh, automatic first clue, repeated concurrent hint reads, hidden future content, invalid, out-of-order, other-event/organization and fake scans were checked. Scan submissions used browser HTTP clients. The production build used a local development delivery handler for OTP. External email was never sent.
- Separate clients submitted concurrently through the application pool. Independent PostgreSQL backend identities were not measured. Camera testing used a simulated source. Physical iOS and Android, optical decoding, exhaustive network interruption, separate post-finish login, uploaded branding and every mobile layout were not independently verified in this pass.
- Release remains on hold. External delivery, simultaneous OTP requests over independent connections, the development runner’s node:crypto error, broader administrator authorization and the eight warnings remain open. Late teams need a decision between rejecting admission after start and atomically assigning an order on admission. No policy or schema change was made.
- The delayed button appeared after the one-minute wait. The hinted scan earned 5 and the unhinted scan 10. The journey showed 15 points before and after refresh. Finished scans were rejected and the published board remained accessible after stop. The runner removed its temporary records in a guarded transaction. No production operations or migrations.

## Phase 3.5 administrator review

Original causes remain in the main table. Status here supersedes earlier reports.

| Finding | Previous | Current | Implementation and evidence |
|---|---|---|---|
| A C2 bulk UI | REQUIRES PRODUCT DECISION | REQUIRES PRODUCT DECISION | Teams. Generation verified through API. Dashboard delivery awaits approval for one-time credentials or empty teams. |
| A C2 numbering | STILL PRESENT | PARTIALLY FIXED | Teams. Two batches around an existing Team 2 passed. A follow-up generated two teams after switching to cryptographically random password and username suffixes. Simultaneous cross-event generation untested. |
| A C2 order policy | PARTIALLY FIXED | PARTIALLY FIXED | Teams. Rotation replaces shuffle. Launch and completion passed. Prelaunch versus launch sequence equivalence was not checked. |
| B p2 seeded first event | STILL PRESENT | FIXED AND VERIFIED | Events. Unbound superadmin login and selector rendered. Explicit organization creation request returned the selected organization. |
| A C5 + ML-2 late teams | PARTIALLY FIXED | FIXED AND VERIFIED | Teams. Launch prevented registration and team creation with 409. Existing player continued to completion. |
| A H4 deletion | PARTIALLY FIXED | FIXED AND VERIFIED | Events. Empty draft deletion passed. Dependent and concluded event deletion returned 409. |
| A H4 + H6 errors | STILL PRESENT | FIXED AND VERIFIED | Events. Chromium showed the dependency conflict and retained the event. Other network error paths remain untested. |
| A H5 reorder | STILL PRESENT | FIXED AND VERIFIED | Clues. Full permutation in one transaction. Concurrent swaps returned 200 and 409. Readback confirmed the new order. Fresh installation remains untested. |
| A H5 structural edits | STILL PRESENT | FIXED AND VERIFIED | Clues. Rollback tests rejected create, edit, delete and reorder during active, paused and completed states. Foreign creation and reorder were denied. |
| A H6 + B p3 stopped hunt | PARTIALLY FIXED | FIXED AND VERIFIED | Events and Monitor. Dedicated stop synchronized monitor state. Completed event deletion denied. No restart control. |
| A H6 monitor end | STILL PRESENT | FIXED AND VERIFIED | Monitor. Chromium clicked End Event and observed Hunt Ended. |
| A H6 pause controls | STILL PRESENT | FIXED AND VERIFIED | Events. Chromium clicked Start, Pause and Resume and observed each control transition. |
| A H6 clocks | PARTIALLY FIXED | PARTIALLY FIXED | Monitor. Player and monitor agreed during active, paused and resumed states with identical frozen budget. Individual clue elapsed display needs browser verification. |
| A ML-1 status | STILL PRESENT | FIXED AND VERIFIED | Teams. Rollback test reopened full teams after transfer and removal. |
| A ML-1 capacity | STILL PRESENT | FIXED AND VERIFIED | Teams. Concurrent transfers returned 200 and 409 with one destination member. Independent signup contention also passed. |
| A ML-1 event scope | STILL PRESENT | FIXED AND VERIFIED | Teams. Cross-event club move and cross-organization superadmin move denied. |
| A ML-2 limits | STILL PRESENT | FIXED AND VERIFIED | Teams. Invalid bounds rejected and single slot enforced. |
| A ML-2 duplicate names | STILL PRESENT | FIXED AND VERIFIED | Teams. Case-insensitive duplicate rejected with 409 on development. |
| A ML-3 date and duration | STILL PRESENT | FIXED AND VERIFIED | Events. Automated invalid dates, duration and bounds tests passed. API rejected negative duration. |
| A ML-3 timezone | STILL PRESENT | PARTIALLY FIXED | Events. Explicit offset automated check passed. Local midnight UI not tested. |
| A ML-3 direct lifecycle changes | STILL PRESENT | FIXED AND VERIFIED | Events. Generic activation rejected with 400. Dedicated lifecycle succeeded. |
| A ML-4 QR origin | STILL PRESENT | PARTIALLY FIXED | QR. Unit origin checks and two-image ZIP passed. No optical decode or deployment verification. |
| Review organization isolation | PARTIALLY FIXED | PARTIALLY FIXED | Authorization. Foreign creation rejected and player denied admin events. Full mutation matrix outstanding. |
| Review registration default | REQUIRES PRODUCT DECISION | FIXED AND VERIFIED | Teams. Development returned pending. Closed transfer denied and opening enabled admission. Fresh schema still differs. |

### Evidence and file key

- Events covers UI admin/events, super-admin/events, API admin/events and its start-hunt and pause-hunt routes, lib/admin/event-input.ts and its test. Existing stop-hunt closes open pauses. No restart or scan reset. Initialized settings and dependent deletion return conflicts.
- Monitor covers UI and API admin/monitor. Both player and monitor use gameClock. The monitor adds elapsed time for the current clue. Poll failures display a retry message.
- Clues covers UI admin/clues, API admin/clues and its reorder route. Event locks serialize writes. Prelaunch ordering uses temporary steps above the maximum.
- Teams covers UI admin/teams, API admin/teams, generate, score, admin/players/[id], move, auth/register and teams/available. Opening a team enables prelaunch event availability. The approved cutoff excludes new members and teams after initialization. Development defaults to pending. Current migration definitions default to open and exclude pending. No migration ran.
- QR covers UI admin/qr-codes, API admin/qr/generate, token, lib/admin/app-origin.ts and .env.template. The test build used https://huntbase.example. No external destination was visited. Existing decoy and publication allowlists remain in force.
- Authorization covers scripts/test-security.mjs and existing session guards. The extended development security script passed and rolled back all fixtures. The npm suite in package.json passed 43/43, lifecycle simulations 17/17, session smoke, build, TypeScript and diff checks passed. Lint fell from eight warnings to seven with the unused QR import removed.
- Chromium used the production build and development OTP delivery. Browser UI checks covered the organization selector and live monitor. Browser HTTP clients exercised both admin logins, event and team preparation, launch, OTP, pause, resume, scans, completed-team monitoring, stop and theme read. Test setup inserted only organizations and administrators. The application created all gameplay records.
- The browser registration race returned 200 and 400. A second race held two concurrent handler transactions at a barrier on PostgreSQL backends 2131 and 2548 and confirmed exactly one membership. Independent read-only verification on the development target found zero remaining test organizations or fixture administrators.
- Carry forward real email delivery, concurrent OTP, development node:crypto, physical camera and optical decoding, Strict Mode, interrupted networks, separate post-completion login, broad mobile and branding coverage. Comprehensive administrator button, error-state and authorization combinations remain incomplete.
- Follow-up browser testing on 26 December covered concurrent moves and reordering, visible deletion conflicts, lifecycle buttons and monitor stop. Independent read-only verification found zero remaining fixture organizations. The follow-up build passed with seven lint warnings. QR origin and event validation tests include explicit offsets, absent zones and invalid calendar dates.

## Final teammate findings review · 26 December 2026

The deduplicated table is the finding-by-finding map. A and B rows correspond to the original reports against ade364274d2ac5d94ea7c615c7d8f45573d27c75. Rows beginning with Review are subsequent audit findings. This section supersedes historical action items above.

| Original report group | Current implementation and evidence |
|---|---|
| A C1–C3 and B first event | Proxy, connection, role dashboards, event creation, registration and verification. Webpack returned 200 for login and scan, 401 for protected anonymous events after scoping production imports to Node in src/instrumentation.ts. |
| A C2 generation | Option 2. The admin teams form submits an empty batch without a captain, password or credential download. Existing memberships and roles are untouched. The launch route alone assigns clue orders. |
| A C4–C6 and B gameplay | Waiting, timed hints, progression and journey use server state. Chromium recovered from a failed current-clue request via Retry. After stop, a fresh authenticated login for a finished team showed 10 points. The login exception requires both completed status and recorded finish. |
| A H1–H3 | Role cookies, redirects, session revocation, player disclosure and published leaderboards covered by the security suite. |
| A H4–H6 and B stop | Event locks, conflicts, atomic reorder, dedicated lifecycle actions and monitor clocks. Existing browser checks covered controls and server pause synchronization. |
| A H7–H9 | Asset validation, decoy restrictions and secret checks passed. Webpack development Chromium started a simulated camera and the track ended on pause. Cleanup now explicitly stops captured tracks. The initial immediate pause timed out. The successful run waited for video readiness. No physical device or explicit Strict Mode remount instrumentation. |
| A ML-1–ML-3 | Team capacity, reassignment, duplicate names, event validation and admission policy covered by guarded route tests. |
| A ML-4–ML-7 | Both ZIP PNGs matched expected HTTPS event token images. Missing origin returned 503. Password reset, hint authorization and timer protection remain covered by security and prior concurrency tests. |
| A ML-8 | Simultaneous send handlers synchronized on PostgreSQL backends 5930 and 5697. One 200, one 429, successful confirmation. Development delivery only. External provider remains unverified. |
| A ML-9–ML-12 | Shared gameplay types updated and unused legacy map removed. No active legacy provider or former brand references found in src or scripts. No source consumers of next-themes or sonner. Removed both from package.json and lockfile. Dashboard routes, theme and asset tests passed. |

### Verification boundaries

- The main suite passed 43/43 including administrator, branding and upload tests. Lifecycle simulations passed 17/17. Session smoke, expanded scripts/test-security.mjs, TypeScript, production build and git diff --check passed. Seven lint warnings remain.
- Guarded temporary tables reproduced fresh clue and team uniqueness plus the fresh registration constraint and default. Reordering, bulk generation, closure, round-robin launch and stop passed and rolled back. This was a focused compatibility check. No full fresh installation or migrations were executed. Fresh definitions still default to open and exclude pending. Development supplied pending.
- Additional audit items still open are exhaustive organization isolation verification and the historical asset migration ledger discrepancy. No history was fabricated. The production branch was untouched.
- Independent read-only verification found zero remaining organizations from all three final browser runs. The prior historical sections retain their original evidence and counts.
