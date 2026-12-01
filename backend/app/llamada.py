"""Señalización WebRTC entre miembros conectados de una sala."""

import base64
import hashlib
import hmac
import os
import time
from collections import deque
from typing import Literal

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field, ValidationError


class DescripcionRTC(BaseModel):
    type: Literal["offer", "answer"]
    sdp: str = Field(min_length=1, max_length=64_000)


class CandidatoRTC(BaseModel):
    candidate: str = Field(min_length=1, max_length=4096)
    sdpMid: str | None = Field(default=None, max_length=64)
    sdpMLineIndex: int | None = Field(default=None, ge=0, le=128)
    usernameFragment: str | None = Field(default=None, max_length=256)


class SenalRTC(BaseModel):
    destinatario_id: str = Field(min_length=1, max_length=64)
    descripcion: DescripcionRTC | None = None
    candidato: CandidatoRTC | None = None


async def enviar_rtc(socket: WebSocket, tipo: str, datos: dict):
    try:
        await socket.send_json({"tipo": tipo, "datos": datos})
    except (RuntimeError, WebSocketDisconnect):
        pass


class Llamadas:
    def __init__(self):
        self.salas: dict[str, dict[str, WebSocket]] = {}
        self.limites: dict[WebSocket, deque[float]] = {}

    async def desconectar(self, codigo: str, usuario: str, socket: WebSocket):
        self.limites.pop(socket, None)
        presentes = self.salas.get(codigo, {})
        if presentes.get(usuario) is not socket:
            return
        del presentes[usuario]
        if not presentes:
            self.salas.pop(codigo, None)
        await self.anunciar(presentes, usuario, False)

    async def anunciar(self, presentes: dict[str, WebSocket], usuario: str, disponible: bool):
        for destino, socket in list(presentes.items()):
            if destino != usuario:
                await enviar_rtc(socket, "rtc_presencia", {"usuario_id": usuario, "disponible": disponible})

    async def procesar(self, codigo: str, usuario: str, socket: WebSocket, tipo: str, datos: object):
        if not isinstance(datos, dict):
            return
        presentes = self.salas.get(codigo, {})
        registrado = presentes.get(usuario)
        if tipo == "rtc_presencia":
            if datos.get("disponible") is False:
                await self.desconectar(codigo, usuario, socket)
            elif datos.get("disponible") is True:
                if registrado is not None and registrado is not socket:
                    await enviar_rtc(socket, "rtc_error", {
                        "mensaje": "Ya tienes audio y video abiertos en otra pestaña.",
                    })
                elif registrado is None:
                    presentes[usuario] = socket
                    self.salas[codigo] = presentes
                    await self.anunciar(presentes, usuario, True)
            return
        if registrado is not socket:
            return
        if tipo == "rtc_listar":
            await enviar_rtc(socket, "rtc_participantes", {"usuarios": sorted(presentes.keys() - {usuario})})
        elif tipo == "rtc_senal" and self.admitir_senal(socket):
            try:
                senal = SenalRTC.model_validate(datos)
            except ValidationError:
                return
            destino = presentes.get(senal.destinatario_id)
            if destino is None or destino is socket or bool(senal.descripcion) == bool(senal.candidato):
                return
            contenido = senal.model_dump(exclude={"destinatario_id"}, exclude_none=True)
            await enviar_rtc(destino, "rtc_senal", {"remitente_id": usuario, **contenido})

    def admitir_senal(self, socket: WebSocket) -> bool:
        recientes = self.limites.setdefault(socket, deque())
        ahora = time.monotonic()
        while recientes and recientes[0] <= ahora - 10:
            recientes.popleft()
        if len(recientes) >= 240:
            return False
        recientes.append(ahora)
        return True


def servidores_turn(usuario_id: str) -> list[dict]:
    servidores: list[dict] = []
    stun_env = os.getenv("ORBITA_STUN_URLS", "stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302")
    stuns = [
        url.strip() for url in stun_env.split(",")
        if url.strip().startswith("stun:")
    ]
    if stuns:
        servidores.append({"urls": stuns})

    urls = [
        url.strip() for url in os.getenv("ORBITA_TURN_URLS", "").split(",")
        if url.strip().startswith(("turn:", "turns:"))
    ]
    secreto = os.getenv("ORBITA_TURN_SECRET", "")
    if urls and secreto:
        usuario_turn = f"{int(time.time()) + 8 * 60 * 60}:{usuario_id}"
        firma = hmac.new(secreto.encode(), usuario_turn.encode(), hashlib.sha1).digest()
        servidores.append({"urls": urls, "username": usuario_turn, "credential": base64.b64encode(firma).decode()})
    return servidores


llamadas = Llamadas()
