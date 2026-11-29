/**
 * base.js — Arranque, sesión guardada y navegación entre pantallas.
 */
import { dibujarIconos } from "../iconos.js";

export default {
  async init() {
    this.cargarUsuarioGuardado();
    this.cargarPreferenciasAccesibilidad();
    this.inicializarReconocimientoVoz();
    this.$nextTick(() => {
      dibujarIconos();
    });
  },

  cargarUsuarioGuardado() {
    const u = localStorage.getItem("orbita_usuario_v3");
    if (u) {
      try {
        this.usuario = JSON.parse(u);
        this.vista = "salas";
        this.cargarMisReuniones();
      } catch (_) {}
    }
  },

  guardarUsuarioLocal() {
    if (this.usuario) {
      localStorage.setItem("orbita_usuario_v3", JSON.stringify(this.usuario));
    }
  },

  cerrarSesion() {
    this.usuario = null;
    localStorage.removeItem("orbita_usuario_v3");
    this.vista = "bienvenida";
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
