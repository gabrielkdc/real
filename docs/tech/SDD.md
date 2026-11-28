# Software Design Document (SDD) — Technical Architecture
## Proyecto: *ChromaTap* / "Botón de Pánico Invisible" (*Project Aegis*)

**Versión:** 2.0 (Alineado tras revisión técnica y `feat/design-proposal`)  
**Estado:** Aprobado para Ejecución (Sprint Hackathon 12–24 h, 2–3 devs)  
**Documentos relacionados:**
- UI/UX y Prototipo: [docs/ui/stealth-ui-proposal.md](../ui/stealth-ui-proposal.md)
- Reglas de Negocio: [docs/business/rules.md](../business/rules.md)
- Design Tokens: [prototype/design-tokens.json](../../prototype/design-tokens.json)

---

## 1. Resumen Técnico y Restricciones del Hackathon

El sistema detecta situaciones de violencia doméstica o emergencias de forma silenciosa y **100% on-device**, camuflado en el celular como el juego casual de secuencia de colores **`ChromaTap`**.

### Restricciones Clave de Diseño (Confirmadas)
- **Tiempo y equipo:** 12–24 horas efectivas, 2–3 desarrolladores.
- **Herramientas locales:** Node.js, `pnpm`, Python, Docker (sin Android SDK ni Flutter locales).
- **Estrategia móvil en 2 niveles (React Native + Expo):**
  1. **Nivel 1 — Expo Go (Horas 0–14):** Desarrollo rápido del flujo completo end-to-end (juego `ChromaTap`, Bóveda, DSP de acelerómetro, **Modo Bolsillo OLED negro**, audio de apoyo en bloques rotativos de 2–3 s, GPS y Modo Guardián).
  2. **Nivel 2 — EAS Dev Build Android (Horas 14–20):** Compilación en la nube con Expo Application Services (EAS) para habilitar `ForegroundService` real con pantalla bloqueada y reconocimiento de voz nativo on-device (`expo-speech-recognition`).
- **Despliegue público obligatorio:** Todo el backend y el Panel Web Central Vecinal se despliegan públicamente en un **VPS de DigitalOcean (Ubuntu 26)** mediante **Docker Compose + Caddy** (HTTPS/WSS automático).

---

## 2. Arquitectura del Sistema

```mermaid
flowchart TB
    subgraph Mobile["📱 App Móvil Expo (ChromaTap — React Native / TS)"]
        GAME["Fachada Juego ChromaTap\n(pastelLight / neonDark + Stealth Dot)"]
        POCKET["Modo Bolsillo\n(Pantalla negra OLED / ForegroundService EAS)"]
        VAULT["Bóveda Oculta (vaultDark)\nAcceso: Hold 1.2s o 1→3→4→2\nCoacción: 4→2→3→1"]
        ACC["Acelerómetro (50 Hz)\nDSP Puro TS: 3 Golpes / Forcejeo / Caída"]
        VOICE["Voz & Energía On-Device\nEAS: expo-speech-recognition\nExpo Go: Metering dBFS + Simulador"]
        FUSION["Motor de Fusión & Estado\n(100% On-Device)"]
        DISPATCH["Cliente de Emergencia\nGPS + Audio Chunks 2-3s (sendonly)"]

        GAME --> VAULT
        ACC --> FUSION
        VOICE --> FUSION
        POCKET --- ACC
        POCKET --- VOICE
        FUSION -- "Disparo Silencioso" --> DISPATCH
    end

    subgraph VPS["☁️ DigitalOcean VPS — Ubuntu 26 (Docker Compose)"]
        CADDY["Caddy Reverse Proxy\n(HTTPS / WSS TLS Automático)"]
        API["FastAPI Backend (Python)\nREST API + WebSockets Hub"]
        DB[("SQLite Persistente\n(Volumen Docker)")]
        NOTIFY["Despachador Paralelo\nTelegram Bot API (+ Twilio opcional)"]
        MQTT["MQTT Broker (Mosquitto)\n/ Webhook IoT"]
        WEB_SRV["Next.js Web Dashboard\n(Central Vecinal + Simulador IoT)"]

        CADDY --> API
        CADDY --> WEB_SRV
        API --- DB
        API --> NOTIFY
        API --> MQTT
    end

    subgraph Receivers["🚨 Receptores y Salidas"]
        DASH["🖥️ Panel Web Central Vecinal\n(Mapa GPS + Cola Audio Live + Cuadra IoT)"]
        GUARD["📱 Misma App ChromaTap (Modo Guardián)\nAlerta Discreta/Directa + Audio + Mapa"]
        TG["💬 Telegram Bot (Real)\n+ Twilio WhatsApp/SMS (Opcional)"]
        IOT["💡 Simulador Interactivo Cuadra\n(+ Tópico MQTT listo para ESP32)"]
    end

    DISPATCH -- "HTTPS POST / WSS" --> CADDY
    API -- "WSS emergency.* + audio.chunk" --> DASH
    API -- "WSS / Expo Push" --> GUARD
    NOTIFY --> TG
    MQTT --> IOT
    API -- "WSS iot.state" --> DASH
```

---

## 3. Stack Tecnológico Oficial

| Capa | Tecnología | Justificación |
| :--- | :--- | :--- |
| **App Móvil** | **React Native + Expo (TypeScript)** | Alineado a `feat/design-proposal` y `.agents/skills/react-native-design`; iteración inmediata con Expo Go y build nativo en la nube vía EAS. |
| **Sensores & Audio Móvil** | `expo-sensors` (Accelerometer), `expo-av` (metering + bloques de 2–3 s), `expo-location`, `expo-secure-storage`, `expo-speech-recognition` (EAS) | Procesamiento 100% on-device sin módulos C++/TFLite pesados. |
| **Backend** | **Python 3.12 + FastAPI + Uvicorn + WebSockets + SQLite (aiosqlite/SQLAlchemy)** | Dominado por el equipo, rápido de iterar y abierto a modelos ML en Python post-hackathon. |
| **Panel Web Central** | **Next.js (App Router) + React + TypeScript + Tailwind + Leaflet** | Siguiendo `.agents/skills/vercel-react-best-practices`; incluye mapa GPS, cola de audio y maqueta IoT interactiva. |
| **Mensajería Externa** | **Telegram Bot API** (`httpx`) + adaptador **Twilio** opcional vía `.env` | Telegram funciona gratis en 2 minutos con link directo a mapa y audio; Twilio se habilita sin cambiar código si se configuran credenciales. |
| **IoT / Alarma Comunitaria** | WebSocket hacia **Simulador Visual de Casa/Cuadra** + publicación **MQTT** (`paho-mqtt` / Mosquitto) | Impacto visual y sonoro inmediato en la demo y compatibilidad real con ESP32/Home Assistant. |
| **Infraestructura Pública** | **DigitalOcean Droplet (Ubuntu 26)** + **Docker Compose** + **Caddy** | Cumple el requisito público del hackathon con HTTPS/WSS automático. |

---

## 4. Diseño de App Móvil (`ChromaTap`)

### 4.1 Fachada, Bóveda y Extensiones Acordadas
Se implementan exactamente los tokens de [prototype/design-tokens.json](../../prototype/design-tokens.json) (`pastelLight`, `neonDark`, `vaultDark`):
- **Juego funcional:** Secuencia de memoria en 4 pads (`coral`, `mint`, `lavender`, `amber`), cambio de tema en el header y punto de estado sutil (`ChromaTap•`).
- **Gestos ocultos:**
  - **Bóveda Real:** Mantener presionado `ChromaTap` por `1.2 s` **o** tocar en reposo los pads `1 → 3 → 4 → 2`.
  - **Secuencia de Coacción (Duress):** Tocar en reposo los pads `4 → 2 → 3 → 1` (o ingresar la secuencia de coacción al intentar desactivar una emergencia). Muestra una bóveda falsa/pausada mientras dispara o mantiene la emergencia con `coercion_detected: true`.
- **Auto-ocultamiento:** Suscripción a `AppState.addEventListener('change', ...)`: al pasar a `inactive` o `background`, la app regresa instantáneamente a la vista del juego `ChromaTap` (y se aplica `expo-screen-capture` / `FLAG_SECURE` mientras la Bóveda esté abierta).
- **Modo Bolsillo (Nivel 1 Expo Go):** Botón discreto dentro de la Bóveda que activa una pantalla **100% negra OLED** con brillo mínimo (`expo-brightness`) y `expo-keep-awake`, manteniendo activos acelerómetro y micrófono como si la pantalla estuviera apagada (con doble toque prolongado para salir). En Nivel 2 (EAS Dev Build Android) se complementa con `ForegroundService` nativo real.
- **Modo Guardián (Rol Dual en la misma App):**
  - En la Bóveda, el usuario selecciona el rol del dispositivo: **`Protegido`** o **`Guardián`** (y se vincula a una zona/usuario).
  - En modo Guardián puede elegir **Alerta Discreta** (notificación inocua que exige abrir la Bóveda con gesto secreto para ver el mapa y el audio) o **Alerta Directa** (abre el Visor de Emergencia al instante).
  - El **Visor de Emergencia In-App** reproduce la cola de bloques de audio ambiental (2–3 s), muestra la ubicación GPS en mapa, el motivo de disparo (`3 golpes`, `Palabra clave`, `Forcejeo`, `Coacción`) y botones para **Confirmar Atención** o **Activar Alarma Comunitaria**.

---

## 5. Motor de Detección 100% On-Device (Física, DSP y Voz)

Toda la lógica de detección reside en `mobile_app/src/sensors/` como **módulos TypeScript puros** (sin dependencias de React Native UI) para pruebas unitarias determinísticas.

### 5.1 Rama Cinemática (Acelerómetro a ~50 Hz, $\Delta t \approx 20\text{ ms}$)

#### Preprocesamiento (Filtro Pasa-Altas de Gravedad)
$$\vec{g}_n = \alpha \cdot \vec{g}_{n-1} + (1 - \alpha) \cdot \vec{a}_{raw,n} \quad (\alpha = 0.85)$$
$$\vec{a}_{lin,n} = \vec{a}_{raw,n} - \vec{g}_n, \qquad m_n = \|\vec{a}_{lin,n}\|, \qquad j_n = \frac{|m_n - m_{n-1}|}{\Delta t}$$

#### 1) Detector de Código Táctil: 3 Golpes Rítmicos (`TACTILE_3_TAP`)
- **Pico candidato ($P_k$):** $m_n > \theta_{tap}$ y jerk $j_n > \theta_{jerk}$, con tiempo refractario de $150\text{ ms}$ para evitar rebotes.
- **Cadencia de 3 golpes ($P_1, P_2, P_3$):**
  - $220\text{ ms} \le \Delta t_{12}, \Delta t_{23} \le 750\text{ ms}$
  - Consistencia rítmica: $|\Delta t_{12} - \Delta t_{23}| \le 200\text{ ms}$
- **Filtro anti-caminata:** Tras $P_3$, se observa una ventana de $650\text{ ms}$. Si surge un $P_4$ con periodo similar ($\Delta t_{34} \approx \Delta t_{23}$), se descarta como marcha/carrera. Si no hay $P_4$ periódico, dispara **`TACTILE_3_TAP`**.

#### 2) Detector de Caída / Impacto (`KINEMATIC_FALL`)
- Fase de caída libre: $\|\vec{a}_{raw}\| < 0.35g$ ($\approx 3.4\text{ m/s}^2$) por $\ge 80\text{ ms}$.
- Seguida en $\le 500\text{ ms}$ por impacto $\|\vec{a}_{raw}\| > \theta_{fall}$ (ej. $2.6g\text{–}3.2g$ según sensibilidad) y cambio angular de $\vec{g} > 45^\circ$.

#### 3) Detector de Forcejeo (`KINEMATIC_STRUGGLE`)
- Ventana deslizante de $2.0\text{ s}$ con alta energía sostenida ($\text{RMS}(m) > \theta_{struggle}$) distribuida en **al menos 2 ejes simultáneos** (a diferencia de correr, que concentra energía en un solo eje).

### 5.2 Rama de Voz y Acústica (100% On-Device)
- **EAS Dev Build (Producción del Demo):** Usa **`expo-speech-recognition`** en modo continuo con `lang: "es-MX"` (y `requiresOnDeviceRecognition: true` cuando el SO lo soporta). Compara transcripciones parciales en tiempo real (normalizadas sin acentos ni mayúsculas) contra los chips configurados en la Bóveda (`auxilio`, `socorro`, `ayuda` + palabra neutra personalizada). Al coincidir, emite **`VOICE_KEYWORD`**.
- **Puente en Expo Go (Desarrollo / Fallback):** Usa el metering de `expo-av` (dBFS cada 100 ms) para detectar picos de ruido/gritos sostenidos (`AUDIO_SPIKE_DSP`: $> \theta_{dB}$ durante $\ge 600\text{ ms}$ o impulso súbito $\Delta > 18\text{ dB}$) sin enviar audio fuera del dispositivo, más botón de prueba en la Bóveda para validar el pipeline completo antes del build EAS.

### 5.3 Streaming de Audio Ambiental de Apoyo Post-Disparo ("Casi en Vivo")
Una vez confirmada la emergencia (y **nunca antes**):
1. `expo-av` inicia un ciclo rotativo de grabación en formato `.m4a` (AAC mono, 16–22 kHz, ~15 KB por bloque) en **bloques cortos de 2.5 segundos** (configurable: 2–3 s).
2. Al cerrarse cada bloque `seq = 1, 2, 3...`, se sube inmediatamente a `POST /api/v1/emergencies/{id}/audio-chunks` (multipart) y se borra del caché local del teléfono.
3. El backend almacena el bloque temporalmente y emite el evento WebSocket `emergency.audio_chunk` con la URL del bloque.
4. El **Panel Web** y la **App Guardián** encolan y reproducen cada bloque secuencialmente sin cortes, logrando escucha ambiental de apoyo a los **~3 segundos del disparo** (con ventana configurable de 20–60 s o transmisión continua hasta que la emergencia se resuelva).

---

## 6. Modelo de Datos y Contratos de API / Eventos

### 6.1 Tablas SQLite (`backend/app/models/`)
- `users`: `id`, `alias`, `role` (`PROTECTED` | `GUARDIAN`), `neighborhood_zone_id`, `vault_secret_hash`, `duress_secret_hash`, `created_at`
- `trusted_contacts`: `id`, `owner_user_id`, `name`, `phone`, `telegram_chat_id`, `guardian_user_id`, `is_active`
- `emergencies`: `id`, `user_id`, `trigger_type`, `status` (`ACTIVE` | `ACKNOWLEDGED` | `RESOLVED`), `coercion_detected` (bool), `confidence`, `sensor_summary_json`, `ephemeral_token`, `created_at`, `resolved_at`
- `telemetry_points`: `id`, `emergency_id`, `lat`, `lng`, `accuracy_m`, `battery_pct`, `recorded_at`
- `audio_chunks`: `id`, `emergency_id`, `seq`, `file_path`, `duration_ms`, `created_at`
- `iot_zones`: `zone_id`, `exterior_lights_on` (bool), `community_siren_on` (bool), `updated_at`
- `telegram_invites`: `code`, `owner_user_id`, `contact_name`, `max_uses`, `use_count`, `created_at`, `expires_at`, `last_used_at`

### 6.2 Endpoints REST (`FastAPI`)

> Credenciales, permisos, invitaciones y cierres de WebSocket: [auth-contract.md](auth-contract.md). Prevalece sobre esta tabla.

| Método | Endpoint | Propósito |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Healthcheck para Docker / DigitalOcean |
| `POST` | `/api/v1/users/register` | Crea o actualiza dispositivo (`PROTECTED` o `GUARDIAN`) y zona |
| `GET/POST/DELETE` | `/api/v1/users/{user_id}/contacts` | CRUD de contactos de confianza (teléfono / Telegram chat_id / Guardián) |
| `POST` | `/api/v1/telegram/invites` | Genera Deep Link (`https://t.me/<bot>?start=inv_...`) para vincular contactos/jueces en 1 clic |
| `POST` | `/api/v1/telegram/webhook` | Webhook de Telegram: procesa `/start inv_...`, guarda automáticamente el `chat_id` en `trusted_contacts` y confirma |
| `POST` | `/api/v1/telegram/setup-webhook` | Registra automáticamente `${PUBLIC_BASE_URL}/api/v1/telegram/webhook` en la API de Telegram |
| `POST` | `/api/v1/emergencies/trigger` | Dispara emergencia silenciosa; detona Telegram, WebSocket y IoT en paralelo |
| `GET` | `/api/v1/emergencies/active` | Lista emergencias `ACTIVE` y `ACKNOWLEDGED` como `EmergencyDetail` (estado inicial del Panel Central tras recarga o reconexión) |
| `GET` | `/api/v1/emergencies/live/{token}` | `EmergencyDetail` por `ephemeral_token` (vista pública `/live/[token]`) |
| `GET` | `/api/v1/iot/{zone_id}` | Estado actual de luces y sirena de la zona |
| `POST` | `/api/v1/emergencies/{id}/audio-chunks` | Recibe bloque `.m4a`/`.wav` de 2–3 s (`seq`, `duration_ms`) y lo difunde por WS |
| `GET` | `/api/v1/emergencies/{id}/audio-chunks/{seq}` | Sirve el bloque de audio (protegido por `ephemeral_token` o auth) |
| `POST` | `/api/v1/emergencies/{id}/telemetry` | Actualiza GPS (`lat`, `lng`, `accuracy_m`) y `battery_pct` cada 5 s |
| `POST` | `/api/v1/emergencies/{id}/acknowledge` | Guardián / Central confirma que está atendiendo la emergencia |
| `POST` | `/api/v1/emergencies/{id}/resolve` | Cierra emergencia. Si recibe `is_duress: true` (secuencia de coacción), responde `200 OK` simulado pero **NO cierra** la alerta y marca `coercion_detected = true` |
| `POST` | `/api/v1/iot/{zone_id}/command` | Enciende/apaga luces exteriores y sirena comunitaria (WS + MQTT) |

> Códigos de error de subida (`audio-chunks` y `telemetry`): `403` si `payload_config.send_audio` / `send_gps` es `false` (o el token del GET no coincide); `409` si la emergencia ya está `RESOLVED` (las de coacción siguen `ACTIVE`); `413` si el bloque supera `AUDIO_MAX_CHUNK_BYTES` o la emergencia supera `AUDIO_MAX_EMERGENCY_BYTES` (100 MB); `415` si la extensión no es de audio permitido; `507` si el disco libre es menor a `AUDIO_MIN_FREE_BYTES` (500 MB); `422` si `seq` está fuera de 1–100000.

### 6.3 Payloads JSON Canónicos

#### `POST /api/v1/emergencies/trigger`
```json
{
  "user_id": "usr_demo_01",
  "trigger_type": "TACTILE_3_TAP",
  "confidence": 0.95,
  "timestamp_utc": "2026-11-28T22:10:00.000Z",
  "coercion_detected": false,
  "location": {
    "lat": 28.6353,
    "lng": -106.0889,
    "accuracy_m": 10.0
  },
  "device_state": {
    "battery_pct": 78,
    "pocket_mode": true
  },
  "payload_config": {
    "send_gps": true,
    "send_audio": true,
    "send_text": true,
    "audio_window_seconds": 30
  },
  "sensor_summary": {
    "sensitivity": "Media",
    "matched_keyword": null,
    "tactile_intervals_ms": [340, 365],
    "accel_rms": 6.8,
    "audio_peak_db": -14.2
  }
}
```

> Valores válidos de `trigger_type`: `TACTILE_3_TAP`, `VOICE_KEYWORD`, `KINEMATIC_FALL`, `KINEMATIC_STRUGGLE`, `MULTIMODAL`, `COERCION_SEQUENCE`, `MANUAL_TEST`.

#### `EmergencyDetail` (respuesta de `GET /active` —como arreglo—, `GET /live/{token}` y `POST /acknowledge`)
```json
{
  "emergency_id": "emg_101",
  "user_id": "usr_demo_01",
  "victim_alias": "María G.",
  "trigger_type": "TACTILE_3_TAP",
  "status": "ACTIVE",
  "coercion_detected": false,
  "confidence": 0.95,
  "ephemeral_token": "tok_abc123",
  "iot_zone": "cuadra_chihuahua_01",
  "iot_state": { "zone_id": "cuadra_chihuahua_01", "exterior_lights_on": true, "community_siren_on": true, "updated_at": "2026-11-28T22:10:01.000Z" },
  "sensor_summary": { "sensitivity": "Media", "matched_keyword": null, "tactile_intervals_ms": [340, 365], "accel_rms": 6.8 },
  "payload_config": { "send_gps": true, "send_audio": true },
  "latest_location": { "id": 7, "emergency_id": "emg_101", "lat": 28.6354, "lng": -106.089, "accuracy_m": 10.0, "battery_pct": 77, "recorded_at": "2026-11-28T22:10:05.000Z" },
  "telemetry": [ { "id": 7, "emergency_id": "emg_101", "lat": 28.6354, "lng": -106.089, "accuracy_m": 10.0, "battery_pct": 77, "recorded_at": "2026-11-28T22:10:05.000Z" } ],
  "audio_chunks": [ { "seq": 1, "url": "/api/v1/emergencies/emg_101/audio-chunks/1?token=tok_abc123", "duration_ms": 2500, "created_at": "2026-11-28T22:10:03.000Z" } ],
  "created_at": "2026-11-28T22:10:00.000Z",
  "acknowledged_at": null,
  "acknowledged_by": null,
  "resolved_at": null
}
```

> `POST /acknowledge` exige body JSON (`{ "acknowledged_by": "Central Vecinal" }`, campo opcional). `POST /resolve` recibe `{ "is_duress": false, "resolved_by": null, "turn_off_iot": true }` y responde `{ "ok": true, "emergency_id": "emg_101", "status": "RESOLVED", "message": "..." }`; con `is_duress: true` la respuesta es idéntica pero la alerta sigue activa.

#### Eventos WebSocket (`wss://<domain>/ws/monitor`, `wss://<domain>/ws/guardian/{user_id}` y `wss://<domain>/ws/live/{token}`)
```json
{ "event": "emergency.created", "data": { "emergency_id": "emg_101", "victim_alias": "María G.", "trigger_type": "TACTILE_3_TAP", "coercion_detected": false, "confidence": 0.95, "location": { "lat": 28.6353, "lng": -106.0889, "accuracy_m": 10.0 }, "ephemeral_token": "tok_abc123", "iot_zone": "cuadra_chihuahua_01", "created_at": "2026-11-28T22:10:00.000Z" } }
{ "event": "emergency.acknowledged", "data": { "emergency_id": "emg_101", "status": "ACKNOWLEDGED", "acknowledged_by": "Central Vecinal", "acknowledged_at": "2026-11-28T22:12:00.000Z" } }
{ "event": "emergency.audio_chunk", "data": { "emergency_id": "emg_101", "seq": 1, "url": "/api/v1/emergencies/emg_101/audio-chunks/1?token=tok_abc123", "duration_ms": 2500 } }
{ "event": "emergency.telemetry", "data": { "emergency_id": "emg_101", "lat": 28.6354, "lng": -106.0890, "battery_pct": 77, "accuracy_m": 10.0, "recorded_at": "2026-11-28T22:10:05.000Z" } }
{ "event": "emergency.coercion", "data": { "emergency_id": "emg_101", "coercion_detected": true, "message": "Intento de cancelación bajo coacción detectado" } }
{ "event": "iot.updated", "data": { "zone_id": "cuadra_chihuahua_01", "exterior_lights_on": true, "community_siren_on": true } }
{ "event": "emergency.resolved", "data": { "emergency_id": "emg_101", "status": "RESOLVED" } }
```

> `/ws/live/{token}` solo recibe los eventos `emergency.*` de esa emergencia (no `iot.updated`); si el token no existe el backend rechaza el handshake (el navegador solo ve un cierre `1006`), por lo que el cliente valida el token con `GET /emergencies/live/{token}` (404).

> `emergency.resolved` se emite **solo** cuando la emergencia se cierra realmente. Con `is_duress: true` no se emite: el backend responde `200 OK` simulado, mantiene la emergencia `ACTIVE` y publica `emergency.coercion` (ver 6.2 y `docs/business/rules.md` §4).

#### Tópico MQTT (`aegis/zone/{zone_id}/alarm`)
```json
{
  "command": "ACTIVATE",
  "emergency_id": "emg_101",
  "exterior_lights_on": true,
  "community_siren_on": true,
  "timestamp_utc": "2026-11-28T22:10:01.000Z"
}
```

---

## 7. Despliegue Público en DigitalOcean (Ubuntu 26)

Requisito del hackathon: instancia pública accesible desde los teléfonos de la demo y de los jueces.

### Topología Docker Compose (`deploy/docker-compose.yml`)
- **`caddy`** (`80/443`): Termina TLS automático (Let's Encrypt si se asigna dominio/DuckDNS/nip.io, o HTTP directo por IP pública) y enruta:
  - `/api/*` y `/ws/*` → `backend:8000`
  - `/*` → `web_dashboard:3000`
- **`backend`** (FastAPI + Uvicorn): Monta volumen `/data` para `aegis.db` (SQLite) y `/tmp/audio_chunks` (limpiado automáticamente al expirar la emergencia).
- **`web_dashboard`** (Next.js standalone build): Panel Central Vecinal + Vista pública de escucha temporal (`/live/[token]`) + Simulador IoT de cuadra.
- **`mosquitto`** (opcional, puerto `1883`/`9001`): Broker MQTT ligero para conectar hardware físico (ESP32) sin tocar el código del backend.

### Variables de Entorno (`.env.example`)
```dotenv
PUBLIC_BASE_URL=https://aegis.example.com
JWT_SECRET=change-me
TELEGRAM_BOT_TOKEN=
TELEGRAM_DEFAULT_CHAT_ID=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
MQTT_BROKER_HOST=mosquitto
MQTT_BROKER_PORT=1883
```

---

## 8. Estructura del Repositorio y Plan de Sprint (12–24 h)

```text
.
├── agents.md
├── README.md
├── docs/
│   ├── ui/stealth-ui-proposal.md
│   ├── tech/SDD.md
│   └── business/rules.md
├── prototype/                      # Prototipo HTML y design-tokens.json
├── mobile_app/                     # React Native + Expo (ChromaTap + Vault + DSP + Guardian)
├── backend/                        # FastAPI + WebSockets + SQLite + Telegram/Twilio + MQTT
├── web_dashboard/                  # Next.js Central Vecinal + Mapa + Audio Queue + Simulador IoT
└── deploy/                         # docker-compose.yml + Caddyfile para DigitalOcean Ubuntu 26
```

### División de Trabajo Sugerida (2–3 Devs, 12–24 h)
- **Bloque 1 (H0–H4) — Fundación y Deploy temprano:**
  - *Dev Backend/Infra:* Levantar `backend/` FastAPI + SQLite + WebSockets + Telegram Bot + `deploy/docker-compose.yml` publicado en DigitalOcean desde temprano para que móvil y web peguen a la URL pública real.
  - *Dev Mobile:* Crear `mobile_app/` (Expo TS) portando `ChromaTap` + tokens + Bóveda (`vaultDark`) + gesto `1→3→4→2` + Coacción `4→2→3→1`.
  - *Dev Web:* Crear `web_dashboard/` (Next.js) con layout de Central Vecinal, mapa Leaflet y Simulador Visual de Casa/Cuadra IoT.
- **Bloque 2 (H4–H12) — Sensores, Audio de Apoyo y Flujo Completo:**
  - *Mobile:* Implementar `src/sensors/` (DSP puro de 3 golpes, forcejeo y caída con tests unitarios), Modo Bolsillo OLED negro, grabador rotativo de bloques de 2–3 s (`expo-av`) y GPS.
  - *Backend + Web:* Conectar `audio-chunks` en cola en el Panel Web (`/live/[token]` y Dashboard) + enlace en mensaje de Telegram + activación automática de luces/alarma en el Simulador IoT.
- **Bloque 3 (H12–H18) — Modo Guardián + EAS Dev Build Android:**
  - *Mobile:* Integrar Modo Guardián dentro de `ChromaTap` (receptor en segundo celular) y disparar el **EAS Dev Build Android** con `expo-speech-recognition` (palabras clave nativas) y `ForegroundService`.
- **Bloque 4 (H18–H24) — Calibración y Ensayo del Pitch:**
  - Calibrar sensibilidad (`Baja`/`Media`/`Alta`) con el ruido real del recinto, probar la demo completa en el VPS público de DigitalOcean y grabar video corto de contingencia.
