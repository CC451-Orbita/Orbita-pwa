"""Acta compartida y devoluciones privadas del registro final."""

import sqlite3
import time
from contextlib import closing
from uuid import uuid4

from fastapi import HTTPException
from pydantic import BaseModel, Field

from .database import obtener_conexion
from .llm_service import llm_service
from .models import RoomState

DESTINATARIO_ACTA = ""
PLAZO_GENERACION = 600


class RevisionActa(BaseModel):
    minuta: str = Field(min_length=1, max_length=500_000)


def _fila(conn: sqlite3.Connection, codigo: str, destinatario: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM resultados_reunion WHERE codigo = ? AND destinatario = ?",
        (codigo, destinatario),
    ).fetchone()


def _leer(codigo: str, destinatario: str) -> sqlite3.Row | None:
    with closing(obtener_conexion()) as conn:
        return _fila(conn, codigo, destinatario)


def _generacion_vigente(fila: sqlite3.Row | None) -> bool:
    return bool(fila and fila["encargo"] and time.time() - fila["iniciado_en"] < PLAZO_GENERACION)


def _reservar(codigo: str, destinatario: str) -> str | None:
    with closing(obtener_conexion()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        fila = _fila(conn, codigo, destinatario)
        if fila and (fila["contenido"] is not None or _generacion_vigente(fila)):
            return None
        encargo = uuid4().hex
        conn.execute("""
            INSERT INTO resultados_reunion (codigo, destinatario, encargo, iniciado_en)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (codigo, destinatario) DO UPDATE
            SET encargo = excluded.encargo, iniciado_en = excluded.iniciado_en
        """, (codigo, destinatario, encargo, time.time()))
        return encargo


def _terminar(codigo: str, destinatario: str, encargo: str, resultado: tuple[str, str] | None):
    with closing(obtener_conexion()) as conn, conn:
        if resultado is None:
            conn.execute("""
                DELETE FROM resultados_reunion WHERE codigo = ? AND destinatario = ? AND encargo = ?
            """, (codigo, destinatario, encargo))
            return
        contenido, fuente = resultado
        conn.execute("""
            UPDATE resultados_reunion
            SET contenido = ?, fuente = ?, encargo = NULL, iniciado_en = NULL
            WHERE codigo = ? AND destinatario = ? AND encargo = ?
        """, (contenido, fuente, codigo, destinatario, encargo))


def _exigir_cierre(sala: RoomState):
    if not sala.cerrada:
        raise HTTPException(409, "Cierra la reunión antes de preparar los resultados.")


def ver_acta(sala: RoomState, anfitrion: bool) -> dict:
    estado = "abierta" if not sala.cerrada else "pendiente"
    fila = _leer(sala.codigo, DESTINATARIO_ACTA) if sala.cerrada else None
    if fila and fila["contenido"] is not None and (fila["publicado"] or anfitrion):
        return {
            "estado": "publicada" if fila["publicado"] else "borrador",
            "minuta": fila["contenido"],
            "fuente": fila["fuente"],
        }
    if anfitrion and _generacion_vigente(fila):
        estado = "generando"
    return {"estado": estado, "minuta": None, "fuente": None}


def generar_acta(sala: RoomState) -> dict:
    _exigir_cierre(sala)
    encargo = _reservar(sala.codigo, DESTINATARIO_ACTA)
    if encargo:
        resultado = None
        try:
            resultado = llm_service.generar_minuta_reunion(
                nombre_sala=sala.nombre,
                temas=[tema.titulo for tema in sala.agenda],
                transcripcion=sala.transcripcion,
                voz_segmentos=sala.voz_segmentos,
            )
        finally:
            _terminar(sala.codigo, DESTINATARIO_ACTA, encargo, resultado)
    return ver_acta(sala, anfitrion=True)


def revisar_acta(sala: RoomState, minuta: str, *, publicar: bool) -> tuple[dict, bool]:
    _exigir_cierre(sala)
    minuta = minuta.strip()
    if not minuta:
        raise HTTPException(422, "Escribe el acta antes de guardar.")
    with closing(obtener_conexion()) as conn, conn:
        conn.execute("BEGIN IMMEDIATE")
        fila = _fila(conn, sala.codigo, DESTINATARIO_ACTA)
        if not fila or fila["contenido"] is None:
            raise HTTPException(409, "Genera el borrador antes de revisar el acta.")
        if fila["publicado"]:
            if publicar and fila["contenido"] == minuta:
                return {"estado": "publicada", "minuta": minuta, "fuente": fila["fuente"]}, False
            raise HTTPException(409, "El acta ya se publicó.")
        conn.execute("""
            UPDATE resultados_reunion SET contenido = ?, publicado = ?
            WHERE codigo = ? AND destinatario = ?
        """, (minuta, publicar, sala.codigo, DESTINATARIO_ACTA))
    return ver_acta(sala, anfitrion=True), publicar


def obtener_devolucion(sala: RoomState, usuario_id: str) -> dict:
    _exigir_cierre(sala)
    encargo = _reservar(sala.codigo, usuario_id)
    if encargo:
        resultado = None
        try:
            resultado = llm_service.generar_devolucion_reunion(
                transcripcion=[a for a in sala.transcripcion if a.get("autor_id") == usuario_id],
                voz_segmentos=[s for s in sala.voz_segmentos if s.autor_id == usuario_id],
            )
        finally:
            _terminar(sala.codigo, usuario_id, encargo, resultado)
    fila = _leer(sala.codigo, usuario_id)
    if not fila or fila["contenido"] is None:
        return {"estado": "generando", "devolucion": None, "fuente": None}
    return {"estado": "lista", "devolucion": fila["contenido"], "fuente": fila["fuente"]}
