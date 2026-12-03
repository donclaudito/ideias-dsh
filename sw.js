/* Service worker mínimo: habilita instalação/atalhos no celular sem guardar cache. */
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (evento) {
  evento.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function () {
  /* Deixa o navegador buscar a versão atual; nada é cacheado aqui. */
});
