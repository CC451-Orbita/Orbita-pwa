/**
 * api.js — Cliente HTTP REST y WebSocket para Órbita v3.0
 */

/**
 * Convierte una respuesta de error de FastAPI en un Error legible.
 *
 * FastAPI devuelve `detail` como texto (errores propios, p. ej., 400 o 401) o
 * como lista de errores de validación (422), cada uno con `loc` y `msg`. El error
 * resultante lleva `campos`: el nombre de cada campo del cuerpo con problemas
 * (`username`, `password`, `nombre`…), para mostrar el mensaje junto a él.
 */
async function errorDeRespuesta(res, mensajeGeneral) {
  let detalle = null;
  try {
    detalle = (await res.json()).detail;
  } catch {
    // Respuesta sin JSON: se usa el mensaje general
  }
  const error = new Error(typeof detalle === "string" && detalle.trim() ? detalle : mensajeGeneral);
  error.estado = res.status;
  error.campos = Array.isArray(detalle)
    ? detalle.map(d => (Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : null)).filter(Boolean)
    : [];
  return error;
}

class OrbitaApiClient {
  constructor() {
    this.baseUrl = window.location.origin;
    this.ws = null;
  }

  async peticion(ruta, opciones) {
    const res = await fetch(`${this.baseUrl}${ruta}`, opciones);
    if (res.status === 401) window.dispatchEvent(new Event("orbita:sesion-vencida"));
    return res;
  }

  async recuperarSesion() {
    const res = await fetch(`${this.baseUrl}/api/auth/sesion`, { cache: "no-store" });
    return res.ok ? await res.json() : null;
  }

  async salir() {
    const res = await fetch(`${this.baseUrl}/api/auth/salir`, { method: "POST" });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo cerrar la sesión.");
  }

  async registrar(username, password, nombre, color, rol, canal) {
    const res = await fetch(`${this.baseUrl}/api/auth/registrar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: username,
        password: password,
        nombre: nombre,
        color: color,
        rol: rol,
        canal_preferido: canal
      })
    });
    if (!res.ok) {
      throw await errorDeRespuesta(res, "No se pudo crear la cuenta. Revisa los datos e inténtalo de nuevo.");
    }
    return await res.json();
  }

  async login(username, password) {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: username,
        password: password
      })
    });
    if (!res.ok) {
      throw await errorDeRespuesta(res, "No se pudo iniciar sesión. Inténtalo de nuevo.");
    }
    return await res.json();
  }

  async obtenerReunionesUsuario(userId) {
    const res = await this.peticion(`/api/usuarios/${userId}/reuniones`);
    if (!res.ok) throw new Error("Error al obtener reuniones");
    return await res.json();
  }

  async guardarEnlaceReunion(userId, codigo, nombre, confirmado = true) {
    const res = await this.peticion(`/api/usuarios/${userId}/reuniones/guardar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        codigo: codigo,
        nombre: nombre,
        confirmado: confirmado
      })
    });
    if (!res.ok) throw new Error("Error al guardar enlace");
    return await res.json();
  }

  async guardarSpeechPlanificado(userId, codigo, speech) {
    const res = await this.peticion(`/api/usuarios/${userId}/reuniones/${codigo}/speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ speech: speech })
    });
    if (!res.ok) throw new Error("Error al guardar speech");
    return await res.json();
  }

  async listarSalas() {
    const res = await this.peticion(`/api/salas`);
    if (!res.ok) throw new Error("Error al listar salas");
    return await res.json();
  }

  async crearSala(nombre, agenda, estiloModeracion = "suave", fechaProgramada = "") {
    const res = await this.peticion(`/api/salas`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre: nombre,
        agenda: agenda,
        estilo_moderacion: estiloModeracion,
        fecha_programada: fechaProgramada
      })
    });
    if (!res.ok) throw new Error("Error al crear sala");
    return await res.json();
  }

  async obtenerSala(codigo) {
    const res = await this.peticion(`/api/salas/${codigo}`);
    if (!res.ok) throw new Error("Sala no encontrada");
    return await res.json();
  }

  async unirseASala(codigo) {
    const res = await this.peticion(`/api/salas/${codigo}/unirse`, { method: "POST" });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo ingresar a la sala.");
    return await res.json();
  }

  async agregarTemaAgenda(codigo, titulo) {
    const res = await this.peticion(`/api/salas/${codigo}/agenda`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ titulo: titulo })
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo añadir el tema.");
    return await res.json();
  }

  // Invitar a participar (Exclusivo de anfitriones)
  async invitarParticipante(codigo, participanteId, temaTitulo) {
    const res = await this.peticion(`/api/salas/${codigo}/invitar-participante`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participante_id: participanteId, tema_titulo: temaTitulo })
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo enviar la invitación.");
    return await res.json();
  }

  async enviarMensajeChat(codigo, texto) {
    const res = await this.peticion(`/api/salas/${codigo}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: texto })
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo enviar el mensaje.");
    return await res.json();
  }

  async enviarAporte(codigo, aporteObj) {
    const res = await this.peticion(`/api/salas/${codigo}/aportes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(aporteObj)
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo publicar el aporte.");
    return await res.json();
  }

  async avanzarSiguienteTema(codigo) {
    const res = await this.peticion(`/api/salas/${codigo}/siguiente-tema`, {
      method: "POST"
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo avanzar la agenda.");
    return await res.json();
  }

  // Chat con Agente de IA
  async chatConAgente(codigo, mensaje, historial) {
    const res = await this.peticion(`/api/salas/${encodeURIComponent(codigo)}/agente`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mensaje_usuario: mensaje,
        historial: historial
      })
    });
    if (!res.ok) throw await errorDeRespuesta(res, "No se pudo consultar al agente.");
    return await res.json();
  }

  // Generar formato estructurado de aporte
  async generarFormatoAporte(temaActual, agenda, aportesPrevios, historialChat, instruccion = "") {
    const res = await this.peticion(`/api/ia/generar-formato-aporte`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tema_actual: temaActual,
        agenda: agenda,
        aportes_previos: aportesPrevios,
        historial_chat: historialChat,
        instruccion_adicional: instruccion
      })
    });
    if (!res.ok) throw new Error("Error generando formato de aporte");
    return await res.json();
  }

  // Revisar formato estructurado con el agente
  async revisarFormatoAporte(temaActual, titulo, contenido, puntosClave = [], observacion = "") {
    const res = await this.peticion(`/api/ia/revisar-formato-aporte`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tema_actual: temaActual,
        titulo_propuesta: titulo,
        contenido_propuesta: contenido,
        puntos_clave: puntosClave,
        observacion_usuario: observacion
      })
    });
    if (!res.ok) throw new Error("Error revisando formato con la IA");
    return await res.json();
  }

  // Asistir redacción y optimización de speech previo con IA
  async asistirSpeech(nombreReunion, temasAgenda, speechActual, solicitud = "", objetivo = "") {
    const res = await this.peticion(`/api/ia/asistir-speech`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombre_reunion: nombreReunion,
        temas_agenda: temasAgenda,
        speech_actual: speechActual,
        solicitud: solicitud,
        objetivo_intervencion: objetivo
      })
    });
    if (!res.ok) throw new Error("Error en asistencia de speech con IA");
    return await res.json();
  }

  async peticionCierre(codigo, recurso, metodo, datos, mensaje) {
    const opciones = { method: metodo, cache: "no-store" };
    if (datos) {
      opciones.headers = { "Content-Type": "application/json" };
      opciones.body = JSON.stringify(datos);
    }
    const res = await this.peticion(`/api/salas/${encodeURIComponent(codigo)}/${recurso}`, opciones);
    if (!res.ok) throw await errorDeRespuesta(res, mensaje);
    return await res.json();
  }

  cerrarReunion(codigo) {
    return this.peticionCierre(codigo, "cerrar", "POST", null, "No se pudo cerrar la reunión.");
  }

  obtenerActa(codigo) {
    return this.peticionCierre(codigo, "acta", "GET", null, "No se pudo consultar el acta.");
  }

  generarActa(codigo) {
    return this.peticionCierre(codigo, "acta/generar", "POST", null, "No se pudo preparar el borrador del acta.");
  }

  guardarActa(codigo, minuta) {
    return this.peticionCierre(codigo, "acta", "PUT", { minuta }, "No se pudo guardar el borrador.");
  }

  publicarActa(codigo, minuta) {
    return this.peticionCierre(codigo, "acta/publicar", "POST", { minuta }, "No se pudo publicar el acta.");
  }

  obtenerDevolucion(codigo) {
    return this.peticionCierre(codigo, "devolucion", "POST", null, "No se pudo consultar tu devolución.");
  }

  conectarWs(codigo, alRecibir) {
    this.desconectarWs();
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    this.ws = new WebSocket(`${proto}//${window.location.host}/ws/sala/${codigo}`);

    this.ws.onopen = () => {
      this._iniciarPingWs();
    };

    this.ws.onclose = () => {
      this._detenerPingWs();
    };

    this.ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (alRecibir) alRecibir(msg.tipo, msg.datos);
      } catch (e) {
        console.error("Error al procesar WebSocket:", e);
      }
    };
  }

  _iniciarPingWs() {
    this._detenerPingWs();
    this._pingWs = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ tipo: "ping" }));
      }
    }, 25_000);
  }

  _detenerPingWs() {
    if (this._pingWs) {
      clearInterval(this._pingWs);
      this._pingWs = null;
    }
  }

  desconectarWs() {
    this._detenerPingWs();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onclose = null;
      this.ws.onmessage = null;
      this.ws.close();
      this.ws = null;
    }
  }

  enviarWs(tipo, datos) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ tipo: tipo, datos: datos }));
    }
  }
}

export const orbitaApi = new OrbitaApiClient();
