// L'ancienne page « Ma tournée » est supprimée : ce fichier efface ce qu'elle gardait sur les téléphones, puis se retire.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ns-tournee-')).map(k => caches.delete(k)))).then(() => self.registration.unregister())));
