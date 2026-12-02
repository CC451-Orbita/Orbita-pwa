# Arquitectura de Órbita · Versión final (modelo C4)

Este documento describe la versión entregada: FastAPI, SQLite, WebSocket, WebRTC e interfaz compilada con Vite. La arquitectura de entregas anteriores se conserva en [ARQUITECTURA.md](ARQUITECTURA.md) y [v1.0/ARQUITECTURA.md](v1.0/ARQUITECTURA.md).

## Nivel 1 – Contexto del sistema

```mermaid
C4Context
  title Órbita – Contexto del sistema
  Person(p, "Participante", "Se une a la sala, habla, escribe aportes y recibe su devolución privada")
  Person(a, "Anfitrión", "Crea la sala, define la agenda, invita a participar y publica el acta")
  System(o, "Órbita", "PWA que equilibra la participación en reuniones con voz, IA e interfaz orbital")
  System_Ext(gem, "Google Gemini", "Transcripción de audio y generación de texto")
  System_Ext(groq, "Groq", "Proveedor alternativo de generación de texto")
  System_Ext(nav, "Navegador", "Web Speech API para dictado, micrófono y cámara")
  System_Ext(turn, "STUN / TURN", "Conectividad WebRTC entre redes distintas (opcional)")
  Rel(p, o, "Participa", "HTTPS / WebSocket")
  Rel(a, o, "Modera", "HTTPS / WebSocket")
  Rel(o, gem, "Audio y prompts", "HTTPS/JSON")
  Rel(o, groq, "Prompts de texto", "HTTPS/JSON")
  Rel(o, nav, "Dictado y medios", "JS API")
  Rel(o, turn, "Candidatos ICE", "UDP/TCP")
```

## Nivel 2 – Contenedores

```mermaid
C4Container
  title Órbita – Contenedores
  Person(p, "Participante / Anfitrión")
  System_Boundary(o, "Órbita") {
    Container(pwa, "Interfaz PWA", "Vite, Alpine.js, SVG", "Pantallas, sistema solar, chat, aportes, subtítulos y llamada WebRTC entre participantes")
    Container(sw, "Service Worker", "JavaScript", "Caché de la interfaz para abrir sin conexión")
    Container(api, "Servidor", "Python, FastAPI, Uvicorn", "API REST, WebSocket de sala, sesiones, IA y transcripción")
    ContainerDb(db, "Base de datos", "SQLite (orbita.db)", "Usuarios, reuniones, asistencias, transcripción y actas")
  }
  System_Ext(llm, "Proveedor LLM", "Gemini o Groq")
  Rel(p, pwa, "Usa", "Navegador")
  Rel(pwa, sw, "Carga recursos")
  Rel(pwa, api, "API y eventos de sala", "HTTPS + WebSocket, cookie HTTP-only")
  Rel(api, db, "Lee y escribe", "sqlite3")
  Rel(api, llm, "Prompts y audio", "HTTPS/JSON")
```

## Nivel 3 – Componentes del servidor

| Componente | Responsabilidad | Capacidad de la consigna |
|---|---|---|
| `main.py` | Rutas REST, WebSocket `/ws/sala/{codigo}` y entrega de la interfaz compilada | Multiusuario |
| `sesion.py` | Sesiones opacas con cookie HTTP-only compartidas por la API y el WebSocket | Multiusuario |
| `room_manager.py` | Estado de salas, presencia, manos, aportes, chat e índice de equilibrio orbital | Multiusuario, diseño emocional |
| `database.py` | Persistencia en SQLite de usuarios, canal preferido, reuniones y resultados | Personalización continua |
| `transcripcion.py` | Recibe fragmentos de audio autorizados, los transcribe con Gemini y difunde subtítulos | Interfaz de voz |
| `llamada.py` | Señalización WebRTC y credenciales temporales para TURN | Multiusuario |
| `llm_service.py` | **Capa de abstracción del LLM.** Todas las tareas pasan por un único punto que elige el proveedor (`LLM_PROVIDER=gemini` o `groq`), rota modelos ante cuota excedida, vuelve a Gemini si Groq falla y filtra términos punitivos | LLM, diseño emocional |
| `cierre.py` | Borrador único del acta, publicación y devolución privada por participante | LLM |
| `config.py` | Variables de entorno: claves, modelos y proveedor | LLM |

## Nivel 3 – Componentes de la interfaz (`frontend/src/app/`)

| Componente | Responsabilidad |
|---|---|
| `acceso.js`, `salas.js`, `reuniones.js` | Registro, ingreso, creación de salas, agenda y preparación de notas |
| `reunion.js`, `estado.js` | Recepción de eventos del WebSocket y estado compartido de la sala |
| `aportes.js`, `avisos.js` | Aportes escritos (con opción anónima), revisión con IA e invitaciones privadas |
| `transcripcion.js`, `captura-voz.worklet.js`, `dictado.js` | Captura de micrófono autorizada, subtítulos y dictado con Web Speech API |
| `llamada.js` | Audio y video WebRTC entre participantes |
| `cierre.js` | Revisión y publicación del acta y devolución privada |
| `accesibilidad.js` | Contraste, tamaño de texto y baja estimulación |
| `../sistema-solar.js`, `../astros.js` | Vista orbital: cada planeta representa la participación de una persona |
| `../sw.js` | Service worker de la PWA |

## Flujo principal

```mermaid
sequenceDiagram
  participant U as Participante (PWA)
  participant S as Servidor FastAPI
  participant D as SQLite
  participant L as LLM (Gemini / Groq)
  U->>S: Inicia sesión y entra a la sala
  S->>D: Valida usuario y membresía
  U->>S: Conecta WebSocket /ws/sala/{codigo}
  U->>S: Fragmento de audio autorizado
  S->>L: Transcribir (Gemini)
  S-->>U: Subtítulo a todos los conectados
  U->>S: Publica aporte escrito
  S->>D: Guarda aporte
  S-->>U: Actualiza órbitas e índice de equilibrio
  U->>S: Anfitrión cierra la reunión
  S->>L: Generar acta con el registro
  S->>D: Guarda borrador y acta publicada
  S-->>U: Acta y devolución privada
```

## Decisiones de diseño

1. **Un solo punto de acceso al LLM.** Las rutas nunca llaman a un proveedor directamente. Para añadir otro, basta con una función en `llm_service.py` y un valor nuevo de `LLM_PROVIDER`.
2. **Degradación elegante.** Sin proveedor de IA, el acta y la devolución se generan a partir del registro y se identifican como tales. Sin red, la interfaz abre desde la caché.
3. **Consentimiento de voz por persona.** Solo se transcribe el micrófono que cada cuenta autorizó, y retirar el permiso detiene los envíos.
4. **Secretos solo en el servidor.** Las claves de Gemini y Groq se leen de `.env` y nunca llegan al navegador.
