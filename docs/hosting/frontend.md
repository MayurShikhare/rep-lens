# Vercel frontend

Status: local implementation prepared; no Vercel project created or deployed.

The React/Vite app builds to `dist` with `npm run build:client`. `vercel.json` selects the Vite preset and SPA fallback, excluding API paths. Vercel serves static UI assets; uploads and analysis requests go directly to the Azure API. The Vite development proxy remains available for local development.

## Deployment configuration

Set these **build-time** variables in the intended Vercel environment, then rebuild:

- `VITE_API_BASE_URL`: HTTPS origin of the Azure API, without `/api`, query, credentials, or fragment. Example: `https://<api-host>`. Empty uses same-origin `/api` for local Vite proxy development.
- `VITE_CLERK_PUBLISHABLE_KEY`: publishable key of the matching Clerk application.
- `VITE_AUTH_MODE=local`: optional local Vite development only; production builds ignore this bypass. The backend must separately use its explicit local auth mode.

Never put Clerk secret keys, OpenAI keys, database credentials or Azure credentials in a `VITE_` variable. Vite exposes those variables in browser bundles. Configure the Azure `API_ALLOWED_ORIGINS` and Clerk allowed origins with the exact frontend origin, including separately approved preview domains. Avoid granting every Vercel preview access to production data.

Vercel configuration and Vite build behavior: https://vercel.com/docs/frameworks/frontend/vite and https://vercel.com/docs/project-configuration/vercel-json.

## Agreed API contract

All requests obtain a fresh Clerk token and send `Authorization: Bearer …`. Browser credentials are omitted, responses are not cached, and multipart boundaries are browser-generated.

- `POST /api/jobs`: multipart field `video`, existing `Job` JSON response.
- `GET /api/jobs/:id`, `POST /api/jobs/:id/assess`: existing `Job` response; polling preserves the synchronized overlays.
- `GET /api/jobs/:id/media-url`: authorized `{url, expiresAt?}` with ISO expiry, granting only short-lived playback access. Refresh one minute before expiration and restore playback position. Only 404/501 falls back to authenticated `GET /api/jobs/:id/media` as a browser blob for local compatibility. No Clerk token is put in a URL.
- `GET /api/jobs/:id/export` and `GET /api/source`: authenticated binary downloads. Source PDFs open with the existing reference-page offset. Temporary object URLs are revoked.

API/data ownership checks remain authoritative. Signed media links are bearer capabilities until expiry; keep them short-lived and avoid logging them. Local fallback downloads the whole normalized video into browser memory; cloud deployment should provide media-url so range playback stays efficient. Refreshing a signed playback URL preserves the current timestamp but may pause playback while the browser reloads it.

## Validation and release gates

Run `npx tsc --noEmit`, `npx tsx --test tests/frontend-api.test.ts`, and `npm run build:client`. API tests cover token rotation, unauthorized access, multipart headers, bad API origins, HTML misrouting and explicit local auth.

Before actual deployment, the master chat must settle the Vercel project/team, frontend domain, Azure API origin, Clerk app and cost/access approval. Then verify sign-in/out, invite acceptance, cross-account denial, direct upload, processing polling, timestamp overlays, seeking after signed-link renewal, export/source access, and a bookmarked `?job=` reload in a real browser against the chosen environment. Cloud access and end-to-end checks cannot be completed without those targets.
