/** Configuración de Tailwind. Los valores siguen docs/DISENO.md. */
export default {
  // Tailwind genera solo las clases que encuentra en estos archivos,
  // incluidas las de :class y las cadenas dentro de los módulos JS.
  content: ["./index.html", "./src/**/*.js"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Atkinson Hyperlegible Next Variable"', "system-ui", "sans-serif"]
      },
      // Tamaños pequeños algo mayores: la interfaz usa mucho text-xs
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.25rem" }],
        sm: ["0.9375rem", { lineHeight: "1.4rem" }]
      },
      colors: {
        noche: "#070c1a",          // Espacio profundo: fondo
        superficie: "#0e1628",     // Paneles sobre el fondo
        trazo: "#22304d",          // Bordes y líneas
        tinta: "#eaf0fa",          // Texto principal
        "tinta-oscura": "#1b1405", // Texto sobre azafrán
        sol: { DEFAULT: "#f2a93b", claro: "#f7c46e" }, // Azafrán: el tema y la acción principal
        equilibrio: "#cdd8ee",     // Anillo de reparto equilibrado
        // Grises teñidos de azul espacio: todo el «slate» de la interfaz entona con el fondo
        slate: {
          50: "#f4f6fb", 100: "#e8edf6", 200: "#d5dcea", 300: "#b9c4da", 400: "#9aa8c4",
          500: "#7d8db0", 600: "#3a4a6b", 700: "#25334f", 800: "#172238", 900: "#0e1628", 950: "#070c1a"
        },
        // Azul estelar para acentos secundarios (enlaces, etiquetas de tema)
        sky: {
          50: "#f5f9ff", 100: "#ebf2ff", 200: "#d6e4ff", 300: "#b8d0ff", 400: "#8fb6ff",
          500: "#6c9cf5", 600: "#5582e0", 700: "#4269bd", 800: "#34528f", 900: "#273f6d", 950: "#1a2a4a"
        }
      }
    }
  }
};
