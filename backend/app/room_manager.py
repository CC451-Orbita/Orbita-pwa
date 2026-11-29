"""
room_manager.py — Gestor de estado de salas, participantes, anfitriones y física orbital.
"""

import math
import time
import json
import sqlite3
from contextlib import closing, contextmanager
from secrets import token_hex
from typing import Dict, List, Optional
from uuid import uuid4

from fastapi import WebSocket

from .database import (
    actualizar_estado_sala_bd,
    insertar_registro_sala_bd,
    listar_registros_sala_bd,
    obtener_conexion,
    obtener_registro_sala_bd,
    registrar_asistencia_bd,
)
from .models import RoomState, AgendaItem, ParticipantState, UserProfile

R_EQ = 140.0
R_MIN = 64.0
R_MAX = 224.0


class SalaCerrada(Exception):
    """Una acción intenta modificar el registro final de una sala."""


def _crear_agenda(titulos: List[str]) -> List[AgendaItem]:
    return [
        AgendaItem(id=f"tema-{i + 1}", titulo=titulo.strip(), orden=i)
        for i, titulo in enumerate(titulos or ["Alineación inicial", "Propuestas", "Acuerdos"])
    ]


def _estado_json(sala: RoomState) -> str:
    return sala.model_dump_json(exclude={
        "tema_activo": True,
        "participantes": {"__all__": {"conectado", "mano_levantada", "mic_activo", "cam_activa"}},
    })


class RoomManager:
    def __init__(self):
        self.active_connections: Dict[str, Dict[WebSocket, Optional[str]]] = {}
        self._manos_levantadas: Dict[str, set[str]] = {}

    def _cargar_sala(self, registro: sqlite3.Row) -> RoomState:
        if registro["estado_json"]:
            sala = RoomState.model_validate_json(registro["estado_json"])
        else:
            # Las reuniones creadas antes de guardar el estado ya tenían agenda y anfitrión.
            sala = RoomState(
                codigo=registro["codigo"],
                nombre=registro["nombre"],
                anfitrion_id=registro["anfitrion_id"],
                anfitrion_nombre=registro["anfitrion_nombre"],
                fecha_programada=registro["fecha_programada"] or "",
                agenda=_crear_agenda(json.loads(registro["agenda_json"])),
                creado_en=registro["timestamp_creacion"] or time.time(),
            )
        sala.tema_activo = sala.agenda[sala.tema_idx] if sala.tema_idx < len(sala.agenda) else None
        presentes = self.usuarios_conectados(sala.codigo)
        manos = self._manos_levantadas.get(sala.codigo, set()).copy()
        for participante in sala.participantes.values():
            participante.conectado = participante.id in presentes
            participante.mano_levantada = participante.id in manos
        return sala

    @contextmanager
    def _editar_sala(self, codigo: str):
        # Bloquea escrituras desde la lectura hasta el commit del nuevo estado.
        with closing(obtener_conexion()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            registro = obtener_registro_sala_bd(conn, codigo.upper())
            sala = self._cargar_sala(registro) if registro else None
            yield sala, conn
            if sala:
                actualizar_estado_sala_bd(
                    conn,
                    sala.codigo,
                    json.dumps([tema.titulo for tema in sala.agenda]),
                    _estado_json(sala),
                )

    def crear_sala(
        self,
        nombre: str,
        agenda_titulos: List[str],
        estilo_moderacion: str = "suave",
        anfitrion_id: str = "",
        anfitrion_nombre: str = "",
        fecha_programada: str = ""
    ) -> RoomState:
        agenda = _crear_agenda(agenda_titulos)
        with closing(obtener_conexion()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            codigo = f"ORB-{token_hex(6).upper()}"
            while obtener_registro_sala_bd(conn, codigo):
                codigo = f"ORB-{token_hex(6).upper()}"
            sala = RoomState(
                codigo=codigo,
                nombre=nombre,
                anfitrion_id=anfitrion_id,
                anfitrion_nombre=anfitrion_nombre,
                fecha_programada=fecha_programada,
                agenda=agenda,
                tema_activo=agenda[0],
            )
            insertar_registro_sala_bd(conn, {
                "codigo": sala.codigo,
                "nombre": sala.nombre,
                "anfitrion_id": sala.anfitrion_id,
                "anfitrion_nombre": sala.anfitrion_nombre,
                "fecha_programada": sala.fecha_programada,
                "agenda_json": json.dumps([tema.titulo for tema in sala.agenda]),
                "estado_json": _estado_json(sala),
            })
            if anfitrion_id:
                registrar_asistencia_bd(conn, anfitrion_id, codigo, nombre, True, es_anfitrion=True)
        return sala

    def obtener_sala(self, codigo: str) -> Optional[RoomState]:
        with closing(obtener_conexion()) as conn:
            registro = obtener_registro_sala_bd(conn, codigo.upper())
        if not registro:
            return None
        sala = self._cargar_sala(registro)
        self.recalcular_orbitas(sala)
        return sala

    def listar_salas(self) -> List[RoomState]:
        with closing(obtener_conexion()) as conn:
            registros = listar_registros_sala_bd(conn)
        salas = [self._cargar_sala(registro) for registro in registros]
        for sala in salas:
            self.recalcular_orbitas(sala)
        return salas

    def agregar_tema_agenda(self, codigo: str, titulo: str) -> Optional[AgendaItem]:
        with self._editar_sala(codigo) as (sala, _):
            if not sala:
                return None
            if sala.cerrada:
                raise SalaCerrada
            nuevo_id = f"tema-{len(sala.agenda) + 1}"
            nuevo_item = AgendaItem(id=nuevo_id, titulo=titulo.strip(), orden=len(sala.agenda))
            sala.agenda.append(nuevo_item)
            return nuevo_item

    def unirse_a_sala(self, codigo: str, user: UserProfile) -> Optional[RoomState]:
        with self._editar_sala(codigo) as (sala, conn):
            if not sala:
                return None

            es_anfitrion = user.id == sala.anfitrion_id
            if sala.cerrada:
                if user.id not in sala.participantes and not es_anfitrion:
                    raise SalaCerrada
                return sala

            if user.id not in sala.participantes:
                sala.participantes[user.id] = ParticipantState(
                    id=user.id,
                    nombre=user.nombre,
                    color=user.color,
                    rol=user.rol,
                    canal_preferido=user.canal_preferido,
                    es_anfitrion=es_anfitrion,
                    segundos_habla=1.0,
                )
            sala.participantes[user.id].conectado = True
            registrar_asistencia_bd(
                conn, user.id, sala.codigo, sala.nombre, True, es_anfitrion=es_anfitrion
            )
            self.recalcular_orbitas(sala)
            return sala

    def recalcular_orbitas(self, sala: RoomState):
        if sala.cerrada:
            return
        activos = [p for p in sala.participantes.values() if p.conectado]
        n = len(activos)
        if n == 0:
            sala.indice_equilibrio = 100
            return

        segundos = {
            p.id: p.segundos_voz if sala.voz_segmentos else p.segundos_habla for p in activos
        }
        total_segundos = sum(segundos.values())
        ideal_share = 1.0 / n

        desviaciones = []
        for p in sala.participantes.values():
            if not p.conectado:
                continue
            p.share = segundos[p.id] / total_segundos if total_segundos else ideal_share
            share_seguro = max(p.share, 0.01)

            radio = R_EQ * math.sqrt(ideal_share / share_seguro)
            p.radio_orbita = max(R_MIN, min(R_MAX, radio))
            desviaciones.append(abs(p.share - ideal_share))

            tiempo_inactivo = time.time() - p.ultimo_aporte_ts
            if tiempo_inactivo > 15:
                p.brillo = max(0.2, p.brillo * 0.95)

        desviacion_media = sum(desviaciones) / n
        factor_desbalance = min(1.0, desviacion_media / (1.0 if n == 1 else (1.0 - 1.0/n)))
        sala.indice_equilibrio = max(10, int(100 * (1.0 - factor_desbalance * 0.9)))

    def registrar_aporte(
        self,
        codigo: str,
        user_id: str,
        titulo: str,
        texto: str,
        puntos_clave: List[str] = None,
        impacto: str = "Medio",
        duracion: float = 6.0,
        anonimo: bool = False
    ) -> Dict:
        with self._editar_sala(codigo) as (sala, _):
            if not sala:
                return {}
            if sala.cerrada:
                raise SalaCerrada

            ahora = time.time()
            nombre_hablante = "Aporte anónimo" if anonimo else "Participante"
            participante = sala.participantes.get(user_id)
            if participante and not anonimo:
                nombre_hablante = participante.nombre
                participante.segundos_habla += duracion
                participante.aportes_conteo += 1
                participante.brillo = 1.0
                participante.ultimo_aporte_ts = ahora

            item_aporte = {
                "id": f"ap-{uuid4().hex}",
                "autor_id": "" if anonimo else user_id,
                "nombre": nombre_hablante,
                "color": "#64748b" if anonimo else (participante.color if participante else "#0ea5e9"),
                "titulo": titulo or "Propuesta",
                "texto": texto,
                "puntos_clave": puntos_clave or [],
                "impacto": impacto,
                "anonimo": anonimo,
                "timestamp": ahora,
                "tema_id": sala.tema_activo.id if sala.tema_activo else "general",
            }
            sala.transcripcion.append(item_aporte)
            self.recalcular_orbitas(sala)
            return item_aporte

    def registrar_mensaje_chat(self, codigo: str, user_id: str, texto: str) -> Dict:
        with self._editar_sala(codigo) as (sala, _):
            if not sala:
                return {}
            if sala.cerrada:
                raise SalaCerrada
            participante = sala.participantes.get(user_id)
            mensaje = {
                "id": f"msg-{uuid4().hex}",
                "autor_id": user_id,
                "nombre": participante.nombre if participante else "Participante",
                "color": participante.color if participante else "#64748b",
                "texto": texto,
                "timestamp": time.time(),
            }
            sala.chat_grupal.append(mensaje)
            return mensaje

    def siguiente_tema(self, codigo: str) -> Optional[AgendaItem]:
        with self._editar_sala(codigo) as (sala, _):
            if not sala:
                return None
            if sala.cerrada:
                raise SalaCerrada
            if sala.tema_activo:
                sala.tema_activo.completado = True
            if sala.tema_idx < len(sala.agenda) - 1:
                sala.tema_idx += 1
                sala.tema_activo = sala.agenda[sala.tema_idx]
            return sala.tema_activo

    def cerrar_sala(self, codigo: str) -> bool:
        with self._editar_sala(codigo) as (sala, _):
            if not sala or sala.cerrada:
                return False
            self.recalcular_orbitas(sala)
            sala.cerrada = True
            sala.cerrada_en = time.time()
            return True

    def alternar_mano(self, codigo: str, user_id: str) -> Optional[bool]:
        codigo = codigo.upper()
        if user_id not in self.usuarios_conectados(codigo):
            return None
        manos = self._manos_levantadas.setdefault(codigo, set())
        if user_id in manos:
            manos.remove(user_id)
            return False
        manos.add(user_id)
        return True

    async def conectar_ws(self, codigo: str, websocket: WebSocket, user_id: Optional[str] = None):
        await websocket.accept()
        self.active_connections.setdefault(codigo.upper(), {})[websocket] = user_id

    def usuarios_conectados(self, codigo: str) -> set[str]:
        conexiones = self.active_connections.get(codigo.upper(), {})
        return {
            user_id for user_id in tuple(conexiones.values()) if user_id is not None
        }

    def desconectar_ws(self, codigo: str, websocket: WebSocket):
        codigo = codigo.upper()
        conexiones = self.active_connections.get(codigo)
        if not conexiones:
            return
        user_id = conexiones.pop(websocket, None)
        if not conexiones:
            self.active_connections.pop(codigo)
        manos = self._manos_levantadas.get(codigo)
        if manos is not None:
            if user_id is not None and user_id not in self.usuarios_conectados(codigo):
                manos.discard(user_id)
            if not manos:
                self._manos_levantadas.pop(codigo)

    async def emitir_evento(
        self, codigo: str, tipo_evento: str, datos: Dict, *, destinatario_id: Optional[str] = None
    ):
        mensaje = {"tipo": tipo_evento, "datos": datos, "ts": time.time()}
        for ws, user_id in list(self.active_connections.get(codigo.upper(), {}).items()):
            if destinatario_id is not None and user_id != destinatario_id:
                continue
            try:
                await ws.send_json(mensaje)
            except Exception:
                self.desconectar_ws(codigo, ws)


room_manager = RoomManager()
