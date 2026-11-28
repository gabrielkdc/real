# Stealth UI / UX Proposal (`ChromaTap`)

Standalone UX/UI proposal for the silent emergency detector, ready to validate with the team and port into React Native once the SDD lands.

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
| **Hidden Vault access** | Long-press on the `ChromaTap` title (`1.2s`) or idle pad sequence (`1 → 3 → 4 → 2`). Exiting or backgrounding the app returns immediately to the game. |
| **Silent trigger behavior** | When voice or accelerometer triggers fire, the game screen never changes or reveals an alert; only a micro-pulse on the status dot (and optional subtle haptics in RN) confirms dispatch. |

## Vault Modules

| Module | Controls |
|--------|----------|
| **Master protection** | Single toggle to arm/pause background monitoring (updates the facade's stealth dot). |
| **Voice activation** | On/off toggle + editable keyword chips (default: `Auxilio`, `Socorro`, `Ayuda`) + custom neutral word input. |
| **Motion sensors** | Independent toggles for **struggle detection** and **fall/impact detection**, plus a 3-level sensitivity selector (`Baja` / `Media` / `Alta`) to minimize false positives. |
| **Alert payload** | Independent toggles for **GPS location**, **ambient audio clip (20s)**, and **text message (SMS/WhatsApp)** with live message preview. |
| **Emergency contacts** | Add/remove contacts (name + phone) and a manual **Test alert** action for live demos. |

## Design Tokens

All color palettes (`pastelLight`, `neonDark`, `vaultDark`), spacing, radii, and typography scales are defined in `prototype/design-tokens.json` so they can be imported directly into React Native theme files.

## React Native Integration Checklist (Post-SDD)

- [ ] Port `prototype/design-tokens.json` into the RN theme layer (following `.agents/skills/react-native-design`).
- [ ] Implement the playable 4-pad `ChromaTap` screen with theme persistence and hidden-access gestures.
- [ ] Implement the `Vault` screen with instant return-to-game on blur/background (`AppState`).
- [ ] Wire Vault toggles and keywords to the SDD's audio, accelerometer, GPS, and alert-dispatch services.
