"""
test_backend.py — Pruebas automatizadas actualizadas para el backend modular de Órbita
Verifica registro y login (SQLite), salas y agenda dinámica, chat grupal vs aportes oficiales,
y chat con agente para generar y revisar formato estructurado de aporte.
"""

import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from backend.app.main import app


@pytest.fixture
def client():
    with TestClient(app) as cliente:
        yield cliente


def registrar(cliente, nombre="Usuario de prueba"):
    username = f"prueba_{uuid.uuid4().hex[:10]}"
    respuesta = cliente.post("/api/auth/registrar", json={
        "username": username,
        "password": "solo-pruebas-123",
        "nombre": nombre,
    })
    assert respuesta.status_code == 200
    return respuesta.json()


def test_registro_y_login_usuario(client):
    username = f"test_{uuid.uuid4().hex[:6]}"
    password = "password123"

    res_reg = client.post("/api/auth/registrar", json={
        "username": username,
        "password": password,
        "nombre": "Director de Proyecto",
        "color": "#0ea5e9",
        "rol": "Facilitador",
        "canal_preferido": "texto"
    })
    assert res_reg.status_code == 200
    user_data = res_reg.json()
    assert user_data["username"] == username
    assert user_data["id"].startswith("usr_")

    res_login = client.post("/api/auth/login", json={
        "username": username,
        "password": password
    })
    assert res_login.status_code == 200
    assert res_login.json()["id"] == user_data["id"]


def test_agenda_dinamica(client):
    registrar(client)
    res_sala = client.post("/api/salas", json={
        "nombre": "Comité de Arquitectura",
        "agenda": ["Tema 1: Contexto"]
    })
    assert res_sala.status_code == 200
    codigo = res_sala.json()["codigo"]

    res_tema = client.post(f"/api/salas/{codigo}/agenda", json={
        "titulo": "Tema 2: Infraestructura y Escalabilidad"
    })
    assert res_tema.status_code == 200
    assert res_tema.json()["tema"]["titulo"] == "Tema 2: Infraestructura y Escalabilidad"

    res_check = client.get(f"/api/salas/{codigo}")
    assert len(res_check.json()["agenda"]) == 2


def test_chat_simple_y_formato_aporte(client, monkeypatch):
    registrar(client)
    from backend.app.llm_service import llm_service
    monkeypatch.setattr(
        llm_service,
        "chat_simple_agente",
        lambda tema_actual, agenda, aportes_previos, mensaje_usuario, historial=None: "Respuesta concisa del agente."
    )
    monkeypatch.setattr(
        llm_service,
        "generar_formato_aporte",
        lambda tema_actual, agenda, aportes_previos, historial_chat, instruccion_adicional="": {
            "titulo": "Optimización de costos",
            "contenido": "Se sugiere reducir el uso de tokens usando solo agenda y aportes.",
            "puntos_clave": ["Contexto acotado", "Bajo consumo"],
            "impacto": "Alto"
        }
    )
    monkeypatch.setattr(
        llm_service,
        "revisar_formato_aporte",
        lambda tema_actual, titulo, contenido, puntos_clave, observacion_usuario="": {
            "aprobado_para_publicar": True,
            "evaluacion": "Formato óptimo.",
            "sugerencia_mejora": contenido
        }
    )

    # 1. Chat simple con el agente
    res_chat = client.post("/api/ia/chat-agente", json={
        "tema_actual": "Costos de IA",
        "agenda": ["Costos de IA"],
        "aportes_previos": [],
        "mensaje_usuario": "¿Cómo optimizamos las llamadas a la API?",
        "historial": []
    })
    assert res_chat.status_code == 200
    assert res_chat.json()["respuesta"] == "Respuesta concisa del agente."

    # 2. Generar formato estructurado editable
    res_formato = client.post("/api/ia/generar-formato-aporte", json={
        "tema_actual": "Costos de IA",
        "agenda": ["Costos de IA"],
        "aportes_previos": [],
        "historial_chat": [{"rol": "user", "contenido": "¿Cómo optimizamos las llamadas?"}]
    })
    assert res_formato.status_code == 200
    assert res_formato.json()["formato"]["titulo"] == "Optimización de costos"

    # 3. Revisar formato con la IA
    res_rev = client.post("/api/ia/revisar-formato-aporte", json={
        "tema_actual": "Costos de IA",
        "titulo_propuesta": "Optimización de costos",
        "contenido_propuesta": "Contenido editado",
        "puntos_clave": ["Punto 1"],
        "observacion_usuario": "¿Está conciso?"
    })
    assert res_rev.status_code == 200
    assert res_rev.json()["revision"]["aprobado_para_publicar"] is True

def test_autorizacion_de_salas_y_sesion(client):
    anfitrion = registrar(client, "Anfitrión de prueba")
    cookie = client.cookies.get("orbita_sesion")
    assert cookie
    sala = client.post("/api/salas", json={"nombre": "Sala de prueba"}).json()
    codigo = sala["codigo"]
    assert sala["anfitrion_id"] == anfitrion["id"]
    assert client.post(f"/api/salas/{codigo}/unirse").status_code == 200

    with TestClient(app) as invitado:
        assert invitado.get("/api/salas").status_code == 401
        with pytest.raises(WebSocketDisconnect):
            with invitado.websocket_connect(f"/ws/sala/{codigo}"):
                pytest.fail("Se abrió un WebSocket sin sesión")
        perfil = registrar(invitado, "Participante de prueba")
        assert invitado.get("/api/salas").json() == []
        assert invitado.get(f"/api/usuarios/{anfitrion['id']}/reuniones").status_code == 403
        assert invitado.get(f"/api/salas/{codigo}").status_code == 403
        assert invitado.post(f"/api/salas/{codigo}/unirse").status_code == 200
        assert invitado.post(f"/api/salas/{codigo}/agenda", json={"titulo": "Tema"}).status_code == 403
        assert invitado.post(f"/api/salas/{codigo}/siguiente-tema").status_code == 403
        respuesta = invitado.post(
            f"/api/salas/{codigo}/chat",
            params={"user_id": anfitrion["id"]},
            json={"texto": "Mensaje de prueba"},
        )
        assert respuesta.json()["mensaje"]["autor_id"] == perfil["id"]
        with invitado.websocket_connect(f"/ws/sala/{codigo}") as ws:
            ws.send_json({"tipo": "alternar_mano", "datos": {"user_id": anfitrion["id"]}})
            while (evento := ws.receive_json())["tipo"] != "estado_mano":
                pass
            assert evento["datos"]["user_id"] == perfil["id"]

    assert client.post("/api/auth/salir", headers={"Origin": "https://otro.test"}).status_code == 403
    assert client.post("/api/auth/salir").status_code == 204
    client.cookies.set("orbita_sesion", cookie)
    assert client.get("/api/auth/sesion").status_code == 401


def test_minuta_usa_el_registro_de_la_sala(client, monkeypatch):
    from backend.app.llm_service import llm_service

    monkeypatch.setattr(llm_service, "_invocar_gemini_robusto", lambda *args: None)
    registrar(client)
    codigo = client.post("/api/salas", json={"nombre": "Sala de prueba"}).json()["codigo"]
    assert client.post(f"/api/salas/{codigo}/unirse").status_code == 200
    assert client.post(
        f"/api/salas/{codigo}/aportes", json={"texto": "Propuesta de prueba para el jueves."},
    ).status_code == 200
    assert client.post(f"/api/salas/{codigo}/cerrar").status_code == 200
    respuesta = client.post(f"/api/salas/{codigo}/acta/generar")
    assert respuesta.status_code == 200
    assert respuesta.json()["fuente"] == "registro"
    assert "Propuesta de prueba para el jueves." in respuesta.json()["minuta"]
    assert "Decisiones acordadas" not in respuesta.json()["minuta"]


def test_cierre_congela_la_sala_y_separa_acta_de_devolucion(client, monkeypatch):
    from backend.app.llm_service import llm_service
    from backend.app.room_manager import room_manager
    from backend.app.voz_modelos import SegmentoVoz

    llamadas_gemini = []

    def usar_registro(prompt, _config):
        llamadas_gemini.append(prompt)
        return None

    monkeypatch.setattr(llm_service, "_invocar_gemini_robusto", usar_registro)
    anfitrion = registrar(client, "Anfitrión de prueba")
    codigo = client.post("/api/salas", json={"nombre": "Prueba de cierre", "agenda": ["Temario"]}).json()["codigo"]
    api = f"/api/salas/{codigo}"
    ws = f"/ws/sala/{codigo}"
    assert client.post(f"{api}/unirse").status_code == 200
    assert client.post(f"{api}/aportes", json={"texto": "Propuesta escrita del anfitrión"}).status_code == 200
    assert client.post(f"{api}/acta/generar").status_code == 409

    with TestClient(app) as invitado:
        perfil = registrar(invitado, "Invitado de prueba")
        assert invitado.post(f"{api}/unirse").status_code == 200
        assert invitado.post(f"{api}/chat", json={"texto": "Mensaje libre excluido del acta"}).status_code == 200
        with room_manager._editar_sala(codigo) as (sala, _):
            sala.voz_consentimientos[perfil["id"]] = "clave de revalidación"
            sala.voz_segmentos.append(SegmentoVoz(
                id="segmento-1", autor_id=perfil["id"], nombre=perfil["nombre"],
                texto="Propuesta oral de la persona invitada", inicio_ms=9000, fin_ms=12000,
                timestamp=sala.creado_en + 9,
            ))
        assert "voz_consentimientos" not in invitado.get(api).json()
        assert invitado.post(f"{api}/cerrar").status_code == 403
        assert invitado.post(f"{api}/devolucion").status_code == 409
        agenda = client.post(f"{api}/siguiente-tema").json()
        assert agenda["agenda"][0]["completado"] and not agenda["cerrada"]

        with client.websocket_connect(ws, headers={"Cookie": f"orbita_sesion={invitado.cookies['orbita_sesion']}"}) as conexion:
            assert "voz_consentimientos" not in recibir_evento(conexion, "sala_actualizada")
            assert client.post(f"{api}/cerrar").json() == {"cerrada": True}
            assert recibir_evento(conexion, "reunion_cerrada") == {"codigo": codigo}
            assert client.post(f"{api}/cerrar").json() == {"cerrada": True}
            assert invitado.post(f"{api}/chat", json={"texto": "Después del cierre"}).status_code == 409
            assert invitado.post(f"{api}/aportes", json={"texto": "Después del cierre"}).status_code == 409
            assert client.post(f"{api}/agenda", json={"titulo": "Después del cierre"}).status_code == 409
            assert invitado.post(f"{api}/acta/generar").status_code == 403

            borrador = client.post(f"{api}/acta/generar").json()
            assert borrador["estado"] == "borrador"
            assert "Propuesta escrita del anfitrión" in borrador["minuta"]
            assert "Propuesta oral de la persona invitada" in borrador["minuta"]
            assert "Mensaje libre excluido" not in borrador["minuta"]
            assert client.post(f"{api}/acta/generar").json() == borrador
            assert len(llamadas_gemini) == 1
            assert invitado.get(f"{api}/acta").json() == {"estado": "pendiente", "minuta": None, "fuente": None}

            personal = invitado.post(f"{api}/devolucion", params={"usuario_id": anfitrion["id"]}).json()
            assert personal["estado"] == "lista"
            assert "00:09" in personal["devolucion"]
            assert "Propuesta oral de la persona invitada" in personal["devolucion"]
            assert "Propuesta escrita del anfitrión" not in personal["devolucion"]
            assert invitado.post(f"{api}/devolucion").json() == personal
            assert "Propuesta oral" not in client.post(f"{api}/devolucion").json()["devolucion"]

            revision = {"minuta": "## Acuerdo revisado de prueba"}
            assert client.put(f"{api}/acta", json=revision).json()["minuta"] == revision["minuta"]
            assert invitado.post(f"{api}/acta/publicar", json=revision).status_code == 403
            assert client.post(f"{api}/acta/publicar", json=revision).json()["estado"] == "publicada"
            assert recibir_evento(conexion, "acta_publicada") == {"codigo": codigo}
            assert client.post(f"{api}/acta/publicar", json=revision).status_code == 200
            assert invitado.get(f"{api}/acta").json()["minuta"] == revision["minuta"]
            assert invitado.post(f"{api}/unirse").status_code == 200

    with TestClient(app) as ajeno:
        registrar(ajeno, "Usuario ajeno de prueba")
        assert ajeno.post(f"{api}/unirse").status_code == 409
        assert ajeno.get(f"{api}/acta").status_code == 403


def test_generacion_simultanea_reserva_un_solo_borrador(monkeypatch):
    from backend.app.cierre import generar_acta
    from backend.app.llm_service import llm_service
    from backend.app.room_manager import room_manager

    sala = room_manager.crear_sala("Prueba concurrente", ["Temario"])
    room_manager.cerrar_sala(sala.codigo)
    sala = room_manager.obtener_sala(sala.codigo)
    inicio = Event()
    fin = Event()

    def borrador(**_kwargs):
        inicio.set()
        assert fin.wait(timeout=5)
        return "## Resumen de prueba", "gemini"

    monkeypatch.setattr(llm_service, "generar_minuta_reunion", borrador)
    with ThreadPoolExecutor(max_workers=1) as ejecutor:
        primera_solicitud = ejecutor.submit(generar_acta, sala)
        try:
            assert inicio.wait(timeout=5)
            assert generar_acta(sala) == {"estado": "generando", "minuta": None, "fuente": None}
        finally:
            fin.set()
        acta = primera_solicitud.result(timeout=5)

    assert acta["estado"] == "borrador"
    assert generar_acta(sala) == acta


def recibir_evento(ws, tipo):
    while (evento := ws.receive_json())["tipo"] != tipo:
        pass
    return evento["datos"]


def test_senales_webrtc_entre_participantes(client):
    anfitrion = registrar(client, "Anfitrión de prueba")
    codigo = client.post("/api/salas", json={"nombre": "Sala de prueba"}).json()["codigo"]
    ruta = f"/ws/sala/{codigo}"
    client.post(f"/api/salas/{codigo}/unirse")

    with TestClient(app) as invitado:
        invitacion = registrar(invitado, "Invitado de prueba")
        invitado.post(f"/api/salas/{codigo}/unirse")
        with client.websocket_connect(ruta) as uno:
            uno.send_json({"tipo": "rtc_presencia", "datos": {"disponible": True}})
            uno.send_json({"tipo": "rtc_listar", "datos": {}})
            assert recibir_evento(uno, "rtc_participantes") == {"usuarios": []}
            cookie_invitado = invitado.cookies.get("orbita_sesion")
            with client.websocket_connect(ruta, headers={"Cookie": f"orbita_sesion={cookie_invitado}"}) as dos:
                dos.send_json({"tipo": "rtc_presencia", "datos": {"disponible": True}})
                dos.send_json({"tipo": "rtc_listar", "datos": {}})
                assert recibir_evento(dos, "rtc_participantes") == {"usuarios": [anfitrion["id"]]}
                assert recibir_evento(uno, "rtc_presencia") == {
                    "usuario_id": invitacion["id"], "disponible": True,
                }
                oferta = {"type": "offer", "sdp": "v=0"}
                uno.send_json({"tipo": "rtc_senal", "datos": {
                    "destinatario_id": invitacion["id"],
                    "remitente_id": "valor que no se acepta del cliente",
                    "descripcion": oferta,
                }})
                assert recibir_evento(dos, "rtc_senal") == {
                    "remitente_id": anfitrion["id"], "descripcion": oferta,
                }
                dos.send_json({"tipo": "rtc_presencia", "datos": {"disponible": False}})
                assert recibir_evento(uno, "rtc_presencia") == {
                    "usuario_id": invitacion["id"], "disponible": False,
                }


@pytest.mark.parametrize("disponible,fuente", [(True, "groq"), (False, "gemini")])
def test_acta_y_devolucion_identifican_proveedor(monkeypatch, disponible, fuente):
    from backend.app.llm_service import llm_service, settings

    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(llm_service, "_invocar_groq", lambda *_: "Texto de Groq" if disponible else None)
    monkeypatch.setattr(llm_service, "_invocar_gemini_robusto", lambda *_: "Texto de Gemini")
    aportes = [{"texto": "Propongo revisar el diseño", "nombre": "Persona de prueba"}]
    assert llm_service.generar_minuta_reunion("Sala", [], aportes, [])[1] == fuente
    assert llm_service.generar_devolucion_reunion(aportes, [])[1] == fuente
