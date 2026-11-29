# Pendientes de Órbita

Tareas conocidas que faltan para completar la app. Al terminar una, se borra de esta lista en el mismo cambio. Al detectar una nueva, se agrega aquí.

## Funciones

- **Audio y video en la reunión.** Los botones de micrófono y cámara solo cambian de estado en la interfaz; falta transmitir audio y video entre participantes (por ejemplo, con WebRTC y señalización por el WebSocket de la sala). Hasta entonces, no deben presentarse como una llamada en curso. Si una entrega o demo lo requiere antes, conviene ocultarlos.
- **Instalación como PWA.** Añadir un manifiesto y un service worker compatibles con la compilación de Vite. La aplicación debe poder instalarse y abrir su interfaz sin conexión, con un aviso al intentar acceder a una reunión sin red.
