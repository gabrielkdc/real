# ChromaTap — Botón de Pánico Invisible (*Project Aegis*)

Sistema móvil multiplataforma (**React Native + Expo**) de detección silenciosa de violencia doméstica y emergencias, camuflado como un juego casual de secuencia de colores (**ChromaTap**). Procesa patrones de movimiento y palabras clave **100% en el dispositivo** y dispara alertas silenciosas con GPS, audio ambiental de apoyo en bloques continuos (2–3 s), notificación por Telegram, recepción en Modo Guardián y activación IoT de luces/alarma vecinal.

## Acceso para evaluación (jueces)

Credenciales del Panel Central Vecinal para la revisión del proyecto:

- **Usuario:** `central`
- **Contraseña:** `8c3c368689e364d85e6a`

> Son credenciales **de demostración** para la evaluación. Se rotan al finalizar el evento.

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
---

# Silent Guardian — Prototipo Android de voz (offline)

Prototipo Android de activación local por voz. Un único perfil por celular; palabras de activación: **auxilio, ayuda y detente**. React Native 0.81.5 + TypeScript y servicio nativo Kotlin. El procesamiento SI no requiere servidor, cuenta ni internet.

## Preparar y compilar

Requisitos: Node 20.19.4 o posterior, JDK 17, Android SDK 36, Build Tools 36.0.0 y NDK 27.1.12297006. Configurar `JAVA_HOME` y `ANDROID_HOME`. Android mínimo: 8.0 / API 26. Arquitecturas incluidas: arm64-v8a y x86_64.

```powershell
npm ci
npm run prepare:models
npm run typecheck
npm test -- --runInBand
npm run test:android
npm run build:android
# Con un emulador o celular de prueba conectado:
cd android
.\gradlew.bat connectedOfflineAndroidTest
```

La primera preparación necesita internet para dependencias y pesos. El script descarga versiones fijadas y verifica SHA-256; los archivos grandes no se incluyen en Git. El APK autocontenido queda en `android/app/build/outputs/apk/offline/app-offline.apk`. Instalar con `adb install -r android/app/build/outputs/apk/offline/app-offline.apk`. Está firmado con la clave de desarrollo y no es una publicación de producción.

La variante **offline** incluye el paquete JavaScript y los modelos, sin permiso de internet. No requiere Metro. `npm run android` sirve para desarrollo con Metro (`npm start`), no para evaluar la independencia de red.

## Recuperar el proyecto y compilar con Expo EAS

La app nativa y su configuración EAS están en la rama `feature/protection-modes`. En otra PC, cambiar a esa rama y actualizarla antes de instalar dependencias:

```powershell
git fetch origin
git switch feature/protection-modes
git pull --ff-only
npm ci
npm run prepare:models
npx eas-cli login
npx eas-cli build --platform android --profile preview
```

El proyecto está vinculado a `@kurtarmendariz/silent-guardian`; la cuenta utilizada necesita acceso. EAS compila Android con `:app:assembleOffline` y ofrece un APK instalable, sin Expo Go. Preparar los modelos antes de subir: `.easignore` incluye los pesos y el runtime nativo generados localmente, aunque Git los omite. La firma sigue siendo la de desarrollo.

La compilación de prueba del 28 de noviembre de 2026 está en [Expo](https://expo.dev/accounts/kurtarmendariz/projects/silent-guardian/builds/2ccb2267-bc0a-47b4-a43e-402d6d955064), con enlace adicional en [Releases](https://github.com/gabrielkdc/real/releases/tag/chromatap-offline-2026-11-28). Expo indica vencimiento el 12 de diciembre de 2026.

## Uso

La portada es **ChromaTap**, un juego nativo de bloques con estilo Pastel. Pulsa Jugar y usa los controles para mover, girar y bajar piezas. Completar líneas suma puntos. Pulsa siete veces consecutivas el control derecho **→** para abrir el perfil de voz; otro control reinicia la cuenta. Desde el perfil, **Mis protecciones** permite administrar los modos de voz, entorno doméstico y bicicleta. Al cambiar de app se cierra la sección privada y el juego queda en pausa. Detalles en [juego Pastel](docs/ui/pastel-tetris.md).

En la pantalla de prueba, el micrófono escucha continuamente, pero solo compara la identidad tras detectar **auxilio, ayuda o detente**. El icono se vuelve verde si coincide, rojo si no coincide y ámbar si es dudoso; vuelve a gris tras 3.5 segundos. Hablar sin la palabra clave no cambia el resultado. Para comparar dos personas, registrar únicamente a la primera y alternar «auxilio» con pausas, sin reemplazar el perfil entre intentos. Los resultados quedan en el historial con fecha.

Con un perfil guardado y Ayuda por voz activada en configuración, la app intenta iniciar la escucha al abrirse y al terminar el registro. Si voz está desactivada, guardar el perfil no inicia el micrófono. La captura continúa al volver a la portada; detenerla sigue siendo posible desde la pantalla o la notificación. Durante el registro se usa el micrófono para las muestras en lugar de la escucha de protección. Android puede impedir o interrumpir el acceso; el indicador no garantiza disponibilidad permanente.

1. Abrir la app, pulsar siete veces **→**, elegir Registrar mi voz y aceptar el registro local y el permiso de micrófono.
2. Grabar tres frases de seis segundos y seis repeticiones de «auxilio» de tres segundos: tres naturales y tres suaves. Graba las nueve seguidas; la voz y «auxilio» se validan al guardar el perfil.
3. Guardar y activar la escucha. Se muestra una notificación silenciosa de Android. Puede bloquearse la pantalla.
4. Consultar los resultados al volver a la app. Solo `confirmed` emite el evento interno `SiActivation`; `doubtful` no lo emite. No hay llamadas ni mensajes.
5. Detener desde la app o la notificación. Eliminar el perfil también elimina las evaluaciones. Al reemplazarlo, el anterior permanece hasta que el nuevo se guarda correctamente.

## Motor SI y datos

- Vosk español `vosk-model-small-es-0.42`: vocabulario `auxilio`, `ayuda`, `detente` y `[unk]`, resultados con tiempos de palabra. Apache-2.0. Descarga aproximada: 39 MB; descomprimido ocupa más.
- CAM++ `3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx`: aproximadamente 29.6 MB, ejecutado mediante sherpa-onnx 2.0.3. Validar la licencia y condiciones del peso de origen antes de distribuir comercialmente.
- PCM mono a 16 kHz; búfer circular de cinco segundos en memoria. La verificación se ejecuta aparte de la lectura del micrófono y usa exclusivamente el fragmento detectado.
- Perfil de 512 valores y últimas 100 evaluaciones cifrados con AES-GCM y clave no exportable de Android Keystore, fuera de las copias de seguridad. Sin grabaciones ni transcripciones persistentes. Solo diez evaluaciones se muestran en pantalla.
- El perfil incluye la versión del modelo; una versión incompatible exige un registro nuevo. El archivo se reemplaza atómicamente.

La similitud no es una probabilidad. Los umbrales iniciales (`0.65` confirmar, menos de `0.35` rechazar, intermedios dudosos) son **experimentales sin calibración real**. No se han validado para emergencias. La calidad se filtra por duración, energía y saturación; esto no sustituye una evaluación de ruido ni una detección robusta de voz. Una reproducción de la voz podría activar el sistema: esta versión no verifica presencia en vivo.

## Interfaz nativa

`SiVoice`: `getStatus`, `beginEnrollment(consent)`, `captureSample`, `finishEnrollment`, `cancelEnrollment`, `startListening`, `stopListening`, `deleteProfile`.

Eventos: `SiStatus`, `SiEvaluation` y `SiActivation`. Solo se verifica la identidad para fragmentos donde se detectó una palabra de activación. `getStatus` incluye la última evaluación de voz en `voice` para recuperar el indicador al volver a la pantalla. Los resultados de palabra clave contienen `timestamp`, `outcome` (`confirmed`, `rejected`, `doubtful`), `similarity` nullable, `reason` y `experimental: true`. No contienen audio. La UI sincroniza estado al volver al primer plano; el servicio no depende de que React esté visible.

## Límites de esta entrega

El servicio se inicia desde la app visible y no se reinicia automáticamente tras una detención forzada o reinicio del teléfono. Android puede interrumpir el micrófono y los fabricantes pueden restringir procesos. No se promete funcionamiento permanente. Las notificaciones e indicadores de privacidad del sistema siguen visibles según Android.

No incluye backend, Next.js, iOS, sensores de movimiento, llamadas, contactos, luces ni alertas remotas. Las pruebas físicas y la calibración se describen en `docs/validation.md`.

Fuentes: [Vosk](https://alphacephei.com/vosk/models), [sherpa-onnx](https://k2-fsa.github.io/sherpa/onnx/speaker-identification/), [peso CAM++](https://huggingface.co/csukuangfj/speaker-embedding-models), [servicios Android](https://developer.android.com/develop/background-work/services/fgs/service-types#microphone).

## Palabras de activación

Se aceptan «auxilio», «ayuda» y «detente». Las tres usan el mismo perfil existente, sin volver a registrarlo. El registro guiado mantiene sus repeticiones de «auxilio»; la prueba y el historial muestran la palabra detectada. La coincidencia se verifica sobre la voz que pronunció esa palabra. Probar cada palabra por separado con ambas personas y calibrar antes de usar acciones reales.

## Protecciones configurables

La rama `feature/protection-modes` agrega Ayuda por voz (activada por defecto), Entorno doméstico y Bicicleta (desactivadas por defecto). Las dos últimas son únicamente simulaciones; no leen sensores ni clasifican sonidos. Es posible activar varias opciones a la vez.

Las preferencias cifradas se conservan al reiniciar y al borrar o reemplazar el perfil. La pantalla distingue la preferencia de voz del estado real de escucha. Desactivar voz detiene el micrófono; su inicio automático y manual queda bloqueado hasta volver a activarla. La grabación voluntaria de muestras sigue disponible.

Las pruebas simuladas indican Respondería o Ignorado: protección desactivada. Su historial independiente conserva hasta 50 resultados (10 visibles); nunca emiten `SiActivation` ni realizan acciones externas. La simulación por voz supone una palabra y un perfil compatibles sin usar el micrófono. Más detalles en [docs/tech/protection-modes.md](docs/tech/protection-modes.md).
