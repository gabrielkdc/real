# web_dashboard — Central Vecinal

Next.js (App Router) panel that monitors emergencies in real time over the backend WebSocket (`/ws/monitor`):
emergency feed, live GPS map (Leaflet + OpenStreetMap tiles), the ambient audio queue and a collapsible
"Telemetría y Evidencia" panel for the selected emergency, plus an interactive IoT block simulator (exterior
lights and community siren) driven by `iot.updated` and `POST /api/v1/iot/{zone_id}/command`. It also serves the public `/live/[token]` page opened from the Telegram link.

The Central is behind a login (`docs/tech/auth-contract.md`): nothing about emergencies is rendered until
`GET /api/v1/central/session` answers 200. `/live/[token]` needs no login; its token is the credential.
Contracts live in [docs/tech/SDD.md](../docs/tech/SDD.md) Section 6 and are mirrored in
`src/features/emergencies/model/contracts.ts`.

## Run locally

1. Start the FastAPI backend (from `backend/`, Python 3.12). `PUBLIC_BASE_URL` must be the dashboard
   origin so the cookie `Origin` check accepts it; `CENTRAL_API_KEY` is the Central login key:

   ```bash
   pip install -r requirements.txt
   PUBLIC_BASE_URL=http://localhost:3000 CENTRAL_API_KEY=<key> uvicorn app.main:app --port 8000
   ```

2. Create `web_dashboard/.env.local` (gitignored). `BACKEND_URL` is server-side only: the Next dev server
   proxies `/api/*` and `/ws/*` (WebSockets included) to it, so the browser stays same-origin and the
   HttpOnly `aegis_central` cookie travels:

   ```dotenv
   BACKEND_URL=http://localhost:8000
   ```

3. Start the dashboard and log in with the Central key:

   ```bash
   npm install
   npm run dev        # http://localhost:3000
   ```

   The key is never stored by the dashboard (no `localStorage`, no `NEXT_PUBLIC_*`); only the backend
   cookie keeps the 12 h session. A REST `401` or a `/ws/monitor` close `4401`/`4403` returns to the
   login without reconnecting.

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

Open the public live view with the `ephemeral_token` returned by the trigger: `http://localhost:3000/live/<token>`.
Audio chunks play back to back in `seq` order starting at the newest one; if the browser blocks autoplay, a
"Toca para escuchar" button appears. A `410` or close `4410` shows "Este enlace ya venció" without
reconnecting.

In production leave `BACKEND_URL` unset: Caddy serves `/api/*` and `/ws/*` on the same origin.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm test` | Unit tests (Vitest); the backend contract test is skipped |
| `npm run test:contract` | Contract tests against a running backend: `API_BASE_URL=http://localhost:8000 npm run test:contract`. Add `CENTRAL_API_KEY=<key>` for the Central session suite and `CONTRACT_AUTH_MODE=required` when the backend runs `AUTH_MODE=required` |
| `npm run lint` | ESLint |
| `npm run build` | Production build (`output: "standalone"`) |

## Docker

`Dockerfile` builds the standalone server on port 3000 for `deploy/docker-compose.yml` (profile `web`).

## Structure

```text
src/features/auth/
├── model/        # session state machine, unauthorized signal (unit-tested)
├── api/          # POST /central/login, GET /central/session, POST /central/logout
└── components/   # CentralAuthGate (fail closed) + LoginScreen
src/features/emergencies/
├── model/        # contracts, pure reducer, detail mapper, event parser, labels (unit-tested)
├── api/          # same-origin HTTP client (401 → login), URL resolution, contract test
├── hooks/        # event WebSocket (/ws/monitor, /ws/live/{token}) with reconnect backoff
└── components/   # CentralDashboard container, feed, selected emergency panel
src/features/live/
├── model/        # audio queue ordering, single-emergency live reducer (unit-tested)
└── components/   # LiveMap (Leaflet, client-only), LiveAudioQueuePlayer, EvidencePanel, /live/[token] page
src/features/iot/
├── model/        # zone state from iot.updated, explicit command builder (unit-tested)
├── api/          # GET /iot/{zone_id}, POST /iot/{zone_id}/command
├── hooks/        # Web Audio siren (off by default so it never covers the live audio)
└── components/   # NeighborhoodIoTSimulator (SVG) + IoTZonePanel container
```
