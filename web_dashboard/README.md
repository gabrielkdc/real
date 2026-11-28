# web_dashboard — Central Vecinal

Next.js (App Router) panel that monitors emergencies in real time over the backend WebSocket (`/ws/monitor`).
Contracts live in [docs/tech/SDD.md](../docs/tech/SDD.md) Section 6 and are mirrored in
`src/features/emergencies/model/contracts.ts`.

## Run locally

1. Start the FastAPI backend (from `backend/`, Python 3.12):

   ```bash
   pip install -r requirements.txt
   uvicorn app.main:app --port 8000
   ```

2. Create `web_dashboard/.env.local` (gitignored) so the dashboard talks to it:

   ```dotenv
   NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
   NEXT_PUBLIC_MONITOR_WS_URL=ws://localhost:8000/ws/monitor
   ```

3. Start the dashboard:

   ```bash
   npm install
   npm run dev        # http://localhost:3000
   ```

Trigger a test emergency:

```bash
curl -X POST http://localhost:8000/api/v1/emergencies/trigger \
  -H "Content-Type: application/json" \
  -d '{"user_id":"usr_demo_01","trigger_type":"TACTILE_3_TAP","confidence":0.95,"location":{"lat":28.6353,"lng":-106.0889},"device_state":{"battery_pct":78}}'
```

Simulate a duress cancellation (coercion banner) with the returned `emergency_id`:

```bash
curl -X POST http://localhost:8000/api/v1/emergencies/<emergency_id>/resolve \
  -H "Content-Type: application/json" -d '{"is_duress":true}'
```

In production leave both `NEXT_PUBLIC_*` values empty: Caddy serves `/api/*` and `/ws/*` on the same origin.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit tests (Vitest); the backend contract test is skipped |
| `npm run test:contract` | Contract test against a running backend (`NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 npm run test:contract`) |
| `npm run lint` | ESLint |
| `npm run build` | Production build (`output: "standalone"`) |

## Docker

`Dockerfile` builds the standalone server on port 3000 for `deploy/docker-compose.yml` (profile `web`).

## Structure

```text
src/features/emergencies/
├── model/        # contracts, pure reducer, detail mapper, event parser, labels (unit-tested)
├── api/          # REST client, URL resolution, backend contract test
├── hooks/        # monitor WebSocket with reconnect backoff
└── components/   # CentralDashboard container + presentational pieces
```
