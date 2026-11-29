/**
 * base.js — Arranque, sesión guardada y navegación entre pantallas.
 */
import { orbitaApi } from "../api.js";
import { dibujarIconos } from "../iconos.js";

export default {
  async init() {
    window.addEventListener("pagehide", () => this.terminarLlamada());
    window.addEventListener("pageshow", evento => {
      if (evento.persisted && this.vista === "reunion") {
        this.iniciarLlamada();
        void this.cargarEstadoVoz();
      }
    });
    window.addEventListener("orbita:sesion-vencida", () => this.limpiarSesion("auth"));
    this.cargarPreferenciasAccesibilidad();
    this.inicializarReconocimientoVoz();
    this.$nextTick(() => {
      dibujarIconos();
    });
    await this.cargarSesion();
    window.addEventListener("hashchange", () => this.abrirEnlaceCompartido());
    await this.abrirEnlaceCompartido();
  },

  async cargarSesion() {
    // La sesión se valida en el servidor al abrir la app.
    localStorage.removeItem("orbita_usuario_v3");
    try {
      this.usuario = await orbitaApi.recuperarSesion();
      if (this.usuario && this.vista === "bienvenida") this.navegarA("salas");
    } catch {
      // La portada sigue disponible al abrir sin conexión.
    }
  },

  limpiarSesion(vista) {
    this.cerrarAviso();
    this.terminarLlamada();
    this.restablecerCierre();
    this.restablecerChatAgente();
    orbitaApi.desconectarWs();
    this.usuario = null;
    this.salaActual = null;
    this.codigoSalaActual = "";
    this.misReuniones = [];
    this.navegarA(vista);
  },

  async cerrarSesion() {
    try {
      await orbitaApi.salir();
      this.limpiarSesion("bienvenida");
    } catch (error) {
      this.mostrarAviso(error.message, "error");
    }
  },

  navegarA(nuevaVista) {
    if (nuevaVista === "espera" && this.salaActual?.cerrada) {
      this.mostrarCierre();
      return;
    }
    if (this.vista === "reunion" && nuevaVista !== "reunion") this.terminarLlamada();
    if (this.vista === "minuta" && nuevaVista !== "minuta") this.restablecerCierre();
    const vistasDeSala = ["espera", "reunion", "minuta"];
    if (vistasDeSala.includes(this.vista) && !vistasDeSala.includes(nuevaVista)) {
      orbitaApi.desconectarWs();
    }
    if (nuevaVista === "reunion" && this.vista !== "reunion") {
      this.vista = nuevaVista;
      this.iniciarLlamada();
      void this.cargarEstadoVoz();
    } else {
      this.vista = nuevaVista;
    }
    if (nuevaVista === "salas") {
      this.cargarMisReuniones();
    }
    this.$nextTick(() => {
      dibujarIconos();
      if (nuevaVista === "reunion" && !this.sistemaOrbitalD3) {
        this.montarRadarD3();
      }
    });
  },
};
