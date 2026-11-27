# Lead Generation Tracker — Dashboard

A full-stack, real-time **Lead Generation Dashboard** built with **Next.js 16**, powered by live **Google Sheets** data. Tracks warm inbound leads and cold outreach pipelines in a single unified interface — with smart notifications, analytics, and filterable lead tables.

---

## Features

- **Dual Pipeline Tracking** — Separate views for Warm (inbound) and Cold (outreach) leads, plus a combined All Leads table
- **Live Google Sheets Sync** — Data pulled directly from Google Sheets via the Sheets API; no manual imports needed
- **Smart Notifications** — Bell icon shows new leads and status changes; clicking a notification navigates directly to the relevant lead row and highlights it
- **Cold Leads — Two Scrapers** — Aggregates leads from API Leads Finder and Google Map Leads scrapers into one filterable table
- **Warm Leads — Full CRM View** — Source, qualification, country, service, active channel, follow-up status, lead status, and informational links per lead
- **All Leads View** — Combined warm + cold table with pipeline filter (All / Warm / Cold), search, and pagination
- **Outreach Analytics** — Email and LinkedIn metrics: sent, open rate, reply rate, acceptance rate, with daily trend charts
- **Outcomes Tracking** — Pipeline stage breakdown, qualified vs disqualified, top-performing lead sources
- **Multi-filter Tables** — Filter by source, status, qualification, country, service, date range; search by name, email, company
- **Click-to-highlight** — Clicking a notification jumps to the exact lead row in the right table and scrolls it into view
- **Informational Links** — Website and LinkedIn links per lead, opening in a new tab
- **Secure Login** — Shared team credentials with signed session cookie
- **Responsive UI** — Dark-mode-ready design with pill badges, sparklines, and paginated tables

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript |
| Data Source | Google Sheets API v4 (googleapis) |
| Auth | Custom session cookie (iron-session style) |
| Styling | CSS Modules + custom design system |
| Deployment | Docker / Cloud Run ready |

---

## Screenshots

> _Screenshots show UI structure — data is blurred to protect client information._

| Warm Overview | Cold Analytics |
|---|---|
| ![Warm Overview](docs/screenshots/overview.jpg) | ![Cold Overview](docs/screenshots/cold-overview.jpg) |

| Warm Leads Table | Notifications |
|---|---|
| ![Warm Leads](docs/screenshots/warm-leads.jpg) | ![Notifications](docs/screenshots/notifications.jpg) |

| All Leads (Warm + Cold Combined) |
|---|
| ![All Leads](docs/screenshots/all-leads.jpg) |

---

## Project Structure

```
src/
├── app/
│   ├── api/data/        # Google Sheets API route (server-side, cached)
│   ├── api/auth/        # Login / logout routes
│   └── page.tsx         # Root page (auth gate → Dashboard)
├── components/
│   ├── Dashboard.tsx    # Main layout, navigation, notification handler
│   ├── NotificationBell.tsx
│   ├── LeadsView.tsx    # Cold leads table (API Finder + Google Map)
│   ├── WarmLeadsView.tsx
│   ├── AllLeadsView.tsx # Combined warm + cold table
│   └── primitives.tsx   # Shared table rows, pager
├── lib/
│   ├── sheets.ts        # Google Sheets data engine
│   ├── notifications.ts # Diff-based notification generator
│   └── types.ts         # Shared TypeScript types
```

---

## Setup

### Prerequisites
- Node.js 18+
- A Google Cloud service account with Sheets API enabled
- The service account email shared as **Viewer** on both Google Sheets

### Local Development

```bash
git clone https://github.com/KamalAbbasi/Lead-Generation-Tracker.git
cd Lead-Generation-Tracker
npm install
```

Place your service account key file one level above the `web/` folder, then:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — default login: `erdleads` / `eastriver`

### Environment Variables

| Variable | Description |
|---|---|
| `SHEET_ID` | Cold leads Google Sheet ID |
| `WARM_SHEET_ID` | Warm leads Google Sheet ID |
| `GOOGLE_CREDENTIALS_JSON` | Full service account JSON (for cloud deploy) |
| `GOOGLE_APPLICATION_CREDENTIALS` | Path to key file (for local/Docker) |
| `AUTH_USER` | Login username (default: `erdleads`) |
| `AUTH_PASSWORD` | Login password (default: `eastriver`) |
| `AUTH_SECRET` | Secret for signing session cookies |
| `CACHE_MS` | Sheet data cache window in ms (default: `8000`) |

### Docker

```bash
docker build -t leadgen-dashboard .
docker run -p 3000:3000 \
  -e GOOGLE_CREDENTIALS_JSON='{ ... }' \
  -e SHEET_ID=your_sheet_id \
  -e WARM_SHEET_ID=your_warm_sheet_id \
  leadgen-dashboard
```

---

## Data Architecture

```
Google Sheets (Cold)          Google Sheets (Warm)
  ├── API Leads Finder tab      └── Master Sheet tab
  └── Google Map Leads tab
          │                              │
          └──────── sheets.ts ───────────┘
                        │
                  /api/data route
                  (8s server cache)
                        │
                  Dashboard.tsx
                  ├── ColdLeadsView
                  ├── WarmLeadsView
                  ├── AllLeadsView
                  └── NotificationBell
                      (localStorage diff)
```

---

## License

Private — internal tooling. Not for redistribution.
