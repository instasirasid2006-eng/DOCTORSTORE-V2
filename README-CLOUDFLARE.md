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
