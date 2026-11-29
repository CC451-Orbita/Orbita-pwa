/**
 * accesibilidad.js — Preferencias del centro de accesibilidad.
 */

export default {
  // Accesibilidad
  cargarPreferenciasAccesibilidad() {
    this.altoContraste = localStorage.getItem("orbita_acc_contraste") === "true";
    this.bajaEstimulacion = localStorage.getItem("orbita_acc_estimulacion") === "true";
    this.textoGrande = localStorage.getItem("orbita_acc_texto") === "true";
    this.fuenteAccesible = localStorage.getItem("orbita_acc_fuente") === "true";
    this.aplicarClasesAccesibilidad();
  },

  alternarAltoContraste() {
    this.altoContraste = !this.altoContraste;
    localStorage.setItem("orbita_acc_contraste", this.altoContraste);
    this.aplicarClasesAccesibilidad();
  },

  alternarBajaEstimulacion() {
    this.bajaEstimulacion = !this.bajaEstimulacion;
    localStorage.setItem("orbita_acc_estimulacion", this.bajaEstimulacion);
    this.aplicarClasesAccesibilidad();
  },

  alternarTextoGrande() {
    this.textoGrande = !this.textoGrande;
    localStorage.setItem("orbita_acc_texto", this.textoGrande);
    this.aplicarClasesAccesibilidad();
  },

  alternarFuenteAccesible() {
    this.fuenteAccesible = !this.fuenteAccesible;
    localStorage.setItem("orbita_acc_fuente", this.fuenteAccesible);
    this.aplicarClasesAccesibilidad();
  },

  aplicarClasesAccesibilidad() {
    document.body.classList.toggle("alto-contraste", this.altoContraste);
    document.body.classList.toggle("baja-estimulacion", this.bajaEstimulacion);
    document.body.classList.toggle("texto-grande", this.textoGrande);
    document.body.classList.toggle("fuente-accesible", this.fuenteAccesible);
    if (this.sistemaOrbitalD3) {
      this.sistemaOrbitalD3.rotar = !this.bajaEstimulacion;
    }
  },
};
