/**
 * reuniones.js — Mis reuniones, enlaces guardados y planificación del speech.
 */
import { orbitaApi } from "../api.js";
import { dibujarIconos } from "../iconos.js";

export default {
  // -------------------------------------------------------------
  // REUNIONES PENDIENTES, GUARDADAS Y PLANIFICACIÓN DE SPEECH
  // -------------------------------------------------------------
  async cargarMisReuniones() {
    if (!this.usuario) return;
    try {
      this.misReuniones = await orbitaApi.obtenerReunionesUsuario(this.usuario.id);
      // Las tarjetas se crean después de la primera pasada de íconos: hay que dibujarlos de nuevo
      this.$nextTick(() => { dibujarIconos(); });
    } catch (e) {
      console.error("Error al cargar reuniones:", e);
    }
  },

  async guardarEnlaceManual() {
    if (!this.codigoGuardarInput.trim() || !this.usuario) return;
    try {
      const codigo = this.codigoGuardarInput.trim().toUpperCase();
      const nombre = this.nombreGuardarInput.trim() || `Reunión ${codigo}`;
      await orbitaApi.guardarEnlaceReunion(this.usuario.id, codigo, nombre, true);
      this.codigoGuardarInput = "";
      this.nombreGuardarInput = "";
      this.mostrarModalGuardarEnlace = false;
      await this.cargarMisReuniones();
    } catch (e) {
      this.mostrarAviso(`No se pudo guardar el enlace. ${e.message}`, "error");
    }
  },

  abrirPlanificarSpeech(reu) {
    this.reunionSeleccionadaPlan = reu;
    this.speechPlanTexto = reu.speech_planificado || "";
    this.resultadoIaSpeech = null;
    this.solicitudIaSpeechInput = "";
    this.navegarA("speech");
  },

  async asistirSpeechConIa(modoPredefinido = "") {
    this.cargandoIaSpeech = true;
    try {
      const nombreReu = this.reunionSeleccionadaPlan ? this.reunionSeleccionadaPlan.nombre : (this.salaActual ? this.salaActual.nombre : "Reunión");
      const temas = this.salaActual ? this.obtenerTemasAgendaTextos() : (this.reunionSeleccionadaPlan?.agenda || []);
      const solicitud = modoPredefinido || this.solicitudIaSpeechInput || "Optimizar y estructurar con claridad";

      const res = await orbitaApi.asistirSpeech(
        nombreReu,
        temas,
        this.speechPlanTexto,
        solicitud,
        "Intervención persuasiva y concisa"
      );
      this.resultadoIaSpeech = res.asistencia;
    } catch (e) {
      this.resultadoIaSpeech = {
        speech_optimizado: this.speechPlanTexto.trim()
          ? `Propuesta clave: ${this.speechPlanTexto.trim()}`
          : "Estimado equipo: propongo priorizar los puntos acordados en la agenda para asegurar resultados medibles.",
        puntos_clave: ["Enfoque en prioridades", "Compromiso de ejecución"],
        consejo_oratoria: "Pausa brevemente antes de enunciar la propuesta principal para captar la atención."
      };
    } finally {
      this.cargandoIaSpeech = false;
    }
  },

  aplicarSpeechOptimizado() {
    if (this.resultadoIaSpeech && this.resultadoIaSpeech.speech_optimizado) {
      this.speechPlanTexto = this.resultadoIaSpeech.speech_optimizado;
      this.resultadoIaSpeech = null;
    }
  },

  async guardarSpeech() {
    const codigo = this.reunionSeleccionadaPlan?.codigo || this.salaActual?.codigo;
    if (!codigo || !this.usuario) return;
    this.guardandoSpeech = true;
    try {
      await orbitaApi.guardarSpeechPlanificado(
        this.usuario.id,
        codigo,
        this.speechPlanTexto
      );
      if (this.reunionSeleccionadaPlan) {
        this.reunionSeleccionadaPlan.speech_planificado = this.speechPlanTexto;
      }
      this.mostrarAviso("Speech y notas guardadas para esta reunión.");
    } catch (e) {
      this.mostrarAviso(`No se pudo guardar el speech. ${e.message}`, "error");
    } finally {
      this.guardandoSpeech = false;
    }
  },

  async cargarSpeechParaSalaActual() {
    if (!this.usuario || !this.salaActual) return;
    try {
      const reus = await orbitaApi.obtenerReunionesUsuario(this.usuario.id);
      const match = reus.find(r => r.codigo === this.salaActual.codigo);
      if (match) {
        this.reunionSeleccionadaPlan = match;
        this.speechPlanTexto = match.speech_planificado || "";
      } else {
        this.speechPlanTexto = "";
      }
    } catch (e) {
      console.error("Error al cargar speech de la sala:", e);
    }
  },

  copiarCodigoReunion(codigo) {
    return this.copiarConAviso(codigo, "Código de sala copiado.");
  },

  copiarEnlaceReunion(codigo) {
    const url = new URL("/", window.location.origin);
    url.hash = codigo;
    return this.copiarConAviso(url.href, "Enlace de la reunión copiado.");
  },
};
