# Guía de trabajo en Órbita

Instrucciones para personas y agentes de IA que trabajan en este repositorio.

## Documentos de referencia

Leerlos antes de modificar la parte correspondiente:

- **Diseño visual e interacción: [`docs/DISENO.md`](docs/DISENO.md).** Es obligatorio en cualquier cambio de `frontend/`: paleta, tipografía, botones, sistema solar, galaxias, movimiento y accesibilidad. Si un cambio altera un token o un componente, la guía se actualiza en el mismo cambio.
- **Redacción de textos de la interfaz y de la documentación: [`.agents/rules/AGENTS.md`](.agents/rules/AGENTS.md).**
- **Pendientes: [`docs/TODO.md`](docs/TODO.md).** Revisarlo antes de empezar una tarea, por si ya está registrada o depende de otra. Al terminar una tarea, quitarla de la lista; al encontrar una nueva, agregarla.
- **Arquitectura e instalación:** [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) y [`docs/INSTALACION.md`](docs/INSTALACION.md). Describen versiones anteriores; el código actual manda cuando difieren.

## Qué es Órbita

Aplicación web de CC451 para preparar y compartir aportes en reuniones. Un servidor FastAPI sirve la interfaz, sincroniza las salas por WebSocket y guarda cuentas, planificación y notas en SQLite (`orbita.db`). El estado de sala se guarda en SQLite. La presencia y los WebSockets se mantienen en memoria.

```
backend/app/     API FastAPI, salas en SQLite y servicio de Gemini
backend/tests/   pruebas con pytest
frontend/        interfaz (Alpine.js + Tailwind) compilada con Vite
docs/            informes del curso, arquitectura, guía de diseño y pendientes
```

El frontend se compila con Vite: `frontend/index.html` es la plantilla y `frontend/src/main.js` el punto de entrada. Módulos:

- `src/app/`: el componente de Alpine (`orbitaApp`). `estado.js` reúne el estado inicial; los métodos se agrupan por pantalla (`acceso.js`, `reuniones.js`, `salas.js`, `aportes.js`, `reunion.js`, `accesibilidad.js`, `dictado.js` y `base.js`). `index.js` los combina en un solo objeto.
- `src/api.js`: cliente REST y WebSocket.
- `src/sistema-solar.js`: sistema solar de la reunión.
- `src/astros.js`: sol y planetas compartidos.
- `src/portada.js`: ejemplo interactivo de la portada.
- `src/cielo.js`: galaxias de fondo.
- `src/iconos.js`: íconos de Lucide que usa la interfaz. Un ícono nuevo en el HTML se agrega también aquí.
- `src/css/orbita.css` y `tailwind.config.js`: estilos y tokens de diseño.

## Ejecutar en local

Requisitos: Python 3.10 o posterior y Node.js 20.19 o una versión desde la 22.12. Desde la raíz del repositorio:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
test -f .env || cp .env.example .env
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --env-file .env
```

La aplicación queda en <http://127.0.0.1:8000>: FastAPI sirve la compilación de `frontend/dist/`. Si falta, la portada indica cómo compilarla. `.claude/launch.json` arranca el mismo servidor para la vista previa de Claude Code.

Configura `GEMINI_API_KEY` en `.env` para transcribir voces. Para una prueba en un teléfono, consulta la sección HTTPS de `README.md`. Incluye un túnel temporal con `cloudflared` y alternativas con certificado propio o proxy.

**Al editar el frontend**, hay dos opciones:

- Volver a ejecutar `npm run build` en `frontend/` y recargar la página.
- Dejar Uvicorn corriendo y, en otra terminal, ejecutar `cd frontend && npm run dev`, que abre <http://localhost:5173>. Vite recarga los cambios al instante y reenvía `/api` y `/ws` al puerto 8000.

`frontend/dist/` y `frontend/node_modules/` no se suben al repositorio.

Pruebas del backend. Instala las dependencias con `.venv/bin/pip install pytest httpx` y ejecuta `ORBITA_DB_PATH="$(mktemp /tmp/orbita-pruebas-XXXXXXXX.db)" .venv/bin/python -m pytest backend/tests` para usar una base temporal.

## Trabajo en conjunto

Este repositorio lo modifican varias personas y agentes. Para no pisarse:

- **Antes de editar, revisar `git status`.** Puede haber cambios ajenos sin commit en los mismos archivos: se trabaja encima de ellos, nunca se revierten ni se descartan sin preguntar.
- **Cambios acotados:** una tarea por cambio. No se reformatean archivos completos ni se renombran identificadores internos sin motivo.
- **No hacer commit, push ni publicar nada sin que la persona responsable lo pida.** Al terminar, informar qué archivos cambiaron, qué se comprobó y qué queda pendiente.
- **Al tomar una decisión de diseño nueva,** registrarla en `docs/DISENO.md` para que el resto la conozca.

## Reglas del proyecto

- **Datos de demostración.** Solo se usan para demos y se marcan como tales en la interfaz (por ejemplo, el sistema solar de la portada). No sustituyen una función de la app ni se documentan como parte de ella.
- **Gemini.** Las respuestas de Gemini se usan como borradores. Si la consulta falla o falta la clave, la app usa plantillas, y eso debe quedar visible. No se inventan respuestas presentadas como reales.
- **Secretos.** `GEMINI_API_KEY` va en `.env` o en variables de entorno. `.env`, `.venv/`, `orbita.db` y `orbita-pwa.zip` no se suben al repositorio ni se incluyen en entregas.
- **Datos de prueba** con nombres identificables («Usuario de prueba», `prueba_ui`). Nunca datos personales reales.
- **Seguridad.** Las rutas privadas y el WebSocket usan la identidad de la sesión del servidor. Conserva las comprobaciones de cuenta, sala y anfitrión.

## Verificar un cambio

1. Levantar el servidor y recorrer el flujo afectado en el navegador: portada, acceso, mis reuniones, crear sala, speech, sala de espera, reunión y acta.
2. En cambios visuales, aplicar la lista de comprobación de `docs/DISENO.md`.
3. En cambios de backend, ejecutar las pruebas.
4. Informar con resultados reales: qué se probó, qué falló y qué no se pudo comprobar.
