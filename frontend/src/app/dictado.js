/**
 * dictado.js — Dictado por voz con la Web Speech API del navegador.
 */

export default {
  inicializarReconocimientoVoz() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      this.soportaReconocimientoVoz = true;
      this.reconocimientoVoz = new SpeechRecognition();
      this.reconocimientoVoz.continuous = false;
      this.reconocimientoVoz.interimResults = false;
      this.reconocimientoVoz.lang = "es-ES";

      this.reconocimientoVoz.onresult = (event) => {
        const transcripcion = event.results[0][0].transcript;
        if (this.dictandoEn === "chat") {
          this.mensajeChatInput = (this.mensajeChatInput ? this.mensajeChatInput + " " : "") + transcripcion;
        } else if (this.dictandoEn === "agente") {
          this.mensajeAgenteInput = (this.mensajeAgenteInput ? this.mensajeAgenteInput + " " : "") + transcripcion;
        } else if (this.dictandoEn === "speech") {
          this.speechPlanTexto = (this.speechPlanTexto ? this.speechPlanTexto + " " : "") + transcripcion;
        } else if (this.dictandoEn === "speech_instruccion") {
          this.solicitudIaSpeechInput = (this.solicitudIaSpeechInput ? this.solicitudIaSpeechInput + " " : "") + transcripcion;
        }
        this.dictandoEn = null;
      };

      this.reconocimientoVoz.onerror = (e) => {
        console.warn("Aviso de reconocimiento de voz:", e.error);
        this.dictandoEn = null;
      };

      this.reconocimientoVoz.onend = () => {
        this.dictandoEn = null;
      };
    } else {
      this.soportaReconocimientoVoz = false;
    }
  },

  alternarDictadoPorVoz(destino) {
    if (!this.soportaReconocimientoVoz || !this.reconocimientoVoz) {
      alert("El reconocimiento por voz no está disponible en este navegador o requiere permisos de micrófono.");
      return;
    }
    if (this.dictandoEn === destino) {
      this.reconocimientoVoz.stop();
      this.dictandoEn = null;
    } else {
      try {
        this.dictandoEn = destino;
        this.reconocimientoVoz.start();
      } catch (e) {
        console.warn("Error iniciando dictado:", e);
        this.dictandoEn = null;
      }
    }
  },
};
