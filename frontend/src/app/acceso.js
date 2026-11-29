/**
 * acceso.js — Inicio de sesión y registro.
 */
import { orbitaApi } from "../api.js";

/** Mensajes de longitud del registro; coinciden con los límites de backend/app/models.py. */
const MENSAJES_REGISTRO = {
  usuario: "Usa entre 3 y 30 caracteres.",
  contrasena: "Usa entre 4 y 64 caracteres.",
  nombre: "Usa entre 2 y 50 caracteres."
};

export default {
  // -------------------------------------------------------------
  // AUTENTICACIÓN
  // -------------------------------------------------------------
  async ejecutarLogin(username, password) {
    this.errorAuth = "";
    const user = (username || this.authForm.loginUser || "").trim();
    const pass = password || this.authForm.loginPass || "";
    if (!user || !pass) {
      this.errorAuth = "Ingresa tu usuario y contraseña.";
      return;
    }
    this.cargandoAuth = true;
    try {
      const u = await orbitaApi.login(user, pass);
      this.usuario = u;
      this.authForm.loginPass = "";
      this.navegarA("salas");
      await this.abrirEnlaceCompartido();
    } catch (err) {
      this.errorAuth = err.message;
    } finally {
      this.cargandoAuth = false;
    }
  },

  limpiarErroresRegistro() {
    this.erroresRegistro = { usuario: "", contrasena: "", nombre: "" };
  },

  /** Valida el registro en el navegador. Devuelve los mensajes por campo. */
  validarRegistro(usuario, contrasena, nombre) {
    const errores = { usuario: "", contrasena: "", nombre: "" };
    if (usuario.length < 3 || usuario.length > 30) errores.usuario = MENSAJES_REGISTRO.usuario;
    if (contrasena.length < 4 || contrasena.length > 64) errores.contrasena = MENSAJES_REGISTRO.contrasena;
    if (nombre.length < 2 || nombre.length > 50) errores.nombre = MENSAJES_REGISTRO.nombre;
    return errores;
  },

  /** Lleva el foco al primer campo con error, para que se anuncie su mensaje. */
  enfocarPrimerError() {
    const ids = { usuario: "registro-usuario", contrasena: "registro-contrasena", nombre: "registro-nombre" };
    const campo = Object.keys(ids).find(clave => this.erroresRegistro[clave]);
    if (campo) this.$nextTick(() => document.getElementById(ids[campo])?.focus());
  },

  async ejecutarRegistro() {
    this.errorAuth = "";
    this.limpiarErroresRegistro();
    // Se guardan sin espacios en los extremos, también en el formulario
    const user = (this.authForm.regUser || "").trim();
    const pass = this.authForm.regPass || "";
    const nom = (this.authForm.regNombre || "").trim();
    this.authForm.regUser = user;
    this.authForm.regNombre = nom;

    const errores = this.validarRegistro(user, pass, nom);
    if (Object.values(errores).some(Boolean)) {
      this.erroresRegistro = errores;
      this.enfocarPrimerError();
      return;
    }

    this.cargandoAuth = true;
    try {
      const u = await orbitaApi.registrar(
        user, pass, nom,
        this.authForm.regColor || "#0ea5e9",
        this.authForm.regRol || "Participante",
        this.authForm.regCanal || "texto"
      );
      this.usuario = u;
      this.authForm.regPass = "";
      this.navegarA("salas");
      await this.abrirEnlaceCompartido();
    } catch (err) {
      // Errores de validación del servidor (422): mensaje junto a cada campo conocido
      const porCampo = { username: "usuario", password: "contrasena", nombre: "nombre" };
      const conocidos = (err.campos || []).filter(c => porCampo[c]);
      if (conocidos.length) {
        conocidos.forEach(c => { this.erroresRegistro[porCampo[c]] = MENSAJES_REGISTRO[porCampo[c]]; });
        this.enfocarPrimerError();
      } else if (err.estado === 400 && /usuario/i.test(err.message)) {
        // Nombre de usuario repetido
        this.erroresRegistro.usuario = "Ese nombre de usuario ya está en uso. Elige otro.";
        this.enfocarPrimerError();
      } else {
        this.errorAuth = err.message;
      }
    } finally {
      this.cargandoAuth = false;
    }
  },
};
