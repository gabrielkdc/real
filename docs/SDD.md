# Software Design Document (SDD)
## Proyecto: "Botón de Pánico Invisible" — Detector Silencioso de Violencia Doméstica y Emergencias

**Versión:** 1.0 (Edición Hackathon)  
**Estado:** Borrador Inicial para Revisión y Ejecución  
**Nombre en clave del sistema:** *Project Aegis* (Fachada comercial en dispositivo: *CalcPro* / Calculadora)

---

## 1. Resumen Ejecutivo y Problema Real

### 1.1 El Problema
En situaciones críticas de violencia doméstica, agresión física o asalto, la víctima **no puede sacar su teléfono, desbloquearlo, abrir una aplicación de emergencia y marcar al 911**. Hacerlo suele escalar la agresión de inmediato. Además, en contextos de violencia doméstica, el agresor frecuentemente inspecciona el celular de la víctima; tener instalada una app visible con el ícono de "Emergencia" o "SOS" pone en riesgo directo a la persona.

### 1.2 La Solución
Un sistema móvil multiplataforma con **camuflaje total (Decoy UI)** que corre un motor híbrido de detección sensorial en segundo plano (*Edge AI + DSP*), aún con la pantalla apagada y el teléfono en el bolsillo o sobre una mesa:

1. **Detección automática multimodal:** Combina firmas acústicas de alto estrés (gritos, vidrios rotos, golpes secos) con patrones cinemáticos en el acelerómetro (forcejeo, caída brusca).
2. **Código táctil discreto:** Permite activar la alerta manualmente dando **tres golpes rítmicos** sobre el bolsillo o la mesa, diferenciados matemáticamente de caminar, correr o manipular el dispositivo.
3. **Respuesta silenciosa y camuflada:** Sin encender la pantalla, sin sonido, sin vibración y sin alertas visibles en el dispositivo de la víctima, el sistema:
   - Abre un flujo de **audio ambiental en vivo** (unidireccional, *listen-only*) y envía **ubicación GPS continua**.
   - Alerta al **Panel Web de Central Vecinal / Contactos**, envía mensajes automáticos por **WhatsApp / Telegram / SMS (Twilio)** y notifica a contactos que usan **la misma app camuflada** (en modo Guardián).
   - Dispara un evento **IoT** (real vía MQTT/Webhook o simulado en el mapa de cuadra) para encender luces exteriores o activar una alarma comunitaria.

---

## 2. Objetivos, Alcance y Principios de Diseño

### 2.1 Principios No Negociables
- **Invisibilidad Total en Alerta (Zero-Footprint Trigger):** Durante una emergencia activa, el teléfono de la víctima **no** debe encender la pantalla, vibrar, sonar ni mostrar notificaciones con palabras como "SOS", "Pánico" o "Grabando".
- **Camuflaje Funcional (Plausible Deniability):** Al abrir la app, funciona al 100% como una **calculadora cotidiana** (nombre e ícono genéricos). El panel real solo es accesible mediante un código secreto.
- **Privacidad por Diseño (Edge-First):** El procesamiento de micrófono y acelerómetro ocurre **100% en el dispositivo**. Ningún audio sale del teléfono mientras no se haya disparado una emergencia.
- **Baja Tasa de Falsos Positivos:** La detección automática exige correlación multimodal (acústica + cinemática) o cadencia rítmica específica (código táctil).

### 2.2 Alcance del Hackathon (MVP vs. Post-Hackathon)

| Capacidad | Alcance Hackathon (MVP) | Fase Posterior (Producción) |
| :--- | :--- | :--- |
| **App Móvil** | Flutter (Android prioritario para Foreground Service con pantalla apagada; compilable a iOS para UI) | Soporte completo iOS (CoreMotion / Audio Background Modes) |
| **Camuflaje** | Calculadora totalmente funcional + PIN secreto + PIN de coacción | Múltiples fachadas intercambiables (Notas, Clima, Juego 2048) |
| **Detección Cinemática** | DSP en tiempo real: 3 golpes rítmicos + detección de caída/forcejeo | Modelo adaptativo por usuario (calibración personalizada) |
| **Detección Acústica** | YAMNet / MediaPipe Audio Classifier (TFLite on-device) con pre-filtro RMS | Fine-tuning específico para acentos locales y ambientes cerrados |
| **Audio en Vivo** | Streaming WebRTC (o fallback WebSocket PCM/Opus) + pre-buffer de 5 s | Grabación cifrada en la nube con cadena de custodia legal |
| **Alertas** | Panel Web Central + Telegram/Twilio (WhatsApp/SMS) + Modo Guardián en App | Integración directa con APIs de 911 / C5 municipal |
| **Domótica / IoT** | Webhook/MQTT hacia simulador visual de cuadra + opcional ESP32/foco WiFi | Integración Home Assistant / Matter / alarmas vecinales reales |

---

## 3. Arquitectura del Sistema

### 3.1 Diagrama de Arquitectura General

```mermaid
flowchart TB
    subgraph DeviceVictim["📱 App Móvil (Modo Protegido - Disfrazada de Calculadora)"]
        UI["Fachada Calculadora (Decoy UI)"]
        Vault["Bóveda Oculta (PIN Secreto / Coacción)"]
        FG["Android Foreground Service (Pantalla Apagada)"]
        ACC["Acelerómetro (50-100 Hz)\nFiltro Pasa-Altas + DSP Ritmo/Forcejeo"]
        MIC["Micrófono (16 kHz Mono)\nRing Buffer 8s + Pre-filtro RMS"]
        ML["TFLite / MediaPipe\n(YAMNet Audio Classifier)"]
        FUSION["Motor de Fusión Multimodal\n& Máquina de Estados"]
        RTC_PUB["Publicador Audio Live (WebRTC/WS)\n+ GPS Telemetry"]

        UI -- "PIN + =" --> Vault
        ACC --> FUSION
        MIC --> ML --> FUSION
        FG --- ACC
        FG --- MIC
        FUSION -- "Disparo Silencioso" --> RTC_PUB
    end

    subgraph Backend["☁️ Backend Orquestador (FastAPI / Node.js)"]
        API["REST API + Auth JWT"]
        WS_HUB["WebSocket / WebRTC Signaling Hub"]
        ALERT_ENG["Motor de Despacho de Alertas"]
        DB[("PostgreSQL / SQLite\n+ Redis Pub/Sub")]
        MQTT["Broker MQTT / IoT Webhook"]

        API --- DB
        WS_HUB --- ALERT_ENG
        ALERT_ENG --- DB
        ALERT_ENG --> MQTT
    end

    subgraph Receivers["🚨 Receptores y Salidas de Emergencia"]
        WEB["🖥️ Panel Web Central Vecinal\n(Mapa GPS + Audio Live + Estado IoT)"]
        APP_GUARD["📱 Misma App (Modo Guardián)\nAlerta Discreta + Audio Live"]
        MSG["💬 WhatsApp / SMS / Telegram\n(Twilio / Bot API con Link Temporal)"]
        IOT["💡 Domótica / Cuadra\n(ESP32 / Luces Exteriores / Alarma Simulada)"]
    end

    RTC_PUB -- "HTTPS / WSS / SRTP" --> WS_HUB
    RTC_PUB -- "POST /emergencies" --> API
    WS_HUB -- "Audio Live + GPS + Estado" --> WEB
    WS_HUB -- "Push + Audio Live" --> APP_GUARD
    ALERT_ENG --> MSG
    MQTT --> IOT
    MQTT --> WEB
```

### 3.2 Stack Tecnológico Recomendado

> **Decisión clave de plataforma móvil:** Entre **Flutter** y **React Native**, se recomienda **Flutter** para este proyecto por tres razones técnicas críticas en un hackathon de sensores:
> 1. **Procesamiento DSP sin cuello de botella de bridge:** Los `Isolates` en Dart procesan muestras de acelerómetro a 100 Hz y frames de audio PCM sin bloquear la UI.
> 2. **Inferencia TFLite directa:** `tflite_flutter` o bindings nativos de MediaPipe corren con mínima fricción en Android.
> 3. **Servicios en segundo plano estables:** `flutter_foreground_task` permite mantener sensores activos con pantalla apagada mediante un `ForegroundService` nativo de Android.
>
> *(Si el equipo domina React Native, la arquitectura es 100% portable usando Expo Dev Client + `react-native-background-actions` + `react-native-fast-tflite` + `react-native-webrtc`).*

| Capa | Tecnología Recomendada | Alternativa Equivalente |
| :--- | :--- | :--- |
| **App Móvil** | **Flutter** (Dart) + Android Native Service | React Native (Bare / Expo Dev Client) |
| **IA de Audio On-Device** | **YAMNet** (`yamnet.tflite`, ~4 MB) vía `tflite_flutter` | MediaPipe Audio Classifier |
| **Backend & Signaling** | **FastAPI (Python)** + WebSockets + `aiortc` / Signaling | Node.js (Express/Fastify) + Socket.io |
| **Audio en Tiempo Real** | **WebRTC** (LiveKit Cloud free tier o Peer-to-Peer con STUN/TURN) | Fallback: WebSocket streaming de chunks Opus/WAV (250 ms) |
| **Panel Web Central** | **Next.js / React** + Tailwind + Leaflet/Mapbox | Vue / Vite SPA |
| **Notificaciones Externas** | **Telegram Bot API** (gratis e instantáneo) + **Twilio** (WhatsApp/SMS) | WhatsApp Cloud API |
| **Capa IoT** | **MQTT (Mosquitto / HiveMQ)** o Webhook HTTP hacia ESP32 + Simulador Web | Home Assistant REST API |
| **Base de Datos** | **PostgreSQL** (o SQLite para velocidad en hackathon) | Supabase |

---

## 4. Diseño de Discreción, Camuflaje y UX de Seguridad

La característica diferenciadora frente a apps de seguridad convencionales es que **la app no debe parecer nunca una app de emergencia**.

### 4.1 Fachada de la Aplicación ("Decoy UI")
- **Nombre visible en launcher:** `CalcPro` (o `Calculadora+`).
- **Ícono:** Ícono minimalista de calculadora estándar.
- **Pantalla inicial:** Una calculadora científica/básica **100% funcional**. Si el agresor la abre y escribe `25 * 4 =`, responde `100` sin ninguna pista visual de funciones ocultas.
- **Cero elementos delatores:** Sin botones "SOS", sin menús hamburguesa con "Emergencia", sin pantallas de bienvenida que digan "Seguridad" una vez completado el onboarding inicial.

### 4.2 Acceso Oculto y Código de Coacción (Duress PIN)
- **Desbloqueo de Bóveda Real:** El usuario ingresa su PIN secreto en la calculadora seguido del botón `=` (ejemplo: `7391=`). Al coincidir el hash SHA-256 almacenado en `SecureStorage`, se abre el panel oculto de configuración (contactos de confianza, calibración de los 3 golpes, prueba de sensores, selección de rol).
- **PIN de Coacción (Duress Code):** Si el agresor sospecha y obliga a la víctima a abrir la bóveda, la víctima puede introducir un PIN secundario (ejemplo: `0000=`). Esto:
  1. Muestra una bóveda falsa/vacía (ej. "Historial de cálculos guardados" o configuración desactivada).
  2. **Dispara silenciosamente una alerta de emergencia crítica** en segundo plano.
- **Auto-Ocultamiento Instantáneo (`Panic Cover`):** Ante cualquier evento de `AppLifecycleState.inactive` / `paused` (cambiar de app, bloquear pantalla) o tras 30 segundos de inactividad, la bóveda se cierra automáticamente y vuelve a la calculadora.

### 4.3 Rol Dual en la Misma App (Víctima vs. Guardián)
Para cumplir con la recepción de alertas en la misma aplicación sin romper el camuflaje:
- **Modo Protegido (Víctima):**
  - Notificación persistente de Android (requerida por el SO para `ForegroundService`) configurada con `IMPORTANCE_MIN`, ícono neutro y texto inocuo (ej. *"Servicio de actualización en caché"*).
  - En estado de alerta: **pantalla apagada, volumen intacto/silenciado, sin vibración, sin notificación emergente**.
- **Modo Guardián (Contacto de Confianza / Vecino):**
  - También disfrazado como calculadora al abrirse, o con opción configurable de alerta push camuflada (ej. notificación: *"Recordatorio: Revisar nota #402"*) que al abrirse y autenticar (biometría o PIN) despliega el **Visor de Emergencia In-App**:
    - Reproductor de **audio ambiental en vivo**.
    - Mapa con ubicación GPS en tiempo real y nivel de batería de la víctima.
    - Botón para activar alarma comunitaria / llamar al 911 / confirmar atención.

---

## 5. Física y Algoritmos del Motor de Detección Híbrido

El motor de detección corre continuamente en un hilo aislado (`Isolate` / Worker) dentro del servicio en segundo plano.

### 5.1 Rama A: Procesamiento Cinemático (Acelerómetro — DSP)

**Frecuencia de muestreo:** $f_s = 50\text{ Hz}$ a $100\text{ Hz}$ ($\Delta t_s = 10\text{–}20\text{ ms}$).

#### Paso 1: Eliminación de Gravedad (Filtro Pasa-Altas de 1er Orden)
Para aislar el movimiento real independientemente de la orientación del teléfono en el bolsillo o sobre la mesa:

$$\vec{g}_n = \alpha \cdot \vec{g}_{n-1} + (1 - \alpha) \cdot \vec{a}_{raw,n} \quad (\alpha = 0.85)$$
$$\vec{a}_{lin,n} = \vec{a}_{raw,n} - \vec{g}_n$$
$$m_n = \|\vec{a}_{lin,n}\| = \sqrt{a_{x,n}^2 + a_{y,n}^2 + a_{z,n}^2}$$
$$j_n = \frac{|m_n - m_{n-1}|}{\Delta t_s} \quad (\text{Jerk / Tirón})$$

#### Paso 2: Detector de Código Táctil ("3 Golpes Rítmicos en Bolsillo")
**Física del problema:** Un golpe seco con los nudillos sobre el bolsillo o la mesa produce un impulso de corta duración ($< 80\text{ ms}$), alto *jerk* y un retorno rápido a la línea base. En cambio, caminar produce ondas más suaves, cuasi-sinusoidales y continuas (más de 3 ciclos seguidos).

**Algoritmo de detección de patrón `TAP-TAP-TAP`:**
1. **Detección de pico candidato ($P_k$):**
   - $m_n > \theta_{tap}$ (umbral adaptativo: $\max(4.5\text{ m/s}^2,\; \mu_{base} + 4\sigma_{base})$).
   - *Jerk* pico $j_n > \theta_{jerk}$ (rechaza movimientos suaves de sentarse/agacharse).
   - **Tiempo refractario:** Ignorar sub-rebotes durante $150\text{ ms}$ tras el pico.
2. **Validación de ritmo de 3 golpes ($P_1, P_2, P_3$):**
   - Intervalos: $\Delta t_{12} = t(P_2) - t(P_1)$ y $\Delta t_{23} = t(P_3) - t(P_2)$.
   - Ventana de cadencia válida: $220\text{ ms} \le \Delta t_{12}, \Delta t_{23} \le 750\text{ ms}$.
   - Consistencia rítmica: $|\Delta t_{12} - \Delta t_{23}| \le 200\text{ ms}$.
3. **Filtro Anti-Caminata (Ventana de Silencio Posterior):**
   - Tras detectar $P_3$, se observa una ventana de $650\text{ ms}$.
   - Si aparece un $P_4$ periódico con cadencia similar ($\Delta t_{34} \approx \Delta t_{23}$), se clasifica como **caminata/trote** y se descarta.
   - Si no aparece un $4^\circ$ pico periódico (y la varianza previa a $P_1$ no mostraba marcha sostenida), se emite evento **`TACTILE_CODE_CONFIRMED` (Confianza = 0.95)**.

#### Paso 3: Detector de Forcejeo y Caída Brusca
Calculado sobre ventanas deslizantes de $2.0\text{ s}$ (solapamiento del 50%):
- **Patrón Caída + Impacto:**
  1. Fase de caída libre: $\|\vec{a}_{raw}\| < 3.5\text{ m/s}^2$ ($\approx 0.35g$) durante al menos $80\text{ ms}$.
  2. Fase de impacto: $\|\vec{a}_{raw}\| > 27.5\text{ m/s}^2$ ($\approx 2.8g$) dentro de los $500\text{ ms}$ siguientes.
  3. Cambio de orientación angular $> 45^\circ$ respecto al vector $\vec{g}$ previo.
  - Emite **`KINEMATIC_FALL_IMPACT`** ($S_{kin} = 0.75$).
- **Patrón Forcejeo / Agitación Violenta:**
  - Energía cinemática alta sostenida: $\text{RMS}(m) > 8.5\text{ m/s}^2$ y alta tasa de cambios bruscos de eje (entropía de aceleración en los 3 ejes X/Y/Z simultáneamente, a diferencia de correr que domina en el eje vertical).
  - Emite **`KINEMATIC_STRUGGLE`** ($S_{kin} = 0.70$).

---

### 5.2 Rama B: Procesamiento Acústico (Micrófono — YAMNet / MediaPipe)

**Captura:** PCM 16-bit, Mono, $16\text{ kHz}$, almacenado en un **Ring Buffer circular en RAM de 8 segundos** (tamaño $\approx 256\text{ KB}$, despreciable).

#### Paso 1: Pre-filtro de Energía (Ahorro de Batería)
Cada $250\text{ ms}$ se calcula el nivel RMS (dBFS) del audio entrante:
- Si el nivel está por debajo del piso de ruido ambiental + margen (ej. $< -38\text{ dBFS}$), **no se ejecuta la red neuronal**.
- Si supera el umbral, se alimenta la ventana de $0.975\text{ s}$ (15,600 muestras) al modelo **YAMNet (TFLite)**.

#### Paso 2: Clasificación de Firmas Acústicas de Alto Estrés
YAMNet clasifica 521 clases de AudioSet en ~15–30 ms por ventana en un smartphone Android estándar. Agrupamos las clases de riesgo con pesos específicos:

| Grupo Acústico | Clases YAMNet (AudioSet) | Peso ($w_c$) | Umbral Mínimo |
| :--- | :--- | :---: | :---: |
| **Gritos / Alaridos** | `Screaming`, `Yell`, `Battle cry`, `Shout` | `1.00` | `0.35` |
| **Vidrios Rotos** | `Shatter`, `Glass`, `Breaking` | `0.95` | `0.35` |
| **Golpes Secos** | `Slap, smack`, `Whack, thwack`, `Thump, thud`, `Bang` | `0.85` | `0.40` |
| **Llanto / Angustia** | `Crying, sobbing`, `Whimper`, `Wail, moan` | `0.60` | `0.45` |

Se calcula el puntaje acústico normalizado $S_{audio} \in [0, 1]$ como el máximo ponderado de las ventanas en los últimos $3\text{ s}$ (con suavizado temporal para evitar picos espurios de 1 solo frame).

---

### 5.3 Motor de Fusión Multimodal y Máquina de Estados

Para evitar falsos positivos (ej. se cayó un plato en la cocina o el celular se cayó a la cama sin gritos, o hay una película de acción en la TV sin movimiento del teléfono), las ramas se fusionan dentro de una **ventana de correlación temporal $\Delta T = 5\text{ segundos}$**.

#### Reglas de Disparo

| Escenario | Condición | Acción |
| :--- | :--- | :--- |
| **1. Código Táctil (Manual)** | `TACTILE_CODE_CONFIRMED` (3 golpes rítmicos) | **DISPARO INMEDIATO** (Prioridad Crítica) |
| **2. PIN de Coacción** | Ingreso de Duress PIN en Calculadora | **DISPARO INMEDIATO** (Prioridad Crítica) |
| **3. Fusión Multimodal** | $S_{audio} \ge 0.45$ **Y** $S_{kin} \ge 0.65$ dentro de $\Delta T = 5\text{ s}$ | **DISPARO AUTOMÁTICO** (Prioridad Alta) |
| **4. Audio Extremo Sostenido** *(Teléfono sobre mesa)* | $S_{audio} \ge 0.80$ sostenido $\ge 2.5\text{ s}$ (ej. gritos continuos + vidrio roto aunque el teléfono esté inmóvil en la mesa) | **DISPARO AUTOMÁTICO** (Prioridad Alta) |
| **5. Evento Aislado** | Solo caída sin audio de estrés, o 1 golpe aislado | Mantener en `PRE_ALERT_EVAL` 6 s y volver a `IDLE` si no escala |

#### Diagrama de Máquina de Estados

```mermaid
stateDiagram-v2
    [*] --> IDLE_CAMOUFLAGE: App iniciada / Foreground Service activo

    IDLE_CAMOUFLAGE --> PRE_ALERT_EVAL: S_audio >= 0.45 OR S_kin >= 0.65
    IDLE_CAMOUFLAGE --> ACTIVE_EMERGENCY: TACTILE_CODE_CONFIRMED / DURESS_PIN

    PRE_ALERT_EVAL --> ACTIVE_EMERGENCY: Correlación Multimodal <= 5s\nOR Audio Extremo >= 2.5s
    PRE_ALERT_EVAL --> IDLE_CAMOUFLAGE: Timeout 6s sin confirmación

    ACTIVE_EMERGENCY --> ACTIVE_EMERGENCY: Stream Audio Live + GPS cada 5s
    ACTIVE_EMERGENCY --> SAFE_COOLDOWN: Desactivación con PIN Real en Bóveda\n(PIN Coacción mantiene ACTIVE_EMERGENCY)

    SAFE_COOLDOWN --> IDLE_CAMOUFLAGE: Cooldown 10s completado
```

---

## 6. Arquitectura de Streaming de Audio en Vivo y Salidas de Emergencia

### 6.1 Audio Ambiental en Vivo (Baja Latencia y Modo *Listen-Only*)
1. **Evidencia Pre-Evento:** Al entrar en `ACTIVE_EMERGENCY`, los últimos **5–8 segundos del Ring Buffer local** se codifican (WAV/Opus) y se envían inmediatamente al backend (`POST /api/v1/emergencies/{id}/prebuffer`). Esto permite a los contactos escuchar qué detonó la emergencia (el grito o el golpe).
2. **Stream Continuo Unidireccional:**
   - **Opción Principal (WebRTC):** La app publica únicamente una pista `audio` (`sendonly`). El Panel Web y la App Guardián se suscriben en modo `recvonly`. **Crucial:** En el teléfono de la víctima la pista de salida de altavoz se mantiene desconectada para garantizar silencio total.
   - **Fallback para Hackathon (WebSocket Audio Chunking):** Si las restricciones de NAT/TURN complican WebRTC durante el hackathon, la app transmite chunks de audio PCM/Opus cada `250 ms` sobre WebSocket (`WSS`), y el navegador/app receptora los reproduce con `Web Audio API` (latencia $< 500\text{ ms}$, 100% confiable bajo cualquier WiFi de evento).

### 6.2 Despacho Multicanal Paralelo
Al recibir `POST /api/v1/emergencies/trigger`, el backend ejecuta en paralelo (latencia objetivo $< 2\text{ s}$):
1. **Panel Web Central Vecinal:** Evento WebSocket `emergency.created` abre tarjeta de alerta roja, centra el mapa en el GPS de la víctima, reproduce el pre-buffer y conecta el audio en vivo.
2. **Misma App (Contactos en Modo Guardián):** Envío de Push Notification (FCM) con payload configurable (normal o discreto) + canal WebSocket para abrir audio en vivo y mapa dentro de la bóveda.
3. **WhatsApp / SMS / Telegram:**
   - Mensaje inmediato a todos los contactos de confianza:
     > *"⚠️ ALERTA SILENCIOSA de [Nombre]. Motivo: [Código Táctil / Fusión Acústica+Forcejeo]. Ubicación: https://maps.google.com/?q=LAT,LNG — Escuchar audio en vivo: https://app.aegis.demo/live/{ephemeral_token}"*
   - El `ephemeral_token` es de acceso único/temporal (expira al cerrarse la emergencia + 30 min) para que el contacto pueda escuchar desde su navegador incluso sin tener la app instalada.
4. **Automatización IoT (Luces Exteriores / Alarma Comunitaria):**
   - Publicación MQTT en tópico `aegis/zone/{neighborhood_id}/alarm` y/o Webhook HTTP.
   - En el hackathon, el **Panel Web incluye un Mapa/Maqueta IoT interactiva de la casa y cuadra** suscrita al mismo tópico MQTT (que enciende luces exteriores y sirena vecinal en tiempo real), y si hay hardware (ESP32/foco inteligente), reacciona al mismo comando sin cambiar código.

---

## 7. Modelo de Datos y Contratos de API

### 7.1 Entidades Principales

```mermaid
erDiagram
    USER ||--o{ TRUSTED_CONTACT : "configura"
    USER ||--o{ EMERGENCY_EVENT : "genera"
    EMERGENCY_EVENT ||--o{ TELEMETRY_POINT : "registra"
    EMERGENCY_EVENT ||--o{ ALERT_DISPATCH : "envia"
    USER ||--o{ IOT_DEVICE : "asocia"

    USER {
        uuid id PK
        string alias
        string role "PROTECTED | GUARDIAN | BOTH"
        string phone
        string vault_pin_hash
        string duress_pin_hash
        string neighborhood_zone_id
    }

    TRUSTED_CONTACT {
        uuid id PK
        uuid owner_user_id FK
        uuid guardian_user_id FK "nullable"
        string name
        string channel "APP | TELEGRAM | WHATSAPP | SMS"
        string destination
        int priority
    }

    EMERGENCY_EVENT {
        uuid id PK
        uuid user_id FK
        string trigger_type "TACTILE_3_TAP | MULTIMODAL | AUDIO_EXTREME | DURESS_PIN"
        string status "ACTIVE | ACKNOWLEDGED | RESOLVED"
        float confidence_score
        json sensor_summary
        string live_stream_token
        timestamp created_at
        timestamp resolved_at
    }

    TELEMETRY_POINT {
        uuid id PK
        uuid emergency_id FK
        float lat
        float lng
        float accuracy_m
        int battery_pct
        timestamp recorded_at
    }

    IOT_DEVICE {
        uuid id PK
        uuid user_id FK
        string device_type "EXTERIOR_LIGHT | COMMUNITY_SIREN"
        string mqtt_topic
        string state "OFF | ON"
    }
```

### 7.2 Endpoints REST Principales

| Método | Endpoint | Descripción |
| :--- | :--- | :--- |
| `POST` | `/api/v1/auth/register` | Registro de usuario y configuración de roles y hashes de PIN |
| `GET/POST` | `/api/v1/contacts` | Gestión de contactos de confianza y canales |
| `POST` | `/api/v1/emergencies/trigger` | Disparo silencioso de emergencia; retorna `emergency_id`, `live_stream_token` y URL de signaling |
| `POST` | `/api/v1/emergencies/{id}/prebuffer` | Sube los 5–8 segundos de audio previos al disparo |
| `POST` | `/api/v1/emergencies/{id}/telemetry` | Actualiza GPS (`lat`, `lng`, `accuracy`) y nivel de batería cada 5–10 s |
| `POST` | `/api/v1/emergencies/{id}/resolve` | Cierra la emergencia (requiere verificación de PIN real; si recibe Duress PIN, retorna `200 OK` simulado pero **mantiene activa** la emergencia y agrega flag `coercion_detected: true`) |
| `POST` | `/api/v1/iot/{zone_id}/trigger` | Activa/desactiva luces exteriores o alarma comunitaria (manual desde Central/Guardián o automático) |

### 7.3 Contratos JSON Clave

#### Payload de Disparo (`POST /api/v1/emergencies/trigger`)
```json
{
  "user_id": "u_8492a",
  "trigger_type": "MULTIMODAL",
  "confidence_score": 0.91,
  "timestamp_utc": "2026-11-28T21:30:12.420Z",
  "location": {
    "lat": 19.432608,
    "lng": -99.133209,
    "accuracy_m": 12.5
  },
  "device_state": {
    "battery_pct": 64,
    "screen_on": false
  },
  "sensor_summary": {
    "audio_top_classes": [
      { "label": "Screaming", "score": 0.84 },
      { "label": "Shatter", "score": 0.62 }
    ],
    "kinematic_event": "KINEMATIC_STRUGGLE",
    "accel_rms": 11.4,
    "tactile_intervals_ms": null
  }
}
```

#### Evento WebSocket hacia Panel Central y App Guardián (`wss://.../ws/alerts`)
```json
{
  "event": "emergency.created",
  "data": {
    "emergency_id": "emg_9910c",
    "victim_alias": "María G.",
    "trigger_type": "TACTILE_3_TAP",
    "confidence_score": 0.95,
    "location": { "lat": 19.432608, "lng": -99.133209 },
    "audio_stream_url": "wss://api.aegis.demo/ws/audio/emg_9910c?token=eph_772x",
    "prebuffer_audio_url": "https://api.aegis.demo/api/v1/emergencies/emg_9910c/prebuffer.wav",
    "iot_triggered": ["EXTERIOR_LIGHT", "COMMUNITY_SIREN"]
  }
}
```

#### Comando MQTT IoT (`aegis/zone/cuadra_04/alarm`)
```json
{
  "command": "ACTIVATE_ALARM",
  "emergency_id": "emg_9910c",
  "devices": ["exterior_lights", "community_siren"],
  "mode": "STROBE_AND_SIREN",
  "auto_off_seconds": 300
}
```

---

## 8. Seguridad, Privacidad y Restricciones de Sistema Operativo

### 8.1 Privacidad y Cifrado
- **Cero escucha en la nube en reposo:** El audio del micrófono se procesa exclusivamente en memoria volátil (Ring Buffer circular de 8 s sobrescrito continuamente). Nada se guarda en disco ni se envía a internet fuera de una emergencia confirmada.
- **Transporte cifrado:** HTTPS/TLS 1.3 para REST/WSS y DTLS-SRTP para WebRTC.
- **Almacenamiento local blindado:** Tokens JWT, contactos y hashes de PIN se guardan en Android Keystore / iOS Keychain (`flutter_secure_storage`). No se guardan historiales de alertas en la vista de víctima.
- **Sin huella en "Apps Recientes":** Se habilita `FLAG_SECURE` en Android cuando la bóveda oculta está abierta para impedir capturas de pantalla y que el preview del selector de apps muestre la bóveda.

### 8.2 Desafíos de SO Móvil (Android vs. iOS) y Mitigaciones
- **Android (Plataforma primaria para el demo):**
  - Declarar en `AndroidManifest.xml` un `ForegroundService` con `foregroundServiceType="microphone|location"`.
  - Solicitar exclusión de optimización de batería (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) durante el onboarding inicial y adquirir un `PARTIAL_WAKE_LOCK` liviano cuando el monitoreo está armado para evitar que *Doze Mode* suspenda el acelerómetro.
  - **Nota Android 12+:** Android muestra un pequeño punto verde en la barra de estado cuando el micrófono está activo. *Mitigación real:* Si la pantalla está apagada en el bolsillo o sobre la mesa, el indicador no es visible. Durante uso activo con pantalla encendida, puede configurarse un modo "Solo Cinemático" (3 golpes) que activa el micrófono únicamente al detectar el primer golpe o movimiento anómalo, eliminando el punto verde en reposo.
- **iOS (Limitación conocida):**
  - iOS restringe severamente el acceso al micrófono y sensores en background con la pantalla bloqueada fuera de sesiones de audio/VoIP activas. Se documentará explícitamente ante los jueces que el MVP garantiza ejecución con pantalla apagada en **Android**, mientras que el código Flutter mantiene compatibilidad multiplataforma para el rol **Guardián** en iOS y Android.

---

## 9. Estructura Propuesta del Repositorio

```text
hackaton/
├── README.md
├── docs/
│   └── SDD.md                      # Este documento de diseño
├── mobile_app/                     # App Flutter (Fachada Calculadora + Bóveda + Sensores)
│   ├── lib/
│   │   ├── main.dart
│   │   ├── decoy/                  # UI Calculadora 100% funcional + detector de PIN secreto/coacción
│   │   ├── vault/                  # Panel oculto: Contactos, Calibración, Modo Guardián
│   │   ├── sensors/
│   │   │   ├── accelerometer_dsp.dart   # Filtro pasa-altas, detector 3-taps, caída/forcejeo
│   │   │   ├── audio_classifier.dart    # Ring buffer + RMS gate + YAMNet TFLite
│   │   │   └── fusion_engine.dart       # Fusión multimodal y máquina de estados
│   │   ├── background/             # ForegroundService manager
│   │   └── services/               # API, WebSocket/WebRTC audio streamer, GPS
│   └── assets/models/
│       └── yamnet.tflite
├── backend/                        # FastAPI + WebSockets + Orquestador de Alertas + MQTT
│   ├── app/
│   │   ├── main.py
│   │   ├── api/                    # Rutas REST (emergencies, contacts, iot)
│   │   ├── ws/                     # Hub de alertas y relay de audio live
│   │   ├── services/               # Telegram/Twilio dispatcher, MQTT publisher
│   │   └── models/                 # Esquemas SQLAlchemy / Pydantic
│   └── requirements.txt
└── web_dashboard/                  # Panel Central Vecinal + Simulador IoT de Cuadra
    ├── src/
    │   ├── components/
    │   │   ├── LiveMap.tsx         # Mapa GPS en vivo (Leaflet)
    │   │   ├── LiveAudioPlayer.tsx # Reproductor de pre-buffer + audio en tiempo real
    │   │   ├── NeighborhoodIoT.tsx # Maqueta interactiva (luces exteriores + alarma)
    │   │   └── AlertFeed.tsx       # Bitácora con telemetría y firmas acústicas detectadas
    └── package.json
```

---

## 10. Plan de Ejecución y Guión de Demo para Hackathon

### 10.1 Roadmap Sugerido (Sprint de 24–36 horas)

| Fase | Horas | Entregables Críticos |
| :--- | :---: | :--- |
| **Fase 1: Esqueleto y Contratos** | H0 – H4 | Repo inicializado; Backend FastAPI levantado con `/trigger` y WebSocket; Calculadora funcional en Flutter con acceso a bóveda vía PIN. |
| **Fase 2: Sensores y Fusión** | H4 – H12 | Servicio Foreground en Android; DSP de **3 golpes rítmicos** probado en bolsillo (con gráfica de debug en bóveda); integración de **YAMNet TFLite** para gritos/vidrios/golpes + fusión multimodal. |
| **Fase 3: Audio Live + Alertas** | H12 – H20 | Streaming de audio en vivo (WebSocket PCM/Opus o WebRTC) + pre-buffer de 5 s; bot de Telegram/Twilio enviando alertas con link GPS; recepción en App Guardián. |
| **Fase 4: Panel Central + IoT** | H20 – H26 | Dashboard Web con mapa en vivo, visualizador de onda de audio, etiquetas detectadas por IA y simulador visual de luces exteriores/alarma comunitaria vía MQTT/WS. |
| **Fase 5: Calibración y Ensayo** | H26 – Fin | Ajuste de umbrales con ruido real del recinto del hackathon; pruebas con pantalla apagada; grabación de video de respaldo y ensayo cronometrado del pitch. |

### 10.2 Guión de Demostración en Vivo (3–4 minutos, Alto Impacto)
1. **El Engaño (Camuflaje):** Abrir la app frente a los jueces. Se ve una calculadora. Hacer una suma real (`45 + 55 = 100`). Explicar por qué una víctima de violencia doméstica necesita negación plausible.
2. **Demo 1 — Código Táctil con Pantalla Apagada:** Bloquear el teléfono y meterlo en el bolsillo del pantalón. Caminar unos pasos frente a los jueces para demostrar que **NO hay falso positivo**. Luego dar **3 golpes rítmicos en el bolsillo** sin sacar el celular.
   - *Efecto inmediato:* El celular sigue apagado y mudo. En la pantalla proyectada (Panel Central) salta la alerta, llega el mensaje de Telegram/WhatsApp al teléfono de un juez/contacto, suena en la app Guardián y se encienden las luces exteriores/alarma comunitaria en la maqueta/dashboard.
   - *Audio en vivo:* Se activa el altavoz del Panel Central y los jueces escuchan en tiempo real lo que se habla alrededor del teléfono guardado en el bolsillo.
3. **Demo 2 — Fusión Acústica + Cinemática:** Colocar el celular sobre la mesa o simular un forcejeo + audio de vidrio roto / grito. Mostrar en el Dashboard exactamente qué detectó YAMNet (`Screaming 0.85`, `Glass Shatter 0.72`) + gráfica del acelerómetro.
4. **Demo 3 — PIN de Coacción:** Abrir la calculadora, simular que el agresor exige desactivar la alarma; teclear el PIN de coacción (`0000=`). En el celular parece que no hay nada, pero en el Panel Central aparece el badge **`⚠️ COACCIÓN DETECTADA — ALERTA CONTINÚA ACTIVA`**.

> **Tip de contingencia para el demo:** En recintos de hackathon suele haber ruido de fondo alto y WiFi congestionado. Llevar un hotspot móvil dedicado (4G/5G), incluir un deslizador de "Sensibilidad ambiental" dentro de la bóveda para calibrar en 10 segundos antes del pitch, y tener listo el fallback de audio sobre WebSocket además de WebRTC.
