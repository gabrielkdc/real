# web_dashboard — Central Vecinal

Next.js (App Router) panel that monitors emergencies in real time over the backend WebSocket (`/ws/monitor`).
Contracts live in [docs/tech/SDD.md](../docs/tech/SDD.md) Section 6 and are mirrored in
`src/features/emergencies/model/contracts.ts`.

## Run locally

```bash
npm install
npm run mock:backend            # terminal 1: FastAPI stand-in (dev only)
npm run dev                     # terminal 2: http://localhost:3000
```

Create `.env.local` (gitignored) so the dashboard talks to `localhost:8000`:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_MONITOR_WS_URL=ws://localhost:8000/ws/monitor
```

Trigger a test emergency:

```bash
curl -X POST http://localhost:8000/api/v1/emergencies/trigger \
  -H "Content-Type: application/json" \
  -d '{"trigger_type":"TACTILE_3_TAP","confidence":0.95,"location":{"lat":28.6353,"lng":-106.0889},"device_state":{"battery_pct":78}}'
```

Simulate a duress cancellation (coercion banner):

```bash
curl -X POST http://localhost:8000/api/v1/emergencies/emg_101/resolve \
  -H "Content-Type: application/json" -d '{"is_duress":true}'
```

To use the real backend instead, point `NEXT_PUBLIC_API_BASE_URL` and `NEXT_PUBLIC_MONITOR_WS_URL` at it.
In production leave both empty: Caddy serves `/api/*` and `/ws/*` on the same origin.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit tests (Vitest) for the pure emergency model |
| `npm run lint` | ESLint |
| `npm run build` | Production build (`output: "standalone"`) |
| `npm run mock:backend` | Local mock of the REST + WebSocket contract |

## Docker

`Dockerfile` builds the standalone server on port 3000 for `deploy/docker-compose.yml`.

## Structure

```text
src/features/emergencies/
├── model/        # contracts, pure reducer, event parser, labels (unit-tested)
├── api/          # REST client and URL resolution
├── hooks/        # monitor WebSocket with reconnect backoff
└── components/   # CentralDashboard container + presentational pieces
```
