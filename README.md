# ChromaTap — Botón de Pánico Invisible (*Project Aegis*)

Sistema móvil multiplataforma (**React Native + Expo**) de detección silenciosa de violencia doméstica y emergencias, camuflado como un juego casual de secuencia de colores (**ChromaTap**). Procesa patrones de movimiento y palabras clave **100% en el dispositivo** y dispara alertas silenciosas con GPS, audio ambiental de apoyo en bloques continuos (2–3 s), notificación por Telegram, recepción en Modo Guardián y activación IoT de luces/alarma vecinal.

## Documentación del Proyecto (Índice por Dominio)

- **[Guía de Agentes y Reglas del Repo](agents.md)** — Índice maestro, reglas no negociables de seguridad/discreción y flujo Git.
- **[UI / UX & Camuflaje (`ChromaTap`)](docs/ui/stealth-ui-proposal.md)** — Fachadas `pastelLight`/`neonDark`, Bóveda `vaultDark`, acceso secreto, secuencia de coacción, Modo Bolsillo y Modo Guardián.
- **[Software Design Document Técnico (SDD)](docs/tech/SDD.md)** — Arquitectura Expo (2 niveles: Expo Go → EAS Dev Build Android), DSP puro TS, `expo-speech-recognition`, FastAPI + WebSockets + SQLite, Next.js + Simulador IoT y despliegue público en DigitalOcean (Docker + Caddy).
- **[Reglas de Negocio y Seguridad](docs/business/rules.md)** — Matriz de disparos, niveles de sensibilidad (`Baja`/`Media`/`Alta`), protocolo de coacción y privacidad Edge-First.
- **[Prototipo Interactivo de UI](prototype/index.html)** y **[Design Tokens RN](prototype/design-tokens.json)**.

## Stack Oficial (MVP Hackathon)

- **App Móvil (`mobile_app/`):** React Native + Expo (TypeScript)
- **Backend (`backend/`):** Python + FastAPI + WebSockets + SQLite + Telegram Bot API (+ Twilio opcional) + MQTT
- **Panel Central Vecinal (`web_dashboard/`):** Next.js + React + TypeScript + Leaflet + Simulador Visual IoT de Cuadra
- **Infraestructura Pública (`deploy/`):** DigitalOcean VPS (Ubuntu 26) + Docker Compose + Caddy (HTTPS/WSS)
