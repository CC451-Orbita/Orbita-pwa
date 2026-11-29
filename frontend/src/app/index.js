/**
 * Componente principal de Alpine (`x-data="orbitaApp"`).
 *
 * El estado está en estado.js y los métodos se agrupan por pantalla. Todo se
 * combina en un solo objeto, así que dentro de cualquier método `this` da acceso
 * al estado y a los métodos de los demás módulos.
 */
import estado from "./estado.js";
import base from "./base.js";
import avisos from "./avisos.js";
import dictado from "./dictado.js";
import acceso from "./acceso.js";
import reuniones from "./reuniones.js";
import salas from "./salas.js";
import aportes from "./aportes.js";
import reunion from "./reunion.js";
import llamada, { estadoInicialLlamada } from "./llamada.js";
import transcripcion, { estadoInicialTranscripcion } from "./transcripcion.js";
import cierre, { estadoInicialCierre } from "./cierre.js";
import accesibilidad from "./accesibilidad.js";

export function orbitaApp() {
  return Object.assign(estado(), estadoInicialLlamada(), estadoInicialTranscripcion(), estadoInicialCierre(),
    base, avisos, dictado, acceso, reuniones, salas, aportes, reunion, accesibilidad, llamada, transcripcion, cierre);
}
