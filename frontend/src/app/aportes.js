/**
 * aportes.js — Chat grupal, agente de IA y publicación de aportes.
 */
import { orbitaApi } from "../api.js";

let solicitudAgente = 0;

export default {
  // -------------------------------------------------------------
  // CHAT GRUPAL VS. AGENTE DE IA
  // -------------------------------------------------------------
  async enviarMensajeChatGrupal() {
    if (!this.mensajeChatInput.trim() || !this.salaActual || !this.usuario) return;
    const texto = this.mensajeChatInput.trim();
    this.mensajeChatInput = "";
    try {
      await orbitaApi.enviarMensajeChat(this.salaActual.codigo, texto);
    } catch (err) {
      console.error("Error enviando mensaje al chat:", err);
    }
  },

  obtenerAportesPreviosTextos() {
    if (!this.salaActual || !this.salaActual.transcripcion) return [];
    return this.salaActual.transcripcion.slice(-4).map(a => `${a.nombre}: ${a.texto}`);
  },

  obtenerTemasAgendaTextos() {
    if (!this.salaActual || !this.salaActual.agenda) return [];
    return this.salaActual.agenda.map(t => t.titulo);
  },

  async enviarMensajeAgente() {
    if (!this.mensajeAgenteInput.trim() || !this.salaActual || this.cargandoAgente) return;
    const actual = ++solicitudAgente;
    const codigo = this.salaActual.codigo;
    const historial = this.historialChatAgente.slice(-4);
    const consulta = this.mensajeAgenteInput.trim();
    this.mensajeAgenteInput = "";

    this.historialChatAgente.push({ rol: "user", contenido: consulta });
    this.cargandoAgente = true;

    try {
      const res = await orbitaApi.chatConAgente(codigo, consulta, historial);
      if (actual === solicitudAgente) this.historialChatAgente.push({ rol: "agent", contenido: res.respuesta });
    } catch (err) {
      if (actual === solicitudAgente) this.mostrarAviso(err.message, "error");
    } finally {
      if (actual === solicitudAgente) {
        this.cargandoAgente = false;
        this.$nextTick(() => {
          const el = document.getElementById("contenedor-chat-agente");
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    }
  },

  restablecerChatAgente() {
    solicitudAgente++;
    this.historialChatAgente = [];
    this.mensajeAgenteInput = "";
    this.cargandoAgente = false;
  },

  mostrarPanelReunion(panel) {
    if (panel === "radar" || panel === "aportes") {
      this.pestañaCentro = panel;
      this.panelReunionMovil = "centro";
    } else {
      this.pestañaLateral = panel;
      this.panelLateralAbierto = true;
      this.panelReunionMovil = "lateral";
    }
  },

  abrirBorradorAporte() {
    if (!this.$refs.editorAporte.open) {
      this.errorAporte = "";
      this.$refs.editorAporte.showModal();
    }
  },

  async generarFormatoDesdeChat() {
    this.cargandoFormatoAporte = true;
    this.evaluacionIaFormato = null;
    try {
      const tema = this.salaActual?.tema_activo?.titulo || "Tema central";
      const agenda = this.obtenerTemasAgendaTextos();
      const aportes = this.obtenerAportesPreviosTextos();

      const res = await orbitaApi.generarFormatoAporte(tema, agenda, aportes, this.historialChatAgente);
      this.formatoAporteBorrador = {
        titulo: res.formato.titulo || `Propuesta para ${tema}`,
        contenido: res.formato.contenido || "",
        puntos_clave: res.formato.puntos_clave || [],
        impacto: res.formato.impacto || "Medio"
      };
      this.abrirBorradorAporte();
    } catch (err) {
      this.abrirBorradorAporte();
      this.errorAporte = "No se pudo generar el borrador: " + err.message;
    } finally {
      this.cargandoFormatoAporte = false;
    }
  },

  agregarPuntoClave() {
    if (this.nuevoPuntoClaveInput.trim()) {
      this.formatoAporteBorrador.puntos_clave.push(this.nuevoPuntoClaveInput.trim());
      this.nuevoPuntoClaveInput = "";
    }
  },

  eliminarPuntoClave(idx) {
    this.formatoAporteBorrador.puntos_clave.splice(idx, 1);
  },

  async solicitarRevisionAgente(observacion = "") {
    if (this.cargandoFormatoAporte || !this.formatoAporteBorrador.contenido.trim()) return;
    this.errorAporte = "";
    this.evaluacionIaFormato = null;
    this.cargandoFormatoAporte = true;
    try {
      const tema = this.salaActual?.tema_activo?.titulo || "Tema central";
      const res = await orbitaApi.revisarFormatoAporte(
        tema,
        this.formatoAporteBorrador.titulo,
        this.formatoAporteBorrador.contenido,
        this.formatoAporteBorrador.puntos_clave,
        observacion
      );
      this.evaluacionIaFormato = res.revision;
    } catch (err) {
      this.errorAporte = "No se pudo revisar el aporte: " + err.message;
    } finally {
      this.cargandoFormatoAporte = false;
    }
  },

  aplicarSugerenciaIaEnBorrador() {
    if (this.evaluacionIaFormato && this.evaluacionIaFormato.sugerencia_mejora) {
      this.formatoAporteBorrador.contenido = this.evaluacionIaFormato.sugerencia_mejora;
      this.evaluacionIaFormato = null;
    }
  },

  async publicarAporteOficial() {
    const texto = this.formatoAporteBorrador.contenido.trim();
    if (!texto || !this.salaActual || !this.usuario || this.publicandoAporte) return;

    this.publicandoAporte = true;
    this.errorAporte = "";
    try {
      await orbitaApi.enviarAporte(this.salaActual.codigo, {
        titulo: this.formatoAporteBorrador.titulo.trim() || "Propuesta",
        texto,
        puntos_clave: this.formatoAporteBorrador.puntos_clave,
        impacto_estimado: this.formatoAporteBorrador.impacto,
        anonimo: !!this.formatoAporteBorrador.anonimo,
        duracion_segundos: 8.0
      });

      this.$refs.editorAporte.close();
      this.nuevoPuntoClaveInput = "";
      this.formatoAporteBorrador = { titulo: "", contenido: "", puntos_clave: [], impacto: "Medio" };
      this.evaluacionIaFormato = null;
      this.mostrarPanelReunion("aportes");
    } catch (err) {
      this.errorAporte = "No se pudo publicar el aporte: " + err.message;
    } finally {
      this.publicandoAporte = false;
    }
  },

  alternarDespliegueAporte(aporteId) {
    this.aporteDesplegadoId = (this.aporteDesplegadoId === aporteId) ? null : aporteId;
  },
};
