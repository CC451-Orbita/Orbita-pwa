/**
 * base.js — Arranque, sesión guardada y navegación entre pantallas.
 */
import { orbitaApi } from "../api.js";
import { dibujarIconos } from "../iconos.js";

export default {
  async init() {
    window.addEventListener("orbita:sesion-vencida", () => this.limpiarSesion("auth"));
    this.cargarPreferenciasAccesibilidad();
    this.inicializarReconocimientoVoz();
    this.$nextTick(() => {
      dibujarIconos();
    });
    await this.cargarSesion();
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
      alert(error.message);
    }
  },

  navegarA(nuevaVista) {
    this.vista = nuevaVista;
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
