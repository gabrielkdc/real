# Validación del prototipo SI

## Pruebas automáticas

`npm test -- --runInBand`: consentimiento, registro incompleto, guardado antes de activar y error de almacenamiento sin activación. `npm run typecheck`: interfaz TypeScript. `npm run test:android`: calidad del audio, vectores inválidos, normalización, similitud, perfiles incompatibles, estados dudosos y límites del búfer circular. No representan una medición de precisión del modelo.

## Prueba funcional en Android físico

`android/gradlew.bat connectedOfflineAndroidTest` verifica además los modelos empaquetados (vectores finitos de 512 valores, repetibilidad y silencio sin palabra clave) y el almacenamiento cifrado con borrado, en una carpeta de prueba separada del perfil real. Puede ejecutarse en emulador en modo avión. No mide la precisión de reconocimiento de hablantes.

Instalar la variante offline en al menos dos celulares arm64 de fabricantes distintos. Probar sin conexión desde el primer inicio, registrar el perfil, reiniciar la app y verificar persistencia. Denegar y revocar permisos, cancelar y reemplazar un registro, borrar el perfil y comprobar que se detiene el servicio. Probar pantalla bloqueada, cambio de aplicaciones, llamada entrante, privacidad del micrófono, ahorro de batería, cierre desde recientes, detención forzada y reinicio. No debe mostrarse «escucha activa» si falló el inicio.

## Calibración y evaluación

Obtener consentimiento de participantes y usar sesiones separadas de registro, calibración y evaluación; no ajustar umbrales sobre el conjunto de evaluación. Incluir al menos 10 personas diciendo «auxilio» 10 veces por condición, con su propio perfil y como otra voz. Incluir voz normal, suave y elevada; distancias de 0.3, 1 y 2 metros; teléfono en mesa y bolsillo; habitación tranquila y ruido doméstico. No pedir a participantes que simulen situaciones peligrosas.

Registrar etiqueta real, condición, resultado, similitud y latencia sin guardar audio por defecto. Si una captura de estudio necesita conservarse, obtener consentimiento aparte y mantenerla fuera del repositorio. Evaluar por separado palabra detectada, verificación de identidad y evento final; reportar peticiones perdidas, coincidencias con otra voz, resultados dudosos y activaciones por hora de audio negativo.

Elegir umbrales a partir de la distribución de similitudes de calibración, fijarlos y volver a ejecutar la evaluación independiente. No presentar un umbral arbitrario como calibrado. Si no hay separación suficiente con una sola palabra, documentar el resultado y revisar el modelo antes de conectar acciones reales.

## Continuidad y consumo

Ejecutar ocho horas por celular con pantalla bloqueada y reproducción controlada de conversaciones, televisión, palabras parecidas y silencios. Intercalar peticiones de prueba conocidas. Medir batería inicial/final, memoria, CPU, temperatura, latencia hasta el evento, interrupciones y porcentaje de tiempo con captura efectiva. Comparar con el mismo dispositivo sin el servicio. Un emulador no sustituye estas pruebas.

## Verificación realizada el 28 de noviembre de 2026

Pasaron cuatro pruebas de interfaz, once pruebas unitarias Kotlin y tres pruebas de integración en un emulador Android 13 en modo avión. Las pruebas de integración comprobaron carga de ambos modelos, vectores de 512 valores, ausencia de la palabra clave ante silencio, cifrado y borrado, y captura del micrófono con la actividad detenida en segundo plano. La interfaz arrancó desde el APK autocontenido y se inspeccionó visualmente. TypeScript y ESLint pasaron. El APK no solicita permiso de internet.

Pendientes: voces reales, pantalla bloqueada en celulares físicos, ocho horas de continuidad y consumo, calibración y mediciones de precisión. Este prototipo no debe considerarse un servicio de emergencia validado.

## Protecciones configurables

En feature/protection-modes pasaron 13 pruebas de interfaz, 17 pruebas unitarias Kotlin y cuatro pruebas instrumentadas en Android 13. Estas últimas incluyen persistencia de preferencias e historial simulado, límite de 50 resultados, eliminación del perfil sin borrar configuración y detención del servicio mediante el mismo método nativo usado por el interruptor. TypeScript, ESLint y el empaquetado del APK también se verifican para esta entrega. Estas pruebas no validan detección real de caídas, gritos o golpes; esos eventos solo se simulan.
