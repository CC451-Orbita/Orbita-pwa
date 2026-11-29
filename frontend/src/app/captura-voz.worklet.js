// El procesador solo lee la pista local. No copia el audio a sus salidas.
const FRECUENCIA = 16_000;
const LIMITE = FRECUENCIA * 4;
const PAUSA = Math.round(FRECUENCIA * 0.6);
const VOZ_MINIMA = Math.round(FRECUENCIA * 0.12);
const DURACION_MINIMA = Math.round(FRECUENCIA * 0.25);
const MARGEN = Math.round(FRECUENCIA * 0.16);

class CapturaVoz extends AudioWorkletProcessor {
  constructor() {
    super();
    this.datos = new Int16Array(LIMITE);
    this.total = 0;
    this.muestrasVoz = 0;
    this.primeraVoz = 0;
    this.ultimaVoz = 0;
    this.fase = 0;
    this.suma = 0;
    this.conteo = 0;
    this.cerrada = false;
    this.port.onmessage = ({ data }) => {
      if (data !== "volcar") return;
      this.cerrada = true;
      this.entregar();
      this.port.postMessage(null);
    };
  }

  entregar() {
    if (this.total >= DURACION_MINIMA && this.muestrasVoz >= VOZ_MINIMA) {
      const inicio = Math.max(0, Math.min(this.primeraVoz - MARGEN, this.total - DURACION_MINIMA));
      const fin = Math.min(this.total, Math.max(this.ultimaVoz + MARGEN, inicio + DURACION_MINIMA));
      const pcm = this.datos.slice(inicio, fin);
      this.port.postMessage({ pcm, muestrasDesdeInicio: this.total - inicio }, [pcm.buffer]);
    }
    this.total = 0;
    this.muestrasVoz = 0;
    this.primeraVoz = 0;
    this.ultimaVoz = 0;
  }

  process(entradas) {
    if (this.cerrada) return false;
    const muestras = entradas[0][0];
    if (!muestras?.length) return true;
    const anterior = this.total;
    let energia = 0;
    for (const muestra of muestras) {
      energia += muestra * muestra;
      this.fase += FRECUENCIA;
      this.suma += muestra;
      this.conteo++;
      if (this.fase >= sampleRate) {
        const media = Math.max(-1, Math.min(1, this.suma / this.conteo));
        if (this.total < LIMITE) this.datos[this.total++] = Math.round(media * (media < 0 ? 32768 : 32767));
        this.fase -= sampleRate;
        this.suma = 0;
        this.conteo = 0;
      }
    }
    // El umbral acústico descarta ventanas de silencio, sin atribuir significado al sonido.
    if (energia / muestras.length >= 0.008 ** 2) {
      if (!this.muestrasVoz) this.primeraVoz = anterior;
      this.muestrasVoz += this.total - anterior;
      this.ultimaVoz = this.total;
    }
    if (this.total >= LIMITE || (this.ultimaVoz && this.total - this.ultimaVoz >= PAUSA)) {
      this.entregar();
    }
    return true;
  }
}

registerProcessor("orbita-captura-voz", CapturaVoz);
