// Contract test for the Central session (docs/tech/auth-contract.md §2 and §5) against a backend
// that implements issue #28. Skipped unless both variables are set:
//   API_BASE_URL=http://localhost:8000 CENTRAL_API_KEY=… npm run test:contract
// Optional: CONTRACT_ORIGIN (default http://localhost:3000, must match the backend PUBLIC_BASE_URL or
// CORS_ORIGINS) and CONTRACT_AUTH_MODE=required to also assert that data routes reject anonymous calls.
import { describe, expect, it } from "vitest";
import { API_BASE_URL, resolveApiUrl } from "@/features/emergencies/api/endpoints";
import { fetchActiveEmergencies } from "@/features/emergencies/api/emergencies-api";
import { fetchCentralSession, loginCentral } from "./api/central-auth-api";

const backend = API_BASE_URL;
const centralKey = process.env.CENTRAL_API_KEY ?? "";
const origin = process.env.CONTRACT_ORIGIN ?? "http://localhost:3000";
const requiredMode = process.env.CONTRACT_AUTH_MODE === "required";

async function loginAndGetCookie(): Promise<string> {
  const response = await fetch(resolveApiUrl("/api/v1/central/login"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ key: centralKey }),
  });
  expect(response.status).toBe(204);
  const setCookie = response.headers.get("set-cookie") ?? "";
  expect(setCookie).toMatch(/aegis_central=/);
  expect(setCookie.toLowerCase()).toContain("httponly");
  return setCookie.split(";")[0];
}

describe.skipIf(!backend || !centralKey)("central session contract", () => {
  it("rejects a wrong key with 401", async () => {
    await expect(loginCentral(`${centralKey}-wrong`)).rejects.toMatchObject({ status: 401 });
  });

  it("logs in with the key, reports the session and logs out", async () => {
    const cookie = await loginAndGetCookie();

    const session = await fetch(resolveApiUrl("/api/v1/central/session"), { headers: { Cookie: cookie } });
    expect(session.status).toBe(200);
    expect(Number.isNaN(Date.parse((await session.json()).expires_at))).toBe(false);

    // The contract only promises 204; it does not require server-side revocation of the old cookie.
    const logout = await fetch(resolveApiUrl("/api/v1/central/logout"), {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(logout.status).toBe(204);
  });

  it("answers 401 on GET /central/session without a cookie", async () => {
    await expect(fetchCentralSession()).rejects.toMatchObject({ status: 401 });
  });

  // In optional mode existing routes, /ws/monitor included, still accept anonymous clients (§1).
  it.skipIf(!requiredMode)("never delivers /ws/monitor events without the Central cookie", async () => {
    const outcome = await new Promise<{ opened: boolean; code: number }>((resolve) => {
      let opened = false;
      const ws = new WebSocket(`${backend.replace(/^http/, "ws")}/ws/monitor`);
      ws.onopen = () => {
        opened = true;
      };
      ws.onclose = (event) => resolve({ opened, code: event.code });
    });

    // Contract: close 4401. A backend that rejects before accepting yields no open at all.
    expect(outcome.code === 4401 || !outcome.opened).toBe(true);
  });

  it.skipIf(!requiredMode)("rejects anonymous data requests in required mode", async () => {
    await expect(fetchActiveEmergencies()).rejects.toMatchObject({ status: 401 });
  });
});
