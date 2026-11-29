/** Subtítulos compartidos de la pista local que cada participante autoriza. */
import capturaUrl from "./captura-voz.worklet.js?url&no-inline";
import { orbitaApi } from "../api.js";

const FRECUENCIA = 16_000;
let sesionVoz = null;

export function estadoInicialTranscripcion() {
  return {
    vozSegmentos: [],
    vozHabilitada: null,
    vozAutorizada: false,
    vozCerrada: false,
    vozCargando: false,
    vozCambiandoPermiso: false,
    vozRetiroPendiente: false,
    vozCapturando: false,
    vozPreparando: false,
    vozError: "",
    vozOmisiones: false,
  };
}

function codificarWav(pcm) {
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const vista = new DataView(bytes.buffer);
  const escribir = (offset, texto) => {
    for (let i = 0; i < texto.length; i++) bytes[offset + i] = texto.charCodeAt(i);
  };
  escribir(0, "RIFF");
  vista.setUint32(4, bytes.length - 8, true);
  escribir(8, "WAVEfmt ");
  vista.setUint32(16, 16, true);
  vista.setUint16(20, 1, true);
  vista.setUint16(22, 1, true);
  vista.setUint32(24, FRECUENCIA, true);
  vista.setUint32(28, FRECUENCIA * 2, true);
  vista.setUint16(32, 2, true);
  vista.setUint16(34, 16, true);
  escribir(36, "data");
  vista.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) vista.setInt16(44 + i * 2, pcm[i], true);
  return new Blob([bytes], { type: "audio/wav" });
}

async function pedirVoz(ruta, opciones = {}) {
  const res = await orbitaApi.peticion(ruta, { cache: "no-store", signal: AbortSignal.timeout(10_000), ...opciones });
  if (res.ok) return res.json();
  const datos = await res.json().catch(() => null);
  const error = new Error(typeof datos?.detail === "string" ? datos.detail : "No se pudo completar la solicitud de transcripción.");
  error.estado = res.status;
  throw error;
}

class SesionVoz {
  constructor(app, codigo) {
    this.app = app;
    this.codigo = codigo;
    this.ruta = `/api/salas/${encodeURIComponent(codigo)}/voz`;
    this.contexto = null;
    this.modulo = null;
    this.pista = null;
    this.preparandoPista = null;
    this.grafo = null;
    this.volcando = new Set();
    this.pendiente = null;
    this.envio = null;
  }

  vigente() {
    return sesionVoz === this && this.app.vista === "reunion" && this.app.salaActual?.codigo === this.codigo;
  }

  permiteCapturar() {
    return this.vigente() && this.app.vozAutorizada && !this.app.vozRetiroPendiente
      && !this.app.vozCerrada && !this.app.salaActual?.cerrada;
  }

  // Se llama antes de un await desde el botón de autorización o del micrófono.
  prepararContexto() {
    if (!window.isSecureContext || !window.AudioContext || !window.AudioWorkletNode) {
      this.app.vozError = "Este navegador necesita un contexto seguro y compatibilidad con AudioWorklet para transcribir.";
      return false;
    }
    try {
      this.contexto ??= new AudioContext();
      if (this.contexto.sampleRate < FRECUENCIA) throw new Error("Frecuencia de audio insuficiente");
      const contexto = this.contexto;
      void contexto.resume().then(() => this.iniciarCaptura()).catch(() => {
        if (this.vigente() && this.contexto === contexto) {
          this.app.vozError = "El navegador bloqueó la captura. Usa «Reanudar captura» para volver a intentarlo.";
        }
      });
      return true;
    } catch {
      this.app.vozError = "No se pudo preparar la captura del micrófono para transcribir.";
      this.cerrarAudio();
      return false;
    }
  }

  ponerPista(pista, volcar = false) {
    if (this.pista !== pista) {
      this.finalizarGrafo(volcar);
      this.pista = pista;
    }
    void this.iniciarCaptura();
  }

  async iniciarCaptura() {
    const { pista, contexto } = this;
    if (!this.permiteCapturar() || pista?.readyState !== "live" || contexto?.state !== "running"
        || this.grafo || this.preparandoPista === pista) return;
    this.preparandoPista = pista;
    this.app.vozPreparando = true;
    try {
      this.modulo ??= contexto.audioWorklet.addModule(capturaUrl);
      await this.modulo;
      if (!this.permiteCapturar() || this.pista !== pista || this.contexto !== contexto || pista.readyState !== "live") return;
      const fuente = contexto.createMediaStreamSource(new MediaStream([pista]));
      const procesador = new AudioWorkletNode(contexto, "orbita-captura-voz", {
        channelCount: 1,
        channelCountMode: "explicit",
      });
      const grafo = { fuente, procesador, temporizador: null };
      procesador.port.onmessage = ({ data }) => {
        if (data === null) this.liberarGrafo(grafo);
        else if ((this.grafo === grafo || this.volcando.has(grafo)) && this.permiteCapturar()) this.encolar(data);
      };
      procesador.onprocessorerror = () => {
        if (!this.vigente() || this.grafo !== grafo) return;
        this.finalizarGrafo(false);
        this.app.vozError = "Se interrumpió la captura. Pulsa «Reanudar captura» para continuar.";
      };
      this.grafo = grafo;
      fuente.connect(procesador);
      procesador.connect(contexto.destination);
      this.app.vozError = "";
      this.app.vozCapturando = true;
    } catch {
      if (this.vigente() && this.contexto === contexto && this.pista === pista) {
        this.modulo = null;
        this.finalizarGrafo(false);
        this.app.vozError = "No se pudo iniciar la captura. Usa «Reanudar captura» para intentarlo otra vez.";
      }
    } finally {
      if (this.preparandoPista === pista) {
        this.preparandoPista = null;
        if (this.vigente()) this.app.vozPreparando = false;
      }
    }
  }

  finalizarGrafo(volcar) {
    const grafo = this.grafo;
    if (!grafo) return;
    this.grafo = null;
    this.app.vozCapturando = false;
    grafo.fuente.disconnect();
    if (volcar && this.permiteCapturar()) {
      this.volcando.add(grafo);
      grafo.procesador.port.postMessage("volcar");
      grafo.temporizador = window.setTimeout(() => this.liberarGrafo(grafo), 400);
    } else {
      this.liberarGrafo(grafo);
    }
  }

  liberarGrafo(grafo) {
    this.volcando.delete(grafo);
    window.clearTimeout(grafo.temporizador);
    grafo.procesador.disconnect();
    grafo.procesador.port.close();
  }

  cerrarAudio() {
    this.finalizarGrafo(false);
    for (const grafo of this.volcando) this.liberarGrafo(grafo);
    this.pendiente = null;
    this.envio?.abort();
    this.envio = null;
    const contexto = this.contexto;
    this.contexto = null;
    this.modulo = null;
    this.preparandoPista = null;
    this.app.vozPreparando = false;
    if (contexto && contexto.state !== "closed") void contexto.close().catch(() => {});
  }

  encolar({ pcm, muestrasDesdeInicio }) {
    const lote = {
      id: crypto.randomUUID(),
      inicio: Math.round(Date.now() - muestrasDesdeInicio / FRECUENCIA * 1_000),
      audio: codificarWav(pcm),
    };
    if (this.pendiente) this.app.vozOmisiones = true;
    this.pendiente = lote;
    if (!this.envio) void this.enviarPendiente();
  }

  async enviarPendiente() {
    if (!this.permiteCapturar() || !this.pendiente || this.envio) return;
    const lote = this.pendiente;
    this.pendiente = null;
    const controlador = new AbortController();
    this.envio = controlador;
    const limite = window.setTimeout(() => controlador.abort(), 30_000);
    const activo = () => this.envio === controlador && this.permiteCapturar();
    const enviar = () => pedirVoz(`${this.ruta}/segmentos`, {
      method: "POST",
      headers: {
        "Content-Type": "audio/wav",
        "X-Orbita-Id": lote.id,
        "X-Orbita-Inicio-Ms": String(lote.inicio),
      },
      body: lote.audio,
      signal: controlador.signal,
    });
    try {
      let datos;
      try {
        datos = await enviar();
      } catch (error) {
        if (error.estado !== 429 || !activo()) throw error;
        await new Promise(resolver => window.setTimeout(resolver, 1_000));
        if (!activo() || controlador.signal.aborted) return;
        datos = await enviar();
      }
      if (!activo()) return;
      if (datos.segmento) this.app.recibirSegmentoVoz(datos.segmento);
      this.app.vozError = "";
    } catch (error) {
      if (!activo()) return;
      if (error.estado === 403) {
        this.app.vozAutorizada = false;
        this.cerrarAudio();
      }
      this.app.vozOmisiones = true;
      if (error.estado === 409) {
        this.cerrarAudio();
        void pedirVoz(this.ruta).then(estado => {
          if (this.vigente()) this.app.aplicarEstadoVoz(estado);
        }).catch(() => {});
      }
      this.app.vozError = error.estado ? error.message : "No se pudo transcribir un fragmento. Comprueba tu conexión.";
    } finally {
      window.clearTimeout(limite);
      if (this.envio === controlador) {
        this.envio = null;
        void this.enviarPendiente();
      }
    }
  }
}

export default {
  async cargarEstadoVoz() {
    const codigo = this.salaActual?.codigo;
    if (!codigo || this.vista !== "reunion" || sesionVoz?.codigo === codigo) return;
    this.detenerVoz();
    const sesion = new SesionVoz(this, codigo);
    sesionVoz = sesion;
    this.sincronizarSegmentosVoz(this.salaActual.voz_segmentos);
    this.vozCargando = true;
    try {
      const estado = await pedirVoz(sesion.ruta);
      if (sesion.vigente()) this.aplicarEstadoVoz(estado);
    } catch (error) {
      if (sesion.vigente()) {
        this.vozError = error.message;
        sesionVoz = null;
      }
    } finally {
      if (sesion.vigente() || (!sesionVoz && this.salaActual?.codigo === codigo)) this.vozCargando = false;
    }
  },

  aplicarEstadoVoz(estado) {
    this.vozHabilitada = estado.habilitada;
    this.vozAutorizada = estado.autorizada;
    this.vozCerrada = Boolean(estado.cerrada);
    this.sincronizarSegmentosVoz(estado.segmentos);
  },

  prepararCapturaVoz() {
    if (sesionVoz?.permiteCapturar()) sesionVoz.prepararContexto();
  },

  actualizarPistaVoz(pista, volcar = false) {
    sesionVoz?.ponerPista(pista, volcar);
  },

  detenerVoz() {
    const anterior = sesionVoz;
    sesionVoz = null;
    anterior?.cerrarAudio();
    Object.assign(this, estadoInicialTranscripcion());
  },

  async cambiarAutorizacionVoz() {
    const sesion = sesionVoz;
    if (!sesion?.vigente() || this.vozCambiandoPermiso) return;
    const permitir = !this.vozAutorizada;
    this.vozError = "";
    if (permitir && !sesion.prepararContexto()) return;
    if (!permitir) {
      this.vozRetiroPendiente = true;
      sesion.cerrarAudio();
    }
    this.vozCambiandoPermiso = true;
    try {
      const estado = await pedirVoz(`${sesion.ruta}/consentimiento`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permitir }),
      });
      if (!sesion.vigente()) return;
      this.aplicarEstadoVoz(estado);
      this.vozRetiroPendiente = false;
      if (permitir && this.vozAutorizada) sesion.ponerPista(this.pistaMicrofonoLocal());
    } catch (error) {
      if (sesion.vigente()) {
        this.vozError = permitir ? error.message : "La captura se detuvo aquí, pero el servidor aún no confirmó el retiro. Inténtalo de nuevo.";
        if (permitir) sesion.cerrarAudio();
      }
    } finally {
      if (sesion.vigente()) this.vozCambiandoPermiso = false;
    }
  },

  recibirSegmentoVoz(segmento) {
    if (sesionVoz?.vigente()) this.sincronizarSegmentosVoz([segmento]);
  },

  sincronizarSegmentosVoz(segmentos = []) {
    if (!sesionVoz?.vigente() || !segmentos?.length) return;
    const porId = new Map(this.vozSegmentos.map(segmento => [segmento.id, segmento]));
    for (const segmento of segmentos) porId.set(segmento.id, segmento);
    const registro = this.$refs?.registroVoz;
    const seguirUltimo = registro && registro.scrollHeight - registro.scrollTop - registro.clientHeight < 40;
    this.vozSegmentos = [...porId.values()].sort((a, b) => a.inicio_ms - b.inicio_ms || a.id.localeCompare(b.id));
    if (seguirUltimo) this.$nextTick(() => { registro.scrollTop = registro.scrollHeight; });
  },

  marcaVoz(ms) {
    const segundos = Math.max(0, Math.floor(ms / 1000));
    const relleno = num => String(num).padStart(2, "0");
    return `${relleno(Math.floor(segundos / 60))}:${relleno(segundos % 60)}`;
  },
};
