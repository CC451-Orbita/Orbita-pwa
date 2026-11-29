/**
 * estado.js — Estado reactivo inicial de la aplicación.
 * Es una función: cada instancia de Alpine recibe objetos nuevos.
 */
export default () => ({
  vista: "bienvenida",
  modoAuth: "login",
  usuario: null,
  errorAuth: "",
  aviso: null,
  secuenciaAviso: 0,
  temporizadorAviso: null,

  // Formulario de autenticación
  authForm: {
    loginUser: "",
    loginPass: "",
    regUser: "",
    regPass: "",
    regNombre: "",
    regColor: "#0ea5e9",
    regRol: "Participante",
    regCanal: "texto"
  },
  cargandoAuth: false,
  // Errores del registro, uno por campo (se muestran junto a cada campo)
  erroresRegistro: { usuario: "", contrasena: "", nombre: "" },

  // Gestión de salas y reuniones pendientes
  codigoSalaActual: "",
  salaActual: null,
  misReuniones: [],
  fechaProgramadaInput: "",
  codigoGuardarInput: "",
  nombreGuardarInput: "",
  mostrarModalGuardarEnlace: false,

  // Planificación de speech y notas previas
  reunionSeleccionadaPlan: null,
  speechPlanTexto: "",
  guardandoSpeech: false,
  cargandoIaSpeech: false,
  resultadoIaSpeech: null,
  solicitudIaSpeechInput: "",

  // Drawer / Panel flotante de speech en reunión
  mostrarSpeechEnReunion: false,

  // Agenda dinámica
  nuevoTemaInput: "",
  mostrarAgregarTema: false,

  // Paneles en reunión
  panelLateralAbierto: true,
  panelReunionMovil: "centro",
  pestañaLateral: "chat", // 'chat', 'agente', 'agenda'
  pestañaCentro: "radar", // 'radar' o 'aportes'
  aporteDesplegadoId: null, // ID del aporte expandido

  // Chat grupal
  mensajeChatInput: "",

  // Chat con Agente de IA
  mensajeAgenteInput: "",
  historialChatAgente: [],
  cargandoAgente: false,

  // Formato estructurado de aporte
  formatoAporteBorrador: {
    titulo: "",
    contenido: "",
    puntos_clave: [],
    impacto: "Medio"
  },
  publicandoAporte: false,
  errorAporte: "",
  cargandoFormatoAporte: false,
  evaluacionIaFormato: null,
  nuevoPuntoClaveInput: "",

  // Notificación de invitación exclusiva del anfitrión recibida
  invitacionAnfitrionRecibida: null,
  mostrarModalInvitacionAnfitrion: false,

  // Reconocimiento y dictado por voz (Web Speech API)
  reconocimientoVoz: null,
  dictandoEn: null, // 'chat', 'agente', 'speech', 'speech_instruccion'
  soportaReconocimientoVoz: false,

  // Controles de llamada
  micActivo: false,
  camActiva: false,
  sistemaOrbitalD3: null,
  fichaParticipante: null,

  // Modales
  mostrarModalAccesibilidad: false,

  // Minuta ejecutiva
  minutaGeneradaMarkdown: "",
  errorMinuta: "",
  fuenteMinuta: null,
  cargandoMinuta: false,

  // Accesibilidad
  altoContraste: false,
  bajaEstimulacion: false,
  textoGrande: false,
  fuenteAccesible: false,
});
