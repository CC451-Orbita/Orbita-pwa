/** Avisos no modales y copia al portapapeles desde las pantallas de Órbita. */

function copiarPorSeleccion(texto) {
  const campo = document.createElement("textarea");
  const focoAnterior = document.activeElement;
  const seleccion = window.getSelection();
  const rangos = [];
  for (let i = 0; seleccion && i < seleccion.rangeCount; i++) {
    rangos.push(seleccion.getRangeAt(i).cloneRange());
  }

  campo.value = texto;
  campo.readOnly = true;
  campo.tabIndex = -1;
  campo.className = "sr-only";
  document.body.append(campo);
  try {
    campo.focus({ preventScroll: true });
    campo.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    campo.remove();
    focoAnterior?.focus({ preventScroll: true });
    if (rangos.length) {
      seleccion.removeAllRanges();
      rangos.forEach(rango => seleccion.addRange(rango));
    }
  }
}

export default {
  mostrarAviso(mensaje, tipo = "exito", textoParaCopiar = "") {
    this.cerrarAviso();
    this.aviso = { id: ++this.secuenciaAviso, mensaje, tipo, textoParaCopiar };
    if (tipo === "exito") {
      this.temporizadorAviso = window.setTimeout(() => this.cerrarAviso(), 5500);
    }
  },

  cerrarAviso() {
    window.clearTimeout(this.temporizadorAviso);
    this.temporizadorAviso = null;
    this.aviso = null;
  },

  async copiarConAviso(texto, mensaje) {
    if (!texto) return;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(texto);
        this.mostrarAviso(mensaje);
        return;
      } catch {
        // Algunos navegadores restringen el acceso al portapapeles.
      }
    }
    if (copiarPorSeleccion(texto)) {
      this.mostrarAviso(mensaje);
    } else {
      this.mostrarAviso("No se pudo copiar automáticamente. Selecciona y copia el texto.", "error", texto);
    }
  },
};
