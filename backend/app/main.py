"""
main.py — Servidor principal FastAPI para Órbita v3.0
Endpoints REST para autenticación SQLite, salas, agenda, enlaces guardados,
confirmación de asistencia, planificación de speech, chat grupal, agente de IA y WebSockets.
"""

import asyncio
import os
import time
from typing import Annotated, List, Dict, Any
from fastapi import Depends, FastAPI, HTTPException, Request, Response, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse

from .config import settings
from .models import (
    UserRegister, UserLogin, UserProfile, RoomCreate, RoomState,
    ContributionCreate, ChatMessageCreate, AgentChatRequest, AgentRoomRequest, AgendaAddRequest,
    SaveMeetingLinkRequest, SpeechPlanRequest, SpeechAssistRequest, InviteParticipantRequest,
    GenerateContributionFormatRequest, ReviewContributionFormatRequest
)
from .database import (
    registrar_usuario_bd, autenticar_usuario_bd,
    guardar_enlace_o_asistencia_bd, listar_reuniones_usuario_bd, guardar_speech_reunion_bd
)
from .room_manager import SalaCerrada, room_manager
from .llm_service import llm_service
from .llamada import llamadas, servidores_turn
from .cierre import RevisionActa, generar_acta, obtener_devolucion, revisar_acta, ver_acta
from .transcripcion import esperar_cierre_transcripcion, router as router_transcripcion
from .sesion import (
    COOKIE_SESION, buscar_sesion, huella_token, iniciar_sesion, revocar_sesion,
    usuario_autenticado, validar_origen,
)

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Backend modular de Órbita: deliberación equilibrada, reuniones programadas y moderación de anfitriones."
)

UsuarioActual = Annotated[UserProfile, Depends(usuario_autenticado)]
conexiones: dict[WebSocket, tuple[str, str, str]] = {}


@app.exception_handler(SalaCerrada)
async def responder_sala_cerrada(_solicitud: Request, _error: SalaCerrada):
    return JSONResponse({"detail": "La reunión ya está cerrada."}, status_code=409)


def comprobar_cuenta(user_id: str, usuario: UserProfile):
    if user_id != usuario.id:
        raise HTTPException(status_code=403, detail="Solo puedes acceder a tu propia cuenta.")


def sala_autorizada(codigo: str, usuario: UserProfile, *, anfitrion: bool = False) -> RoomState:
    sala = room_manager.obtener_sala(codigo)
    if not sala:
        raise HTTPException(status_code=404, detail="Sala no encontrada.")
    if sala.anfitrion_id == usuario.id:
        return sala
    if anfitrion:
        raise HTTPException(status_code=403, detail="Esta acción corresponde al anfitrión.")
    if usuario.id not in sala.participantes:
        raise HTTPException(status_code=403, detail="Ingresa a la sala para continuar.")
    return sala


# -------------------------------------------------------------
# RUTAS DE AUTENTICACIÓN
# -------------------------------------------------------------
@app.post("/api/auth/registrar", response_model=UserProfile)
def auth_registrar(datos: UserRegister, solicitud: Request, respuesta: Response):
    validar_origen(solicitud)
    try:
        user = registrar_usuario_bd(
            username=datos.username,
            password=datos.password,
            nombre=datos.nombre,
            color=datos.color,
            rol=datos.rol,
            canal=datos.canal_preferido
        )
        iniciar_sesion(solicitud, respuesta, user["id"])
        return user
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/auth/login", response_model=UserProfile)
def auth_login(datos: UserLogin, solicitud: Request, respuesta: Response):
    validar_origen(solicitud)
    user = autenticar_usuario_bd(datos.username, datos.password)
    if not user:
        raise HTTPException(status_code=401, detail="Usuario o contraseña incorrectos")
    iniciar_sesion(solicitud, respuesta, user["id"])
    return user


@app.get("/api/auth/sesion", response_model=UserProfile)
def auth_sesion(usuario: UsuarioActual, respuesta: Response):
    respuesta.headers["Cache-Control"] = "no-store"
    return usuario


@app.post("/api/auth/salir", status_code=204)
async def auth_salir(solicitud: Request, respuesta: Response):
    validar_origen(solicitud)
    token = solicitud.cookies.get(COOKIE_SESION)
    revocar_sesion(token)
    if token:
        huella = huella_token(token)
        for ws, (_, _, huella_ws) in list(conexiones.items()):
            if huella_ws == huella:
                try:
                    await ws.close(code=1008)
                except (RuntimeError, WebSocketDisconnect):
                    pass
    respuesta.delete_cookie(COOKIE_SESION)
    respuesta.headers["Cache-Control"] = "no-store"


# -------------------------------------------------------------
# GESTIÓN DE REUNIONES PENDIENTES, ENLACES Y PLANIFICACIÓN DE SPEECH
# -------------------------------------------------------------
@app.get("/api/usuarios/{user_id}/reuniones")
def obtener_reuniones_usuario(user_id: str, usuario: UsuarioActual):
    comprobar_cuenta(user_id, usuario)
    return listar_reuniones_usuario_bd(user_id)


@app.post("/api/usuarios/{user_id}/reuniones/guardar")
def guardar_enlace_reunion(user_id: str, datos: SaveMeetingLinkRequest, usuario: UsuarioActual):
    comprobar_cuenta(user_id, usuario)
    guardar_enlace_o_asistencia_bd(user_id, datos.codigo.upper(), datos.nombre, datos.confirmado)
    return {"status": "ok"}


@app.post("/api/usuarios/{user_id}/reuniones/{codigo}/speech")
def guardar_speech_planificado(user_id: str, codigo: str, datos: SpeechPlanRequest, usuario: UsuarioActual):
    comprobar_cuenta(user_id, usuario)
    guardar_speech_reunion_bd(user_id, codigo.upper(), datos.speech)
    return {"status": "ok"}


# -------------------------------------------------------------
# RUTAS DE SALAS Y AGENDA
# -------------------------------------------------------------
@app.post("/api/salas", response_model=RoomState, response_model_exclude={"voz_consentimientos"})
def crear_sala(datos: RoomCreate, usuario: UsuarioActual):
    return room_manager.crear_sala(
        nombre=datos.nombre,
        agenda_titulos=datos.agenda,
        estilo_moderacion=datos.estilo_moderacion,
        anfitrion_id=usuario.id,
        anfitrion_nombre=usuario.nombre,
        fecha_programada=datos.fecha_programada or ""
    )


@app.get("/api/salas", response_model=List[Dict[str, Any]])
def listar_salas(usuario: UsuarioActual):
    return [
        {
            "codigo": r.codigo,
            "nombre": r.nombre,
            "anfitrion_nombre": r.anfitrion_nombre,
            "fecha_programada": r.fecha_programada,
            "participantes_conteo": len([p for p in r.participantes.values() if p.conectado]),
            "tema_activo": r.tema_activo.titulo if r.tema_activo else "General",
            "indice_equilibrio": r.indice_equilibrio
        }
        for r in room_manager.listar_salas()
        if usuario.id == r.anfitrion_id or usuario.id in r.participantes
    ]


@app.get("/api/salas/{codigo}", response_model=RoomState, response_model_exclude={"voz_consentimientos"})
def obtener_sala(codigo: str, usuario: UsuarioActual):
    return sala_autorizada(codigo, usuario)


@app.post("/api/salas/{codigo}/agenda")
async def agregar_tema_agenda(codigo: str, datos: AgendaAddRequest, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)

    nuevo_tema = room_manager.agregar_tema_agenda(codigo, datos.titulo)
    sala = room_manager.obtener_sala(codigo)
    await room_manager.emitir_evento(codigo, "agenda_actualizada", {
        "agenda": [item.model_dump() for item in sala.agenda],
        "nuevo_tema": nuevo_tema.model_dump() if nuevo_tema else None
    })
    return {"status": "ok", "tema": nuevo_tema}


@app.post("/api/salas/{codigo}/unirse", response_model=RoomState, response_model_exclude={"voz_consentimientos"})
async def unirse_a_sala(codigo: str, usuario: UsuarioActual):
    sala = room_manager.unirse_a_sala(codigo, usuario)
    if not sala:
        raise HTTPException(status_code=404, detail="Sala no encontrada")

    return sala


# -------------------------------------------------------------
# FUNCIÓN EXCLUSIVA DEL ANFITRIÓN: INVITAR A PARTICIPAR
# -------------------------------------------------------------
@app.post("/api/salas/{codigo}/invitar-participante")
async def invitar_participante(codigo: str, datos: InviteParticipantRequest, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)
    if sala.cerrada:
        raise SalaCerrada
    participante = sala.participantes.get(datos.participante_id)
    if not participante:
        raise HTTPException(status_code=404, detail="Participante no encontrado.")
    if participante.id not in room_manager.usuarios_conectados(codigo):
        raise HTTPException(status_code=409, detail="El participante se ha desconectado.")
    await room_manager.emitir_evento(codigo, "invitacion_anfitrion", {
        "destinatario_id": participante.id,
        "destinatario_nombre": participante.nombre,
        "anfitrion_nombre": usuario.nombre,
        "tema_titulo": datos.tema_titulo,
    }, destinatario_id=participante.id)
    return {"status": "ok", "mensaje": "Invitación enviada en privado."}


# -------------------------------------------------------------
# CHAT GRUPAL VS. APORTES OFICIALES
# -------------------------------------------------------------
@app.post("/api/salas/{codigo}/chat")
async def enviar_mensaje_chat_grupal(codigo: str, datos: ChatMessageCreate, usuario: UsuarioActual):
    sala_autorizada(codigo, usuario)

    mensaje = room_manager.registrar_mensaje_chat(codigo, usuario.id, datos.texto)
    await room_manager.emitir_evento(codigo, "nuevo_mensaje_chat", {
        "mensaje": mensaje
    })
    return {"status": "ok", "mensaje": mensaje}


@app.post("/api/salas/{codigo}/aportes")
async def registrar_aporte(codigo: str, datos: ContributionCreate, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario)

    aporte = room_manager.registrar_aporte(
        codigo=codigo,
        user_id=usuario.id,
        titulo=datos.titulo,
        texto=datos.texto,
        puntos_clave=datos.puntos_clave,
        impacto=datos.impacto_estimado,
        duracion=datos.duracion_segundos,
        anonimo=datos.anonimo
    )

    sala = room_manager.obtener_sala(codigo)
    await room_manager.emitir_evento(codigo, "nuevo_aporte", {
        "aporte": aporte,
        "participantes": [p.model_dump() for p in sala.participantes.values()],
        "indice_equilibrio": sala.indice_equilibrio
    })
    return {"status": "ok", "aporte": aporte}


@app.post("/api/salas/{codigo}/siguiente-tema")
async def avanzar_siguiente_tema(codigo: str, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)

    nuevo_tema = room_manager.siguiente_tema(codigo)
    sala = room_manager.obtener_sala(codigo)
    datos = {
        "tema_activo": nuevo_tema.model_dump() if nuevo_tema else None,
        "agenda": [tema.model_dump() for tema in sala.agenda],
        "cerrada": sala.cerrada
    }
    await room_manager.emitir_evento(codigo, "cambio_tema", datos)
    return {"status": "ok", **datos}


# -------------------------------------------------------------
# CHAT Y FORMATO EDITABLE CON AGENTE DE IA (GEMINI 3.8 FLASH)
# -------------------------------------------------------------
@app.post("/api/ia/chat-agente", dependencies=[Depends(usuario_autenticado)])
def chat_simple_con_agente(datos: AgentChatRequest):
    respuesta = llm_service.chat_simple_agente(
        tema_actual=datos.tema_actual,
        agenda=datos.agenda,
        aportes_previos=datos.aportes_previos,
        mensaje_usuario=datos.mensaje_usuario,
        historial=datos.historial
    )
    return {"status": "ok", "respuesta": respuesta}


@app.post("/api/salas/{codigo}/agente")
def consultar_agente_sala(codigo: str, datos: AgentRoomRequest, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario)
    if sala.cerrada:
        raise SalaCerrada()
    respuesta = llm_service.chat_simple_agente(
        tema_actual=sala.tema_activo.titulo if sala.tema_activo else "Tema general",
        agenda=[tema.titulo for tema in sala.agenda],
        aportes_previos=[f"{aporte['nombre']}: {aporte['texto']}" for aporte in sala.transcripcion[-5:]],
        mensaje_usuario=datos.mensaje_usuario,
        historial=datos.historial,
        voz_segmentos=sorted(sala.voz_segmentos, key=lambda segmento: segmento.inicio_ms)[-24:],
    )
    return {"status": "ok", "respuesta": respuesta}


@app.post("/api/ia/generar-formato-aporte", dependencies=[Depends(usuario_autenticado)])
def generar_formato_aporte(datos: GenerateContributionFormatRequest):
    formato = llm_service.generar_formato_aporte(
        tema_actual=datos.tema_actual,
        agenda=datos.agenda,
        aportes_previos=datos.aportes_previos,
        historial_chat=datos.historial_chat,
        instruccion_adicional=datos.instruccion_adicional
    )
    return {"status": "ok", "formato": formato}


@app.post("/api/ia/revisar-formato-aporte", dependencies=[Depends(usuario_autenticado)])
def revisar_formato_aporte(datos: ReviewContributionFormatRequest):
    revision = llm_service.revisar_formato_aporte(
        tema_actual=datos.tema_actual,
        titulo=datos.titulo_propuesta,
        contenido=datos.contenido_propuesta,
        puntos_clave=datos.puntos_clave,
        observacion_usuario=datos.observacion_usuario
    )
    return {"status": "ok", "revision": revision}


@app.post("/api/ia/asistir-speech", dependencies=[Depends(usuario_autenticado)])
def asistir_speech_preparacion(datos: SpeechAssistRequest):
    resultado = llm_service.asistir_speech_preparacion(
        nombre_reunion=datos.nombre_reunion,
        temas_agenda=datos.temas_agenda,
        speech_actual=datos.speech_actual,
        solicitud=datos.solicitud,
        objetivo=datos.objetivo_intervencion or ""
    )
    return {"status": "ok", "asistencia": resultado}


@app.post("/api/salas/{codigo}/cerrar")
async def cerrar_reunion(codigo: str, usuario: UsuarioActual):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)
    await esperar_cierre_transcripcion(sala.codigo)
    if room_manager.cerrar_sala(sala.codigo):
        await room_manager.emitir_evento(sala.codigo, "reunion_cerrada", {"codigo": sala.codigo})
    return {"cerrada": True}


@app.get("/api/salas/{codigo}/acta")
@app.post("/api/salas/{codigo}/minuta", include_in_schema=False)
def consultar_acta(codigo: str, usuario: UsuarioActual, respuesta: Response):
    sala = sala_autorizada(codigo, usuario)
    respuesta.headers["Cache-Control"] = "no-store"
    return ver_acta(sala, anfitrion=usuario.id == sala.anfitrion_id)


@app.post("/api/salas/{codigo}/acta/generar")
def preparar_acta(codigo: str, usuario: UsuarioActual, respuesta: Response):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)
    resultado = generar_acta(sala)
    respuesta.headers["Cache-Control"] = "no-store"
    if resultado["estado"] == "generando":
        respuesta.status_code = 202
    return resultado


@app.put("/api/salas/{codigo}/acta")
def guardar_borrador_acta(codigo: str, datos: RevisionActa, usuario: UsuarioActual, respuesta: Response):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)
    respuesta.headers["Cache-Control"] = "no-store"
    resultado, _ = revisar_acta(sala, datos.minuta, publicar=False)
    return resultado


@app.post("/api/salas/{codigo}/acta/publicar")
async def publicar_acta(codigo: str, datos: RevisionActa, usuario: UsuarioActual, respuesta: Response):
    sala = sala_autorizada(codigo, usuario, anfitrion=True)
    respuesta.headers["Cache-Control"] = "no-store"
    resultado, primera_publicacion = revisar_acta(sala, datos.minuta, publicar=True)
    if primera_publicacion:
        await room_manager.emitir_evento(sala.codigo, "acta_publicada", {"codigo": sala.codigo})
    return resultado


@app.post("/api/salas/{codigo}/devolucion")
def consultar_devolucion(codigo: str, usuario: UsuarioActual, respuesta: Response):
    sala = sala_autorizada(codigo, usuario)
    resultado = obtener_devolucion(sala, usuario.id)
    respuesta.headers["Cache-Control"] = "no-store"
    if resultado["estado"] == "generando":
        respuesta.status_code = 202
    return resultado


# -------------------------------------------------------------
# WEBSOCKET MULTIUSUARIO EN TIEMPO REAL
# -------------------------------------------------------------
@app.get("/api/rtc/ice")
def configuracion_ice(usuario: UsuarioActual, respuesta: Response):
    respuesta.headers["Cache-Control"] = "no-store"
    return {"iceServers": servidores_turn(usuario.id)}


async def difundir_orbitas(codigo: str, sala: RoomState):
    await room_manager.emitir_evento(codigo, "actualizacion_orbita", {
        "participantes": [p.model_dump() for p in sala.participantes.values()],
        "indice_equilibrio": sala.indice_equilibrio,
    })


@app.websocket("/ws/sala/{codigo}")
async def websocket_sala(websocket: WebSocket, codigo: str):
    codigo = codigo.upper()
    origen = websocket.headers.get("origin")
    proto_proxy = websocket.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    protocolo = "https" if (websocket.url.scheme == "wss" or proto_proxy == "https") else "http"
    if origen and origen != f"{protocolo}://{websocket.url.netloc}":
        await websocket.close(code=1008)
        return

    token = websocket.cookies.get(COOKIE_SESION)
    sesion = buscar_sesion(token)
    if not sesion:
        await websocket.close(code=1008)
        return
    usuario, vence_en = sesion
    sala = room_manager.obtener_sala(codigo)
    if not sala or usuario.id not in sala.participantes:
        await websocket.close(code=1008)
        return

    await room_manager.conectar_ws(codigo, websocket, usuario.id)
    conexiones[websocket] = (codigo, usuario.id, huella_token(token))
    try:
        sala = room_manager.obtener_sala(codigo)
        await websocket.send_json({
            "tipo": "sala_actualizada",
            "datos": sala.model_dump(exclude={"voz_consentimientos"}),
        })
        await room_manager.emitir_evento(codigo, "participante_ingreso", {
            "participante": sala.participantes[usuario.id].model_dump(),
            "indice_equilibrio": sala.indice_equilibrio,
        })
        await difundir_orbitas(codigo, sala)
        while True:
            datos = await asyncio.wait_for(websocket.receive_json(), max(0, vence_en - time.time()))
            if not buscar_sesion(token):
                await websocket.close(code=1008)
                break
            if not isinstance(datos, dict) or not isinstance(datos.get("tipo"), str):
                continue
            tipo = datos["tipo"]
            if tipo == "ping":
                continue
            if tipo.startswith("rtc_"):
                await llamadas.procesar(codigo, usuario.id, websocket, tipo, datos.get("datos"))
            elif tipo == "alternar_mano":
                mano = room_manager.alternar_mano(codigo, usuario.id)
                if mano is not None:
                    await room_manager.emitir_evento(codigo, "estado_mano", {
                        "user_id": usuario.id,
                        "mano_levantada": mano,
                    })
    except WebSocketDisconnect:
        pass
    except (asyncio.TimeoutError, ValueError):
        await websocket.close(code=1008)
    finally:
        conexiones.pop(websocket, None)
        room_manager.desconectar_ws(codigo, websocket)
        await llamadas.desconectar(codigo, usuario.id, websocket)
        sala = room_manager.obtener_sala(codigo)
        if sala:
            await difundir_orbitas(codigo, sala)


# -------------------------------------------------------------
# SERVIDO ESTÁTICO DE FRONTEND
# -------------------------------------------------------------
# La interfaz se compila con Vite (cd frontend && npm install && npm run build)
# y queda en frontend/dist. Se monta al final para que las rutas /api y /ws
# definidas arriba tengan prioridad.
app.include_router(router_transcripcion)

dist_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../frontend/dist"))
if os.path.isdir(dist_dir):
    app.mount("/", StaticFiles(directory=dist_dir, html=True), name="frontend")
else:
    @app.get("/", response_class=HTMLResponse)
    def frontend_sin_compilar():
        return HTMLResponse(
            "<h1>Falta compilar la interfaz</h1>"
            "<p>Ejecuta <code>cd frontend &amp;&amp; npm install &amp;&amp; npm run build</code> "
            "y vuelve a cargar esta página.</p>",
            status_code=503,
        )
