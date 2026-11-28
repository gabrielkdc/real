# ChromaTap: bloques Pastel

La entrada nativa es un juego sencillo de bloques: siete piezas, desplazamiento, giro, caída automática y manual, limpieza de líneas, puntuación, nivel y siguiente pieza. El nivel aumenta cada cinco líneas. No usa audio, permisos ni dependencias nuevas. La partida se conserva en memoria mientras la app sigue abierta.

## Acceso privado

Siete pulsaciones consecutivas sobre el control derecho (→), incluso antes de jugar o durante una pausa, abren directamente el perfil de voz. Otro control o el botón Jugar/Pausar reinicia el contador. No hay plazo entre pulsaciones. La séptima pausa el juego. Es un gesto oculto, no autenticación.

Desde el perfil, Mis protecciones abre los modos existentes de voz, entorno doméstico y bicicleta. Volver al perfil regresa al registro; VOLVER o Atrás de Android devuelve al juego. Los errores de arranque se consultan en Mis protecciones. La fachada no muestra datos de voz ni estados de protección.

Al pasar a segundo plano o quedar inactiva, se cierra la sección privada, se reinicia el contador y se pausa la partida. Volver requiere pulsar Continuar; la sección privada exige repetir el gesto. Esto no detiene el servicio de protección ni cambia preferencias. Las reglas de arranque, registro y simulaciones se mantienen en [modos de protección](../tech/protection-modes.md).

El récord persistente, audio, autenticación y ocultación de la miniatura del sistema no están implementados.
