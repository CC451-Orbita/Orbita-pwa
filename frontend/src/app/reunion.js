/**
 * reunion.js — Sistema solar, eventos en tiempo real, controles de la llamada y acta.
 */
import { orbitaApi } from "../api.js";
import { SistemaSolar } from "../sistema-solar.js";
import { marked } from "marked";
import DOMPurify from "dompurify";

const enumerarPersonas = new Intl.ListFormat("es", { type: "conjunction" });
let audioTurno;
let ultimoTono = -Infinity;

function sonarTurno() {
  if (audioTurno?.state !== "running" || audioTurno.currentTime - ultimoTono < 0.3) return;
  const ahora = audioTurno.currentTime;
  ultimoTono = ahora;
  const tono = audioTurno.createOscillator();
  const volumen = audioTurno.createGain();
  tono.frequency.value = 660;
  tono.connect(volumen).connect(audioTurno.destination);
  volumen.gain.setValueAtTime(0, ahora);
  volumen.gain.linearRampToValueAtTime(0.04, ahora + 0.015);
  volumen.gain.linearRampToValueAtTime(0, ahora + 0.18);
  tono.start(ahora);
  tono.stop(ahora + 0.18);
}

export default {
  /** Acta en HTML a partir del Markdown generado. */
  minutaHtml() {
    const html = marked.parse(this.minutaGeneradaMarkdown || "", {
      walkTokens(token) {
        if (token.type === "heading") token.depth = token.depth <= 2 ? 3 : 4;
      },
    });
    return DOMPurify.sanitize(html, {
      ALLOWED_TAGS: ["h3", "h4", "p", "br", "hr", "em", "strong",
        "ul", "ol", "li", "blockquote", "code", "pre", "table", "thead", "tbody", "tr", "th", "td"],
      ALLOWED_ATTR: [],
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
    });
  },

  // -------------------------------------------------------------
  // RADAR Y WEBSOCKETS
  // -------------------------------------------------------------
  montarRadarD3() {
    const contenedor = document.getElementById("lienzo-orbital");
    if (!contenedor) return;

    this.sistemaOrbitalD3 = new SistemaSolar("lienzo-orbital", {
      ancho: 500,
      alto: 500,
      alSeleccionarPlaneta: (p) => {
        this.fichaParticipante = p;
      }
    });

    if (this.salaActual) {
      this.actualizarRadar();
    }
  },

  actualizarRadar() {
    if (!this.sistemaOrbitalD3 || !this.salaActual) return;
    const participantesLista = Object.values(this.salaActual.participantes || {});
    this.sistemaOrbitalD3.actualizar(participantesLista, this.usuario?.id);
  },

  procesarEventoWs(tipo, datos) {
    if (tipo.startsWith("rtc_")) {
      this.procesarEventoLlamada(tipo, datos);
      return;
    }
    if (tipo === "sala_actualizada") {
      if (this.salaActual?.codigo === datos.codigo) {
        this.salaActual = datos;
        this.actualizarRadar();
      }
    } else if (tipo === "participante_ingreso") {
      if (this.salaActual) {
        const esNuevo = !this.salaActual.participantes[datos.participante.id];
        if (esNuevo && this.sistemaOrbitalD3) {
          this.sistemaOrbitalD3.anunciarLlegada(datos.participante.id);
        }
        this.salaActual.participantes[datos.participante.id] = datos.participante;
        this.salaActual.indice_equilibrio = datos.indice_equilibrio;
        this.actualizarRadar();
      }
    } else if (tipo === "invitacion_anfitrion") {
      // Notificación de invitación si va dirigida al usuario
      if (this.usuario && datos.destinatario_id === this.usuario.id) {
        this.invitacionAnfitrionRecibida = datos;
        this.mostrarModalInvitacionAnfitrion = true;
      }
    } else if (tipo === "nuevo_aporte") {
      if (this.salaActual) {
        this.salaActual.transcripcion.push(datos.aporte);
        this.salaActual.indice_equilibrio = datos.indice_equilibrio;
        datos.participantes.forEach(p => {
          this.salaActual.participantes[p.id] = p;
        });
        this.actualizarRadar();
      }
    } else if (tipo === "nuevo_mensaje_chat") {
      if (this.salaActual) {
        this.salaActual.chat_grupal.push(datos.mensaje);
        this.$nextTick(() => {
          const el = document.getElementById("contenedor-mensajes-chat");
          if (el) el.scrollTop = el.scrollHeight;
        });
      }
    } else if (tipo === "agenda_actualizada") {
      if (this.salaActual) {
        this.salaActual.agenda = datos.agenda;
      }
    } else if (tipo === "actualizacion_orbita") {
      if (this.salaActual) {
        datos.participantes.forEach(p => {
          this.salaActual.participantes[p.id] = p;
        });
        this.salaActual.indice_equilibrio = datos.indice_equilibrio;
        this.actualizarRadar();
      }
    } else if (tipo === "cambio_tema") {
      if (this.salaActual) {
        this.salaActual.tema_activo = datos.tema_activo;
        this.salaActual.cerrada = datos.cerrada;
        if (datos.cerrada) {
          this.concluirReunion();
        }
      }
    } else if (tipo === "estado_mano") {
      const participante = this.salaActual?.participantes[datos.user_id];
      if (!participante) return;
      const nuevaSolicitud = datos.mano_levantada && !participante.mano_levantada;
      participante.mano_levantada = datos.mano_levantada;
      this.actualizarRadar();
      if (nuevaSolicitud && datos.user_id !== this.usuario?.id && this.vista === "reunion" && !this.bajaEstimulacion) {
        sonarTurno();
      }
    }
  },

  alternarMano() {
    orbitaApi.enviarWs("alternar_mano", {});
  },

  manoLevantada() {
    return this.salaActual?.participantes[this.usuario?.id]?.mano_levantada ?? false;
  },

  mensajeTurnos() {
    const personas = Object.values(this.salaActual?.participantes || {}).filter(p => p.mano_levantada);
    if (!personas.length) return "";
    if (personas.length === 1) {
      const [persona] = personas;
      return persona.id === this.usuario?.id ? "Pediste la palabra." : `${persona.nombre} pide la palabra.`;
    }
    return `${enumerarPersonas.format(personas.map(p => p.nombre))} piden la palabra.`;
  },

  entrarAReunion() {
    if (!this.permitirAccesoConConexion()) return;
    try {
      if (window.AudioContext) {
        audioTurno ??= new AudioContext();
        void audioTurno.resume().catch(() => {});
      }
    } catch {
      // El indicador visual sigue disponible sin Web Audio.
    }
    this.navegarA("reunion");
  },

  async avanzarTema() {
    if (!this.salaActual) return;
    try {
      await orbitaApi.avanzarSiguienteTema(this.salaActual.codigo);
    } catch (err) {
      this.mostrarAviso(`No se pudo avanzar al siguiente tema. ${err.message}`, "error");
    }
  },

  async concluirReunion() {
    if (!this.salaActual || this.cargandoMinuta) return;
    this.cargandoMinuta = true;
    this.errorMinuta = "";
    this.minutaGeneradaMarkdown = "";
    this.fuenteMinuta = null;
    this.navegarA("minuta");

    try {
      const res = await orbitaApi.generarMinuta(this.salaActual.codigo);
      this.minutaGeneradaMarkdown = res.minuta;
      this.fuenteMinuta = res.fuente;
    } catch (err) {
      this.errorMinuta = err.message || "No se pudo preparar el acta.";
    } finally {
      this.cargandoMinuta = false;
    }
  },

  copiarMinuta() {
    return this.copiarConAviso(this.minutaGeneradaMarkdown, "Acta copiada.");
  },
};
