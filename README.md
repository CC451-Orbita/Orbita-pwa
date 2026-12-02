# Órbita

Aplicación web de CC451 (Interacción Humano Computador, UNI) para participar en reuniones y revisar lo conversado. FastAPI sirve la interfaz, sincroniza las salas por WebSocket y usa SQLite (`orbita.db`) para conservar la agenda, el chat, los aportes, la transcripción y los resultados del cierre. La presencia y las manos levantadas se mantienen mientras dura cada conexión.

- **Aplicación en línea (Render):** <https://orbita-reuniones-equilibradas.onrender.com>

## Ejecutar en local

Desde la raíz del repositorio, con Python 3.10 o posterior y Node.js 20.19 o una versión desde la 22.12, instala las dependencias y prepara la configuración.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
test -f .env || cp .env.example .env
```

Edita `.env` y configura `GEMINI_API_KEY` para probar la transcripción. `GEMINI_MODEL` selecciona el modelo de texto y `GEMINI_AUDIO_MODEL` permite usar otro modelo compatible con audio. Si dejas este último vacío, se usa `GEMINI_MODEL`.

Para usar Groq como proveedor de texto, define `LLM_PROVIDER=groq` y `GROQ_API_KEY` en `.env`. `GROQ_MODEL` permite elegir el modelo (por defecto `llama-3.3-70b-versatile`). Si Groq no responde, Órbita vuelve a Gemini automáticamente. La transcripción de voz siempre usa Gemini.

```bash
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --env-file .env
```

Abre <http://127.0.0.1:8000>. El primer arranque crea `orbita.db`. FastAPI sirve la compilación de `frontend/dist/`. Para trabajar con recarga instantánea, consulta `AGENTS.md`.

## Probar una reunión

1. Crea una sala con una cuenta, comparte el código y entra con otra cuenta desde un segundo dispositivo o perfil de navegador.
2. En la reunión, cada participante puede autorizar la transcripción de su propio micrófono y activarlo. Los subtítulos aparecen por fragmentos conforme responde Gemini. El nombre corresponde a la cuenta que envía la pista. En una reunión presencial con un micrófono compartido, esa atribución corresponde a la cuenta del micrófono.
3. El chat, la mano levantada, los subtítulos y los aportes se sincronizan en la sala. **Publicar aporte** sigue permitiendo contribuir por escrito. El dictado de los campos de texto funciona de forma independiente. En **Agente**, cada pregunta toma hasta los 24 subtítulos procesados más recientes de la sala. Cuando hay subtítulos, el sistema solar usa la duración aproximada de los fragmentos de voz procesados.
4. El anfitrión puede cerrar la reunión y revisar un solo borrador de acta antes de publicarlo. Cada participante puede solicitar su devolución privada basada en sus propias intervenciones y aportes. Si Gemini falla, la interfaz identifica el material de respaldo como registro.

Para transcribir, Órbita envía a Gemini fragmentos del micrófono que cada persona autorizó. La app conserva el texto y la autoría en SQLite. Retirar el permiso detiene los envíos futuros. Antes de cerrar, espera a que aparezcan los últimos subtítulos que quieras incluir en el acta.

La API y el WebSocket usan una sesión con cookie HTTP-only. Comparte el código de la sala solo con las personas invitadas.

### Audio y video

Los botones de micrófono y cámara activan cada dispositivo por separado. La llamada usa WebRTC entre participantes y está pensada para salas pequeñas. Sirve la aplicación por HTTPS o usa `localhost` para probarla.

En redes distintas puede hacer falta un servidor TURN. Configura `ORBITA_TURN_URLS` (URLs separadas por comas) y `ORBITA_TURN_SECRET` en el servidor para emitir credenciales temporales compatibles con coturn. El navegador consulta `/api/rtc/ice` con su sesión. Para configurar STUN, define `VITE_WEBRTC_STUN_URLS` en el entorno al compilar o en `frontend/.env.local`.

### Probar por HTTPS desde un teléfono

Un túnel temporal con `cloudflared` permite probar rápido desde un teléfono. Con la interfaz compilada y `.env` configurado, inicia una instancia con una base de prueba desde la raíz del repositorio.

```bash
ORBITA_DB_PATH="$(mktemp /tmp/orbita-https-XXXXXXXX.db)" \
  .venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001 \
  --env-file .env --proxy-headers --forwarded-allow-ips 127.0.0.1
```

En otra terminal, abre un [túnel temporal de Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

```bash
cloudflared tunnel --url http://127.0.0.1:8001
```

Abre la URL `https://…trycloudflare.com` que imprime el comando en ambos dispositivos. Usa cuentas y contenido de prueba. La URL da acceso a la instancia desde Internet mientras el túnel esté activo. Ciérralo con Ctrl+C al terminar.

También puedes servir Uvicorn con `--ssl-certfile` y `--ssl-keyfile` o usar el proxy o túnel HTTPS de tu preferencia. El certificado debe ser de confianza para ambos dispositivos. Si usas un proxy, sirve la interfaz, la API y el WebSocket bajo un mismo origen y conserva el host y el protocolo externos. Limita `--forwarded-allow-ips` a tu proxy.

### Instalar Órbita

Abre la compilación de producción por HTTPS o desde `localhost` y usa la opción de instalación del navegador. Tras una primera visita con conexión, puedes volver a abrir la interfaz sin red. Las salas requieren conexión al servidor.

## Pruebas

Instala `pytest` y `httpx` en el entorno virtual. Ejecuta `ORBITA_DB_PATH="$(mktemp /tmp/orbita-pruebas-XXXXXXXX.db)" python -m pytest backend/tests` para usar una base temporal. La suite utiliza respuestas de Gemini simuladas.

## Documentación del curso

- [Arquitectura de la versión final (modelo C4)](docs/ARQUITECTURA-FINAL.md)
- [Informe de la PC02](docs/pc2/CC451-PC02-Informe-Orbita.pdf)
- [Informe de la PC03](docs/CC451-PC03-Informe-Orbita.pdf), con su [guía de instalación](docs/INSTALACION.md) y [arquitectura](docs/ARQUITECTURA.md) para la versión en Node.js
- [Entrega de la PC04](docs/pc4/CC451-PC04-Informe-Orbita.md) y [video grupal de sustentación](https://drive.google.com/file/d/1nlIVi4uz4Dwobbx_7KE7682bpYuT-ahm/view)
- [Informe final incluido en el ZIP](docs/final/CC451-PF-Informe-Orbita.pdf)
- [Arquitectura de la versión estática v1.0](docs/v1.0/ARQUITECTURA.md) y [sus mediciones](docs/v1.0/MEDICIONES.md)

## Despliegue con contenedor

La imagen guarda SQLite en `/app/data/orbita.db`. Monta almacenamiento persistente en `/app/data` para conservar reuniones y cuentas al reemplazar el contenedor. El archivo `render.yaml` incluido configura un servicio sin disco persistente. La configuración de confianza en el proxy presupone que todo el tráfico entrante pasa por el proxy de la plataforma.

## Datos simulados

Para poblar la base local con cuentas de prueba (`prueba_anfitrion`, `prueba_camila`, `prueba_mateo`, contraseña `orbita-demo`) y la sala `ORB-DEMO01`:

```bash
python -m backend.app.seed
```
