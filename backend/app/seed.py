"""
seed.py — Carga datos simulados identificables para probar y demostrar Órbita.

Uso:
    python -m backend.app.seed
"""

from contextlib import closing
import json
import time

from .database import autenticar_usuario_bd, inicializar_bd, obtener_conexion, registrar_usuario_bd
from .models import AgendaItem, ParticipantState, RoomState
from .room_manager import room_manager
from .voz_modelos import SegmentoVoz

USUARIOS_DEMO = [
    ("prueba_anfitrion", "orbita-demo", "Ana Prueba (Anfitriona)", "#f2a93b", "Facilitadora", "voz"),
    ("prueba_camila", "orbita-demo", "Camila Prueba", "#38bdf8", "Participante", "texto"),
    ("prueba_mateo", "orbita-demo", "Mateo Prueba", "#a78bfa", "Participante", "voz"),
]

CODIGO_SALA_DEMO = "ORB-DEMO01"


def poblar_datos_simulados() -> dict:
    """Inserta cuentas, una sala activa, aportes y subtítulos simulados si no existen."""
    inicializar_bd()
    cuentas = []
    for username, clave, nombre, color, rol, canal in USUARIOS_DEMO:
        existente = autenticar_usuario_bd(username, clave)
        if existente:
            cuentas.append(existente)
        else:
            cuentas.append(registrar_usuario_bd(username, clave, nombre, color, rol, canal))

    anfitrion, camila, mateo = cuentas
    ahora = time.time()

    agenda = [
        AgendaItem(id="tema-1", titulo="Alineación del prototipo", orden=0),
        AgendaItem(id="tema-2", titulo="Pruebas de usabilidad", orden=1),
    ]

    participantes = {
        anfitrion["id"]: ParticipantState(
            id=anfitrion["id"], nombre=anfitrion["nombre"], color=anfitrion["color"],
            rol=anfitrion["rol"], canal_preferido=anfitrion["canal_preferido"],
            es_anfitrion=True, aportes_conteo=1, segundos_habla=28.0, segundos_voz=28.0,
            conectado=False, ultimo_aporte_ts=ahora - 60,
        ),
        camila["id"]: ParticipantState(
            id=camila["id"], nombre=camila["nombre"], color=camila["color"],
            rol=camila["rol"], canal_preferido=camila["canal_preferido"],
            es_anfitrion=False, aportes_conteo=2, segundos_habla=16.0, segundos_voz=12.0,
            conectado=False, ultimo_aporte_ts=ahora - 30,
        ),
        mateo["id"]: ParticipantState(
            id=mateo["id"], nombre=mateo["nombre"], color=mateo["color"],
            rol=mateo["rol"], canal_preferido=mateo["canal_preferido"],
            es_anfitrion=False, aportes_conteo=1, segundos_habla=18.0, segundos_voz=18.0,
            conectado=False, ultimo_aporte_ts=ahora - 45,
        ),
    }

    transcripcion = [
        {
            "id": "aporte-demo-1",
            "user_id": camila["id"],
            "nombre": camila["nombre"],
            "color": camila["color"],
            "titulo": "Contraste en pantallas pequeñas",
            "texto": "Conviene mantener los controles flotantes sobre la órbita para no comprimir el chat.",
            "puntos_clave": ["Mantener controles centrados", "Dejar subtítulos desplegables"],
            "impacto_estimado": "Alto",
            "tema_id": "tema-1",
            "timestamp": ahora - 90,
        }
    ]

    voz_segmentos = [
        SegmentoVoz(
            id=f"{anfitrion['id']}:demo-1",
            autor_id=anfitrion["id"],
            nombre=anfitrion["nombre"],
            texto="Revisemos cómo se reparte la palabra antes de pasar al segundo tema.",
            inicio_ms=2000,
            fin_ms=7500,
            timestamp=ahora - 120,
        ),
        SegmentoVoz(
            id=f"{mateo['id']}:demo-2",
            autor_id=mateo["id"],
            nombre=mateo["nombre"],
            texto="El equilibrio subió porque todos pudimos intervenir por voz o por escrito.",
            inicio_ms=14000,
            fin_ms=20500,
            timestamp=ahora - 75,
        ),
    ]

    sala = RoomState(
        codigo=CODIGO_SALA_DEMO,
        nombre="Sesión de demostración Órbita",
        anfitrion_id=anfitrion["id"],
        anfitrion_nombre=anfitrion["nombre"],
        fecha_programada="Sesión demo",
        agenda=agenda,
        tema_activo=agenda[0],
        participantes=participantes,
        chat_grupal=[
            {
                "id": "chat-demo-1",
                "user_id": camila["id"],
                "nombre": camila["nombre"],
                "color": camila["color"],
                "texto": "Lista para revisar el prototipo.",
                "timestamp": ahora - 100,
            }
        ],
        transcripcion=transcripcion,
        voz_segmentos=voz_segmentos,
        voz_inicio=ahora - 130,
        creado_en=ahora - 300,
    )
    room_manager.recalcular_orbitas(sala)

    with closing(obtener_conexion()) as conn, conn:
        conn.execute(
            """
            INSERT OR IGNORE INTO reuniones (codigo, nombre, anfitrion_id, anfitrion_nombre, fecha_programada, agenda_json, estado_json)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                CODIGO_SALA_DEMO,
                sala.nombre,
                anfitrion["id"],
                anfitrion["nombre"],
                sala.fecha_programada,
                json.dumps([t.titulo for t in agenda]),
                sala.model_dump_json(),
            ),
        )
        for persona in cuentas:
            conn.execute(
                """
                INSERT OR IGNORE INTO asistencias (id, user_id, codigo_sala, nombre_sala, es_anfitrion, confirmado, speech_planificado)
                VALUES (?, ?, ?, ?, ?, 1, ?)
                """,
                (
                    f"demo-{persona['id']}",
                    persona["id"],
                    CODIGO_SALA_DEMO,
                    sala.nombre,
                    1 if persona["id"] == anfitrion["id"] else 0,
                    "Idea de prueba preparada para la sesión.",
                ),
            )

    return {"codigo_sala": CODIGO_SALA_DEMO, "usuarios": [u[0] for u in USUARIOS_DEMO]}


if __name__ == "__main__":
    resultado = poblar_datos_simulados()
    print(f"Datos simulados listos: sala {resultado['codigo_sala']} | usuarios: {', '.join(resultado['usuarios'])}")
