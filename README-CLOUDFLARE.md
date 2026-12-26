# DoctorStore — Cloudflare Workers Static Assets

## GitHub + Cloudflare Workers Builds
- Repository root must contain `wrangler.jsonc` and the `public/` directory.
- Website files (`index.html`, `styles.css`, `app.js`, and `assets/`) are inside `public/`.
- Configure the Cloudflare Workers Build deploy command as `npx wrangler deploy`.
- No framework build command is required for this static site.

The Wrangler config uses Worker name `doctor-store`. If your existing Worker has a different name, change the `name` value in `wrangler.jsonc` to that exact existing Worker name before deploying.
