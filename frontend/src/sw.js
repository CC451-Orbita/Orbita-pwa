/* VERSION y RECURSOS se generan al compilar la interfaz con Vite. */
const PREFIJO_CACHE = "orbita-interfaz-";
const CACHE = PREFIJO_CACHE + VERSION;

self.addEventListener("install", evento => {
  evento.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...RECURSOS].map(ruta => new Request(ruta, {
      cache: "reload",
      credentials: "omit"
    })));
  })());
});

self.addEventListener("activate", evento => {
  evento.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(nombres
      .filter(nombre => nombre.startsWith(PREFIJO_CACHE) && nombre !== CACHE)
      .map(nombre => caches.delete(nombre)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", evento => {
  const solicitud = evento.request;
  const url = new URL(solicitud.url);
  if (solicitud.method !== "GET" || url.origin !== self.location.origin) return;

  if (solicitud.mode === "navigate" && ["/", "/index.html"].includes(url.pathname)) {
    evento.respondWith((async () => {
      try {
        return await fetch(solicitud);
      } catch {
        const cache = await caches.open(CACHE);
        return await cache.match("/sin-conexion.html") || Response.error();
      }
    })());
  } else if (!url.search && RECURSOS.has(url.pathname)) {
    evento.respondWith((async () => {
      const cache = await caches.open(CACHE);
      // Son archivos públicos del build. El módulo y la fuente pueden tener
      // cabeceras de petición distintas de las usadas para precargar el archivo.
      return await cache.match(url.pathname, { ignoreVary: true }) || fetch(solicitud);
    })());
  }
});
