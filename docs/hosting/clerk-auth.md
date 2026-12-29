# Clerk identity and access control

User-selected existing application: `app_3O26532CF5VgVW4R7c8xUvx7AYY`. Keep React/Vite and Express; do not run Clerk init or create a replacement application.

## Implemented modules

- `server/auth.ts`: Clerk SDK session verification; bearer-only API credentials; exact trusted frontend origins; signed-out/pending sessions denied. Authentication sets `res.locals.identity = {userId, isAdmin}`. Use `getIdentity(res)` in handlers.
- `canAccessOwnedResource(identity, ownerUserId)` requires exact ownership even for admins. Missing owners are denied, including old local records. Stamp the owner from verified identity at creation; never accept a client-provided owner. Apply the check to reads, retries, media URLs, raw media, exports and deletion; filter list queries by owner. Prefer indistinguishable 404 responses for missing and other-owner resources.
- `requireAdmin` is reserved for explicit administrative routes. Admin IDs come from trusted server configuration, not client metadata or request body. This does not create an invitation endpoint or send invitations.
- `src/auth/AuthBoundary.tsx`: loading, configuration error, sign-in and account controls; signed-in children remount when user identity changes. `useSessionToken()` returns a stable fresh-session token getter. The API client must attach the token in the Authorization header. Use authenticated fetch for private downloads and API-issued short-lived Blob URLs for playback; never place session tokens in URLs.

## Integration contract

```ts
app.get('/api/health', healthHandler);
app.use('/api', ...createAuthentication({
  secretKey: required('CLERK_SECRET_KEY'),
  publishableKey: required('CLERK_PUBLISHABLE_KEY'),
  authorizedParties: required('CLERK_AUTHORIZED_PARTIES').split(',').map(s => s.trim()),
  adminUserIds: (process.env.CLERK_ADMIN_USER_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean),
}));
```

Mount auth before upload middleware or any protected route. Handle CORS preflight before auth. Restrict CORS separately to the exact frontend origins. `authorizedParties` validates the token's originating party; it is not a CORS configuration.

Frontend: wrap App in `AuthBoundary`, passing `VITE_CLERK_PUBLISHABLE_KEY`. Do not put any secret key in a VITE-prefixed variable. API/package owner installs `@clerk/express` and `@clerk/react`.

Explicit local mode: API may select `createLocalAuthentication({nodeEnv: process.env.NODE_ENV, host})` only when `AUTH_MODE=local`. It requires NODE_ENV=development, loopback binding, and loopback peer. Fixed identity is `local-development`, never admin. Frontend may enable `localDevelopment` only for `import.meta.env.DEV && VITE_AUTH_MODE==='local'`. Missing Clerk keys never select local mode. Cloud deployments must use Clerk.

## Clerk instance setup still required

1. Link the selected application after verifying host CLI login and absence of conflicting keyless claim files. Do not read existing environment files or print secrets. Pull development keys only into the agreed local ignored env file; coordinate with API owner because Vite and Express need different publishable-key names.
2. Set Access mode to **Invite-only** (`restricted`) in the selected development instance, and separately in production when authorized. Invitations should use the hosted Account Portal acceptance flow. Hiding sign-up controls alone is not invite-only enforcement.
3. Configure email verification codes as the desired authentication method; confirm final settings with owner. Do not enable organizations for this individual-account application.
4. Have the owner create/accept their individual account, then use their immutable Clerk user ID in `CLERK_ADMIN_USER_IDS`. Do not use email matching to authorize admin access. No accounts/invitations are created by this code.
5. Add exact deployed frontend origins to `CLERK_AUTHORIZED_PARTIES`, plus intentional localhost origins for development only. Confirm production Clerk domain, keys and approved hosts before deployment.
6. Run real sign-in/sign-out and invitation acceptance checks once configured. Test two users: cross-user job/media/export/retry access must be denied; account switching must clear the previous review UI. Unit tests do not substitute for a real Clerk session test.

## Validation

`npx tsx --test tests/auth.test.ts`: policy, missing/bad bearer, configuration, local-mode limits and admin denial. `npx tsc --noEmit` validates SDK integration. Tests use no live credentials or network identity calls.

Official references:
- https://clerk.com/docs/react/getting-started/quickstart
- https://clerk.com/docs/expressjs/getting-started/quickstart
- https://clerk.com/docs/reference/express/clerk-middleware
- https://clerk.com/docs/reference/express/get-auth
- https://clerk.com/docs/guides/secure/restricting-access
