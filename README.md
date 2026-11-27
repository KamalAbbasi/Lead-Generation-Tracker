# East River — LeadGen Dashboard (Next.js)

Live lead-outreach analytics for **East River**, reading directly from the Google
Sheet (both scrapers: *API Leads Finder* + *Google Map Leads*). Every KPI, funnel,
chart and table is computed live from the sheet — nothing is hardcoded.

## Stack

- **Next.js 16** (App Router, React 19) + **TypeScript**
- **Recharts** for trend / donut / comparison charts
- **googleapis** service account (read-only) as the data source
- Light/dark theme (persisted), 15s live polling, containerized for Cloud Run / Vercel

## Run locally

```bash
npm install
npm run dev      # http://localhost:3100
```

No env vars are needed for local dev — `src/lib/sheets.ts` falls back to the
service-account key in the parent folder (`../leadgen-dashboard-*.json`).

Production build:

```bash
npm run build
npm run start    # http://localhost:3100
```

## How it maps to the sheet

`src/lib/sheets.ts` is the single source of truth. The `MAP` object maps each
semantic field (email sent, opens, replies, LinkedIn accepted, country, status…)
to the exact sheet header per tab. **If a column is renamed in the sheet, edit
`MAP` — nothing else.** Empty columns compute correctly (as 0 / blank) and fill in
automatically as the sheet is populated.

- `/api/data` — server route: reads both tabs, computes all metrics, 8s cache.
- `src/components/Dashboard.tsx` — shell, scraper toggle, theme, live polling.
- `src/components/views.tsx` / `LeadsView.tsx` — the six views.

## Deploy

### Vercel
Import the repo, set the project root to `web/`, add env var
**`GOOGLE_CREDENTIALS_JSON`** (paste the whole service-account key JSON) and
optionally `SHEET_ID`. Deploy.

### Cloud Run (Docker)
```bash
docker build -t leadgen-dashboard .
# provide creds as a secret at runtime — never bake the key into the image:
docker run -p 8080:8080 \
  -e GOOGLE_CREDENTIALS_JSON="$(cat ../leadgen-dashboard-*.json)" \
  leadgen-dashboard
```
See `.env.example` for all supported variables.

> **Security:** the service-account JSON is a secret. It is git-ignored and must
> only be provided at runtime via `GOOGLE_CREDENTIALS_JSON` (or a mounted file via
> `GOOGLE_APPLICATION_CREDENTIALS`). Never commit it.
