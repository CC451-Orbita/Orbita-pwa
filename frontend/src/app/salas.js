/**
 * salas.js — Crear sala, ingresar, agenda e invitaciones del anfitrión.
 */
import { orbitaApi } from "../api.js";

export default {
  permitirAccesoConConexion() {
    if (navigator.onLine && !this.$store.conexion.sinConexion) return true;
    this.$store.conexion.sinConexion = true;
    this.$nextTick(() => this.$refs.avisoConexion.focus());
    return false;
  },

  // -------------------------------------------------------------
  // CREAR Y CONECTARSE A SALAS
  // -------------------------------------------------------------
  async crearSala(nombre, agendaTexto, estilo) {
    if (!this.permitirAccesoConConexion()) return;
    try {
      const temas = agendaTexto.split("\n").map(t => t.trim()).filter(Boolean);
      const s = await orbitaApi.crearSala(
        nombre,
        temas,
        estilo,
        this.fechaProgramadaInput || "Inmediata"
      );
      this.fechaProgramadaInput = "";
      await this.ingresarASala(s.codigo);
    } catch (err) {
      this.mostrarAviso(`No se pudo crear la sala. ${err.message}`, "error");
    }
  },

  async abrirEnlaceCompartido() {
    const fragmento = window.location.hash;
    const codigo = fragmento.slice(1).toUpperCase();
    if (!/^ORB-[A-Z0-9]{4,12}$/.test(codigo) || this.$store.conexion.sinConexion) return;
    if (!this.usuario) {
      this.modoAuth = "login";
      this.navegarA("auth");
      return;
    }
    if (await this.ingresarASala(codigo) && window.location.hash === fragmento) {
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, "", pathname + search);
    }
  },

  async ingresarASala(codigo) {
    if (!this.permitirAccesoConConexion()) return;
    if (!codigo) {
      this.mostrarAviso("Escribe el código de la sala.", "error");
      return;
    }
    if (!this.usuario) {
      this.navegarA("auth");
      return;
    }
    try {
      const s = await orbitaApi.unirseASala(codigo);
      if (this.salaActual?.codigo !== s.codigo) this.restablecerChatAgente();
      this.salaActual = s;
      this.codigoSalaActual = s.codigo;
      await this.cargarSpeechParaSalaActual();
      orbitaApi.conectarWs(s.codigo, (tipo, datos) => this.procesarEventoWs(tipo, datos));
      this.navegarA("espera");
      return true;
    } catch (err) {
      this.mostrarAviso(`No se pudo ingresar a la sala. ${err.message}`, "error");
    }
  },

  async agregarTema() {
    if (!this.nuevoTemaInput.trim() || !this.salaActual) return;
    try {
      await orbitaApi.agregarTemaAgenda(this.salaActual.codigo, this.nuevoTemaInput.trim());
      this.nuevoTemaInput = "";
      this.mostrarAgregarTema = false;
    } catch (err) {
      this.mostrarAviso(`No se pudo añadir el tema. ${err.message}`, "error");
    }
  },

  // -------------------------------------------------------------
  // INVITAR A PARTICIPAR (EXCLUSIVO DEL ANFITRIÓN)
  // -------------------------------------------------------------
  esAnfitrion() {
    if (!this.salaActual || !this.usuario) return false;
    const part = this.salaActual.participantes[this.usuario.id];
    return part ? part.es_anfitrion : (this.salaActual.anfitrion_id === this.usuario.id);
  },

  async invitarParticipanteSeleccionado(participante) {
    if (!this.esAnfitrion()) {
      this.mostrarAviso("Solo el anfitrión de la sala puede invitar a participar.", "error");
      return;
    }
    try {
      const tema = this.salaActual?.tema_activo?.titulo || "Tema central";
      await orbitaApi.invitarParticipante(
        this.salaActual.codigo,
        participante.id,
        tema
      );
      this.fichaParticipante = null;
      this.mostrarAviso(`Invitación privada enviada a ${participante.nombre}.`);
    } catch (e) {
      this.mostrarAviso(`No se pudo enviar la invitación. ${e.message}`, "error");
    }
  },

  responderInvitacionAnfitrion(aceptar) {
    this.mostrarModalInvitacionAnfitrion = false;
    if (aceptar) {
      this.pestañaLateral = "agente";
      this.panelLateralAbierto = true;
    }
    this.invitacionAnfitrionRecibida = null;
  },
};
