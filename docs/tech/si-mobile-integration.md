# SI dentro de la app conectada

La app integrada se ejecuta desde `mobile_app/`. El prototipo de la raíz se conserva como referencia; no es el APK integrado.

`native/si` contiene Vosk, CAM++ y el almacenamiento cifrado. El plugin `plugins/withSiNative.js` registra el servicio y `SiPackage` durante Expo prebuild. Los modelos se preparan con `npm run prepare:si`; Git no almacena los pesos ni el AAR. EAS debe incluir `native/assets` y `native/libs` en su archivo de subida.

## Flujo

La bóveda permite registrar el perfil. Las palabras nativas son auxilio, ayuda y detente; las palabras personalizadas del detector antiguo no cambian el vocabulario SI. Con protección de voz habilitada, solo `SiActivation` con resultado `confirmed` dispara `VOICE_KEYWORD`. El reconocimiento del sistema queda desactivado si SI está disponible. No se confunde la similitud experimental con una probabilidad.

Antes de grabar audio de apoyo, se detiene el micrófono SI. La app usa el registro autenticado y los contactos del backend de main: device_token en SecureStore, invitaciones Telegram y contactos del servidor. Luego envía `/api/v1/emergencies/trigger`, con `send_text` tomado de la preferencia. El backend realiza el envío de Telegram; ningún token del bot se guarda en el APK. La escucha SI se habilita después del registro autenticado. La URL inicial es `https://165-22-152-237.nip.io` y puede modificarse en la bóveda.

El bot del backend debe estar configurado y el destinatario debe haber iniciado conversación con él. Un error de red puede dejar una emergencia local sin entrega; el estado local no acredita recepción en Telegram. Se requiere validación física de voz y recepción. El servicio no sobrevive de forma garantizada a cierre forzado o reinicio. Android mantiene sus indicadores y notificación obligatoria del micrófono.

## Compilar

Con Node 22.13 o posterior: `npm ci`, `npm run prepare:si`, `npm run typecheck`, `npm test`, y `eas build --platform android --profile preview`, dentro de `mobile_app/`. El proyecto EAS es `@kurtarmendariz/chromatap`. La variante preview es un APK de prueba firmado con la clave de desarrollo; no usa Expo Go ni Metro.
