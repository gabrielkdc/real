# Protecciones configurables

## Configuración local

Modos independientes: voice (true por defecto), home (false), bicycle (false). La versión 1 se guarda en protection-settings, cifrada mediante SecureStore. La ausencia de preferencias utiliza estos valores sin modificar el perfil existente. Una versión desconocida falla explícitamente.

La preferencia y la disponibilidad del micrófono son estados distintos: la interfaz no muestra Escuchando solo porque el interruptor esté activado. Habilitar voz con perfil y app visible intenta iniciar el servicio; permisos o errores del servicio se muestran en pantalla. Sin perfil, se solicita registrar la voz. Deshabilitar voz detiene el servicio y bloquea futuros inicios manuales o automáticos.

El registro voluntario de muestras está permitido con voz deshabilitada. Guardar un perfil no cambia las preferencias; solo inicia la escucha si voz está habilitada. Cancelar un reemplazo conserva el perfil anterior y solo reanuda la escucha si la preferencia lo permite.

## Simulaciones

Señales: voice_keyword para voice, scream e impact para home, fall para bicycle. Se rechazan combinaciones desconocidas. La evaluación consulta la preferencia actual y produce would_respond o ignored_disabled. La simulación de voz supone palabra y voz compatibles; no realiza reconocimiento ni requiere perfil.

Los resultados llevan simulated: true, timestamp, mode, signal y outcome. No pasan por el servicio de audio ni por SiActivation. Se almacenan cifrados en mode-tests, separados de evaluations, con un máximo de 50 entradas. La UI muestra las últimas 10 y el resultado inmediato dentro de la tarjeta correspondiente.

Eliminar el perfil borra el perfil y las evaluaciones reales de voz, pero conserva las preferencias y el historial simulado. No se implementan sensores, detección acústica de agresiones, llamadas ni avisos externos.

## Interfaz nativa

- getStatus incorpora protections (version, voice, home, bicycle), conservando los campos existentes.
- getProtectionSettings devuelve JSON con settings y simulations.
- setProtectionEnabled(mode, enabled) guarda la preferencia y aplica el cambio de voz al servicio. Si falla el inicio después de guardar, conserva la preferencia y reporta el error; no declara el micrófono disponible.
- simulateProtectionEvent(mode, signal) devuelve un resultado JSON simulado y actualiza únicamente su historial.

## Verificación

Las pruebas unitarias cubren las ocho combinaciones de opciones, cambios independientes y señales no válidas. Las pruebas de interfaz cubren persistencia al volver a la pantalla, resultados ignorados y habilitados, errores de inicio y la ausencia de arranque de voz al abrir o guardar con voz deshabilitada. Las pruebas instrumentadas comprueban persistencia cifrada, límite de historial, separación de datos y parada real del micrófono al deshabilitar voz desde el método nativo.
