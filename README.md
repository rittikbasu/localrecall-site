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
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

## Scripts

- `npm run dev` — start the local dev server
- `npm run build` — build for production
- `npm run preview` — preview the production build locally

## Structure

- `src/components` — page sections and terminal UI
- `src/scripts` — animation logic
- `src/pages/api/waitlist.ts` — waitlist API endpoint
- `public/clawd.png` — claude mascot image
