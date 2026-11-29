"""Sesiones opacas de Órbita, compartidas por la API y el WebSocket."""

import hashlib
import secrets
import time

from fastapi import HTTPException, Request, Response

from .database import obtener_conexion
from .models import UserProfile

COOKIE_SESION = "orbita_sesion"
VIGENCIA_SESION = 7 * 24 * 60 * 60


def inicializar_sesiones():
    with obtener_conexion() as db:
        db.execute("""
            CREATE TABLE IF NOT EXISTS sesiones (
                huella TEXT PRIMARY KEY,
                usuario_id TEXT NOT NULL REFERENCES usuarios(id),
                vence_en INTEGER NOT NULL
            )
        """)


def huella_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def iniciar_sesion(solicitud: Request, respuesta: Response, usuario_id: str):
    token = secrets.token_urlsafe(32)
    ahora = int(time.time())
    with obtener_conexion() as db:
        db.execute("DELETE FROM sesiones WHERE vence_en <= ?", (ahora,))
        db.execute(
            "INSERT INTO sesiones VALUES (?, ?, ?)",
            (huella_token(token), usuario_id, ahora + VIGENCIA_SESION),
        )
    respuesta.headers["Cache-Control"] = "no-store"
    respuesta.set_cookie(
        COOKIE_SESION, token, max_age=VIGENCIA_SESION, httponly=True,
        samesite="strict", secure=solicitud.url.scheme == "https",
    )


def buscar_sesion(token: str | None) -> tuple[UserProfile, int] | None:
    if not token:
        return None
    with obtener_conexion() as db:
        fila = db.execute("""
            SELECT u.id, u.username, u.nombre, u.color, u.rol, u.canal_preferido, s.vence_en
            FROM sesiones s JOIN usuarios u ON s.usuario_id = u.id
            WHERE s.huella = ? AND s.vence_en > ?
        """, (huella_token(token), int(time.time()))).fetchone()
    if not fila:
        return None
    return UserProfile(**dict(fila)), fila["vence_en"]


def revocar_sesion(token: str | None):
    if token:
        with obtener_conexion() as db:
            db.execute("DELETE FROM sesiones WHERE huella = ?", (huella_token(token),))


def validar_origen(solicitud: Request):
    origen = solicitud.headers.get("origin")
    if origen and origen != f"{solicitud.url.scheme}://{solicitud.url.netloc}":
        raise HTTPException(status_code=403, detail="Origen de la solicitud no permitido.")


def usuario_autenticado(solicitud: Request) -> UserProfile:
    if solicitud.method not in {"GET", "HEAD", "OPTIONS"}:
        validar_origen(solicitud)
    sesion = buscar_sesion(solicitud.cookies.get(COOKIE_SESION))
    if not sesion:
        raise HTTPException(status_code=401, detail="Inicia sesión para continuar.")
    return sesion[0]


inicializar_sesiones()
