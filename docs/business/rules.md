# Reglas de Negocio y Seguridad — *ChromaTap* (*Project Aegis*)

Este documento define las reglas funcionales, de privacidad, de sensibilidad y de comportamiento ante emergencias que rigen a `mobile_app`, `backend` y `web_dashboard`.

---

## 1. Roles del Sistema (App Única)

La misma aplicación **ChromaTap** soporta dos roles seleccionables desde la Bóveda oculta:

| Rol | Descripción | Comportamiento de Pantalla / Notificaciones |
| :--- | :--- | :--- |
| **Protegido (Víctima)** | Persona que porta el teléfono en riesgo de violencia doméstica o asalto. | **Invisibilidad absoluta:** En emergencia activa no muestra alertas, no enciende pantalla, no vibra fuerte ni emite sonido. Si el juego está abierto, solo hace un micro-pulso sutil en el punto `ChromaTap•`. |
| **Guardián (Contacto / Vecino)** | Familiar, amigo o vecino de confianza que recibe la alerta en su propio celular. | La app sigue luciendo como `ChromaTap`, pero en su Bóveda elige entre **Alerta Discreta** (notificación inocua que pide gesto secreto para ver el visor) o **Alerta Directa** (muestra de inmediato mapa GPS, cola de audio ambiental y botón de alarma vecinal). |

---

## 2. Matriz de Disparadores y Correlación

Todo disparo se evalúa **100% en el dispositivo**. Un evento solo se dispara si el interruptor maestro (`Master Protection`) y el sensor correspondiente están activos en la Bóveda.

| Disparador | Código | Condición | Comportamiento |
| :--- | :--- | :--- | :--- |
| **Código táctil (3 golpes)** | `TACTILE_3_TAP` | 3 golpes rítmicos ($\Delta t \in [220, 750]\text{ ms}$, consistencia $\le 200\text{ ms}$) sin $4^\circ$ pico periódico en $650\text{ ms}$. | **Disparo inmediato** (intencional). |
| **Palabra clave por voz** | `VOICE_KEYWORD` | Reconocimiento nativo on-device coincide con algún chip activo (`Auxilio`, `Socorro`, `Ayuda` o palabra neutra custom). | **Disparo inmediato**. |
| **Secuencia de Coacción** | `COERCION_SEQUENCE` | Se ingresa la secuencia `4 → 2 → 3 → 1` en los pads (para abrir bóveda falsa o "cancelar" una alarma frente al agresor). | **Disparo / escalamiento crítico inmediato** con `coercion_detected: true` y UI aparentemente inactiva. |
| **Caída / Impacto + Estrés** | `KINEMATIC_FALL` / `MULTIMODAL` | Caída libre ($<0.35g$) + impacto ($>\theta_{fall}$) + giro $>45^\circ$. Si se combina con pico acústico o forcejeo en $\le 5\text{ s}$ sube a `MULTIMODAL`. | **Disparo automático** (según nivel de sensibilidad). |
| **Forcejeo sostenido** | `KINEMATIC_STRUGGLE` | Alta energía cinemática ($\text{RMS} > \theta_{struggle}$) en $\ge 2$ ejes durante $\ge 1.5\text{ s}$. | **Disparo automático**. |
| **Prueba manual** | `MANUAL_TEST` | Botón "Probar alerta" dentro de la Bóveda. | Dispara flujo completo etiquetado como prueba para demos. |

---

## 3. Perfiles de Sensibilidad (`Baja` / `Media` / `Alta`)

Exponibles en el control segmentado de la Bóveda para calibrar rápidamente al entorno real del usuario o recinto del hackathon:

| Parámetro | `Baja` (Mínimos falsos positivos) | `Media` (Recomendada) | `Alta` (Demo / alta sensibilidad) |
| :--- | :---: | :---: | :---: |
| Umbral golpe táctil ($\theta_{tap}$) | `6.5 m/s²` | `4.8 m/s²` | `3.5 m/s²` |
| Umbral impacto caída ($\theta_{fall}$) | `3.2 g` | `2.8 g` | `2.4 g` |
| Umbral forcejeo ($\theta_{struggle}$) | `10.5 m/s²` | `8.5 m/s²` | `6.5 m/s²` |
| Umbral pico de ruido DSP (Expo Go) | `-10 dBFS` | `-16 dBFS` | `-22 dBFS` |
| Ventana de enfriamiento anti-duplicados | `30 s` | `20 s` | `10 s` |

---

## 4. Protocolo de Coacción (Duress) y Cancelación

1. **Cancelar emergencia real:** Solo puede cerrarse desde la **Bóveda Real** (abierta con `1.2s` hold o secuencia `1 → 3 → 4 → 2`) pulsando "Estoy a salvo / Finalizar alerta".
2. **Intento de cancelación bajo coacción:** Si el agresor sospecha y exige desactivar la app o mostrar la bóveda, la víctima introduce la secuencia **`4 → 2 → 3 → 1`**:
   - La app muestra una Bóveda vacía/desactivada (sin contactos ni alertas activas visibles) o confirma visualmente "Alerta cancelada".
   - En silencio, la app envía `is_duress: true` al backend.
   - El backend responde `200 OK` (para no levantar sospechas), **mantiene la emergencia abierta**, enciende el banner **`⚠️ COACCIÓN DETECTADA`** en el Panel Central y la App Guardián, y reenvía alerta prioritaria por Telegram.

---

## 5. Política de Privacidad Edge-First y Retención de Audio

- **En reposo (sin emergencia):** Ningún archivo de audio ni transcripción de voz se guarda en disco ni se envía a internet.
- **Durante emergencia activa:**
  - Solo se envían los datos habilitados en el módulo **Alert Payload** de la Bóveda (`GPS`, `Audio ambiental`, `Mensaje`).
  - Los bloques de audio ambiental (2–3 s) se borran del almacenamiento temporal del teléfono inmediatamente tras subirse.
  - En el servidor, los enlaces públicos de escucha utilizan un `ephemeral_token` único que **expira automáticamente** 30 minutos después de resolver la emergencia.

---

## 6. Reglas de Despacho Comunitario / IoT

- Al confirmarse una emergencia real (o de coacción), el backend activa automáticamente en paralelo:
  1. Panel Web Central Vecinal (alerta sonora/visual en la central + mapa + cola de audio).
  2. Notificación a Guardianes registrados en la misma app `ChromaTap`.
  3. Mensaje de **Telegram** (y opcionalmente Twilio SMS/WhatsApp) a los contactos de confianza con link a Google Maps y link temporal al audio en vivo.
  4. Evento IoT (`ACTIVATE`) para la zona asignada (`exterior_lights_on: true`, `community_siren_on: true`), reflejado al instante en el **Simulador Visual de Cuadra** del Dashboard y publicado en MQTT.
- Solo un **Guardián**, la **Central Vecinal** o el usuario con su **Bóveda Real** pueden apagar las luces/alarma comunitaria una vez atendido el incidente.
