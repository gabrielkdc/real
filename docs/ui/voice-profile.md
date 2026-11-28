# Registro del perfil de voz

La pantalla nativa usa una base oscura, acentos menta y tarjetas claras para las frases. La creación mantiene un único perfil por celular.

- Bienvenida: explicación breve, botón de registro visible y resumen de los tres pasos.
- Registro: una muestra por vez, contador de nueve muestras aceptadas, progreso y etapas Frases / Auxilio / Voz suave. La pantalla enfoca la tarjeta activa para mantener visibles la frase y el control de grabación.
- Captura: cuenta regresiva del tiempo de grabación y estado de revisión posterior. El contador visual no representa volumen ni calidad de la voz.
- Error: mensaje y posibilidad de repetir la muestra sin descartar las anteriores.
- Finalización: confirmación explícita antes de guardar e iniciar la escucha.
- Perfil guardado: tarjeta única, prueba de auxilio e indicador de coincidencia. Reemplazar y eliminar son acciones secundarias; borrar exige confirmación.

La captura, el modelo SI, el cifrado y los umbrales conservan el comportamiento existente. La ilustración de barras es decorativa. El diseño está en src/VoiceLab.tsx y src/voiceStyles.ts.
