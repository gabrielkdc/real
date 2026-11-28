# AGENTS.md — Guía para Agentes e Integrantes (*Project Aegis*)

Este archivo define el contexto, las reglas de arquitectura y las convenciones obligatorias para cualquier agente de IA o desarrollador que contribuya a este repositorio.

**Fuente de verdad técnica:** [docs/SDD.md](docs/SDD.md). Antes de implementar cualquier módulo o cambiar un contrato de API/eventos, lee la sección correspondiente del SDD.

---

## 1. Resumen del Proyecto

**Botón de Pánico Invisible (*Project Aegis*)** es un sistema silencioso de detección de violencia doméstica y emergencias para hackathon:
- **App Móvil (`mobile_app/`, Flutter):** Se disfraza completamente como una calculadora funcional (`CalcPro` / Decoy UI). Corre un servicio en segundo plano con pantalla apagada que procesa **acelerómetro (DSP: 3 golpes rítmicos, caída/forcejeo)** y **micrófono (YAMNet/TFLite: gritos, vidrios rotos, golpes secos)** en un motor de fusión multimodal.
- **Backend (`backend/`, FastAPI + WebSockets + MQTT):** Recibe disparos silenciosos, gestiona streaming de audio en vivo (WebRTC / fallback WebSocket PCM-Opus), telemetría GPS, alertas externas (Telegram/Twilio) y eventos IoT.
- **Panel Central Vecinal (`web_dashboard/`, Next.js/React):** Muestra alertas en tiempo real, mapa GPS, reproductor de pre-buffer y audio en vivo, firmas acústicas detectadas y simulador/control IoT de luces exteriores y alarma comunitaria.

---

## 2. Reglas Críticas de Seguridad y Discreción (NO NEGOCIABLES)

Cualquier cambio en `mobile_app/` o `backend/` **debe** respetar estas reglas:

1. **Cero rastro visual o auditivo en alerta activa (Modo Protegido):**
   - Nunca encender pantalla, vibrar, reproducir audio ni mostrar notificaciones con palabras como `"SOS"`, `"Pánico"`, `"Emergencia"` o `"Grabando"` en el teléfono de la víctima.
   - El streaming de audio desde el teléfono de la víctima es estrictamente **`sendonly`** (sin salida de audio al altavoz).
2. **Camuflaje Funcional (Decoy UI):**
   - La pantalla inicial debe ser siempre una calculadora 100% funcional.
   - La bóveda oculta solo se abre con `PIN + =` y debe cerrarse automáticamente en `AppLifecycleState.inactive` / `paused`.
   - Usar `FLAG_SECURE` en Android cuando la bóveda esté visible.
3. **PIN de Coacción (Duress PIN):**
   - Si se ingresa el PIN de coacción (en la calculadora o al intentar cancelar una alerta), la UI debe aparentar normalidad/cancelación, mientras el backend **mantiene activa la emergencia** y marca `coercion_detected: true`.
4. **Privacidad Edge-First:**
   - El audio del micrófono en reposo **solo existe en un ring-buffer circular en RAM (≤ 8 s)** y nunca se persiste en disco ni se transmite fuera de una emergencia confirmada.
5. **Sin secretos en el repositorio:**
   - Nunca commitear API keys (Twilio, Telegram, FCM, JWT secrets, credenciales MQTT). Usar siempre `.env` (ignorado por `.gitignore`) y `.env.example`.

---

## 3. Estructura del Repositorio

```text
.
├── docs/SDD.md           # Software Design Document (fuente de verdad)
├── mobile_app/           # App Flutter (Decoy UI + Vault + Sensores + Foreground Service)
├── backend/              # FastAPI + WebSockets + Despacho de Alertas + MQTT
└── web_dashboard/        # Panel Web Central Vecinal + Simulador IoT de Cuadra
```

---

## 4. Convenciones de Desarrollo y Git

### Ramas y Commits
- **No trabajar directamente sobre `main`.** Crear ramas descriptivas por funcionalidad o fix:
  - `docs/<tema>` (documentación)
  - `feat/<modulo>-<descripcion>` (ej. `feat/mobile-calculator-decoy`, `feat/backend-ws-audio`)
  - `fix/<modulo>-<descripcion>`
- **Mensajes de commit:** Conventional Commits en español o inglés consistente (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`).
- **Pull Requests:** Abrir PRs pequeños y enfocados hacia `main` usando `gh pr create`, con descripción clara y cómo se probó el cambio.

### Estándares por Módulo
- **Contratos compartidos:** Cualquier cambio en payloads REST, eventos WebSocket o tópicos MQTT debe actualizarse primero en [docs/SDD.md](docs/SDD.md) (Sección 7) para no romper la integración entre `mobile_app`, `backend` y `web_dashboard`.
- **Procesamiento de sensores (`mobile_app/lib/sensors/`):**
  - Mantener la lógica matemática (filtro pasa-altas, detector de 3 golpes, máquina de estados de fusión) **pura en Dart** sin dependencias de UI ni hardware, para poder validarla con pruebas unitarias rápidas (`flutter test`) usando trazas sintéticas de acelerómetro/audio.
- **Calibración de demo:** Exponer los umbrales clave (sensibilidad de golpes, umbral RMS y pesos de fusión) como parámetros configurables dentro de la bóveda oculta para ajustar rápido al ruido real del recinto.

---

## 5. Flujo de Trabajo Recomendado para Agentes

1. Revisar `git status` y sincronizar con `origin/main` antes de crear una rama.
2. Consultar [docs/SDD.md](docs/SDD.md) antes de diseñar o modificar código.
3. Hacer cambios atómicos y verificables; ejecutar pruebas unitarias o smoke tests del módulo modificado antes de hacer commit.
4. Si se detecta una limitación de plataforma (p. ej. restricciones de background en Android/iOS o NAT en WebRTC), documentarla y mantener activo el fallback definido en el SDD.
