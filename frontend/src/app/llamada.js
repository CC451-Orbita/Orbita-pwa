/** Llamada WebRTC de una sala. El WebSocket autenticado solo transporta señalización. */
import { orbitaApi } from "../api.js";

const TIPOS = ["audio", "video"];
const ENTORNO = import.meta.env || {};
let llamada = null;

export function estadoInicialLlamada() {
  return {
    llamadaDisponible: false,
    mediosRemotos: [],
    activandoMic: false,
    activandoCam: false,
    mensajeLlamada: "",
    estadoLlamada: "",
  };
}

async function servidoresIce() {
  const urls = (ENTORNO.VITE_WEBRTC_STUN_URLS || "").split(",")
    .map(url => url.trim()).filter(url => /^stuns?:/i.test(url));
  const configuracion = urls.length ? [{ urls }] : [];
  const ruta = ENTORNO.VITE_WEBRTC_ICE_ENDPOINT || "/api/rtc/ice";
  if (ruta) {
    const destino = new URL(ruta, window.location.origin);
    if (destino.origin !== window.location.origin) throw new Error("El servidor ICE debe usar el mismo origen que la sala.");
    const res = await fetch(destino, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error("No se pudo cargar la configuración de audio y video.");
    const { iceServers } = await res.json();
    if (!Array.isArray(iceServers)) throw new Error("No se pudo cargar la configuración de audio y video.");
    configuracion.push(...iceServers);
  }
  return configuracion;
}

function mensajeDispositivo(error, tipo) {
  const dispositivo = tipo === "audio" ? "el micrófono" : "la cámara";
  if (error.name === "NotAllowedError" || error.name === "SecurityError") {
    return `No hay permiso para usar ${dispositivo}. Si no aparece la solicitud, revisa los permisos de este sitio y los de tu navegador en los ajustes del dispositivo. Luego, inténtalo de nuevo.`;
  }
  if (error.name === "NotFoundError") return `No se encontró ${dispositivo}. Comprueba que esté conectado e inténtalo otra vez.`;
  if (error.name === "NotReadableError") return `No se pudo abrir ${dispositivo}. Comprueba si otra aplicación lo está usando.`;
  return `No se pudo activar ${dispositivo}. Inténtalo otra vez.`;
}

function pistaActiva(flujo) {
  return flujo.getTracks().some(pista => !pista.muted && pista.readyState === "live");
}

class LlamadaSala {
  constructor(app, socket) {
    this.app = app;
    this.usuario = app.usuario.id;
    this.socket = socket;
    this.pares = new Map();
    this.pistas = { audio: null, video: null };
    this.vistaPrevia = new MediaStream();
    this.servidores = [];
    this.presentada = false;
    this.abrir = () => this.presentarse();
    this.cerrar = () => {
      if (llamada !== this) return;
      app.terminarLlamada();
      app.mensajeLlamada = "Se perdió la conexión con la sala. Vuelve a entrar para usar audio y video.";
    };
  }

  async iniciar() {
    this.socket.addEventListener("close", this.cerrar, { once: true });
    try {
      this.servidores = await servidoresIce();
    } catch (error) {
      if (llamada !== this) return;
      this.app.mensajeLlamada = error.message || "No se pudo configurar la llamada.";
    }
    if (llamada !== this) return;
    if (this.socket.readyState === WebSocket.OPEN) this.presentarse();
    else if (this.socket.readyState === WebSocket.CONNECTING) {
      this.socket.addEventListener("open", this.abrir, { once: true });
    } else {
      this.cerrar();
    }
  }

  enviar(tipo, datos) {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify({ tipo, datos }));
    }
  }

  presentarse() {
    this.presentada = true;
    this.enviar("rtc_presencia", { disponible: true });
    this.enviar("rtc_listar", {});
  }

  detener() {
    this.socket.removeEventListener("open", this.abrir);
    this.socket.removeEventListener("close", this.cerrar);
    if (this.presentada) this.enviar("rtc_presencia", { disponible: false });
    for (const par of this.pares.values()) par.pc.close();
    this.pares.clear();
    for (const pista of Object.values(this.pistas)) pista?.stop();
  }

  actualizarEstado() {
    const pares = Array.from(this.pares.values());
    const conectados = pares.filter(par => par.pc.connectionState === "connected").length;
    const conFallas = pares.some(par => ["disconnected", "failed"].includes(par.pc.connectionState));
    this.app.estadoLlamada = conFallas
      ? "Se interrumpió una conexión de audio y video. Comprueba la red."
      : conectados
        ? `Conexión de audio y video lista con ${conectados} ${conectados === 1 ? "persona" : "personas"}.`
        : pares.length
          ? "Conectando audio y video…"
          : "Esperando que otra persona entre a la reunión.";
  }

  seguro(par) {
    return llamada === this && this.pares.get(par.id) === par;
  }

  señal(par, campo, valor) {
    if (this.seguro(par)) this.enviar("rtc_senal", { destinatario_id: par.id, [campo]: valor });
  }

  crearPar(id) {
    const pc = new RTCPeerConnection({ iceServers: this.servidores });
    const par = {
      id, pc, emisores: {},
      remota: { audio: new MediaStream(), video: new MediaStream() },
      elementoAudio: null,
      candidatos: [], cola: Promise.resolve(), intentoIce: false,
    };
    this.pares.set(id, par);
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) this.señal(par, "candidato", candidate.toJSON());
    };
    pc.ontrack = ({ track }) => {
      if (!this.seguro(par)) return;
      const flujo = par.remota[track.kind];
      if (!flujo) return;
      for (const anterior of flujo.getTracks()) flujo.removeTrack(anterior);
      flujo.addTrack(track);
      this.reflejarMediosRemotos(par);
      for (const evento of ["mute", "unmute", "ended"]) {
        track.addEventListener(evento, () => this.reflejarMediosRemotos(par));
      }
    };
    pc.onconnectionstatechange = () => {
      if (!this.seguro(par)) return;
      this.actualizarEstado();
      // Solo quien crea la oferta inicial solicita una nueva ruta ICE.
      if (pc.connectionState === "failed" && this.usuario < id && !par.intentoIce) {
        par.intentoIce = true;
        this.procesar(par, () => this.ofertar(par, { iceRestart: true }));
      }
    };
    this.actualizarEstado();
    return par;
  }

  reflejarMediosRemotos(par) {
    if (!this.seguro(par)) return;
    const medios = { tieneAudio: pistaActiva(par.remota.audio), tieneVideo: pistaActiva(par.remota.video) };
    const medio = this.app.mediosRemotos.find(item => item.id === par.id);
    if (medio) Object.assign(medio, medios);
    else this.app.mediosRemotos.push({ id: par.id, ...medios, audioBloqueado: false });
    if (medios.tieneAudio && par.elementoAudio?.paused) void this.reproducirAudio(par);
  }

  async reproducirAudio(par) {
    const elemento = par.elementoAudio;
    const medio = this.app.mediosRemotos.find(item => item.id === par.id);
    if (!elemento || !medio?.tieneAudio) return;
    try {
      await elemento.play();
      if (this.seguro(par)) medio.audioBloqueado = false;
    } catch (error) {
      if (this.seguro(par) && error.name === "NotAllowedError" && elemento.paused) {
        medio.audioBloqueado = true;
      }
    }
  }

  quitarPar(id) {
    const par = this.pares.get(id);
    this.pares.delete(id);
    par?.pc.close();
    this.app.mediosRemotos = this.app.mediosRemotos.filter(item => item.id !== id);
    this.actualizarEstado();
  }

  procesar(par, accion) {
    par.cola = par.cola.then(() => {
      if (this.seguro(par)) return accion();
    }).catch(() => {
      if (this.seguro(par)) this.app.mensajeLlamada = "No se pudo establecer una conexión de audio y video.";
    });
  }

  async ofertar(par, opciones) {
    const oferta = await par.pc.createOffer(opciones);
    if (!this.seguro(par)) return;
    await par.pc.setLocalDescription(oferta);
    this.señal(par, "descripcion", par.pc.localDescription.toJSON());
  }

  anunciarPar(id) {
    if (id === this.usuario || this.pares.has(id)) return;
    const par = this.crearPar(id);
    // Ambos conocen los mismos identificadores. Solo una persona abre la
    // negociación y cada tipo de medio conserva un emisor durante la llamada.
    if (this.usuario < id) {
      for (const tipo of TIPOS) {
        par.emisores[tipo] = par.pc.addTransceiver(this.pistas[tipo] || tipo, { direction: "sendrecv" }).sender;
      }
      this.procesar(par, () => this.ofertar(par));
    }
  }

  recibirSeñal({ remitente_id: id, descripcion, candidato }) {
    if (id === this.usuario) return;
    this.anunciarPar(id);
    const par = this.pares.get(id);
    this.procesar(par, async () => {
      const { pc } = par;
      if (descripcion) {
        const tipoEsperado = this.usuario < id ? "answer" : "offer";
        if (descripcion.type !== tipoEsperado) return;
        await pc.setRemoteDescription(descripcion);
        for (const pendiente of par.candidatos.splice(0)) {
          await pc.addIceCandidate(pendiente).catch(() => {});
        }
        if (descripcion.type === "offer" && this.seguro(par)) {
          for (const transceptor of pc.getTransceivers()) {
            const tipo = transceptor.receiver.track.kind;
            if (!TIPOS.includes(tipo) || par.emisores[tipo]) continue;
            transceptor.direction = "sendrecv";
            par.emisores[tipo] = transceptor.sender;
            await transceptor.sender.replaceTrack(this.pistas[tipo]);
          }
          await pc.setLocalDescription();
          this.señal(par, "descripcion", pc.localDescription.toJSON());
        }
      } else if (candidato) {
        if (pc.remoteDescription) await pc.addIceCandidate(candidato);
        else if (par.candidatos.length < 64) par.candidatos.push(candidato);
      }
    });
  }

  async alternarPista(tipo) {
    const campoActivo = tipo === "audio" ? "micActivo" : "camActiva";
    const campoCarga = tipo === "audio" ? "activandoMic" : "activandoCam";
    if (!this.app.llamadaDisponible || this.app[campoCarga]) return;
    this.app.mensajeLlamada = "";
    if (this.pistas[tipo]) {
      this.apagarPista(tipo, campoActivo);
      return;
    }
    this.app[campoCarga] = true;
    try {
      const restricciones = tipo === "audio"
        ? { audio: true }
        : { video: { width: { ideal: 640, max: 1280 }, height: { ideal: 360, max: 720 } } };
      const flujo = await navigator.mediaDevices.getUserMedia(restricciones);
      const pista = flujo.getTracks()[0];
      if (llamada !== this) {
        flujo.getTracks().forEach(track => track.stop());
        return;
      }
      if (!pista) throw new DOMException("Pista no disponible", "NotFoundError");
      this.pistas[tipo] = pista;
      if (tipo === "video") this.vistaPrevia.addTrack(pista);
      this.app[campoActivo] = true;
      this.reemplazarPista(tipo, pista);
      if (tipo === "audio") this.app.actualizarPistaVoz(pista);
      pista.addEventListener("ended", () => {
        if (llamada !== this || this.pistas[tipo] !== pista) return;
        this.apagarPista(tipo, campoActivo);
        this.app.mensajeLlamada = tipo === "audio" ? "El micrófono se desconectó." : "La cámara se desconectó.";
      });
    } catch (error) {
      if (llamada === this) this.app.mensajeLlamada = mensajeDispositivo(error, tipo);
    } finally {
      if (llamada === this) this.app[campoCarga] = false;
    }
  }

  apagarPista(tipo, campoActivo) {
    const pista = this.pistas[tipo];
    if (tipo === "audio") this.app.actualizarPistaVoz(null, true);
    pista.stop();
    if (tipo === "video") this.vistaPrevia.removeTrack(pista);
    this.pistas[tipo] = null;
    this.app[campoActivo] = false;
    this.reemplazarPista(tipo, null);
  }

  reemplazarPista(tipo, pista) {
    for (const par of this.pares.values()) {
      par.emisores[tipo]?.replaceTrack(pista).catch(() => {
        if (this.seguro(par) && this.pistas[tipo] === pista) {
          this.app.mensajeLlamada = "El dispositivo está activo, pero uno de los participantes no puede recibirlo.";
        }
      });
    }
  }
}

export default {
  iniciarLlamada() {
    if (llamada || !this.usuario) return;
    if (!window.isSecureContext) {
      this.mensajeLlamada = "Esta conexión usa HTTP. Abre Órbita mediante HTTPS para activar el micrófono y la cámara.";
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      this.mensajeLlamada = "Este navegador no admite la llamada. Abre Órbita en otro navegador para usar el micrófono y la cámara.";
      return;
    }
    const socket = orbitaApi.ws;
    if (!socket || socket.readyState > WebSocket.OPEN) {
      this.mensajeLlamada = "La conexión con la sala no está disponible. Vuelve a entrar para usar audio y video.";
      return;
    }
    this.estadoLlamada = "Preparando audio y video…";
    llamada = new LlamadaSala(this, socket);
    void llamada.iniciar();
  },

  terminarLlamada() {
    const anterior = llamada;
    llamada = null;
    this.detenerVoz();
    anterior?.detener();
    Object.assign(this, estadoInicialLlamada(), { micActivo: false, camActiva: false });
  },

  procesarEventoLlamada(tipo, datos) {
    if (!llamada) return;
    if (tipo === "rtc_error") {
      this.terminarLlamada();
      this.mensajeLlamada = datos.mensaje;
      return;
    }
    try {
      if (tipo === "rtc_participantes") {
        this.llamadaDisponible = true;
        datos.usuarios.forEach(id => llamada.anunciarPar(id));
        llamada.actualizarEstado();
      } else if (tipo === "rtc_presencia") {
        if (datos.disponible) llamada.anunciarPar(datos.usuario_id);
        else llamada.quitarPar(datos.usuario_id);
      } else if (tipo === "rtc_senal") {
        llamada.recibirSeñal(datos);
      }
    } catch {
      this.mensajeLlamada = "No se pudo establecer una conexión de audio y video.";
    }
  },

  alternarMic() {
    this.reproducirAudiosPendientes();
    if (llamada && !this.micActivo) this.prepararCapturaVoz();
    return llamada?.alternarPista("audio");
  },

  pistaMicrofonoLocal() {
    return llamada?.pistas.audio || null;
  },

  alternarCam() {
    return llamada?.alternarPista("video");
  },

  mostrarVistaPrevia(elemento, visible) {
    const flujo = visible ? llamada?.vistaPrevia || null : null;
    if (elemento.srcObject !== flujo) elemento.srcObject = flujo;
  },

  conectarMedioRemoto(elemento, id, tipo) {
    const par = llamada?.pares.get(id);
    if (!par) return;
    elemento.srcObject = par.remota[tipo];
    if (tipo === "audio") {
      par.elementoAudio = elemento;
      void llamada.reproducirAudio(par);
    }
  },

  reproducirAudiosPendientes() {
    if (!llamada) return;
    for (const par of llamada.pares.values()) {
      if (par.elementoAudio?.paused) void llamada.reproducirAudio(par);
    }
  },
};
