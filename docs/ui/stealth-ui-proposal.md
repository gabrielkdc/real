# Stealth UI / UX Proposal (`ChromaTap`)

Standalone UX/UI proposal for the silent emergency detector, aligned with [docs/tech/SDD.md](../tech/SDD.md) and [docs/business/rules.md](../business/rules.md) for implementation in **React Native + Expo**.

## Quick Path (Preview Prototype)

1. Open `prototype/index.html` in any desktop or mobile browser.
2. Switch between the **Pastel** and **Neon** game facades and play a round of **ChromaTap**.
3. Open the hidden **Vault** by holding the `ChromaTap` title for `1.2s` or tapping the idle color sequence `1 → 3 → 4 → 2`.
4. Use the external demo panel to simulate voice (`"Auxilio"`), struggle, or fall triggers and confirm the game screen stays unchanged.

## Core UX Architecture

| Area | Decision |
|------|----------|
| **Two-world separation** | **Facade** looks and behaves like a harmless casual memory game; **Vault** uses a sober, high-contrast dark UI designed for clarity under stress. |
| **User-selectable facades** | Players can toggle between **Light / Pastel** (`pastelLight`) and **Dark / Neon** (`neonDark`) inside the game header, reinforcing the disguise. |
| **Camouflaged status indicator** | No red alerts or microphone icons on the game screen. Only a subtle dot beside `ChromaTap•` reflects whether background monitoring is armed or paused. |
| **Hidden Vault access** | Long-press on the `ChromaTap` title (`1.2s`) or idle pad sequence (`1 → 3 → 4 → 2`). Exiting or backgrounding the app returns immediately to the game (`AppState` + `FLAG_SECURE`). |
| **Coercion / Duress access** | Idle pad sequence `4 → 2 → 3 → 1` opens a convincing fake/paused Vault (or simulates alert cancellation) while silently triggering or maintaining an active emergency (`coercion_detected: true`). |
| **Pocket Mode (Expo Go Tier 1)** | Optional pure-black OLED overlay at minimum brightness (`keep-awake`) so sensors stay active inside a pocket during Expo Go testing before the EAS Android Foreground Service build. |
| **Silent trigger behavior** | When voice, 3-tap, or accelerometer triggers fire, the game screen never changes or reveals an alert; only a micro-pulse on the status dot (when screen is awake) confirms dispatch. |

## Vault Modules

| Module | Controls |
|--------|----------|
| **Device role (Dual Mode)** | Switch between **Protected (Victim)** and **Guardian (Trusted Contact / Neighbor)**. Guardian mode adds an in-app Emergency Viewer (GPS map, rolling 2–3 s ambient audio player, acknowledge/community alarm buttons) and a **Discreet vs. Direct alert** toggle. |
| **Master protection** | Single toggle to arm/pause background monitoring (updates the facade's stealth dot) + quick toggle for **Pocket Mode**. |
| **Voice activation** | On/off toggle + editable keyword chips (default: `Auxilio`, `Socorro`, `Ayuda`) + custom neutral word input (powered on-device via `expo-speech-recognition` in EAS Dev Build, with dBFS gate/sim in Expo Go). |
| **Motion sensors** | Independent toggles for **3 rhythmic pocket taps (`TACTILE_3_TAP`)**, **struggle detection**, and **fall/impact detection**, plus a 3-level sensitivity selector (`Baja` / `Media` / `Alta`) to minimize false positives. |
| **Alert payload** | Independent toggles for **GPS location**, **rolling ambient audio chunks (2–3 s, configurable 20–60 s window)**, and **text message (Telegram / optional Twilio SMS-WhatsApp)** with live message preview. |
| **Emergency contacts** | Add/remove contacts (name, phone, Telegram chat ID, or linked Guardian device) and a manual **Test alert** action for live demos. |

## Design Tokens

All color palettes (`pastelLight`, `neonDark`, `vaultDark`), spacing, radii, and typography scales are defined in `prototype/design-tokens.json` so they can be imported directly into React Native theme files.

## React Native (Expo) Integration Checklist

- [ ] Port `prototype/design-tokens.json` into the RN theme layer (following `.agents/skills/react-native-design`).
- [ ] Implement the playable 4-pad `ChromaTap` screen with theme persistence, Vault access (`1.2s` hold / `1 → 3 → 4 → 2`), and Coercion sequence (`4 → 2 → 3 → 1`).
- [ ] Implement the `Vault` screen (`Protected` + `Guardian` modes + `Pocket Mode`) with instant return-to-game on blur/background (`AppState`).
- [ ] Wire Vault toggles and keywords to `src/sensors/` (pure TS DSP + `expo-speech-recognition`), rolling `expo-av` audio chunks, GPS, and the FastAPI backend.
