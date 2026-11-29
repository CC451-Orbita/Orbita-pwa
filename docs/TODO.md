# Pendientes de Órbita

Tareas conocidas que faltan para completar la app. Al terminar una, se borra de esta lista en el mismo cambio. Al detectar una nueva, se agrega aquí.

## Funciones

- **Audio y video en la reunión.** Los botones de micrófono y cámara solo cambian de estado en la interfaz; falta transmitir audio y video entre participantes (por ejemplo, con WebRTC y señalización por el WebSocket de la sala). Hasta entonces, no deben presentarse como una llamada en curso. Si una entrega o demo lo requiere antes, conviene ocultarlos.
- **Salas persistentes.** Las salas activas viven en memoria del servidor y se pierden al reiniciarlo. Guardar su estado en SQLite.
- **Instalación como PWA.** Añadir un manifiesto y un service worker compatibles con la compilación de Vite. La aplicación debe poder instalarse y abrir su interfaz sin conexión, con un aviso al intentar acceder a una reunión sin red.

## Seguridad

- **Autorización de sesión.** Varias rutas de la API y el WebSocket no verifican quién hace la petición. Añadir un token de sesión y comprobarlo en el servidor.
- **Acta sin sanear.** El acta se convierte de Markdown a HTML con `marked` y se inserta con `x-html` (`minutaHtml()` en `src/app/reunion.js`). Como el texto viene de Gemini, conviene sanearlo (por ejemplo, con DOMPurify) antes de mostrarlo.

## Interfaz

- **Barra superior de la reunión en móvil.** Revisar el alto total que ocupa antes del sistema solar.
- **Selectores de registro** (color y canal). Siguen con el estilo nativo del navegador; adaptarlos a `docs/DISENO.md`.
- **Órbitas superpuestas.** Cuando todos están en equilibrio, sus órbitas coinciden y la línea se ve más gruesa que el anillo.
- **Acta con contenido real.** Revisar la pantalla del acta con una minuta generada.
