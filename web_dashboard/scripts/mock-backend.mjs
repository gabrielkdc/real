// Development-only stand-in for the FastAPI backend (docs/tech/SDD.md Section 6).
// Implements the subset the Central dashboard uses: trigger, active, acknowledge,
// resolve (with is_duress), telemetry and the /ws/monitor broadcast.
// Usage: npm run mock:backend   (listens on PORT, default 8000)
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT ?? 8000);
const emergencies = new Map();
let nextId = 101;

const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return send(res, 204);

  const { pathname } = new URL(req.url ?? "/", `http://${req.headers.host}`);
  const body = req.method === "POST" ? await readJson(req) : {};

  if (req.method === "GET" && pathname === "/api/v1/health") return send(res, 200, { ok: true });

  if (req.method === "GET" && pathname === "/api/v1/emergencies/active") {
    return send(res, 200, [...emergencies.values()].filter((e) => e.status !== "RESOLVED"));
  }

  if (req.method === "POST" && pathname === "/api/v1/emergencies/trigger") {
    const id = `emg_${nextId++}`;
    const emergency = {
      emergency_id: id,
      victim_alias: body.victim_alias ?? "María G.",
      trigger_type: body.trigger_type ?? "TACTILE_3_TAP",
      status: "ACTIVE",
      coercion_detected: Boolean(body.coercion_detected),
      confidence: body.confidence ?? null,
      battery_pct: body.device_state?.battery_pct ?? null,
      location: body.location ? { lat: body.location.lat, lng: body.location.lng } : null,
      ephemeral_token: `tok_${Math.random().toString(36).slice(2, 10)}`,
      iot_zone: "cuadra_chihuahua_01",
      created_at: new Date().toISOString(),
    };
    emergencies.set(id, emergency);
    broadcast("emergency.created", emergency);
    return send(res, 201, emergency);
  }

  const match = pathname.match(/^\/api\/v1\/emergencies\/([^/]+)\/(acknowledge|resolve|telemetry)$/);
  if (req.method === "POST" && match) {
    const [, id, action] = match;
    const emergency = emergencies.get(id);
    if (!emergency) return send(res, 404, { detail: "Emergency not found" });

    if (action === "acknowledge") {
      emergency.status = "ACKNOWLEDGED";
      broadcast("emergency.acknowledged", { emergency_id: id, status: "ACKNOWLEDGED" });
      return send(res, 200, emergency);
    }

    if (action === "resolve") {
      if (body.is_duress) {
        // Duress: pretend success to the caller but keep the alert active.
        emergency.coercion_detected = true;
        broadcast("emergency.coercion", {
          emergency_id: id,
          coercion_detected: true,
          message: "Intento de cancelación bajo coacción detectado",
        });
        return send(res, 200, { ...emergency, status: "RESOLVED" });
      }
      emergency.status = "RESOLVED";
      const resolved_at = new Date().toISOString();
      broadcast("emergency.resolved", { emergency_id: id, status: "RESOLVED", resolved_at });
      return send(res, 200, emergency);
    }

    emergency.location = { lat: body.lat, lng: body.lng };
    if (typeof body.battery_pct === "number") emergency.battery_pct = body.battery_pct;
    broadcast("emergency.telemetry", {
      emergency_id: id,
      lat: body.lat,
      lng: body.lng,
      battery_pct: body.battery_pct,
    });
    return send(res, 200, { ok: true });
  }

  send(res, 404, { detail: "Not found" });
});

const wss = new WebSocketServer({ server, path: "/ws/monitor" });

function broadcast(event, data) {
  const frame = JSON.stringify({ event, data });
  for (const client of wss.clients) if (client.readyState === 1) client.send(frame);
}

function send(res, status, payload) {
  res.writeHead(status, payload === undefined ? {} : { "Content-Type": "application/json" });
  res.end(payload === undefined ? undefined : JSON.stringify(payload));
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

server.listen(PORT, () => console.log(`Mock backend on http://localhost:${PORT} (WS /ws/monitor)`));
