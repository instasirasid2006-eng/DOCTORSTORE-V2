# DoctorStore — Cloudflare Workers + D1 + Supabase Storage

## Cloudflare deployment configuration

- Repository root contains `index.html`, `styles.css`, `app.js`, `worker.js`, and `wrangler.jsonc`.
- Worker entry point: `worker.js`.
- Static Assets directory: `.` (repository root).
- Build command: leave empty (no framework build step).
- Deploy command: `npx wrangler deploy`.
- D1 binding: `DB` → existing database `doctorstore-db`. Do not recreate or delete this database.
- `wrangler.jsonc` must be the configuration used by the deployment. This project is a Worker with Static Assets, not a static-only Pages deployment.

## Supabase Storage

Create/use a **public** Storage bucket named `doctorstore-images`. Set these as Cloudflare Worker Secrets (not plain text in source files):

- `SUPABASE_URL` — Supabase Project URL, for example `https://YOUR-PROJECT-REF.supabase.co`.
- `SUPABASE_SERVICE_ROLE_KEY` — service role secret from Supabase API keys.

The service role key is read only by `worker.js`. Never place it in `app.js`, `index.html`, or any public repository file. The browser uploads images to `/api/admin/images`; the Worker checks the admin session and sends the file to Supabase Storage. Public image URLs are saved in the existing D1 `store_data` values.

Supported image formats: JPG, PNG, WEBP, GIF, AVIF. Maximum file size: 10 MB.

## Existing data safety

- The existing D1 database and tables are retained. No schema migration is required for the image provider change.
- Member login, sessions, orders, wallet balances, and top-up records continue to use D1.
- Member logout deletes only the matching session row and clears the session cookie.
- Image records still containing legacy `/media/...` R2 URLs are deliberately rejected during save instead of silently being written as broken links. Check the existing D1 image references and migrate any such objects before deploying the R2-free version.

## Health check

After deployment, open `/api/health`. A successful response should include `ok: true` and `database: "doctorstore-db"`. Test member login/logout, admin login, wallet, orders, and image upload before normal use.


## Lucky Box setup

1. Keep the existing `doctorstore-db` database. Do not create a replacement database.
2. Deploy the updated Worker with `npx wrangler deploy`. The Worker now creates the three Lucky Box tables and indexes automatically on the first Lucky Box API request (using `CREATE TABLE IF NOT EXISTS`), so a manual migration is normally unnecessary.
3. Sign in to DoctorStore Admin → Lucky Box. Create a box, set its price and maximum rounds, add prizes, then enable it.
4. If you prefer a manual setup, `migration-lucky-box.sql` remains available and safe to run once against the same existing D1 database.
5. Prize config fields: `type` is `normal`, `compensation`, or `grand`; `mode` is `rate` or `guaranteed`; `quantity` is the total number of that prize; `ratePercent` is its chance per draw when `mode` is `rate`; `guaranteedRound` is the exact global round when `mode` is `guaranteed`. The sum of rate-mode percentages must not exceed 100%; the unallocated percentage is a salt/no-prize result. Rate-mode prizes are selected only by their configured percentage and remaining inventory; they are not forced out at the end of the box. Prize quantities are hard caps. Guaranteed prizes are separate: one prize item per exact round, excluded from rate draws.
6. A guaranteed prize is excluded from rate draws and can only be awarded on its configured round. A box closes when all prize inventory is exhausted or its maximum round count is reached.
7. Test with a separate test box and small price before enabling a live box. Verify member wallet, member draw history, admin history, and simultaneous requests.
8. The storefront shows the latest configured box even when it is inactive, with a closed status and a disabled draw button. Only an active box can be drawn.
9. Members can view their own latest 100 draws in the Lucky Box detail page. Prize images can be uploaded from each prize form and are stored through the admin-only Worker upload endpoint.

The Lucky Box draw API uses the member session and D1 batch transaction to allocate a global round, debit wallet credit, decrement prize inventory, and insert draw/ledger history together. Admin cannot delete a box or prize that has already been awarded because its history must remain auditable.


## Lucky Box troubleshooting
- If the Lucky Box does not appear in the storefront, open Admin → Lucky Box and confirm **เปิดให้ลูกค้าเห็นและสุ่มได้** is checked, then save.
- The supplied screenshot showed `isActive: false`; an inactive box is intentionally hidden from the storefront by `/api/lucky-box`.
- If the admin page reports that the Lucky Box tables are not installed, run `migration-lucky-box.sql` once in the existing D1 database `doctorstore-db`. Do not create a new database and do not run the migration repeatedly unless you know why.
- After deployment, sign in again, create or select a box, add at least one prize with quantity greater than zero, set a valid price and maximum round count, and enable it.
- Test using a separate box and a low price before enabling a live box.


## Updated Lucky Box release checklist

1. Back up the existing `doctorstore-db` D1 database before deploying.
2. Confirm `DB` still points to the existing database in `wrangler.jsonc`. Do not create or replace it.
3. Confirm Worker secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured if you want to upload box/prize images.
4. Deploy from the project root with `npx wrangler deploy`.
5. Open `/api/health` and confirm `ok: true`.
6. Sign in as admin, open Lucky Box, configure a test box and upload a cover/prize image.
7. Test rate prizes (the configured percentage is not overridden to force inventory out) and guaranteed prizes (one item on one exact, unique round).
8. Test with two member sessions submitting draws at nearly the same time. Confirm every accepted draw has a unique round, one wallet debit, one transaction record, and one draw history record.
9. Test member history and admin history, then enable the intended live box.

The code-level checks performed for this package include `node --check app.js`, `node --check worker.js`, and local SQLite execution of the Lucky Box migration against the existing schema. These checks do not replace deployment testing against your live Cloudflare D1 and Supabase project.


## Lucky Box update (v4)
- Lucky Box draws are now mirrored into the existing `orders` table. Each draw uses its draw UUID as the order code, so members can copy it from purchase history.
- The customer-facing Lucky Box detail page supports selecting 1–20 draws with plus/minus controls and a total-price preview. Draws are sent sequentially to the Worker; if a later draw fails, already completed draws remain recorded and are reported to the member.
- The customer order-history view no longer displays order status and includes the requested screenshot/code contact note.
- No new D1 database or SQL migration is required for this update. Deploy the updated `worker.js`, `app.js`, and `styles.css` to the existing Worker/static assets.
