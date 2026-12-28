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
5. Prize config fields: `type` is `normal`, `compensation`, or `grand`; `mode` is `rate` or `guaranteed`; `quantity` is the total number of that prize; `ratePercent` is its chance per draw when `mode` is `rate`; `guaranteedRound` is the exact global round when `mode` is `guaranteed`. The sum of rate-mode percentages must not exceed 100%; the unallocated percentage is a salt/no-prize result. Prize quantities are hard caps; the draw engine also ensures configured rate-mode prizes are cleared by the maximum round (while reserving guaranteed rounds), so a 1,000-round box with 70 total prizes can finish with 930 salt results.
6. A guaranteed prize is excluded from rate draws and can only be awarded on its configured round. A box closes when all prize inventory is exhausted or its maximum round count is reached.
7. Test with a separate test box and small price before enabling a live box. Verify member wallet, draw history, admin history, and simultaneous requests.

The Lucky Box draw API uses the member session and D1 batch transaction to allocate a global round, debit wallet credit, decrement prize inventory, and insert draw/ledger history together. Admin cannot delete a box or prize that has already been awarded because its history must remain auditable.


## Lucky Box troubleshooting
- If the Lucky Box does not appear in the storefront, open Admin → Lucky Box and confirm **เปิดให้ลูกค้าเห็นและสุ่มได้** is checked, then save.
- The supplied screenshot showed `isActive: false`; an inactive box is intentionally hidden from the storefront by `/api/lucky-box`.
- If the admin page reports that the Lucky Box tables are not installed, run `migration-lucky-box.sql` once in the existing D1 database `doctorstore-db`. Do not create a new database and do not run the migration repeatedly unless you know why.
- After deployment, sign in again, create or select a box, add at least one prize with quantity greater than zero, set a valid price and maximum round count, and enable it.
- Test using a separate box and a low price before enabling a live box.
