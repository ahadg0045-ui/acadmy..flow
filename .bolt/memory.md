# Project memory

## Product intent & audience

- **AcademyFlow**: academy/education management app, cloned from `github.com/broahad79-lab/acadmy.flow` (main branch, confirmed source of truth).
- Vite + React + Tailwind + lucide-react frontend, integrated with a Cloudflare Worker backend using D1. All pages run on real Worker API data; demo/sample data fully removed.
- Auth model: PBKDF2-SHA256 passwords, HMAC-SHA256 signed tokens (12h expiry, `token_version` revocation), per-account login throttling (5 fails → 15-min lockout). Roles: admin (staff/settings/reports), operator (call-job writes); finer roles including Attendance Tracker (read-only fee visibility).
- Analytics Dashboard (attendance + parent-call insights) for staff; Student Status and Monthly Fees modules.

## Brand personality & voice

- No explicit brand or voice signals yet.

## Visual design & UX direction

- Preserve existing design as-is; no redesigns, overwrites, or removals of code/styles.
- Data pages implement loading (skeletons), error, and offline states (AppContext pattern) with retry actions.
- Header shows a "Live Data" badge.
- Analytics page: pure Tailwind/CSS charts (no chart libraries), summary cards with trend indicators, line chart (7/28/90 days), horizontal bars color-coded by performance, CSV export.
- Fees page pattern: filterable list (month/status/search) with summary counts (paid, not paid, overdue); Generate panel for month/amount/due date/class scope.
- Attendance marking includes a per-student Fee column showing current-month Paid/Not Paid status.

## Decisions, constraints & rationale

- Git blocked in workspace; repos imported via archive download.
- Preserve existing code/features (esp. class-wise Parent Calls) and attendance workflow; default read-only unless changes requested.
- Known cosmetic issue: login audit rows label students as `staff` entity type (works after migration 0003; not fixed).
- Analytics: Worker aggregation route computes all stats in the database; readable by all staff roles.
- Login setup: one-time `worker/scripts/bootstrap-admin.ts` creates the first admin; later staff created in-app. Password recovery documented in DEPLOYMENT.md section 4 (fresh hash + bump `token_version`).
- Login troubleshooting order: `/api/health` → CORS origin match → staff row `active`; 15-min lock after 5 failures is expected.
- **Student status module**: Deactivate/Reactivate (admin only) on Students page; inactive students excluded from new attendance rosters and fee generation; history untouched. Class/section archiving (admin only) hides from pickers/filters without deleting — history intact.
- **Monthly fees module**: migration `0005_fees_archiving.sql`; monthly fee records with amount, due date, Paid/Not Paid; idempotent generation per month, skips inactive students. Payment verification (admin/authorized staff, server-side enforced) with optional slip reference, recorded verifier + timestamp; paid records can't be silently edited. Attendance Trackers/Operators view fee status read-only.
- **D1 configured**: `worker/wrangler.toml` bound to existing database `academyflow-db` (ID `0c0a3bb5-d264-4424-b28e-6eb5d33a8875`), binding name `DB`; rest of config untouched. Worker type check passed. No DB created, no migrations run, nothing deployed.
- User prefers minimal token usage; brief gap reports. Do not execute SQL or deploy.

## Open questions & assumptions

- Remaining deployment prerequisites (user-side): run migrations 0001–0005 (0005 required for fees/archiving), bootstrap admin, seed classes/sections, secrets `AUTH_TOKEN_SECRET` and `FRONTEND_ORIGIN`, Worker deploy, `VITE_API_URL` + frontend rebuild.
- Non-admin staff see an empty staff list on Staff page (admin-only by design — verify acceptable).
- Analytics page shows offline/error state until Worker is deployed with the aggregation route; verify real numbers post-deployment.
- Verify fee generation/verification flows and attendance fee column against real data post-deployment.