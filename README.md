# LocalRecall Site

Landing page for LocalRecall, a local-first memory layer for AI coding agents.

## Requirements

- Node `22.12.0` or newer
- npm

## Development

```bash
nvm use 22
npm install
npm run dev
```

The app runs at `http://localhost:4321`.

## Environment

The site itself will render without backend credentials, but the waitlist API needs:

- `POCKETBASE_URL`
- `POCKETBASE_COLLECTION`

Recommended for locked PocketBase collections:

- `POCKETBASE_AUTH_TOKEN`

Optional but recommended for abuse protection:

- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

The waitlist limiter uses the Redis prefix `localrecall:rl` and the `waitlist_submit` namespace. Each submission is checked against two coordinated limits:

- `localrecall:rl:waitlist_submit:ip:<client-ip>`
- `localrecall:rl:waitlist_submit:email:<sha256(lowercased-email)>`

Email values are hashed before being used in Redis keys so raw addresses are not stored in the rate-limit namespace.

Copy `.env.example` to `.env` locally and set the values in your deployment provider.

## Waitlist setup

Recommended PocketBase setup:

1. Create a Base collection for waitlist submissions and set its exact name in `POCKETBASE_COLLECTION`.
2. Add an `email` field with type `email` and mark it required.
3. Add a unique constraint for `email`.
4. Keep `list`, `view`, `update`, and `delete` rules locked.
5. Keep `create` locked too, and have this Astro API route authenticate with a server-only PocketBase token.

If you want the current endpoint to work without a PocketBase auth token, you can set the collection `create` rule to an empty string so guests can create records, but that is the weaker option because it exposes a public write surface directly in PocketBase.

### PocketBase credentials

You have two viable options:

- Recommended: generate a server-only auth token from PocketBase and store it as `POCKETBASE_AUTH_TOKEN`.
- Simpler but less secure: omit `POCKETBASE_AUTH_TOKEN` and allow guest `create` access on your waitlist collection.

In both cases you still need:

- `POCKETBASE_URL`, which should be the base URL of your PocketBase instance with no trailing slash
- `POCKETBASE_COLLECTION`, which should be the exact PocketBase collection name you want this endpoint to write to

If both Upstash Redis env vars are present, the waitlist endpoint enforces the coordinated IP and email-hash limits above. If both are absent, rate limiting is disabled. If only one is present, the endpoint treats that as a server misconfiguration and returns `500`.

## Scripts

- `npm run dev` — start the local dev server
- `npm run build` — build for production
- `npm run preview` — preview the production build locally

## Structure

- `src/components` — page sections and terminal UI
- `src/scripts` — animation logic
- `src/pages/api/waitlist.ts` — waitlist API endpoint
- `public/clawd.png` — claude mascot image
