// La coquille de l'appli est gardée sur l'appareil : elle s'ouvre tout de suite, même sans réseau.
// L'agenda lui-même n'est pas géré ici : app.js garde sa dernière copie.
// La version est calculée par version.sh avant chaque publication : tous les fichiers changent alors ensemble.
const CACHE = 'agenda-e10ae10fb2';
const COQUILLE = ['./', 'style.css', 'app.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(COQUILLE.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

// Les autres sites de tommybrd.github.io partagent ce stockage : on ne nettoie que les versions de l'agenda.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(noms => Promise.all(noms.filter(n => n.startsWith('agenda-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cherche = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then(c => c.match(cherche, { ignoreSearch: true })).then(garde => garde || fetch(e.request)));
});
