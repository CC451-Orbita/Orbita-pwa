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
      alert("Error al crear la sala: " + err.message);
    }
  },

  async ingresarASala(codigo) {
    if (!this.permitirAccesoConConexion()) return;
    if (!this.usuario) {
      this.navegarA("auth");
      return;
    }
    try {
      const s = await orbitaApi.unirseASala(codigo);
      this.salaActual = s;
      this.codigoSalaActual = s.codigo;
      await this.cargarSpeechParaSalaActual();
      orbitaApi.conectarWs(s.codigo, (tipo, datos) => this.procesarEventoWs(tipo, datos));
      this.navegarA("espera");
    } catch (err) {
      alert("No fue posible ingresar a la sala: " + err.message);
    }
  },

  async agregarTema() {
    if (!this.nuevoTemaInput.trim() || !this.salaActual) return;
    try {
      await orbitaApi.agregarTemaAgenda(this.salaActual.codigo, this.nuevoTemaInput.trim());
      this.nuevoTemaInput = "";
      this.mostrarAgregarTema = false;
    } catch (err) {
      alert("Error al agregar tema: " + err.message);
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
      alert("Solo los anfitriones de la sala pueden invitar a participar.");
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
      alert(`Invitación privada enviada a ${participante.nombre}.`);
    } catch (e) {
      alert("Error al enviar invitación: " + e.message);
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
