# Project Guide (`agents.md`)

Silent emergency detector for mobile (React Native), disguised as a casual color-sequence game (**ChromaTap**). Uses microphone keywords and accelerometer patterns to send location, audio, and text alerts without revealing the safety layer on screen.

> **Documentation rule:** Keep this file compact. Record detailed decisions in domain-specific files under `docs/<domain>/` and link them from the index below.

## Domain Index

| Domain | Status | Summary | Reference |
|--------|--------|---------|-----------|
| **UI / UX** | Proposed | Two-world stealth UI: playable color game with selectable **Pastel** / **Neon** facades + hidden dark **Vault** for triggers, payload, and contacts. Standalone prototype in `prototype/`. | [docs/ui/stealth-ui-proposal.md](docs/ui/stealth-ui-proposal.md) |
| **Tech** | Pending SDD | Target stack: React Native (Android/iOS). Project skills installed in `.agents/skills/` (`react-native-design`, `vercel-react-best-practices`). | `docs/tech/` *(to be added)* |
| **Business Rules** | Pending SDD | Silent emergency detection via voice activation words (e.g., *"Auxilio"*, *"Socorro"*, *"Ayuda"*) and accelerometer (struggle/fall), sending GPS, audio, and text to emergency contacts. | `docs/business/` *(to be added)* |

## Quick References

- Configurable protections and simulated events: [docs/tech/protection-modes.md](docs/tech/protection-modes.md).

- Android voice test implementation: `App.tsx` (navigation and guarded startup), `src/VoiceLab.tsx` (enrollment and live microphone indicator). Identity feedback is evaluated only after detecting `auxilio`, `ayuda`, or `detente`. See [README.md](README.md) and [docs/validation.md](docs/validation.md).

- Native voice enrollment design: [docs/ui/voice-profile.md](docs/ui/voice-profile.md).

- Interactive UI prototype: `prototype/index.html`
- React Native–ready design tokens: `prototype/design-tokens.json`
- Project agent skills: `.agents/skills/react-native-design`, `.agents/skills/vercel-react-best-practices`
