import asyncio
import sqlite3
from concurrent.futures import ThreadPoolExecutor

import pytest

from backend.app import database
from backend.app.models import UserProfile
from backend.app.room_manager import RoomManager


@pytest.fixture
def base_temporal(tmp_path, monkeypatch):
    ruta = tmp_path / "orbita.db"
    monkeypatch.setattr(database, "DB_PATH", ruta)
    return ruta


def perfil(user_id):
    return UserProfile(
        id=user_id, username=user_id, nombre=f"Usuario de prueba {user_id}",
        color="#0ea5e9", rol="Participante", canal_preferido="texto",
    )


def test_recupera_reunion_historial_y_notas(base_temporal):
    database.inicializar_bd()
    anfitrion = perfil("prueba_anfitrion")
    gestor = RoomManager()
    sala = gestor.crear_sala("Reunión de prueba", ["Temario"], anfitrion_id=anfitrion.id)
    codigo = sala.codigo
    assert len(codigo) == 16
    assert gestor.unirse_a_sala(codigo, anfitrion).participantes[anfitrion.id].es_anfitrion
    database.guardar_speech_reunion_bd(anfitrion.id, codigo, "Nota de prueba")
    gestor.unirse_a_sala(codigo, anfitrion)
    gestor.agregar_tema_agenda(codigo, "Acuerdos")
    gestor.registrar_aporte(codigo, anfitrion.id, "Propuesta", "Aporte de prueba")
    gestor.registrar_mensaje_chat(codigo, anfitrion.id, "Mensaje de prueba")
    gestor.siguiente_tema(codigo)

    database.inicializar_bd()
    gestor_nuevo = RoomManager()
    recuperada = gestor_nuevo.obtener_sala(codigo.lower())
    assert [(tema.titulo, tema.completado) for tema in recuperada.agenda] == [
        ("Temario", True), ("Acuerdos", False),
    ]
    assert recuperada.tema_activo.titulo == "Acuerdos"
    assert recuperada.transcripcion[0]["texto"] == "Aporte de prueba"
    assert recuperada.transcripcion[0]["tema_id"] == recuperada.agenda[0].id
    assert recuperada.chat_grupal[0]["texto"] == "Mensaje de prueba"
    assert recuperada.participantes[anfitrion.id].aportes_conteo == 1
    assert not recuperada.participantes[anfitrion.id].conectado
    assert [reunion.codigo for reunion in gestor_nuevo.listar_salas()] == [codigo]

    reunion_guardada, = database.listar_reuniones_usuario_bd(anfitrion.id)
    assert reunion_guardada["speech_planificado"] == "Nota de prueba"
    assert reunion_guardada["es_anfitrion"]
    assert reunion_guardada["agenda"] == ["Temario", "Acuerdos"]

    gestor_nuevo.siguiente_tema(codigo)
    agenda_completada = RoomManager().obtener_sala(codigo)
    assert not agenda_completada.cerrada
    assert agenda_completada.agenda[-1].completado
    gestor_nuevo.cerrar_sala(codigo)
    cerrada = RoomManager().obtener_sala(codigo)
    assert cerrada.cerrada
    assert cerrada.cerrada_en
    assert cerrada.agenda[-1].completado


def test_recupera_la_agenda_de_una_base_anterior(base_temporal):
    with sqlite3.connect(base_temporal) as conn:
        conn.execute("""
            CREATE TABLE reuniones (
                codigo TEXT PRIMARY KEY,
                nombre TEXT NOT NULL,
                anfitrion_id TEXT NOT NULL,
                anfitrion_nombre TEXT NOT NULL,
                fecha_programada TEXT,
                agenda_json TEXT NOT NULL,
                creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        conn.execute("""
            INSERT INTO reuniones (codigo, nombre, anfitrion_id, anfitrion_nombre, agenda_json)
            VALUES (?, ?, ?, ?, ?)
        """, ("ORB-4821", "Reunión anterior", "prueba_anfitrion", "Usuario de prueba", '["Revisión"]'))

    database.inicializar_bd()
    gestor = RoomManager()
    anterior = gestor.obtener_sala("orb-4821")
    assert anterior.anfitrion_id == "prueba_anfitrion"
    assert anterior.tema_activo.titulo == "Revisión"
    database.guardar_enlace_o_asistencia_bd(anterior.anfitrion_id, anterior.codigo, anterior.nombre)
    assert database.listar_reuniones_usuario_bd(anterior.anfitrion_id)[0]["es_anfitrion"]
    gestor.agregar_tema_agenda(anterior.codigo, "Acuerdos")
    assert RoomManager().obtener_sala(anterior.codigo).agenda[-1].titulo == "Acuerdos"


def test_no_guarda_una_sala_si_falla_la_asistencia(base_temporal, monkeypatch):
    from backend.app import room_manager as modulo_salas

    database.inicializar_bd()

    def rechazar_asistencia(*args, **kwargs):
        raise sqlite3.IntegrityError("No se pudo registrar al anfitrión")

    monkeypatch.setattr(modulo_salas, "registrar_asistencia_bd", rechazar_asistencia)
    with pytest.raises(sqlite3.IntegrityError):
        RoomManager().crear_sala("Reunión de prueba", ["Temario"], anfitrion_id="prueba_anfitrion")

    assert RoomManager().listar_salas() == []


def test_escrituras_concurrentes_conservan_todos_los_mensajes(base_temporal):
    database.inicializar_bd()
    gestor = RoomManager()
    sala = gestor.crear_sala("Reunión concurrente", ["Temario"])
    usuario = perfil("prueba_chat")
    gestor.unirse_a_sala(sala.codigo, usuario)

    def enviar_mensaje(numero):
        return RoomManager().registrar_mensaje_chat(sala.codigo, usuario.id, f"Mensaje {numero}")

    with ThreadPoolExecutor(max_workers=4) as ejecutor:
        enviados = list(ejecutor.map(enviar_mensaje, range(12)))

    mensajes = gestor.obtener_sala(sala.codigo).chat_grupal
    assert len(mensajes) == 12
    assert {mensaje["id"] for mensaje in mensajes} == {mensaje["id"] for mensaje in enviados}


def test_presencia_y_mano_son_temporales_y_eventos_privados(base_temporal):
    class Conexion:
        def __init__(self):
            self.eventos = []

        async def accept(self):
            pass

        async def send_json(self, evento):
            self.eventos.append(evento["tipo"])

    database.inicializar_bd()
    gestor = RoomManager()
    sala = gestor.crear_sala("Reunión de prueba", ["Temario"])
    primero = perfil("prueba_primero")
    segundo = perfil("prueba_segundo")
    gestor.unirse_a_sala(sala.codigo, primero)
    gestor.unirse_a_sala(sala.codigo, segundo)
    conexion_primero = Conexion()
    conexion_segundo = Conexion()

    async def conectar_y_notificar():
        await gestor.conectar_ws(sala.codigo, conexion_primero, primero.id)
        await gestor.conectar_ws(sala.codigo, conexion_segundo, segundo.id)
        await gestor.emitir_evento(sala.codigo, "invitacion_anfitrion", {}, destinatario_id=segundo.id)

    asyncio.run(conectar_y_notificar())
    assert conexion_primero.eventos == []
    assert conexion_segundo.eventos == ["invitacion_anfitrion"]
    assert gestor.alternar_mano(sala.codigo, primero.id) is True
    assert gestor.obtener_sala(sala.codigo).participantes[primero.id].mano_levantada
    gestor.registrar_mensaje_chat(sala.codigo, primero.id, "Mensaje de prueba")

    gestor_nuevo = RoomManager()
    assert not gestor_nuevo.usuarios_conectados(sala.codigo)
    estado_recuperado = gestor_nuevo.obtener_sala(sala.codigo).participantes[primero.id]
    assert not estado_recuperado.conectado
    assert not estado_recuperado.mano_levantada
    gestor.desconectar_ws(sala.codigo, conexion_primero)
    assert not gestor.obtener_sala(sala.codigo).participantes[primero.id].mano_levantada
