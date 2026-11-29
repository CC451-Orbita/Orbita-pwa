/**
 * main.js — Punto de entrada que compila Vite.
 *
 * El orden de los estilos importa: orbita.css va antes que Tailwind, de modo
 * que una utilidad de Tailwind (p. ej., `w-full`) gana a una regla de orbita.css
 * con la misma especificidad, como ocurría con la versión anterior.
 */
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./css/orbita.css";
import "./css/tailwind.css";

import Alpine from "alpinejs";
import { orbitaApp } from "./app/index.js";
import { iniciarPortada } from "./portada.js";
import { iniciarCielos } from "./cielo.js";

window.Alpine = Alpine;
Alpine.data("orbitaApp", orbitaApp);
Alpine.store("conexion", {
  sinConexion: !navigator.onLine || document.querySelector('meta[name="orbita-sin-conexion"]') !== null
});
Alpine.start();

iniciarPortada();
iniciarCielos();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(error => {
    console.warn("No se pudo preparar el acceso sin conexión:", error);
  });
}
