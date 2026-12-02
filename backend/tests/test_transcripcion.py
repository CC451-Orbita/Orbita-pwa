"""Autorización, autoría, persistencia y revocación del audio de sala."""

import io
import time
import wave
from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app import transcripcion
from backend.app.main import app
from backend.app.room_manager import room_manager
from backend.tests.test_backend import registrar


def wav_prueba():
    destino = io.BytesIO()
    with wave.open(destino, "wb") as archivo:
        archivo.setnchannels(1)
        archivo.setsampwidth(2)
        archivo.setframerate(16_000)
        archivo.writeframes(b"\x00\x04\x00\xfc" * 8_000)
    return destino.getvalue()


def cabeceras_audio():
    return {
        "Content-Type": "audio/wav",
        "X-Orbita-Id": str(uuid4()),
        "X-Orbita-Inicio-Ms": str(round(time.time() * 1000) - 1000),
    }


def test_segmento_procede_del_microfono_autorizado(monkeypatch):
    llamadas = []

    async def transcribir(audio, contexto=""):
        llamadas.append(audio)
        return "Propongo ensayar el jueves."

    monkeypatch.setattr(transcripcion.llm_service, "client", object())
    monkeypatch.setattr(transcripcion, "transcribir_audio", transcribir)
    with TestClient(app) as anfitrion, TestClient(app) as participante:
        registrar(anfitrion, "Anfitrión de prueba")
        usuario = registrar(participante, "Visitante de prueba")
        creada = anfitrion.post("/api/salas", json={"nombre": "Prueba de subtítulos"})
        assert creada.status_code == 200
        sala = f"/api/salas/{creada.json()['codigo']}"
        voz = f"{sala}/voz"
        assert participante.get(voz).status_code == 403
        consulta = {"mensaje_usuario": "¿Qué se propuso durante la llamada?"}
        assert participante.post(f"{sala}/agente", json=consulta).status_code == 403
        assert anfitrion.post(f"{sala}/unirse").status_code == 200
        assert participante.post(f"{sala}/unirse").status_code == 200

        headers = cabeceras_audio()
        audio = wav_prueba()
        url = f"{voz}/segmentos"
        assert participante.post(url, headers=headers, content=audio).status_code == 403
        permiso = participante.put(f"{voz}/consentimiento", json={"permitir": True})
        assert permiso.json()["autorizada"] is True
        assert participante.post(url, headers=headers, content=b"WAV invalido").status_code == 422

        resultado = participante.post(url, headers=headers, content=audio)
        assert resultado.status_code == 200
        segmento = resultado.json()["segmento"]
        assert segmento["autor_id"] == usuario["id"]
        assert segmento["nombre"] == usuario["nombre"]
        assert segmento["texto"] == "Propongo ensayar el jueves."
        assert segmento["fin_ms"] - segmento["inicio_ms"] == 1000
        assert anfitrion.get(voz).json()["segmentos"] == [segmento]
        assert anfitrion.get(sala).json()["participantes"][usuario["id"]]["segundos_voz"] == 1
        assert participante.post(url, headers=headers, content=audio).json()["segmento"] == segmento
        assert len(llamadas) == 1

        def responder(prompt, _):
            assert segmento["texto"] in prompt
            assert segmento["nombre"] in prompt
            return "El visitante propuso ensayar el jueves."

        monkeypatch.setattr(transcripcion.llm_service, "_invocar_gemini_robusto", responder)
        agente = anfitrion.post(f"{sala}/agente", json=consulta)
        assert agente.status_code == 200
        assert agente.json()["respuesta"] == "El visitante propuso ensayar el jueves."

        assert anfitrion.post(f"{sala}/cerrar").status_code == 200
        assert anfitrion.post(f"{sala}/agente", json=consulta).status_code == 409
        assert participante.post(url, headers=cabeceras_audio(), content=audio).status_code == 409
        assert len(llamadas) == 1


def test_revocar_durante_la_transcripcion_descarta_el_resultado(monkeypatch):
    monkeypatch.setattr(transcripcion.llm_service, "client", object())
    with TestClient(app) as cliente:
        usuario = registrar(cliente)
        codigo = cliente.post("/api/salas", json={"nombre": "Revocación de prueba"}).json()["codigo"]
        sala = f"/api/salas/{codigo}"
        assert cliente.post(f"{sala}/unirse").status_code == 200
        voz = f"{sala}/voz"
        assert cliente.put(f"{voz}/consentimiento", json={"permitir": True}).status_code == 200

        async def transcribir(_, contexto=""):
            with room_manager._editar_sala(codigo) as (sala_guardada, _):
                sala_guardada.voz_consentimientos.pop(usuario["id"])
            return "Este fragmento no debe aparecer."

        monkeypatch.setattr(transcripcion, "transcribir_audio", transcribir)
        respuesta = cliente.post(f"{voz}/segmentos", headers=cabeceras_audio(), content=wav_prueba())
        assert respuesta.status_code == 403
        assert cliente.get(voz).json()["segmentos"] == []


def test_cierre_con_fragmento_pendiente_permite_reintentar():
    import asyncio

    import pytest
    from fastapi import HTTPException

    codigo = "ORB-PRUEBA"
    transcripcion._registrar_en_curso(codigo)
    try:
        with pytest.raises(HTTPException) as error:
            asyncio.run(transcripcion.esperar_cierre_transcripcion(codigo, timeout=0))
        assert error.value.status_code == 409
    finally:
        transcripcion._liberar_en_curso(codigo)
    asyncio.run(transcripcion.esperar_cierre_transcripcion(codigo))
