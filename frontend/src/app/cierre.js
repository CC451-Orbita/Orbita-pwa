/** Cierre oficial de la sala, acta del equipo y devolución individual. */
import { marked } from "marked";
import DOMPurify from "dompurify";
import { orbitaApi } from "../api.js";

function renderizarMarkdown(markdown) {
  const html = marked.parse(markdown, {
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
}

export function estadoInicialCierre() {
  return {
    cerrandoReunion: false,
    estadoActa: null,
    minutaGuardada: "",
    borradorActa: "",
    fuenteActa: null,
    operacionActa: "",
    errorActa: "",
    registroCierre: null,
    cargandoRegistroCierre: false,
    errorRegistroCierre: "",
    estadoDevolucion: null,
    devolucionMarkdown: "",
    fuenteDevolucion: null,
    cargandoDevolucion: false,
    errorDevolucion: "",
  };
}

let solicitudActa = 0;
let solicitudDevolucion = 0;
let solicitudRegistroCierre = 0;

export default {
  restablecerCierre() {
    solicitudActa++;
    solicitudDevolucion++;
    solicitudRegistroCierre++;
    Object.assign(this, estadoInicialCierre());
  },

  pedirCierreReunion() {
    if (!this.esAnfitrion() || this.salaActual?.cerrada || this.cerrandoReunion) return;
    this.$refs.confirmarCierre.showModal();
  },

  async cerrarReunion() {
    const codigo = this.salaActual?.codigo;
    if (!codigo || !this.esAnfitrion() || this.cerrandoReunion) return;
    this.cerrandoReunion = true;
    try {
      await orbitaApi.cerrarReunion(codigo);
      if (this.salaActual?.codigo === codigo) {
        this.salaActual.cerrada = true;
        if (this.vista === "reunion") this.mostrarCierre(true);
      }
    } catch (error) {
      if (this.vista === "reunion" && this.salaActual?.codigo === codigo) {
        this.$refs.confirmarCierre.close();
        this.mostrarAviso(error.message, "error");
      }
    } finally {
      if (this.salaActual?.codigo === codigo) this.cerrandoReunion = false;
    }
  },

  mostrarCierre(generar = false) {
    if (!this.salaActual?.cerrada || this.vista === "minuta") return;
    for (const dialogo of [this.$refs.confirmarCierre, this.$refs.editorAporte]) {
      if (dialogo?.open) dialogo.close();
    }
    this.mostrarModalInvitacionAnfitrion = false;
    this.invitacionAnfitrionRecibida = null;
    this.restablecerCierre();
    this.navegarA("minuta");
    this.$nextTick(() => this.$refs.tituloActa?.focus());
    void this.cargarActa(generar);
    if (this.esAnfitrion()) void this.cargarRegistroCierre();
  },

  async operarActa(operacion, solicitar) {
    const codigo = this.salaActual?.codigo;
    if (!codigo || this.vista !== "minuta") return false;
    if (this.operacionActa && !(this.operacionActa === "consultar" && operacion === "consultar")) return false;

    const actual = ++solicitudActa;
    this.operacionActa = operacion;
    this.errorActa = "";
    try {
      const resultado = await solicitar(codigo);
      if (actual !== solicitudActa) return false;
      const editando = this.estadoActa === "borrador" && this.borradorActa !== this.minutaGuardada;
      this.estadoActa = resultado.estado;
      this.minutaGuardada = resultado.minuta ?? "";
      this.fuenteActa = resultado.fuente;
      if (!(editando && operacion === "consultar" && resultado.estado === "borrador")) {
        this.borradorActa = this.minutaGuardada;
      }
      return true;
    } catch (error) {
      if (actual === solicitudActa) this.errorActa = error.message;
      return false;
    } finally {
      if (actual === solicitudActa) this.operacionActa = "";
    }
  },

  async cargarActa(generar = false) {
    const cargada = await this.operarActa("consultar", codigo => orbitaApi.obtenerActa(codigo));
    if (cargada && generar && this.esAnfitrion() && this.estadoActa === "pendiente") {
      await this.generarActa();
    }
  },

  async cargarRegistroCierre() {
    const codigo = this.salaActual?.codigo;
    if (!codigo || this.vista !== "minuta" || this.cargandoRegistroCierre) return;
    const actual = ++solicitudRegistroCierre;
    this.cargandoRegistroCierre = true;
    this.errorRegistroCierre = "";
    try {
      const sala = await orbitaApi.obtenerSala(codigo);
      if (actual === solicitudRegistroCierre) {
        this.registroCierre = {
          voz: [...sala.voz_segmentos].sort((a, b) => a.inicio_ms - b.inicio_ms),
          aportes: sala.transcripcion,
        };
      }
    } catch (error) {
      if (actual === solicitudRegistroCierre) this.errorRegistroCierre = error.message;
    } finally {
      if (actual === solicitudRegistroCierre) this.cargandoRegistroCierre = false;
    }
  },

  generarActa() {
    return this.operarActa("generar", codigo => orbitaApi.generarActa(codigo));
  },

  async guardarBorradorActa() {
    if (!this.borradorActa.trim()) return;
    const guardada = await this.operarActa("guardar", codigo => orbitaApi.guardarActa(codigo, this.borradorActa));
    if (guardada) this.mostrarAviso("Borrador guardado.");
  },

  publicarActa() {
    if (!this.borradorActa.trim()) return;
    return this.operarActa("publicar", codigo => orbitaApi.publicarActa(codigo, this.borradorActa));
  },

  actaHtml() {
    return renderizarMarkdown(this.estadoActa === "borrador" ? this.borradorActa : this.minutaGuardada);
  },

  copiarActa() {
    return this.copiarConAviso(this.minutaGuardada, "Acta copiada.");
  },

  async cargarDevolucion() {
    const codigo = this.salaActual?.codigo;
    if (!codigo || !this.salaActual.cerrada || this.cargandoDevolucion) return;
    const actual = ++solicitudDevolucion;
    this.cargandoDevolucion = true;
    this.errorDevolucion = "";
    try {
      const respuesta = await orbitaApi.obtenerDevolucion(codigo);
      if (actual !== solicitudDevolucion) return;
      this.estadoDevolucion = respuesta.estado;
      this.devolucionMarkdown = respuesta.devolucion ?? "";
      this.fuenteDevolucion = respuesta.fuente;
    } catch (error) {
      if (actual === solicitudDevolucion) this.errorDevolucion = error.message;
    } finally {
      if (actual === solicitudDevolucion) this.cargandoDevolucion = false;
    }
  },

  devolucionHtml() {
    return renderizarMarkdown(this.devolucionMarkdown);
  },
};
