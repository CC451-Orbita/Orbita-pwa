# Órbita · Entrega de la práctica calificada 04 (CC451)

**Curso:** CC451 Interacción Humano Computador  
**Proyecto:** Órbita — plataforma web progresiva (PWA) para equilibrar la participación en reuniones  
**Licencia:** [MIT](../../LICENSE)  
**Repositorio:** <https://github.com/CC451-Orbita/Orbita-pwa>  
**Aplicación en línea:** <https://orbita-reuniones-equilibradas.onrender.com>

---

## 1. Resumen de los entregables obligatorios

| Elemento solicitado | Dónde se encuentra en el repositorio |
|---|---|
| Código fuente completo | [`backend/app/`](../../backend/app/) y [`frontend/src/`](../../frontend/src/) |
| Guía rápida y ejecución | [`README.md`](../../README.md) |
| Guía de instalación | [`docs/INSTALACION.md`](../INSTALACION.md) |
| Arquitectura y diagramas C4 | [`docs/ARQUITECTURA.md`](../ARQUITECTURA.md), [`c4-contexto.dot`](../diagramas/c4-contexto.dot) y [`c4-contenedores.dot`](../diagramas/c4-contenedores.dot) |
| Datos simulados incluidos | [`backend/app/seed.py`](../../backend/app/seed.py) (`python -m backend.app.seed`) |
| Licencia abierta explícita | [`LICENSE`](../../LICENSE) (MIT) |
| Plantilla de aporte individual | [`docs/pc4/mi-aporte-nombre-apellido.doc`](mi-aporte-nombre-apellido.doc) |

---

## 2. Cómo cumple Órbita con las 6 capacidades comunes

1. **Interfaces de voz:** cada participante puede autorizar la transcripción de su micrófono en vivo con Gemini ([`transcripcion.py`](../../backend/app/transcripcion.py), [`transcripcion.js`](../../frontend/src/app/transcripcion.js)) y usar dictado por voz en chat, agente y speech ([`dictado.js`](../../frontend/src/app/dictado.js)). Al cerrar la reunión, el servidor espera los fragmentos de voz en curso antes de congelar el registro.
2. **LLM con capa de abstracción:** la clase abstracta `ProveedorLLM` y su implementación `LLMService` en [`llm_service.py`](../../backend/app/llm_service.py) separan la lógica de negocio del proveedor de IA. Si falta la clave o falla la API remota, la aplicación usa plantillas identificadas sin bloquear al usuario.
3. **Plataforma PWA:** incluye manifiesto instalable ([`manifest.webmanifest`](../../frontend/public/manifest.webmanifest)) e íconos en [`frontend/public/icons/`](../../frontend/public/icons/). Puede instalarse en laptop o teléfono desde Chrome o Edge por HTTPS o `localhost`.
4. **Personalización continua:** la cuenta guarda nombre, color orbital, rol y canal preferido en SQLite ([`database.py`](../../backend/app/database.py)), mientras que las preferencias de accesibilidad (alto contraste, texto amplio, tipografía para dislexia y baja estimulación) se conservan y aplican desde [`accesibilidad.js`](../../frontend/src/app/accesibilidad.js).
5. **Multiusuario en tiempo real:** salas identificadas por código (`ORB-…`), sincronización por WebSocket en [`main.py`](../../backend/app/main.py) y [`room_manager.py`](../../backend/app/room_manager.py), chat grupal, solicitud de palabra y llamada WebRTC de audio y video ([`llamada.py`](../../backend/app/llamada.py), [`llamada.js`](../../frontend/src/app/llamada.js)).
6. **Diseño emocional (niveles de Norman):**
   - *Visceral:* fondo espacial con galaxias tenues, el tema como sol y cada persona como un planeta con su color ([`sistema-solar.js`](../../frontend/src/sistema-solar.js), [`astros.js`](../../frontend/src/astros.js)).
   - *Conductual:* transiciones suaves entre órbitas, controles superpuestos sobre la órbita, subtítulos desplegables que no comprimen el chat y retroalimentación clara en cada acción.
   - *Reflexivo:* filtro contra términos punitivos (`TERMINOS_PUNITIVOS` en [`llm_service.py`](../../backend/app/llm_service.py)), tono colaborador del asistente y devolución privada al cierre ([`cierre.py`](../../backend/app/cierre.py)).

---

## 3. Reporte del avance del proyecto (Parte 03)

La base completa de historias de usuario (HU-01 a HU-35), requisitos funcionales (RF-01 a RF-46) y no funcionales (RNF-01 a RNF-16) proviene de la línea de base documentada en [`docs/PLAN-ENTREGA-FINAL.md`](../PLAN-ENTREGA-FINAL.md) y [`docs/final/`](../final/). A continuación se presenta la trazabilidad directa entre los requisitos principales y los módulos funcionando en esta entrega.

### Matriz de trazabilidad resumida

| Requisitos e historias | Qué resuelve en la app | Evidencia en código |
|---|---|---|
| RF-01, RF-14, RF-28 · HU-02, HU-03, HU-18 | Registro, inicio de sesión, perfil persistente, creación de salas y preferencias visuales de accesibilidad | [`database.py`](../../backend/app/database.py), [`sesion.py`](../../backend/app/sesion.py), [`acceso.js`](../../frontend/src/app/acceso.js), [`accesibilidad.js`](../../frontend/src/app/accesibilidad.js) |
| RF-02, RF-42, RF-44 · HU-04, HU-29, HU-30 | Sincronización en tiempo real de agenda, chat, manos levantadas, aportes y audio/video WebRTC | [`main.py`](../../backend/app/main.py), [`llamada.py`](../../backend/app/llamada.py), [`api.js`](../../frontend/src/api.js), [`llamada.js`](../../frontend/src/app/llamada.js) |
| RF-03, RF-04, RF-27 · HU-01, HU-05, HU-15 | Permiso explícito de micrófono, subtítulos en directo con tiempo y autoría, y dictado por voz | [`transcripcion.py`](../../backend/app/transcripcion.py), [`transcripcion.js`](../../frontend/src/app/transcripcion.js), [`dictado.js`](../../frontend/src/app/dictado.js) |
| RF-07, RF-08, RF-09 · HU-07, HU-08 | Sistema solar de participación en vivo, anillo de equilibrio y cálculo de cuota por voz y aportes | [`room_manager.py`](../../backend/app/room_manager.py), [`sistema-solar.js`](../../frontend/src/sistema-solar.js), [`astros.js`](../../frontend/src/astros.js) |
| RF-20, RF-21, RF-31 · HU-17, HU-20, HU-24 | Preparación de speech, asistente confidencial, formato editable de aportes y capa abstracta LLM | [`llm_service.py`](../../backend/app/llm_service.py), [`aportes.js`](../../frontend/src/app/aportes.js), [`reunion.js`](../../frontend/src/app/reunion.js) |
| RF-23, RF-25 · HU-13, HU-14, HU-33 | Cierre coordinado con subtítulos en curso, borrador único de acta, publicación y devolución privada | [`cierre.py`](../../backend/app/cierre.py), [`cierre.js`](../../frontend/src/app/cierre.js) |

### Evidencia visual (capturas de la aplicación funcionando)

1. **Portada:** vista inicial con el sistema solar interactivo de ejemplo y acceso a la cuenta.

![Portada de Órbita con el sistema solar interactivo](img/01-portada.png)

2. **Mis reuniones:** listado de sesiones registradas, acceso rápido por código (`ORB-DEMO01`) y preparación previa.

![Pantalla Mis reuniones con la sesión de demostración](img/02-mis-reuniones.png)

3. **Reunión en vivo:** sistema solar a pantalla completa, controles superpuestos, panel lateral con el agente confidencial y módulo flotante de «Subtítulos en directo» desplegado sin comprimir los demás módulos.

![Reunión en vivo con órbita, controles superpuestos, agente y subtítulos](img/03-reunion-en-vivo.png)

4. **Cierre y acta:** revisión del borrador de acta con agenda e intervenciones registradas, publicación y acceso a la devolución privada.

![Pantalla de cierre con vista previa del acta y devolución privada](img/04-acta-cierre.png)

---

## 4. Prototipo funcional: pantallas implementadas

Todas las pantallas principales definidas en el flujo de Órbita están implementadas y operativas en [`frontend/index.html`](../../frontend/index.html):

1. **Portada interactiva:** explica el sistema solar de equilibrio con una demostración interactiva.
2. **Acceso (registro e ingreso):** selección de color orbital, rol y canal preferido.
3. **Mis reuniones:** historial de salas, enlaces guardados y confirmación de asistencia.
4. **Crear / unirse a sala y antesala:** código de sala (`ORB-…`), agenda inicial y preparación del speech con IA.
5. **Reunión en vivo:** sistema solar, aportes oficiales, chat grupal, agente confidencial, mi speech, agenda, subtítulos en directo colapsables y llamada WebRTC.
6. **Acta y devolución privada:** cierre coordinado, revisión del borrador por el anfitrión, publicación y devolución individual.
7. **Centro de accesibilidad:** alto contraste, tamaño de texto, tipografía para dislexia y modo de baja estimulación.

---

## 5. Datos simulados incluidos

Para probar la aplicación sin crear cuentas manualmente desde cero, ejecuta desde la raíz del proyecto:

```bash
python -m backend.app.seed
```

El script [`backend/app/seed.py`](../../backend/app/seed.py) crea tres cuentas de prueba (`prueba_anfitrion`, `prueba_camila` y `prueba_mateo`, todas con contraseña `orbita-demo`) y la sala `ORB-DEMO01` con agenda, aportes escritos, chat y subtítulos simulados.

---

## 6. Guía rápida para la sustentación en video

- **Duración máxima:** 3 minutos por integrante (máximo 9 minutos si son 3 personas o menos; máximo 12 minutos si son 4).
- **Plazo de entrega:** miércoles 2 de diciembre hasta las 14:30 h.
- **Estructura sugerida por integrante (3 minutos):**
  1. *0:00 – 0:45:* qué problema resuelve el módulo que presentas y en qué historias de usuario se apoya.
  2. *0:45 – 2:15:* demostración en vivo de la app corriendo (en laptop o móvil) mostrando tu módulo funcionando.
  3. *2:15 – 3:00:* evidencia breve de tus commits en GitHub y tu aporte técnico descrito en `mi-aporte-nombre-apellido.doc`.

### Lista final antes de comprimir `CC451-PCL04-Proy-<Nombre_apellido>.zip`

- [x] Insertar las capturas de pantalla reales en la sección 3 de este documento.
- [ ] Completar y renombrar `mi-aporte-nombre-apellido.doc` con los datos y aportes personales de cada integrante.
- [ ] Verificar que el repositorio en GitHub esté actualizado y público o accesible para el docente.
- [ ] Incluir dentro del `.zip` el documento de entrega, los archivos `mi-aporte-<nombre>-<apellido>.doc` y el enlace al video grupal.
