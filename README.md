# Órbita

Aplicación web de CC451 (Interacción Humano Computador, UNI) para preparar y compartir aportes en reuniones. El servidor FastAPI sirve la interfaz, sincroniza las salas por WebSocket y usa SQLite para las cuentas, la planificación y las notas. La agenda, el tema activo, el chat y los aportes se conservan al reiniciar. La presencia y las manos levantadas se actualizan mientras dura cada conexión.

## Ejecutar en local

Desde la raíz del repositorio, con Python 3.10 o posterior y Node.js 20.19 o una versión desde la 22.12:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
(cd frontend && npm ci && npm run build)
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Abre <http://127.0.0.1:8000>. La interfaz se compila con Vite en `frontend/dist/`; para desarrollarla con recarga instantánea, consulta `AGENTS.md`. El primer arranque crea `orbita.db`. Para usar Gemini, configura `GEMINI_API_KEY` y, si hace falta, `GEMINI_MODEL`. Usa variables de entorno o copia `.env.example` a `.env` y añade `--env-file .env` al comando de Uvicorn.

## Flujo y límites

1. Crea una cuenta, abre una sala, define la agenda y comparte su código. Los participantes deben conectarse al mismo servidor.
2. Prepara tu intervención, escribe o dicta texto en un navegador compatible y comparte tus aportes. El chat, la mano levantada, las invitaciones y los aportes se actualizan en la sala por WebSocket.
3. El sistema solar calcula porcentajes con los segundos declarados por cada aporte. La interfaz asigna 8 s al publicar un aporte formal. El dictado llena campos de texto y la aplicación carece de identificación automática de hablantes.
4. El asistente prepara borradores de aportes y actas con Gemini. Para el acta, si Gemini falla o no está configurado, se muestra la agenda y los aportes registrados con su fuente visible. Revisa el borrador y completa los acuerdos antes de compartirlo.

La API y el WebSocket usan una sesión con cookie HTTP-only. Comparte el código de la sala solo con las personas invitadas. Las cuentas existentes pueden volver a iniciar sesión con sus credenciales.

### Instalar Órbita

Abre la compilación de producción por HTTPS o desde `localhost` y usa la opción de instalación del navegador. Tras una primera visita con conexión, puedes volver a abrir la interfaz sin red. Las salas requieren conexión al servidor.

### Audio y video

Los botones de micrófono y cámara activan cada dispositivo por separado. La llamada usa WebRTC entre participantes y está pensada para salas pequeñas. Sirve la aplicación por HTTPS o usa `localhost` para probarla.

En redes distintas puede hacer falta un servidor TURN. Configura `ORBITA_TURN_URLS` (URLs separadas por comas) y `ORBITA_TURN_SECRET` en el servidor para emitir credenciales temporales compatibles con coturn. El navegador consulta `/api/rtc/ice` con su sesión. Para configurar STUN, define `VITE_WEBRTC_STUN_URLS` en el entorno al compilar o en `frontend/.env.local`.

#### Probar por HTTPS desde un teléfono

Con la interfaz compilada y `cloudflared` instalado, inicia una instancia de prueba desde la raíz del repositorio.

```bash
ORBITA_DB_PATH="$(mktemp /tmp/orbita-https-XXXXXXXX.db)" \
  .venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001 \
  --proxy-headers --forwarded-allow-ips 127.0.0.1
```

En otra terminal, abre un [túnel temporal de Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

```bash
cloudflared tunnel --url http://127.0.0.1:8001
```

Abre la URL `https://…trycloudflare.com` en ambos dispositivos, inicia sesión con dos cuentas de prueba y comparte el código de la sala. La URL da acceso a la instancia de prueba desde Internet mientras el túnel esté activo. Ciérralo con Ctrl+C al terminar.

## Pruebas

Instala `pytest` y `httpx` en el entorno virtual. Ejecuta `ORBITA_DB_PATH="$(mktemp /tmp/orbita-pruebas-XXXXXXXX.db)" python -m pytest backend/tests` para usar una base temporal. La suite utiliza respuestas de Gemini simuladas.

## Documentación del curso

- [Informe de la PC02](docs/pc2/CC451-PC02-Informe-Orbita.pdf)
- [Informe de la PC03](docs/CC451-PC03-Informe-Orbita.pdf), con su [guía de instalación](docs/INSTALACION.md) y [arquitectura](docs/ARQUITECTURA.md) para la versión en Node.js
- [Informe final incluido en el ZIP](docs/final/CC451-PF-Informe-Orbita.pdf)
- [Arquitectura de la versión estática v1.0](docs/v1.0/ARQUITECTURA.md) y [sus mediciones](docs/v1.0/MEDICIONES.md)
