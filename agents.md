# Project Guide (`agents.md`)

Silent emergency detector for mobile (**React Native + Expo**), disguised as a casual 4-pad color-sequence game (**ChromaTap**). Processes voice keywords and accelerometer patterns **100% on-device** to silently dispatch GPS, near-live ambient audio chunks, Telegram/SMS alerts, Guardian in-app alerts, and community IoT triggers without revealing the safety layer on screen.

> **Documentation rule:** Keep this file compact. Record detailed decisions in domain-specific files under `docs/<domain>/` and link them from the index below.

## Domain Index

| Domain | Status | Summary | Reference |
|--------|--------|---------|-----------|
| **UI / UX** | Approved (MVP) | Two-world stealth UI: playable **ChromaTap** game (`pastelLight` / `neonDark`) + hidden dark **Vault** (`vaultDark`) with `3-tap` toggle, **Coercion sequence** (`4→2→3→1`), **Pocket Mode**, and **Guardian Mode**. | [docs/ui/stealth-ui-proposal.md](docs/ui/stealth-ui-proposal.md) |
| **Tech (SDD)** | Approved (MVP) | Stack: **Expo (TS)** (2-tier: Expo Go -> EAS Dev Build Android), **FastAPI + WebSockets + SQLite**, **Next.js** Central Dashboard + IoT Simulator, **Telegram Bot API** (+ optional Twilio), deployed via **Docker Compose + Caddy** on DigitalOcean Ubuntu 26 VPS. | [docs/tech/SDD.md](docs/tech/SDD.md), [auth](docs/tech/auth-contract.md) |
| **Business Rules** | Approved (MVP) | On-device trigger matrix (3-tap code, struggle, fall, OS voice keywords), sensitivity tiers (`Baja`/`Media`/`Alta`), Edge-First privacy, coercion protocol, and Protected vs. Guardian role behavior. | [docs/business/rules.md](docs/business/rules.md) |

## Non-Negotiable Safety & Stealth Rules

1. **Zero-footprint active alert (Protected Mode):** Never wake the screen, vibrate loudly, play audio, or show notifications containing words like `"SOS"`, `"Pánico"`, `"Emergencia"`, or `"Grabando"` on the victim's phone. Audio upload is strictly **`sendonly`** (no speaker playback).
2. **Functional disguise (`ChromaTap`):** Always launch into the playable color game. Hidden Vault opens only via `1.2s` hold on `ChromaTap` or idle sequence `1 → 3 → 4 → 2`, and immediately hides on `AppState` blur/background (`FLAG_SECURE` enabled inside Vault).
3. **Coercion / Duress sequence (`4 → 2 → 3 → 1`):** Opens a convincing fake/paused Vault (or simulates alert cancellation) while the backend **keeps the emergency active** with `coercion_detected: true`.
4. **Edge-First privacy:** No audio ever leaves the device before a confirmed emergency trigger. Only post-trigger ambient support chunks (2–3 s rolling blocks) are transmitted.
5. **No secrets in Git:** Never commit API keys (Telegram bot token, Twilio, JWT secrets, MQTT credentials). Always use `.env` (gitignored) + `.env.example`.

## Git & Coding Conventions

- **Branches:** Never commit directly to `main`. Use `docs/<topic>`, `feat/<module>-<desc>`, `fix/<module>-<desc>` and open small PRs via `gh pr create`.
- **Shared contracts first:** Update [docs/tech/SDD.md](docs/tech/SDD.md) Section 6 before changing REST, WebSocket, or MQTT payloads.
- **Pure DSP modules:** Keep accelerometer/energy detection math (`mobile_app/src/sensors/`) pure TypeScript with zero UI dependencies so it can be unit-tested with synthetic traces.
- **Installed agent skills:** Follow `.agents/skills/react-native-design` for `mobile_app/` and `.agents/skills/vercel-react-best-practices` for `web_dashboard/`.

## Quick References

- Native Pastel block game and seven-tap voice access: [docs/ui/pastel-tetris.md](docs/ui/pastel-tetris.md).

- Configurable protections and simulated events: [docs/tech/protection-modes.md](docs/tech/protection-modes.md).
- Android voice test implementation: `App.tsx` (navigation and guarded startup), `src/VoiceLab.tsx` (enrollment and live microphone indicator). Identity feedback is evaluated only after detecting `auxilio`, `ayuda`, or `detente`. See [README.md](README.md) and [docs/validation.md](docs/validation.md).
- Native voice enrollment design: [docs/ui/voice-profile.md](docs/ui/voice-profile.md).
- Interactive UI prototype: [prototype/index.html](prototype/index.html)
- React Native–ready design tokens: [prototype/design-tokens.json](prototype/design-tokens.json)
- Project agent skills: `.agents/skills/react-native-design`, `.agents/skills/vercel-react-best-practices`
