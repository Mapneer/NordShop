/* NordShop — cache navigateur des appels de lecture /api/catalogue et /api/products.
   Objectif : moins d'appels à l'API (donc moins d'appels Airtable) à chaque changement de page.
   - catalogue : réutilisé 5 minutes ; stock (/api/products) : 60 secondes ;
   - plusieurs appels identiques sur une même page = un seul appel réseau ;
   - réseau en panne : la dernière copie enregistrée est servie ;
   - catalogue : au-delà de 5 minutes (jusqu'à 30 min), la copie est affichée tout de suite et rafraîchie en arrière-plan ;
   - suivi de commande (/api/track) : même demande réutilisée 30 secondes quand la page le demande (en-tête X-CS-Cache) ;
   - après une commande envoyée avec succès, le cache est vidé (le stock a changé). */
(function () {
  if (!window.fetch || !window.Response || window.__csApiCache) return;
  window.__csApiCache = true;
  var TTL = { '/api/catalogue': 5 * 60 * 1000, '/api/products': 60 * 1000 };
  var STALE = { '/api/catalogue': 30 * 60 * 1000 };   // affichage immédiat de la copie + rafraîchissement discret
  var TRACK_TTL = 30 * 1000;
  var trackMem = {};
  var PREFIX = 'cs_apicache_v1:';
  var origFetch = window.fetch.bind(window);
  var pending = {};

  function pathOf(input) {
    try {
      var u = new URL(typeof input === 'string' ? input : (input && input.url) || '', location.href);
      return u.origin === location.origin ? u.pathname : '';
    } catch (e) { return ''; }
  }
  function read(path) {
    try {
      var o = JSON.parse(sessionStorage.getItem(PREFIX + path) || 'null');
      return o && typeof o.t === 'number' && typeof o.b === 'string' ? o : null;
    } catch (e) { return null; }
  }
  function write(path, body) { try { sessionStorage.setItem(PREFIX + path, JSON.stringify({ t: Date.now(), b: body })); } catch (e) {} }
  function clearAll() { trackMem = {}; try { Object.keys(TTL).forEach(function (p) { sessionStorage.removeItem(PREFIX + p); }); } catch (e) {} }
  function headerOf(init, name) {
    var h = init && init.headers; if (!h) return '';
    try { if (typeof h.get === 'function') return h.get(name) || ''; } catch (e) {}
    var low = name.toLowerCase(), k;
    for (k in h) { if (String(k).toLowerCase() === low) return String(h[k]); }
    return '';
  }
  // Une promo terminée ne reste pas affichée à cause de la copie en mémoire.
  function dropExpired(body) {
    if (body.indexOf('"offerEnd":"') < 0) return body;
    try {
      var d = JSON.parse(body);
      (d.products || []).forEach(function (p) {
        if (p.offerEnd && Date.parse(p.offerEnd) <= Date.now()) { p.price = p.oldPrice; if (p.stockAfter) p.stock = p.stockAfter; delete p.oldPrice; delete p.offerEnd; delete p.deal; delete p.dealLeft; }
      });
      return JSON.stringify(d);
    } catch (e) { return body; }
  }
  function fromBody(body) {
    body = dropExpired(body);
    return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-CS-Cache': 'hit' } });
  }

  window.fetch = function (input, init) {
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var path = pathOf(input);
    if (method !== 'GET') {
      if (path === '/api/orders') return origFetch(input, init).then(function (r) { if (r && r.ok) clearAll(); return r; });
      if (path === '/api/track' && headerOf(init, 'X-CS-Cache') && init && typeof init.body === 'string') {
        var tkey = init.body, tHit = trackMem[tkey];
        if (tHit && Date.now() - tHit.t < TRACK_TTL) return Promise.resolve(fromBody(tHit.b));
        return origFetch(input, init).then(function (res) {
          if (!res.ok) return res;
          return res.clone().text().then(function (body) { trackMem[tkey] = { t: Date.now(), b: body }; return res; });
        });
      }
      return origFetch(input, init);
    }
    var ttl = TTL[path];
    if (!ttl) return origFetch(input, init);
    var bypass = !!(init && (init.cache === 'reload' || init.cache === 'no-store'));
    var hit = bypass ? null : read(path);
    if (hit && Date.now() - hit.t < ttl) return Promise.resolve(fromBody(hit.b));
    // Copie un peu ancienne : on l'affiche tout de suite et on rafraîchit en arrière-plan (un seul appel).
    if (hit && STALE[path] && Date.now() - hit.t < STALE[path] && !pending[path]) {
      pending[path] = origFetch(input, init).then(function (res) {
        if (!res.ok) return null;
        return res.clone().text().then(function (body) { write(path, body); return body; });
      }).catch(function () { return null; });
      var doneBg = function () { delete pending[path]; };
      pending[path].then(doneBg, doneBg);
      return Promise.resolve(fromBody(hit.b));
    }
    if (!bypass && pending[path]) {
      return pending[path].then(function (body) { return body === null ? origFetch(input, init) : fromBody(body); });
    }
    var job = origFetch(input, init).then(function (res) {
      if (!res.ok) return { res: res, body: null };
      return res.clone().text().then(function (body) { write(path, body); return { res: res, body: body }; });
    });
    if (!bypass) {
      pending[path] = job.then(function (x) { return x.body; }, function () { return null; });
      var done = function () { delete pending[path]; };
      pending[path].then(done, done);
    }
    return job.then(function (x) { return x.res; }, function (err) {
      if (hit) return fromBody(hit.b); // réseau indisponible : dernière copie connue
      throw err;
    });
  };
})();
