# Botón de Pánico Invisible (*Project Aegis*)

Sistema multiplataforma de detección silenciosa de violencia doméstica y emergencias basado en **fusión sensorial on-device (acelerómetro + audio ML)**, **camuflaje total (fachada de calculadora)**, **audio ambiental en vivo** y **alertas comunitarias / IoT**.

## Documentación
- **[Software Design Document (SDD)](docs/SDD.md):** Arquitectura completa, diseño de discreción y camuflaje, algoritmos físicos/DSP y YAMNet, contratos de API/WebSocket/MQTT, seguridad y plan de ejecución para el hackathon.

## Capacidades Principales
- **Camuflaje total (Decoy UI):** La app se ve y funciona como una calculadora común (`CalcPro`). Incluye PIN secreto para la bóveda y **PIN de coacción** que aparenta desactivar el sistema mientras mantiene la alerta activa.
- **Motor Híbrido On-Device:**
  - *Cinemática (DSP):* Código táctil discreto de **3 golpes rítmicos** (distinguido de caminar) + detección de caída brusca y forcejeo.
  - *Acústica (YAMNet / TFLite):* Detección local de gritos, vidrios rotos y golpes secos con pre-filtro de energía (ningún audio sale del dispositivo hasta confirmar la emergencia).
- **Respuesta Silenciosa Multicanal:** Audio ambiental en vivo (*listen-only*) + pre-buffer de contexto + GPS continuo hacia Panel Web de Central Vecinal, App Guardián camuflada, WhatsApp/Telegram/SMS y activación de luces exteriores / alarma comunitaria (MQTT/Webhook).
