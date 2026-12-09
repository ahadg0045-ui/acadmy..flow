-- AcademyFlow — Cloudflare D1 schema (migration 0004)
-- Token-version revocation: bumping a staff member's token_version invalidates
-- every previously issued token (payload embeds the version; verification compares).
-- Apply with: wrangler d1 execute academyflow --file=./migrations/0004_fixes.sql --remote

ALTER TABLE staff ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1 CHECK (token_version >= 1);
