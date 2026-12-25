/* NordShop — messagerie de négociation intégrée.
   Le client écrit au vendeur depuis le site ; les réponses de l'équipe arrivent dans la même discussion.
   API (voir netlify/functions/negociation.js) :
     POST /api/negociation  { thread, name, productId, sku, product, text, id }  -> { ok:true, id }
     GET  /api/negociation?thread=ID&productId=rec…   -> { ok, messages:[réponses de l'équipe] }            (sondage léger, 1 requête Airtable)
     GET  /api/negociation?sync=1&thread=ID           -> { ok, threads:[{ productId, status, ordered, code, messages:[client + équipe] }] }
   • DEUX TYPES de discussion, repérés par leur clé « pid » : un produit (« rec… », négociation « Par article ») ou un panier entier
     (« G… » = empreinte du contenu du panier, « Panier entier »). Pour un panier, le POST envoie `basket: [{ productId, sku, name, qty }]`
     et l'offre acceptée (prix GLOBAL) est rangée dans nsBasket (js/basket-offer.js) avec le contenu exact du panier négocié.
   • LE SERVEUR EST LA SOURCE DE VÉRITÉ : au chargement de la page, à l'ouverture de « Mes négociations » / d'une discussion et au retour
     sur l'onglet, l'historique complet est rechargé depuis le serveur et fusionné (par id) avec le stockage local. Vider le stockage ne
     fait perdre que l'identifiant du navigateur (voir docs/NEGOCIATION.md §9).
   • « Acceptation » : le message porte une offre { code, price, until, product, sku } → « Commander à ce prix » / « Ajouter au panier ».
   • « Contre-offre » : bouton « D'accord » qui répond en un clic.
   • Sondage économe (chaque appel consomme une requête Airtable) : rapide juste après un échange, puis de plus en plus lent,
     arrêt après 30 min sans activité ou onglet masqué ; il repart à la réouverture ou à l'envoi d'un message.
   Si l'API ne répond pas, le message reste affiché « Non envoyé » avec un bouton Réessayer (rien n'est perdu, jamais de doublon : même id). */
(function () {
  'use strict';
  var KT = 'ns_nego_thread_v1', KN = 'ns_nego_name_v1', KM = 'ns_nego_msgs_v1', KC = 'cs_cart_v1';
  var KMBASE = 'ns_nego_msgs_v1', KI = 'ns_nego_index_v1', KMETA = 'ns_nego_meta_v1', KSEEN = 'ns_nego_seen_v1', KCOOKIE = 'ns_nego_thread';
  var onProduct = /^\/produit\//.test(location.pathname);
  var thread = '', name = '', msgs = [], timer = null, root, activeAt = 0, polling = false, chosen = null, catalogue = null;
  var syncing = null, lastSync = 0, view = '', tickTimer = null, picking = null;

  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function enc(s) { return encodeURIComponent(s); }
  function readJSON(k, d) { try { var v = JSON.parse(ls(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } }

  // ── Identifiant du navigateur (fil) : stockage local + cookie de secours ──
  function readCookie() { try { var m = document.cookie.match(/(?:^|; )ns_nego_thread=([A-Za-z0-9_-]{8,60})/); return m ? m[1] : ''; } catch (e) { return ''; } }
  function writeCookie(v) { try { document.cookie = KCOOKIE + '=' + v + '; max-age=' + (400 * 86400) + '; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch (e) {} }
  function threadId() { if (!thread) thread = ls(KT) || readCookie() || ''; return thread; }
  function ensureThread() {
    if (!threadId()) thread = 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    ls(KT, thread); writeCookie(thread); name = name || ls(KN) || '';
    return thread;
  }

  // ── Panier entier : identifiant = « G » + empreinte du contenu (identique à basketIdOf dans lib/negociation.js) ──
  function isBasketPid(v) { return /^G[0-9a-z]{6,16}$/.test(String(v || '')); }
  function fnv(t, seed) { var h = seed >>> 0; for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function basketId(entries) {
    var canon = entries.map(function (e) { return e.id + ':' + e.qty; }).sort().join('|');
    function pad(n) { var x = n.toString(36); while (x.length < 7) x = '0' + x; return x; }
    return 'G' + pad(fnv(canon, 2166136261)) + pad(fnv(canon, 3323198485));
  }

  // Produit de la page (défini par product.js dès que la fiche est chargée). Sans produit : pas de négociation.
  function currentProduct() {
    var p = chosen || (onProduct ? window.nsProduct : null);
    return p && p.id ? p : null;
  }
  // Index local des discussions (produit → nom, prix) : permet de retrouver une conversation déjà lancée.
  function readIndex() { var ix = readJSON(KI, {}); return ix && typeof ix === 'object' ? ix : {}; }
  function remember(cp) {
    if (!cp || !cp.id) return; var ix = readIndex(), old = ix[cp.id] || {};
    ix[cp.id] = { id: cp.id, sku: cp.sku || old.sku || '', name: cp.name || old.name || '', price: Number(cp.price) || old.price || 0 };
    if (cp.basket || old.basket) { ix[cp.id].basket = true; ix[cp.id].lines = cp.lines || old.lines || []; }
    try { ls(KI, JSON.stringify(ix)); } catch (e) {}
  }
  function savedMsgs(pid) { var a = readJSON(KMBASE + ':' + pid, []); return Array.isArray(a) ? a : []; }
  function putMsgs(pid, list) {            // 80 derniers messages + TOUS ceux « Non envoyé » (jamais perdus)
    list = list.slice().sort(function (a, b) { return a.ts - b.ts; });
    var keep = list.filter(function (m, i) { return m.err || i >= list.length - 80; });
    try { ls(KMBASE + ':' + pid, JSON.stringify(keep)); } catch (e) {}
    return keep;
  }
  function startedIds() {            // produits pour lesquels le client a déjà écrit
    var ids = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(KMBASE + ':') === 0) { var pid = k.slice(KMBASE.length + 1); if (pid && savedMsgs(pid).length) ids.push(pid); } } } catch (e) {}
    return ids;
  }
  function readMeta() { var m = readJSON(KMETA, {}); return m && typeof m === 'object' ? m : {}; }
  function writeMeta(m) { try { ls(KMETA, JSON.stringify(m)); } catch (e) {} }
  function product() { var p = currentProduct(); return p ? p.name : ''; }
  function hhmm(ts) { var d = new Date(ts); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function leftTxt(ts) {            // « 7 h 20 » / « 45 min »
    var m = Math.max(1, Math.round((ts - Date.now()) / 60000));
    return m >= 60 ? Math.floor(m / 60) + ' h ' + ('0' + (m % 60)).slice(-2) : m + ' min';
  }
  function left(ts) { return 'Il vous reste ' + leftTxt(ts); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0).replace(/[\u202f\u00a0]/g, ' ') + ' FCFA'; }
  function fold(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function save() { if (KM !== KMBASE) msgs = putMsgs(KM.slice(KMBASE.length + 1), msgs); }

  // ── Offres : état d'une offre (acceptation) ──
  // 'ordered' (commandée) · 'replaced' (l'équipe a émis un autre code depuis) · 'expired' · 'live'
  function offerState(o, pid) {
    if (!o) return '';
    var meta = readMeta()[pid] || {};
    if (meta.ordered) return 'ordered';
    if (meta.code && meta.code !== o.code) return 'replaced';
    if (meta.status && meta.status !== 'Acceptée' && meta.status !== 'Expirée') return 'replaced';
    if (o.until && o.until <= Date.now()) return 'expired';
    return 'live';
  }
  function lastOffer(list) {
    var best = null;
    (list || []).forEach(function (m) { if (m && m.offer && (!best || m.ts >= best.ts)) best = m; });
    return best ? best.offer : null;
  }
  function liveOffer(pid) {              // offre valable pour ce produit (sinon null)
    var o = lastOffer(pid === curPid() ? msgs : savedMsgs(pid));
    if (!o || offerState(o, pid) !== 'live') return null;
    var ix = readIndex()[pid] || {};
    return { code: o.code, price: o.price, until: o.until, product: o.product || ix.name || '', sku: o.sku || ix.sku || '', pid: pid };
  }
  function curPid() { return KM !== KMBASE ? KM.slice(KMBASE.length + 1) : ''; }

  // ── « Réponse » non lue ──
  function lastVendorTs(pid) { var t = 0; (pid === curPid() ? msgs : savedMsgs(pid)).forEach(function (m) { if (m.from === 'vendeur' && m.ts > t) t = m.ts; }); return t; }
  function unreadPids() {
    var seen = readJSON(KSEEN, {}), out = [];
    startedIds().forEach(function (pid) { if (lastVendorTs(pid) > (seen[pid] || 0)) out.push(pid); });
    return out;
  }
  function markSeen(pid) {
    if (!pid) return; var seen = readJSON(KSEEN, {}), t = lastVendorTs(pid);
    if (t > (seen[pid] || 0)) { seen[pid] = t; try { ls(KSEEN, JSON.stringify(seen)); } catch (e) {} }
    paintDot();
  }
  function paintDot() {                  // pastille sur le bouton « Négocier » (barre mobile) via une classe du <body>
    var n = unreadPids().length;
    document.body.classList.toggle('nm-reply', n > 0);
    document.body.setAttribute('data-nm-reply', String(n));
  }

  // ── Suppression d'une discussion (côté client) ──
  // Retire TOUT ce que le navigateur garde de cette discussion (messages, index, état, pastille, offre dans le panier).
  function wipeLocal(pid) {
    try { localStorage.removeItem(KMBASE + ':' + pid); } catch (e) {}
    var ix = readIndex(); delete ix[pid]; try { ls(KI, JSON.stringify(ix)); } catch (e) {}
    var meta = readMeta(); delete meta[pid]; writeMeta(meta);
    var seen = readJSON(KSEEN, {}); delete seen[pid]; try { ls(KSEEN, JSON.stringify(seen)); } catch (e) {}
    try { delete homeAdded[pid]; } catch (e) {}
    try { var bo = window.nsBasket && window.nsBasket.read(); if (bo && bo.pid === pid) window.nsBasket.clear(); } catch (e) {}
    try {
      var cart = readJSON(KC, []), changed = false;
      if (Array.isArray(cart)) cart.forEach(function (i) { if (i && i.offer && i.offerPid === pid) { delete i.offer; delete i.offerPrice; delete i.offerUntil; delete i.offerPid; changed = true; } });
      if (changed) { ls(KC, JSON.stringify(cart)); try { window.dispatchEvent(new Event('cs-cart-changed')); } catch (e) {} }
    } catch (e) {}
    if (curPid() === pid) msgs = [];
    paintDot(); paintBanner();
  }
  function hasPending(pid) { return savedMsgs(pid).some(function (m) { return m.err || (m.from === 'client' && Date.now() - m.ts < 120000); }); }
  function flash(text) {
    var t = el('div', 'nm-toast', text); t.setAttribute('role', 'status'); document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2800);
  }
  // Demande confirmation, supprime sur le serveur (la boutique ne la verra plus) puis chez le client.
  function askDelete(pid, pname, done) {
    var meta = readMeta()[pid] || {};
    if (meta.ordered) return;                                   // une commande est liée : la discussion est conservée
    var offer = lastOffer(savedMsgs(pid)), live = offer && offerState(offer, pid) === 'live';
    var prev = document.activeElement, ov = el('div', 'nm-ov'), box = el('div', 'nm-cf');
    ov.setAttribute('role', 'alertdialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'nm-cf-t');
    var t = el('b', 'nm-cf-t', 'Supprimer cette discussion ?'); t.id = 'nm-cf-t'; box.appendChild(t);
    box.appendChild(el('p', '', (pname ? '« ' + pname + ' » : ' : '') + 'elle sera supprimée de votre téléphone et de nos serveurs. La boutique ne la verra plus. Cette action est définitive.'));
    if (live) box.appendChild(el('p', 'nm-cf-w', 'Votre prix accepté de ' + money(offer.price) + ' (offre en cours) sera annulé.'));
    var err = el('p', 'nm-cf-e'); err.hidden = true; err.setAttribute('role', 'alert'); box.appendChild(err);
    var row = el('div', 'nm-cf-r'), no = el('button', 'nm-cf-no', 'Annuler'), yes = el('button', 'nm-cf-yes', 'Supprimer');
    no.type = 'button'; yes.type = 'button'; row.appendChild(no); row.appendChild(yes); box.appendChild(row); ov.appendChild(box);
    function shut() { document.removeEventListener('keydown', onKey, true); if (ov.parentNode) ov.parentNode.removeChild(ov); if (prev && prev.focus) { try { prev.focus(); } catch (e) {} } }
    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); shut(); return; }
      if (e.key === 'Tab') { var n = [no, yes].filter(function (b) { return !b.disabled; }); if (!n.length) return; var i = n.indexOf(document.activeElement); e.preventDefault(); n[(i + (e.shiftKey ? n.length - 1 : 1)) % n.length].focus(); }
    }
    function finish() { wipeLocal(pid); shut(); flash('Discussion supprimée'); if (done) done(); }
    no.onclick = shut;
    ov.addEventListener('click', function (e) { if (e.target === ov) shut(); });
    yes.onclick = function () {
      var tid = threadId(); if (!tid) { finish(); return; }
      yes.disabled = true; no.disabled = true; yes.textContent = 'Suppression…'; err.hidden = true;
      fetch('/api/negociation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', thread: tid, productId: pid }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok && j.ok !== false, status: r.status, j: j }; }); })
        .then(function (res) {
          if (res.ok) { finish(); return; }
          yes.disabled = false; no.disabled = false; yes.textContent = 'Supprimer';
          err.textContent = res.status === 409 ? (res.j.error || 'Cette discussion est conservée : une commande y est liée.') : 'Suppression impossible pour le moment. Réessayez dans un instant.'; err.hidden = false;
        })
        .catch(function () { yes.disabled = false; no.disabled = false; yes.textContent = 'Supprimer'; err.textContent = 'Impossible de joindre le serveur : vérifiez votre connexion. La discussion n’a pas été supprimée.'; err.hidden = false; });
    };
    document.body.appendChild(ov); document.addEventListener('keydown', onKey, true); no.focus();
  }

  // ── Synchronisation avec le serveur ──
  function mergeThread(th) {
    var pid = th && th.productId; if (!pid) return;
    var local = savedMsgs(pid), map = {}, out = [];
    (th.messages || []).forEach(function (m) { if (m && m.id) { map[m.id] = m; out.push(m); } });
    local.forEach(function (m) { if (!(m.id && map[m.id])) out.push(m); });      // messages locaux absents du serveur (dont « Non envoyé ») conservés
    var merged = putMsgs(pid, out);
    remember(th.basket
      ? { id: pid, name: th.name, basket: true, price: th.normal, lines: (th.lines || []).map(function (l) { return { pid: l.p, sku: l.sku || '', name: l.name || '', qty: l.q }; }) }
      : { id: pid, name: th.name });
    var meta = readMeta();
    meta[pid] = { status: th.status || '', ordered: !!th.ordered, code: th.code || '', until: th.until || 0, accepted: th.accepted || 0, lastAt: th.lastAt || 0 };
    writeMeta(meta);
    if (curPid() === pid && root) { msgs = merged; }
  }
  function sync(force) {                  // résout true si une requête a réellement été faite
    var t = threadId(); if (!t) return Promise.resolve(false);
    if (syncing) return syncing;
    if (!force && Date.now() - lastSync < 60000) return Promise.resolve(false);
    lastSync = Date.now();
    syncing = fetch('/api/negociation?sync=1&thread=' + enc(t), { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        (j.threads || []).forEach(mergeThread);
        // Discussion déjà synchronisée puis absente du serveur = supprimée par la boutique : on l'oublie ici aussi
        // (sauf message en cours d'envoi ou « Non envoyé », qui ne sont jamais perdus).
        var present = {}, metaNow = readMeta(); (j.threads || []).forEach(function (t) { if (t && t.productId) present[t.productId] = 1; });
        startedIds().forEach(function (pid) {
          var msgsLocal = savedMsgs(pid), lastTs = msgsLocal.length ? msgsLocal[msgsLocal.length - 1].ts || 0 : 0;
          if (!present[pid] && !hasPending(pid) && (metaNow[pid] || Date.now() - lastTs > 10 * 60 * 1000)) wipeLocal(pid);
        });
        try { sessionStorage.setItem('ns_nego_sync_at', String(Date.now())); } catch (e) {}
        paintDot(); paintBanner();
        if (root && document.body.classList.contains('nm-open') && view === 'chat') render();
        if (view === 'home') home();
        return true;
      })
      .catch(function () { lastSync = 0; return false; })
      .then(function (ran) { syncing = null; return ran; });
    return syncing;
  }

  // « Mes négociations » : le client RECHERCHE un produit (toute la boutique). On ne montre jamais quels produits sont négociables :
  // une fois le produit choisi, le serveur dit s'il accepte la négociation ou si son prix est fixe.
  function loadCatalogue() {
    if (catalogue) return Promise.resolve(catalogue);
    return fetch('/api/catalogue', { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) {
        if (!d || !Array.isArray(d.products)) throw 0;
        catalogue = d.products.filter(function (p) { return p && p.id && p.name; });
        return catalogue;
      });
  }
  var OFFRE = 'Cet article est en offre : son prix n’est pas négociable.';
  var reason = '';                   // motif du dernier refus ('offer' : article en offre)
  function canNegotiate(id) {        // true / false ; en cas d'échec réseau : true (le serveur refusera de toute façon un prix fixe)
    return fetch('/api/negociation?negotiable=' + enc(id), { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { reason = j.reason || ''; return j.negotiable !== false; })
      .catch(function () { return true; });
  }

  // ── Liste « Mes négociations » ──
  var homeApi = null;     // { box, body, sub, shut } de la fenêtre ouverte
  var homeAdded = {};     // produits dont l'offre vient d'être ajoutée au panier depuis la liste
  function home() {
    if (!homeApi) return; var body = homeApi.body, sub = homeApi.sub; view = 'home';
    var ix = readIndex(), ids = startedIds(), meta = readMeta(), seen = readJSON(KSEEN, {});
    var rows = ids.map(function (id) {
      var ms = savedMsgs(id).slice().sort(function (x, y) { return x.ts - y.ts; });
      return { id: id, p: ix[id] || null, last: ms[ms.length - 1] || null, offer: lastOffer(ms), meta: meta[id] || {}, vend: lastVendorTs(id) };
    }).sort(function (x, y) { return (y.last ? y.last.ts : 0) - (x.last ? x.last.ts : 0); });
    sub.textContent = rows.length ? rows.length + (rows.length > 1 ? ' discussions' : ' discussion') : 'Aucune négociation pour le moment';
    body.innerHTML = '';
    var wrap = el('div', rows.length ? 'nm-list nm-plist' : 'nm-home');
    if (!rows.length) wrap.appendChild(el('p', 'nm-empty', 'Vous n’avez aucune négociation en cours.'));
    rows.forEach(function (r) {
      var st = r.offer ? offerState(r.offer, r.id) : '', live = st === 'live';
      var item = el('div', 'nm-item');
      var b = el('button', 'nm-prod'); b.type = 'button';
      var info = el('span', 'nm-prod-i'), ttl = el('b', '', r.p && r.p.name ? r.p.name : 'Produit'); info.appendChild(ttl);
      var l = r.last;
      info.appendChild(el('small', '', l ? (l.from === 'client' ? 'Vous : ' : 'Vendeur : ') + String(l.text || '').slice(0, 70) : ''));
      if (live) info.appendChild(el('small', 'nm-prod-t', '⏳ ' + money(r.offer.price) + ' · encore ' + leftTxt(r.offer.until)));
      b.appendChild(info);
      var chip = r.meta.ordered ? ['Commandée ✓', ' nm-done'] : live ? ['Prix accepté', ' nm-ok'] : st === 'expired' ? ['Offre expirée', ' nm-off'] : r.vend > (seen[r.id] || 0) ? ['Réponse', ' nm-new'] : ['Ouvrir', ''];
      b.appendChild(el('span', 'nm-prod-p' + chip[1], chip[0]));
      b.onclick = function () { openByPid(r.id, r.p && r.p.name); };
      item.appendChild(b);
      if (live) {
        var added = homeAdded[r.id];
        var add = el('button', 'nm-prod-add' + (added ? ' nm-prod-add--done' : ''), added ? 'Ajouté au panier ✓ · Voir le panier' : 'Ajouter au panier · ' + money(r.offer.price)); add.type = 'button';
        add.onclick = function () {
          if (homeAdded[r.id]) { if (homeApi) homeApi.shut(); goCart(); return; }
          var o = liveOffer(r.id); if (!o) { home(); return; }
          if (useOffer(o, true)) { homeAdded[r.id] = true; home(); }
        };
        item.appendChild(add);
      }
      if (!r.meta.ordered) {            // une discussion liée à une commande est conservée
        var del = el('button', 'nm-del', 'Supprimer'); del.type = 'button';
        del.setAttribute('aria-label', 'Supprimer la discussion « ' + (r.p && r.p.name ? r.p.name : 'produit') + ' »');
        del.onclick = function () { askDelete(r.id, r.p && r.p.name, function () { if (view === 'home') home(); }); };
        item.appendChild(del);
      }
      wrap.appendChild(item);
      if (!(r.p && r.p.name)) loadCatalogue().then(function (list) { var f = list.filter(function (x) { return x.id === r.id; })[0]; if (f) { ttl.textContent = f.name; remember(f); } }).catch(function () {});
    });
    wrap.appendChild(el('p', 'nm-note', 'Seuls certains produits peuvent être négociés. Les autres sont à prix fixe, comme les articles en offre.'));
    var addN = el('button', 'nm-add', '+ Ajouter une négociation'); addN.type = 'button'; addN.onclick = browse;
    wrap.appendChild(addN); body.appendChild(wrap);
  }
  function browse() {                                 // recherche d'un produit (pas de liste par catégories)
    if (!homeApi) return; var body = homeApi.body; view = 'browse';
    homeApi.sub.textContent = 'Recherche un produit';
    body.innerHTML = '';
    var bar = el('div', 'nm-search');
    var inp = el('input', 'nm-q'); inp.type = 'search'; inp.placeholder = 'Nom du produit…'; inp.setAttribute('aria-label', 'Rechercher un produit'); inp.autocomplete = 'off'; inp.maxLength = 60;
    bar.appendChild(inp);
    var list = el('div', 'nm-list nm-plist');
    var back = el('button', 'nm-back', '← Retour'); back.type = 'button'; back.onclick = home;
    body.appendChild(bar); body.appendChild(list);
    var msg = el('p', 'nm-note', 'Écrivez le nom d’un article. Certains articles acceptent une négociation, d’autres sont à prix fixe.');
    function paint(items) {
      var q = fold(inp.value).trim();
      list.innerHTML = ''; list.appendChild(back);
      if (q.length < 2) { list.appendChild(msg); return; }
      var words = q.split(/\s+/);
      var rows = items.filter(function (p) { var n = fold(p.name); return words.every(function (w) { return n.indexOf(w) > -1; }); }).slice(0, 20);
      if (!rows.length) { list.appendChild(el('p', 'nm-empty', 'Aucun article trouvé pour « ' + inp.value.trim() + ' ».')); return; }
      rows.forEach(function (p) {
        var b = el('button', 'nm-prod'); b.type = 'button';
        var info = el('span', 'nm-prod-i'); info.appendChild(el('b', '', p.name)); info.appendChild(el('small', '', Number(p.price) > 0 ? 'Prix affiché · ' + money(p.price) : (p.category || '')));
        b.appendChild(info); b.appendChild(el('span', 'nm-prod-p', 'Choisir'));
        b.onclick = function () {
          b.disabled = true;
          canNegotiate(p.id).then(function (ok) {
            if (ok) openChat(p);
            else { b.disabled = false; homeApi && homeApi.shut(); notNegotiable({ id: p.id, name: p.name }, reason === 'offer' ? OFFRE : ''); }
          });
        };
        list.appendChild(b);
      });
    }
    var all = null;
    list.appendChild(back); list.appendChild(el('p', 'nm-empty', 'Chargement…'));
    loadCatalogue().then(function (items) { all = items; paint(all); inp.focus(); }).catch(function () {
      list.innerHTML = ''; list.appendChild(back); list.appendChild(el('p', 'nm-empty', 'Impossible de charger les produits pour le moment. Réessayez dans un instant.'));
    });
    inp.addEventListener('input', function () { if (all) paint(all); });
  }
  function openChat(p) { chosen = { id: p.id, sku: p.sku || '', name: p.name, price: Number(p.price) || 0 }; if (p.basket) { chosen.basket = true; chosen.lines = p.lines || []; } if (homeApi) homeApi.shut(); open(); }
  function openByPid(pid, pname) {          // ouvre la discussion d'un produit connu (liste, panier, bandeau)
    var ix = readIndex()[pid] || {};
    if (ix.name || pname) { openChat({ id: pid, sku: ix.sku || '', name: ix.name || pname, price: ix.price || 0, basket: ix.basket, lines: ix.lines }); return; }
    if (isBasketPid(pid)) { flash('Ce panier n’est plus disponible.'); return; }
    loadCatalogue().then(function (list) { var f = list.filter(function (x) { return x.id === pid; })[0]; openChat(f || { id: pid, name: 'Produit', price: 0 }); })
      .catch(function () { openChat({ id: pid, name: 'Produit', price: 0 }); });
  }
  function picker(searchFirst) {
    var box = el('section', 'nm'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Mes négociations');
    box.innerHTML = '<header class="nm-head"><button type="button" class="nm-x" aria-label="Fermer">✕</button><div class="nm-ttl"><b>Mes négociations</b><small></small></div></header><div class="nm-body"></div>';
    document.body.appendChild(box); document.body.classList.add('nm-open');
    function shut() { document.body.classList.remove('nm-open'); if (box.parentNode) box.parentNode.removeChild(box); document.removeEventListener('keydown', esc); homeApi = null; view = ''; stopTick(); }
    function esc(e) { if (e.key === 'Escape') shut(); }
    document.addEventListener('keydown', esc);
    box.querySelector('.nm-x').onclick = shut;
    homeApi = { box: box, body: box.querySelector('.nm-body'), sub: box.querySelector('.nm-ttl small'), shut: shut };
    if (searchFirst) browse(); else { home(); startTick(); sync(true).then(function () { if (homeApi && view === 'home') home(); }); }
  }
  function notNegotiable(p, message) {      // fiche d'un produit (ou d'un panier) à prix fixe
    var box = el('section', 'nm'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<header class="nm-head"><button type="button" class="nm-x" aria-label="Fermer">✕</button><div class="nm-ttl"><b>Prix fixe</b><small></small></div></header><div class="nm-body"><div class="nm-home"><p class="nm-empty"></p><button type="button" class="nm-add">Chercher un autre article</button></div></div>';
    box.querySelector('small').textContent = p.name;
    box.querySelector('.nm-empty').textContent = message || 'Le prix de cet article est fixe : il n’est pas négociable.';
    document.body.appendChild(box); document.body.classList.add('nm-open');
    function shut() { document.body.classList.remove('nm-open'); if (box.parentNode) box.parentNode.removeChild(box); }
    box.querySelector('.nm-x').onclick = shut;
    box.querySelector('.nm-add').onclick = function () { shut(); picker(true); };
  }

  // ── Discussion ──
  function render() {
    if (!root) return;
    var pid = curPid();
    var list = root.querySelector('.nm-list'); list.innerHTML = ''; msgs.sort(function (a, b) { return a.ts - b.ts; });
    var cp0 = currentProduct(), isBasket = Boolean(cp0 && cp0.basket);
    if (isBasket) list.appendChild(basketCard(cp0));
    if (!msgs.length) list.appendChild(el('p', 'nm-empty', isBasket ? 'Proposez un prix pour l’ensemble du panier. Le vendeur vous répond ici, dans cette discussion.' : 'Écrivez votre message ou proposez un prix. Le vendeur vous répond ici, dans cette discussion.'));
    var lastDecision = null;      // dernière décision de l'équipe (contre-offre / acceptation) : seule une contre-offre encore ouverte propose « D’accord »
    msgs.forEach(function (m) { if (m.from === 'vendeur' && (m.offer || m.counter || m.type === 'Refus')) lastDecision = m; });
    msgs.forEach(function (m) {
      var me = m.from === 'client';
      var b = el('div', 'nm-b ' + (me ? 'nm-b--me' : 'nm-b--them') + (m.err ? ' nm-b--err' : '') + (m.offer ? ' nm-b--offer' : ''));
      b.appendChild(document.createTextNode(m.text));
      if (m.offer) {
        var st = offerState(m.offer, pid), card = el('div', 'nm-offer');
        var hb = el('b', '', (isBasket ? '✅ Prix global accepté : ' : '✅ Prix accepté : ') + money(m.offer.price) + ' '); hb.appendChild(el('span', 'ng-badge', 'Négocié')); card.appendChild(hb);
        var info = st === 'ordered' ? 'Commandée ✓ — ce prix a été utilisé pour votre commande.'
          : st === 'replaced' ? 'Cette offre a été remplacée par une autre.'
          : st === 'expired' ? 'Cette offre a expiré. Écrivez-nous pour en discuter à nouveau.'
          : (m.offer.until ? '⏳ ' + left(m.offer.until) + ' · expire à ' + hhmm(m.offer.until) + (new Date(m.offer.until).toDateString() !== new Date().toDateString() ? ' (demain)' : '') + (isBasket ? ' · tout le panier' : ' · 1 unité') : 'Offre valable · ' + (isBasket ? 'tout le panier' : '1 unité'));
        card.appendChild(el('span', '', info));
        if (st === 'live') {
          var inCart = offerInCart(m.offer);
          var a = el('button', 'nm-use' + (inCart ? ' nm-use--done' : ''), inCart ? 'Ajouté au panier ✓ · Voir le panier' : '🛒 Ajouter au panier · ' + money(m.offer.price)); a.type = 'button';
          a.onclick = function () { if (offerInCart(m.offer)) { close(); goCart(); return; } if (useOffer(withPid(m.offer, pid), true)) render(); };
          card.appendChild(a);
          var u = el('button', 'nm-use nm-use--sec', 'Commander à ce prix'); u.type = 'button';
          u.onclick = function () { useOffer(withPid(m.offer, pid)); }; card.appendChild(u);
        }
        b.appendChild(card);
      } else if (m.counter && m.type === 'Contre-offre' && m === lastDecision) {
        var q = el('button', 'nm-quick', 'Accepter'); q.type = 'button'; q.setAttribute('aria-label', 'Accepter la contre-offre de ' + money(m.counter.price));
        q.onclick = function () { reply('J’accepte ' + money(m.counter.price) + '.', true); };
        b.appendChild(q);
      }
      var s = el('small', '', hhmm(m.ts) + (m.err ? ' · Non envoyé' + (m.errMsg ? ' : ' + m.errMsg : '') : ''));
      if (m.err) { var r = el('button', 'nm-retry', 'Réessayer'); r.type = 'button'; r.onclick = function () { send(m); }; s.appendChild(r); }
      b.appendChild(s); list.appendChild(b);
    });
    list.scrollTop = list.scrollHeight;
    markSeen(pid);
  }
  function offerInCart(o) {
    try {
      if (o.productId && isBasketPid(o.productId) || isBasketPid(curPid())) { var bo = window.nsBasket && window.nsBasket.read(); return Boolean(bo && bo.code === o.code); }
      return readJSON(KC, []).some(function (i) { return i && i.name === o.product && i.offer === o.code; });
    } catch (e) { return false; }
  }
  // Récapitulatif du panier négocié (articles, quantités, total normal) en tête de la discussion.
  function basketCard(cp) {
    var box = el('div', 'nm-cart'), total = 0;
    box.appendChild(el('b', '', '🧺 Panier négocié'));
    (cp.lines || []).forEach(function (l) {
      var sub = (Number(l.unit) || 0) * l.qty; total += sub;
      box.appendChild(el('span', 'nm-cart-l', l.name + ' ×' + l.qty + (sub ? ' — ' + money(sub) : '')));
    });
    var normal = Number(cp.price) || total;
    if (normal) box.appendChild(el('span', 'nm-cart-t', 'Total normal : ' + money(normal)));
    return box;
  }
  function withPid(o, pid) { var c = {}; for (var k in o) c[k] = o[k]; c.pid = pid; if (!c.product) c.product = (readIndex()[pid] || {}).name || (currentProduct() || {}).name || ''; return c; }

  // Ajoute l'article au panier au prix négocié ; le serveur re-vérifie le code (produit, validité, plancher) à la commande.
  function useOffer(o, silent) {
    if (!o || (o.until && o.until < Date.now())) return false;
    if (isBasketPid(o.pid)) return useBasketOffer(o, silent);
    if (window.nsBasket) window.nsBasket.clear();            // prix par article et prix global ne se cumulent pas : le dernier choisi l'emporte
    var done = false;
    if (!o.product) o = withPid(o, o.pid);
    if (typeof window.csAddNegotiated === 'function') done = window.csAddNegotiated(o, silent);       // accueil : panier en mémoire
    else {                                                                                              // page produit : panier lu dans le stockage
      try {
        var cart = readJSON(KC, []); if (!Array.isArray(cart)) cart = [];
        var it = cart.filter(function (i) { return i && i.name === o.product; })[0];
        if (!it) { it = { name: o.product, sku: o.sku || '', quantity: 1 }; cart.push(it); }
        it.offer = o.code; it.offerPrice = Math.round(o.price); it.offerUntil = o.until || 0; if (o.pid) it.offerPid = o.pid;
        ls(KC, JSON.stringify(cart)); try { window.dispatchEvent(new Event('cs-cart-changed')); } catch (e) {}
        if (typeof window.updateFloatCount === 'function') window.updateFloatCount();
        done = true;
      } catch (e) { done = false; }
    }
    if (done) {
      if (silent) { paintBanner(); return true; }
      if (root) close();
      goCart();
    }
    return done;
  }
  // Prix global : le panier devient EXACTEMENT le panier négocié (articles et quantités), puis le prix est rangé dans nsBasket.
  function useBasketOffer(o, silent) {
    var ix = readIndex()[o.pid] || {}, lines = ix.lines || [];
    if (!window.nsBasket || !lines.length) return false;
    var cart = readJSON(KC, []); if (!Array.isArray(cart)) cart = [];
    var next = lines.map(function (l) {
      var old = cart.filter(function (i) { return i && (i.name === l.name || (l.sku && i.sku === l.sku)); })[0] || {};
      var it = { name: l.name, sku: l.sku || old.sku || '', quantity: l.qty };
      if (old.size) it.size = old.size;
      return it;
    });
    var identical = window.nsBasket.matches({ lines: lines }, cart);
    if (!identical && cart.length && !window.confirm('Pour appliquer ce prix, votre panier sera remplacé par le panier négocié (' + lines.length + ' article' + (lines.length > 1 ? 's' : '') + '). Continuer ?')) return false;
    if (!identical) {
      if (typeof window.csSetCart === 'function') window.csSetCart(next);
      else { ls(KC, JSON.stringify(next)); try { window.dispatchEvent(new Event('cs-cart-changed')); } catch (e) {} if (typeof window.updateFloatCount === 'function') window.updateFloatCount(); }
    }
    window.nsBasket.write({ code: o.code, price: Math.round(o.price), until: o.until || 0, pid: o.pid, normal: ix.price || 0, lines: lines.map(function (l) { return { sku: l.sku || '', name: l.name, qty: l.qty }; }) });
    if (silent) { paintBanner(); return true; }
    if (root) close();
    goCart();
    return true;
  }
  function goCart() {
    if (typeof window.csOpenProductCart === 'function') window.csOpenProductCart();
    else if (typeof window.csOpenCart === 'function') window.csOpenCart();
    else location.href = '/#panier';
  }

  function send(m) {
    m.err = false; m.errMsg = ''; render(); touch();
    fetch('/api/negociation', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(m.lines
        ? { thread: thread, name: name, basketId: m.pid, basket: m.lines.map(function (l) { return { productId: l.pid, sku: l.sku, name: l.name, qty: l.qty }; }), text: m.text, id: m.id, acceptCounter: m.acceptCounter ? true : undefined }
        : { thread: thread, name: name, productId: m.pid, sku: m.sku, product: product(), text: m.text, id: m.id, acceptCounter: m.acceptCounter ? true : undefined }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || j.ok === false) { var e = new Error(j.error || ''); e.status = r.status; throw e; } return j; }); })
      .then(function (j) {
        m.id = (j && j.id) || m.id;
        if (j && j.offer && j.reply) {            // contre-offre acceptée : l'offre existe déjà, on affiche « Ajouter au panier » tout de suite
          var mt = readMeta(); mt[m.pid] = { status: 'Acceptée', ordered: false, code: j.offer.code, until: j.offer.until || 0, accepted: j.offer.price, lastAt: Date.now() }; writeMeta(mt);
          if (!msgs.some(function (x) { return x.id === j.reply.id; })) msgs.push(j.reply);
        }
        save(); render(); schedule();
      })
      .catch(function (e) { m.err = true; m.errMsg = e && (e.status === 422 || e.status === 409) ? String(e.message || '').slice(0, 90) : ''; save(); render(); });
  }
  function reply(text, acceptCounter) {
    var cp = currentProduct(); if (!cp) return;
    var m = { from: 'client', text: text, ts: Date.now(), id: 'c' + Date.now() + Math.random().toString(36).slice(2, 5), pid: cp.id, sku: cp.sku || '' };
    if (acceptCounter) m.acceptCounter = true;
    if (cp.basket) m.lines = cp.lines;                       // discussion « Panier entier » : le contenu du panier voyage avec le message
    msgs.push(m); save(); render(); send(m);
  }

  // ── Sondage économe ──
  function touch() { activeAt = Date.now(); }
  // Plus de sondage automatique (quota Airtable) : on interroge seulement à l'ouverture de la discussion, au retour sur l'onglet
  // et quand le client appuie sur ↻.
  function delay() { return 0; }
  function schedule() {
    clearTimeout(timer); timer = null;
    if (!root || view !== 'chat' || !document.body.classList.contains('nm-open') || document.hidden) return;
    var d = delay(); if (!d) return;
    timer = setTimeout(poll, d);
  }
  function poll() {
    if (polling) return; polling = true;
    var cp = currentProduct(); if (!cp || view !== 'chat') { polling = false; return; }
    ensureThread();
    fetch('/api/negociation?thread=' + enc(thread) + '&productId=' + enc(cp.id))
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        var add = (j.messages || []).filter(function (n) { return n.from === 'vendeur' && !msgs.some(function (m) { return m.id && m.id === n.id; }); });
        if (add.length) { msgs = msgs.concat(add); save(); render(); touch(); }
      }).catch(function () {})
      .then(function () { polling = false; schedule(); });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { clearTimeout(timer); return; }
    sync(false);                                                                 // retour sur l'onglet : une réponse a pu arriver entre-temps
    if (view === 'chat' && document.body.classList.contains('nm-open')) poll();
  });

  // Rafraîchit les comptes à rebours (stockage local uniquement : aucune requête) tant qu'une fenêtre est ouverte.
  function startTick() { stopTick(); tickTimer = setInterval(function () { if (!document.body.classList.contains('nm-open')) { stopTick(); return; } if (view === 'home') home(); else if (view === 'chat' && msgs.some(function (m) { return m.offer; })) render(); }, 30000); }
  function stopTick() { clearInterval(tickTimer); tickTimer = null; }

  function build() {
    root = el('section', 'nm'); root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Négocier avec le vendeur');
    root.innerHTML = '<header class="nm-head"><button type="button" class="nm-x" aria-label="Fermer la discussion">✕</button>' +
      '<div class="nm-ttl"><b>Négocier avec le vendeur</b><small></small></div><button type="button" class="nm-trash nm-refresh" aria-label="Actualiser" title="Voir les nouvelles réponses">↻</button><button type="button" class="nm-trash" aria-label="Supprimer cette discussion" title="Supprimer cette discussion">🗑</button><button type="button" class="nm-swap" aria-label="Mes négociations" title="Mes négociations">Mes négociations</button></header>' +
      '<div class="nm-list" aria-live="polite"></div>' +
      '<div class="nm-bar"><div class="nm-chips"><button type="button" class="nm-chip" data-p="Je propose ___ FCFA pour cet article.">Proposer un prix</button>' +
      '<button type="button" class="nm-chip" data-p="Pouvez-vous faire un geste sur le prix ?">Demander un geste</button></div>' +
      '<input class="nm-name" placeholder="Votre prénom" maxlength="40" autocomplete="given-name" aria-label="Votre prénom">' +
      '<div class="nm-row"><textarea class="nm-in" rows="1" maxlength="600" placeholder="Écrivez votre message…" aria-label="Votre message"></textarea>' +
      '<button type="button" class="nm-send" aria-label="Envoyer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div></div>';
    document.body.appendChild(root);
    var inp = root.querySelector('.nm-in'), nm = root.querySelector('.nm-name');
    root.querySelector('.nm-x').onclick = close;
    var lastManual = 0;
    root.querySelector('.nm-refresh').onclick = function () { if (Date.now() - lastManual < 5000) return; lastManual = Date.now(); poll(); };
    root.querySelector('.nm-swap').onclick = function () { close(); picker(); };
    root.querySelector('.nm-trash').onclick = function () { var pid = curPid(); if (pid) askDelete(pid, product(), function () { close(); picker(); }); };
    root.querySelectorAll('.nm-chip').forEach(function (c) { c.onclick = function () { inp.value = c.getAttribute('data-p'); inp.focus(); var i = inp.value.indexOf('___'); if (i > -1) inp.setSelectionRange(i, i + 3); }; });
    function go() {
      var t = inp.value.trim(); if (!t) return;
      name = nm.value.trim() || name; if (name) { ls(KN, name); nm.style.display = 'none'; }
      inp.value = ''; reply(t);
    }
    root.querySelector('.nm-send').onclick = go;
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && view === 'chat') close(); });
  }

  function open() {
    var cp = currentProduct();
    if (!cp) { picker(); return; }
    if (onProduct && !chosen && !cp.__ok) {     // fiche produit : on vérifie que l'article est négociable
      canNegotiate(cp.id).then(function (ok) { if (ok) { cp.__ok = true; open(); } else notNegotiable(cp, reason === 'offer' ? OFFRE : ''); });
      return;
    }
    ensureThread();
    remember(cp);
    KM = KMBASE + ':' + cp.id;                       // une discussion (et son historique local) par produit
    msgs = savedMsgs(cp.id);
    if (!root) build();
    view = 'chat';
    root.querySelector('.nm-ttl small').textContent = product() || 'Discussion avec la boutique';
    var chip0 = root.querySelector('.nm-chip');
    chip0.textContent = cp.basket ? 'Proposer un prix global' : 'Proposer un prix';
    chip0.setAttribute('data-p', cp.basket ? 'Je propose ___ FCFA pour tout le panier.' : 'Je propose ___ FCFA pour cet article.');
    var nm = root.querySelector('.nm-name'); nm.value = name; nm.style.display = name ? 'none' : '';
    document.body.classList.add('nm-open'); render(); touch(); startTick();
    // Historique complet depuis le serveur (messages client ET équipe) ; sinon, simple sondage des réponses de l'équipe.
    sync(false).then(function (ran) { if (view !== 'chat') return; if (!ran && msgs.length) poll(); else schedule(); });
  }
  function close() { document.body.classList.remove('nm-open'); clearTimeout(timer); stopTick(); view = ''; paintDot(); paintBanner(); }

  // ── Bandeau « Ton prix négocié » sur la fiche produit ──
  function paintBanner() {
    if (!onProduct) return;
    var p = window.nsProduct, row = document.querySelector('.product-info .price-row');
    var old = document.getElementById('nm-banner');
    if (!p || !p.id || !row) return;
    var o = liveOffer(p.id);
    if (!o) { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
    var inCart = false;
    try { inCart = readJSON(KC, []).some(function (i) { return i && i.name === o.product && i.offer === o.code; }); } catch (e) {}
    var box = old || el('div', 'nm-banner'); box.id = 'nm-banner'; box.innerHTML = '';
    var t = el('div', 'nm-banner-t');
    t.appendChild(el('b', '', 'Votre prix négocié : ' + money(o.price)));
    t.appendChild(el('span', '', (o.until ? 'valable encore ' + leftTxt(o.until) : 'offre valable') + ' · pour 1 unité'));
    box.appendChild(t);
    var b = el('button', 'nm-banner-b', inCart ? 'Voir mon panier' : 'Ajouter au panier'); b.type = 'button';
    b.onclick = function () { if (inCart) goCart(); else useOffer(o); };
    box.appendChild(b);
    if (!old) row.parentNode.insertBefore(box, row.nextSibling);
  }
  function mountBanner() {
    if (!onProduct) return; var tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (window.nsProduct && document.querySelector('.product-info .price-row')) { clearInterval(iv); paintBanner(); }
      else if (tries > 50) clearInterval(iv);
    }, 400);
    setInterval(paintBanner, 30000);
    window.addEventListener('cs-cart-changed', paintBanner);
  }

  // ── Points d'entrée ──
  // Bouton « Négocier » : sur une fiche produit → discussion de ce produit ; ailleurs → « Mes négociations » (liste + Ajouter).
  window.nsNegocier = function () { chosen = null; if (onProduct) open(); else picker(); };
  // Depuis le panier : « Tout le panier ». lines = [{ name, sku, qty, unit }] (lignes du panier). Les produits sont reconnus par le catalogue ;
  // le serveur dit ensuite si au moins un article est négociable (sinon : prix fixes).
  window.nsOpenBasketNegotiation = function (lines) {
    loadCatalogue().then(function (list) {
      var byId = {}, ids = [], missing = false;
      (lines || []).forEach(function (l) {
        var f = list.filter(function (x) { return (l.sku && x.sku === l.sku) || x.name === l.name; })[0];
        if (!f) { missing = true; return; }
        if (!byId[f.id]) { byId[f.id] = { pid: f.id, sku: f.sku || '', name: f.name, qty: 0, unit: Number(f.price) || 0 }; ids.push(f.id); }
        byId[f.id].qty += Number(l.qty) || 1;
      });
      if (missing || !ids.length) { flash('Un article du panier n’est pas reconnu : recharge la page.'); return; }
      var merged = ids.map(function (id) { return byId[id]; }), normal = merged.reduce(function (a, l) { return a + l.unit * l.qty; }, 0);
      var cp = { id: basketId(merged.map(function (l) { return { id: l.pid, qty: l.qty }; })), basket: true, lines: merged, price: normal, name: 'Panier entier (' + merged.length + ' article' + (merged.length > 1 ? 's' : '') + ')' };
      return fetch('/api/negociation?negotiable=' + enc(ids.join(',')), { headers: { Accept: 'application/json' } })
        .then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { reason = j.reason || ''; return j.negotiable !== false; }).catch(function () { return true; })
        .then(function (ok) { if (ok) openChat(cp); else notNegotiable({ name: 'Votre panier' }, reason === 'offer' ? 'Les articles en offre ne se négocient pas, et les autres ont un prix fixe.' : 'Aucun article de ce panier n’est négociable : les prix sont fixes.'); });
    }).catch(function () { flash('Impossible de charger les produits pour le moment. Réessayez dans un instant.'); });
  };
  // Depuis le panier : « Voir la discussion » / « Renégocier ».
  window.nsOpenNegotiation = function (pid, pname) {
    if (pid) { openByPid(pid, pname); return; }
    loadCatalogue().then(function (list) { var f = list.filter(function (x) { return fold(x.name) === fold(pname); })[0]; if (f) openChat(f); else picker(true); }).catch(function () { picker(true); });
  };
  // Après une commande passée avec un prix négocié : la discussion passe à « Commandée ✓ » sans attendre.
  window.nsNegoOrdered = function (pids) {
    var meta = readMeta(); (pids || []).forEach(function (pid) { if (pid) { meta[pid] = meta[pid] || {}; meta[pid].ordered = true; } }); writeMeta(meta);
    setTimeout(function () { sync(true); }, 4000);
  };

  // Au chargement : si ce navigateur a déjà négocié, on récupère l'état réel (réponses de l'équipe, offres, commandes) une seule fois.
  function boot() {
    paintDot(); mountBanner();
    var at = 0; try { at = Number(sessionStorage.getItem('ns_nego_sync_at')) || 0; } catch (e) {}
    if ((threadId() || startedIds().length) && Date.now() - at > 5 * 60 * 1000) setTimeout(function () { sync(true); }, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
