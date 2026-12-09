# AcademyFlow Deployment Guide

Frontend: Vite + React (this repo root). Backend: Cloudflare Worker (`worker/`) with a D1 database.

## 1. D1 database (already created)

The project uses the existing database **`academyflow-db`** (ID `0c0a3bb5-d264-4424-b28e-6eb5d33a8875`), already bound as `DB` in `worker/wrangler.toml`. Do **not** create another database — all commands below target `academyflow-db`.

## 2. Apply migrations (in order, 0001 → 0005)

```bash
wrangler d1 execute academyflow-db --remote --file=./migrations/0001_init_d1.sql
wrangler d1 execute academyflow-db --remote --file=./migrations/0002_fixes.sql
wrangler d1 execute academyflow-db --remote --file=./migrations/0003_fixes.sql
wrangler d1 execute academyflow-db --remote --file=./migrations/0004_fixes.sql
wrangler d1 execute academyflow-db --remote --file=./migrations/0005_fees_archiving.sql
```

Order matters: 0002 alters tables created in 0001; 0003 rebuilds `audit_events` (created in 0002); 0004 adds `staff.token_version`; 0005 creates `monthly_fees` and adds the `archived` columns to `classes`/`class_sections`. Verify:

```bash
wrangler d1 execute academyflow-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Expected tables: `classes`, `class_sections`, `staff`, `students`, `attendance_sessions`, `attendance_records`, `verifications`, `call_jobs`, `call_notes`, `settings`, `audit_events`, `login_throttle`, `monthly_fees` — plus the seeded `settings` row (`SELECT * FROM settings` returns one row).

## 3. Seed classes and sections

Students require valid class/section IDs. Insert one class per row, then its sections (IDs are arbitrary unique strings):

```bash
wrangler d1 execute academyflow-db --remote --command "INSERT INTO classes (id, name, class_teacher, room) VALUES ('c6', 'Grade 6', 'Teacher Name', 'Room 101')"
wrangler d1 execute academyflow-db --remote --command "INSERT INTO class_sections (id, class_id, section) VALUES ('c6a', 'c6', 'A')"
```

Repeat per class/section. (Optionally put these into a `seed.sql` and run it as one file.)

## 4. Create the first Administrator

There is no signup path; the first admin must be bootstrapped directly. From the `worker/` directory:

```bash
node --experimental-strip-types scripts/bootstrap-admin.ts "Admin Name" admin@youracademy.com "+1 555 0100" "YourStr0ngPassword"
```

The script prints a single `wrangler d1 execute` command (the password is already PBKDF2-hashed; the plaintext is never stored or transmitted). Run that command, verify the row, then **delete the script**.

### Resetting the first admin's password (if locked out)

Password resets in the app require an existing signed-in Administrator. If the only admin loses their password, repeat the bootstrap flow with a new password and an `UPDATE` instead: run the script again (it prints an INSERT — replace `INSERT INTO staff (...) VALUES (...)` with `UPDATE staff SET password_hash = '<hash>', token_version = token_version + 1 WHERE email = '<email>'`), or generate the hash with one Node line using the same PBKDF2 scheme:

```bash
node --experimental-strip-types -e "import('./worker/src/auth.ts').then(async m => console.log(await m.hashPassword('NewStr0ngPassword')))"
```

then:

```bash
wrangler d1 execute academyflow-db --remote --command "UPDATE staff SET password_hash = '<hash>', token_version = token_version + 1 WHERE email = 'admin@youracademy.com'"
```

Bumping `token_version` signs out every existing session for that account.

## 5. Set Worker secrets

```bash
cd worker
wrangler secret put AUTH_TOKEN_SECRET   # long random string, e.g. openssl rand -base64 48
wrangler secret put FRONTEND_ORIGIN     # exact frontend origin, e.g. https://academyflow.yourdomain.com
```

CORS is locked to `FRONTEND_ORIGIN` exactly (scheme + host + port, no trailing slash mismatch). Browser requests from any other origin are blocked.

## 6. Deploy the Worker

```bash
cd worker
wrangler deploy
```

Note the deployed URL (`https://academyflow-api.<your-subdomain>.workers.dev`).

## 7. Configure and build the frontend

```bash
# repo root
VITE_API_URL=https://academyflow-api.<your-subdomain>.workers.dev npm run build
```

`VITE_API_URL` must match the deployed Worker URL with no trailing slash (the client strips one if present). Deploy the `dist/` output to your static host. That host's origin must equal `FRONTEND_ORIGIN` exactly.

## 8. Post-deployment verification

| Check | How | Expected |
|---|---|---|
| Worker alive | `curl https://<worker-url>/api/health` | `{"ok":true}` |
| CORS | DevTools → Network on a login attempt from the app origin | Response carries `Access-Control-Allow-Origin: <your origin>` |
| Login | Sign in with the bootstrap admin | Redirects to dashboard; token stored |
| Roles | Create an Operator via Staff Management; sign in as them | Sees only Dashboard + Parent Calls |
| Attendance flow | Mark students, submit a session | Session locks; further edits return 409 |
| Parent Calls | Verify a student absent → check queue | Job appears, grouped class-wise; status updates persist |
| Revocation | Reset a staff password from another admin session | That staff member's next request returns 401; they sign in again with the new password |
| Rate limiting | 5 wrong passwords on one account | 429 with lockout message; clears after 15 minutes |

## 9. Rollback

- **Frontend**: redeploy the previous `dist/` build (keep the last known-good build artifact, or roll back on your static host).
- **Worker**: `wrangler rollback` (restores the previous deployment; D1 data is untouched).
- **D1**: point-in-time recovery via the Cloudflare dashboard (D1 → database → Restore) covers data loss. Migrations are forward-only; do not "un-apply" — restore instead.

## 10. Operational notes

- Tokens expire after 12 hours; users sign in again. Password reset revokes all of a user's tokens immediately.
- `login_throttle` self-cleans expired lockouts on the next login attempt.
- All writes are audited to `audit_events` (append-only).
