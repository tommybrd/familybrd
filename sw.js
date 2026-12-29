// La coquille de l'appli est gardée sur l'appareil : elle s'ouvre tout de suite, même sans réseau.
// L'agenda lui-même n'est pas géré ici : app.js garde sa dernière copie.
// La version est calculée par version.sh avant chaque publication : tous les fichiers changent alors ensemble.
const CACHE = 'agenda-35e49f4fde';
const COQUILLE = ['./', 'style.css', 'app.js', 'manifest.webmanifest', 'icone-180.png', 'icone-192.png'];

// « ?v= » : GitHub ne peut pas répondre avec l'ancien fichier gardé dans ses relais.
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(COQUILLE.map(f => new Request(f + '?v=' + CACHE, { cache: 'reload' })))).then(() => self.skipWaiting())));

// Les autres sites de tommybrd.github.io partagent ce stockage : on ne nettoie que les versions de l'agenda.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(noms => Promise.all(noms.filter(n => n.startsWith('agenda-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const cherche = e.request.mode === 'navigate' ? './' : e.request;
  // Si un autre site de la même adresse a vidé le stockage, on le remplit à nouveau au passage.
  e.respondWith(caches.open(CACHE).then(async c => {
    const garde = await c.match(cherche, { ignoreSearch: true });
    if (garde) return garde;
    const recu = await fetch(e.request);
    if (recu.ok) c.put(cherche, recu.clone());
    return recu;
  }));
});
