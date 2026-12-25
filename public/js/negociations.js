/* NordShop — page équipe « Négociations » (/negociations).
   Deux types de négociation, toujours indiqués : « Panier entier » (prix global, contenu du panier détaillé ligne par ligne,
   plancher du panier) et « Par article » (un produit, son prix affiché et son plancher).
   Connexion par mot de passe (NEGO_ADMIN_PASSWORD côté serveur), liste des discussions, conversation, réponse libre,
   contre-offre, acceptation (refusée par le serveur sous le prix plancher), refus.
   Pas d'actualisation automatique : chaque lecture consomme des requêtes Airtable (bouton ↻ pour actualiser). */
(function () {
  'use strict';
  var KEY = 'ns_nego_admin_v1', KSEEN = 'ns_nego_seen_v1', KSET = 'ns_nego_set_v1';
  var app = document.getElementById('app');
  var S = { token: '', who: '', threads: [], filter: 'todo', openId: '', detail: null, seen: {}, known: null, sound: true, paused: false, touch: Date.now(), ui: {} };
  var forceFresh = false;

  ['ns_tournee_v1', 'ns_tournee_data_v1', 'ns_tournee_mode', 'ns_tournee_son'].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} }); // ancienne page « Ma tournée »

  // ── Utilitaires ──
  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i]; if (c == null || c === false) continue;
        if (Array.isArray(c)) add(c); else e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      }
    })(Array.prototype.slice.call(arguments, 2));
    return e;
  }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} return null; }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0).replace(/[\u202f\u00a0]/g, ' ') + ' FCFA'; }
  function clock(ts) { var d = new Date(ts); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  function ago(ts) {
    var s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'à l’instant';
    if (s < 3600) return Math.round(s / 60) + ' min';
    if (s < 86400) return Math.round(s / 3600) + ' h';
    if (s < 172800) return 'hier';
    return new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  }
  function until(ts) {
    var m = Math.round((ts - Date.now()) / 60000);
    if (m <= 0) return 'expirée';
    return m >= 60 ? 'dans ' + Math.floor(m / 60) + ' h ' + ('0' + (m % 60)).slice(-2) : 'dans ' + m + ' min';
  }
  function toast(text, bad) {
    var t = h('div', { class: 'toast' + (bad ? ' bad' : ''), role: 'status', text: text });
    document.body.appendChild(t); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, bad ? 5000 : 2600);
  }
  function beep() {
    try {
      var C = window.AudioContext || window.webkitAudioContext; if (!C) return;
      var ctx = new C(), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = 880; g.gain.setValueAtTime(.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.25, ctx.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .35);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + .4);
    } catch (e) {}
  }
  function touch() {}

  // ── API ──
  function api(action, data) {
    var body = { action: action }; if (forceFresh && (action === 'threads' || action === 'thread')) { body.fresh = true; if (action === 'thread' || !S.openId) forceFresh = false; }
    if (action === 'threads' || action === 'thread') lastRead = Date.now();
    Object.keys(data || {}).forEach(function (k) { body[k] = data[k]; });
    return fetch('/api/negociation-admin', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (r.status === 401 && j.code === 'auth') { logout('Session expirée : reconnecte-toi.'); throw new Error('auth'); }
          if (!r.ok || j.ok === false) { var e = new Error(j.error || 'Erreur ' + r.status); e.code = j.code; e.status = r.status; throw e; }
          return j;
        });
      });
  }

  // ── Connexion ──
  function loginView(message) {
    app.innerHTML = '';
    var who = h('input', { id: 'lw', type: 'text', autocomplete: 'given-name', placeholder: 'Ex. Salim', value: ls('ns_nego_who') || '', maxlength: '60' });
    var pw = h('input', { id: 'lp', type: 'password', autocomplete: 'current-password', placeholder: 'Mot de passe de l’équipe' });
    var err = h('div', { class: 'err', role: 'alert', style: message ? '' : 'display:none', text: message || '' });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Se connecter' });
    var form = h('form', { onsubmit: function (e) {
      e.preventDefault(); err.style.display = 'none'; btn.disabled = true;
      fetch('/api/negociation-admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', who: who.value.trim(), password: pw.value }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'Connexion impossible.'); return j; }); })
        .then(function (j) { S.token = j.token; S.who = j.who; ls(KEY, JSON.stringify({ token: j.token, who: j.who })); ls('ns_nego_who', j.who); start(); })
        .catch(function (x) { err.textContent = x.message; err.style.display = ''; btn.disabled = false; });
    } }, h('label', { for: 'lw', text: 'Ton prénom' }), who, h('label', { for: 'lp', text: 'Mot de passe' }), pw, btn, err);
    app.appendChild(h('div', { class: 'lg' }, h('div', { class: 'lg-card' }, h('h1', { text: 'Négociations' }), h('p', { text: 'Espace réservé à l’équipe NordShop. Ton prénom apparaît sur tes réponses.' }), form)));
    (who.value ? pw : who).focus();
  }
  function logout(message) { ls(KEY, null); S.token = ''; S.detail = null; S.openId = ''; S.known = null; loginView(message); }

  // ── Structure de la page ──
  function build() {
    app.innerHTML = '';
    var bell = h('button', { class: 'ib', type: 'button', 'aria-label': 'Sons et notifications', onclick: toggleSound });
    var refresh = h('button', { class: 'ib', type: 'button', 'aria-label': 'Actualiser', text: '↻', onclick: function () { forceFresh = true; refreshList(true); if (S.openId) loadDetail(false); } });
    var out = h('button', { class: 'ib', type: 'button', 'aria-label': 'Se déconnecter', text: '⎋', onclick: function () { logout(); } });
    var flt = h('div', { class: 'flt', role: 'tablist' });
    var items = h('div', { class: 'items' });
    var list = h('section', { class: 'nz-list' },
      h('header', { class: 'hd' }, h('div', { class: 'tt' }, h('b', { text: 'Négociations' }), h('small', { text: 'Connecté : ' + S.who })), bell, refresh, out), flt, items);
    var detail = h('section', { class: 'nz-detail' }, h('div', { class: 'hint', text: 'Choisis une discussion pour répondre au client.' }));
    var root = h('div', { class: 'nz' }, list, detail);
    app.appendChild(root);
    S.ui = { root: root, bell: bell, flt: flt, items: items, detail: detail };
    paintBell();
  }
  function toggleSound() {
    touch(); S.sound = !S.sound; ls(KSET, JSON.stringify({ sound: S.sound })); paintBell();
    if (S.sound) { beep(); if (window.Notification && Notification.permission === 'default') { try { Notification.requestPermission(); } catch (e) {} } }
    toast(S.sound ? 'Alertes activées (son et notifications)' : 'Alertes désactivées');
  }
  function paintBell() { if (!S.ui.bell) return; S.ui.bell.className = 'ib' + (S.sound ? ' on' : ''); S.ui.bell.textContent = S.sound ? '🔔' : '🔕'; }

  // ── Liste ──
  var FILTERS = [['todo', 'À traiter'], ['counter', 'En cours'], ['accepted', 'Acceptées'], ['all', 'Toutes']];
  function inFilter(t, f) {
    if (f === 'all') return true;
    if (f === 'todo') return t.status === 'Ouverte' || Boolean(t.last && t.last.author === 'Client');   // le dernier mot est au client : à traiter, quel que soit le statut
    if (f === 'counter') return t.status === 'Contre-offre';
    if (f === 'accepted') return t.status === 'Acceptée';
    return true;
  }
  function kindLabel(t) { return t.kind === 'basket' ? 'Panier entier' : t.kind === 'article' ? 'Par article' : 'Ancien fil'; }
  function productLine(t) {
    if (t.kind === 'basket') return '🧺 Panier entier · ' + t.articles + ' article' + (t.articles > 1 ? 's' : '') + ' (' + t.units + ' unité' + (t.units > 1 ? 's' : '') + ')';
    return t.product || 'Produit non précisé';
  }
  function unread(t) { return Boolean(t.last && t.last.author === 'Client' && t.last.at > (S.seen[t.id] || 0)); }
  function paintList() {
    if (!S.ui.items) return;
    S.ui.flt.innerHTML = '';
    FILTERS.forEach(function (f) {
      var n = S.threads.filter(function (t) { return inFilter(t, f[0]); }).length;
      S.ui.flt.appendChild(h('button', { class: 'chip' + (S.filter === f[0] ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(S.filter === f[0]), onclick: function () { S.filter = f[0]; paintList(); } }, f[1], h('i', { text: String(n) })));
    });
    S.ui.items.innerHTML = '';
    var rows = S.threads.filter(function (t) { return inFilter(t, S.filter); });
    if (!rows.length) S.ui.items.appendChild(h('div', { class: 'empty', text: S.filter === 'todo' ? 'Rien à traiter pour le moment. Les nouveaux messages des clients apparaîtront ici.' : 'Aucune discussion dans cette catégorie.' }));
    rows.forEach(function (t) {
      var tags = [h('span', { class: 'tag kind ' + (t.kind || ''), text: kindLabel(t) }), h('span', { class: 'tag ' + t.status, text: t.status })];
      if (t.proposed) tags.push(h('span', { class: 'tag price', text: 'Propose ' + money(t.proposed) }));
      if (t.needsProduct) tags.push(h('span', { class: 'tag floor', text: 'À rattacher à un produit' }));
      if (t.belowFloor) tags.push(h('span', { class: 'tag floor', text: '⚠ sous le plancher' }));
      if (t.ordered) tags.push(h('span', { class: 'tag Acceptée', text: 'Commandée ✓' }));
      S.ui.items.appendChild(h('button', { class: 'it' + (S.openId === t.id ? ' sel' : '') + (unread(t) ? ' unread' : ''), type: 'button', onclick: function () { touch(); openThread(t.id); } },
        h('div', { class: 'av', text: (t.name || '?').trim().charAt(0).toUpperCase() }),
        h('div', { class: 'bd' },
          h('div', { class: 'r1' }, h('b', { text: t.name }), h('time', { text: ago(t.lastAt) })),
          h('div', { class: 'pr', text: productLine(t) }),
          h('div', { class: 'pv', text: t.last ? (t.last.author === 'Vendeur' ? 'Toi : ' : '') + t.last.text : 'Aucun message' }),
          h('div', { class: 'bg' }, tags))));
    });
    var n = S.threads.filter(unread).length; document.title = (n ? '(' + n + ') ' : '') + 'Négociations — espace équipe';
  }
  function refreshList(manual) {
    return api('threads').then(function (j) {
      S.threads = j.threads || [];
      // alertes : nouveau message d'un client depuis le dernier rafraîchissement
      var fresh = [];
      if (S.known) S.threads.forEach(function (t) { if (t.last && t.last.author === 'Client' && t.last.at > (S.known[t.id] || 0) && !(t.id === S.openId && !document.hidden)) fresh.push(t); });
      S.known = S.known || {}; S.threads.forEach(function (t) { S.known[t.id] = t.last ? t.last.at : 0; });
      if (fresh.length && S.sound) {
        beep();
        if (document.hidden && window.Notification && Notification.permission === 'granted') { try { var t0 = fresh[0]; new Notification('Négociation — ' + t0.name, { body: (t0.proposed ? money(t0.proposed) + ' · ' : '') + t0.last.text, tag: t0.id }); } catch (e) {} }
      }
      if (S.openId && !document.hidden) { var cur = S.threads.filter(function (t) { return t.id === S.openId; })[0]; if (cur && cur.last && cur.last.at > (S.seen[cur.id] || 0)) S.seen[cur.id] = cur.last.at; ls(KSEEN, JSON.stringify(S.seen)); }
      paintList();
    }).catch(function (e) { if (e.message !== 'auth' && (manual || !S.known)) toast(e.message, true); });
  }

  // ── Conversation ──
  function openThread(id) {
    S.openId = id; S.detail = null; S.ui.root.className = 'nz nz--detail'; try { history.replaceState(null, '', '#' + id); } catch (e) {}
    S.ui.detail.innerHTML = ''; S.ui.detail.appendChild(h('div', { class: 'hint', text: 'Chargement…' }));
    paintList(); loadDetail(true);
  }
  function loadDetail(first) {
    var id = S.openId; if (!id) return Promise.resolve();
    return api('thread', { id: id }).then(function (j) {
      if (id !== S.openId) return;
      S.detail = j;
      var t = S.threads.filter(function (x) { return x.id === id; })[0];
      var lastAt = j.messages.length ? j.messages[j.messages.length - 1].ts : Date.now();
      S.seen[id] = Math.max(S.seen[id] || 0, lastAt); ls(KSEEN, JSON.stringify(S.seen));
      if (first || !S.ui.msgs) buildDetail(); else { paintInfo(); paintMessages(false); }
      paintList();
    }).catch(function (e) {
      if (e.message === 'auth') return;
      if (!first) { toast(e.message, true); return; }
      S.ui.detail.innerHTML = '';
      S.ui.detail.appendChild(h('header', { class: 'hd' }, h('button', { class: 'ib back', type: 'button', 'aria-label': 'Retour à la liste', text: '←', onclick: function () { closeDetail(); paintList(); } }), h('div', { class: 'tt' }, h('b', { text: 'Discussion indisponible' }))));
      S.ui.detail.appendChild(h('div', { class: 'hint' }, h('p', { text: e.message }), h('button', { class: 'btn', type: 'button', text: 'Réessayer', onclick: function () { loadDetail(true); } })));
    });
  }
  function buildDetail() {
    var d = S.detail.thread;
    var back = h('button', { class: 'ib back', type: 'button', 'aria-label': 'Retour à la liste', text: '←', onclick: function () { S.openId = ''; S.ui.root.className = 'nz'; S.ui.detail.innerHTML = ''; S.ui.detail.appendChild(h('div', { class: 'hint', text: 'Choisis une discussion pour répondre au client.' })); S.ui.msgs = null; try { history.replaceState(null, '', location.pathname); } catch (e) {} paintList(); } });
    var info = h('div', { class: 'nfo-wrap' });
    var msgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
    var area = h('textarea', { rows: '1', maxlength: '2000', placeholder: 'Écris ta réponse au client…', 'aria-label': 'Ta réponse' });
    var send = h('button', { class: 'send', type: 'button', 'aria-label': 'Envoyer', onclick: function () { reply(); } });
    send.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    area.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && window.innerWidth >= 900) { e.preventDefault(); reply(); } });
    area.addEventListener('input', function () { area.style.height = 'auto'; area.style.height = Math.min(120, area.scrollHeight) + 'px'; });
    function reply() {
      var text = area.value.trim(); if (!text) return; touch(); send.disabled = true;
      api('reply', { id: S.openId, text: text }).then(function () { area.value = ''; area.style.height = 'auto'; return loadDetail(false); }).then(function () { refreshList(); })
        .catch(function (e) { if (e.message !== 'auth') toast(e.message, true); }).then(function () { send.disabled = false; });
    }
    var QR = ['Bonjour, merci pour votre intérêt !', 'C’est déjà notre meilleur prix.', 'Je regarde avec l’équipe et je reviens vers vous.'];
    var qr = h('div', { class: 'qr' }); QR.forEach(function (t) { qr.appendChild(h('button', { type: 'button', text: t, onclick: function () { area.value = (area.value ? area.value + ' ' : '') + t; area.focus(); } })); });
    var needsProduct = Boolean(S.detail && S.detail.thread && !S.detail.thread.productId && S.detail.thread.kind !== 'basket');
    var acts = h('div', { class: 'acts' },
      needsProduct ? h('button', { class: 'btn', type: 'button', text: 'Rattacher le produit', onclick: function () { sheet('link'); } }) : null,
      h('button', { class: 'btn sec', type: 'button', text: 'Contre-offre', onclick: function () { sheet('counter'); } }),
      h('button', { class: 'btn ok', type: 'button', text: 'Accepter', onclick: function () { sheet('accept'); } }),
      h('button', { class: 'btn bad', type: 'button', text: 'Refuser', onclick: function () { sheet('refuse'); } }));
    S.ui.detail.innerHTML = '';
    S.ui.detail.appendChild(h('header', { class: 'hd' }, back, h('div', { class: 'tt', id: 'dtt' }),
      h('button', { class: 'ib', type: 'button', 'aria-label': 'Supprimer la discussion', title: 'Supprimer la discussion', text: '🗑', onclick: function () { confirmDelete(); } }),
      h('button', { class: 'ib', type: 'button', 'aria-label': 'Actualiser', text: '↻', onclick: function () { forceFresh = true; loadDetail(false); } })));
    S.ui.detail.appendChild(info); S.ui.detail.appendChild(msgs);
    S.ui.detail.appendChild(h('div', { class: 'cmp' }, acts, qr, h('div', { class: 'rw' }, area, send)));
    S.ui.info = info; S.ui.msgs = msgs; S.ui.area = area;
    paintInfo(); paintMessages(true);
  }
  function paintInfo() {
    var d = S.detail.thread; var tt = document.getElementById('dtt');
    if (tt) { tt.innerHTML = ''; tt.appendChild(h('b', { text: d.name })); tt.appendChild(h('small', { text: d.kind === 'basket' ? '🧺 Panier entier · ' + (d.basket ? d.basket.count + ' article' + (d.basket.count > 1 ? 's' : '') : '') : (d.product || 'Produit non précisé') })); }
    var box = S.ui.info; box.innerHTML = '';
    var chips = [h('span', { class: 'tag kind ' + (d.kind || ''), text: kindLabel(d) }), h('span', { class: 'tag ' + d.status, text: d.status })];
    if (d.shown) chips.push(h('span', { class: 'tag price', text: (d.kind === 'basket' ? 'Total normal ' : 'Affiché ') + money(d.shown) }));
    if (d.proposed) chips.push(h('span', { class: 'tag price', text: 'Propose ' + money(d.proposed) }));
    if (d.floor !== null && d.floor !== undefined) chips.push(h('span', { class: 'tag floor', text: (d.kind === 'basket' ? 'Plancher du panier ' : 'Plancher ') + money(d.floor) }));
    if (d.belowFloor) chips.push(h('span', { class: 'tag floor', text: '⚠ proposition sous le plancher' }));
    var own = d.owner ? h('span', { class: 'own', text: 'Pris en charge par ' + d.owner }) : h('button', { class: 'claim', type: 'button', text: 'Prendre en charge', onclick: function () { touch(); api('claim', { id: d.id }).then(function () { toast('Tu prends cette discussion'); loadDetail(false); refreshList(); }).catch(function (e) { toast(e.message, true); }); } });
    box.appendChild(h('div', { class: 'nfo' }, chips, h('span', { class: 'sp' }), own));
    if (d.kind === 'basket') box.appendChild(basketTable(d.basket));
    if (d.ordered) box.appendChild(h('div', { class: 'offer' }, h('b', { text: 'Commande passée ✓ ' }), 'Le client a commandé avec le prix négocié (' + money(d.accepted) + ').'));
    else if (d.status === 'Acceptée' && d.until && d.until > Date.now()) box.appendChild(h('div', { class: 'offer' }, h('b', { text: 'Offre en cours : ' + money(d.accepted) }), ' · code ' + d.code + ' · expire ' + until(d.until) + ' (' + clock(d.until) + ')'));
  }
  // Contenu du panier négocié : article, quantité, prix unitaire, sous-total ; les articles à prix fixe sont signalés (ils ne baissent pas).
  function basketTable(b) {
    if (!b) return h('div', { class: 'bk' }, h('div', { class: 'bk-e', text: 'Contenu du panier illisible (voir « Détail du panier » dans Airtable).' }));
    var rows = b.lines.map(function (l) {
      return h('div', { class: 'bk-r' + (l.fixed ? ' fixed' : '') },
        h('span', { class: 'bk-n', text: l.name + ' ×' + l.qty }),
        h('span', { class: 'bk-p', text: money(l.sub) }),
        h('small', { text: money(l.unit) + ' l’unité' + (l.offer ? ' · en offre, non négociable' : l.fixed ? ' · prix fixe' : (l.floor !== null ? ' · plancher ' + money(l.floor) : '')) }));
    });
    return h('div', { class: 'bk' }, rows,
      h('div', { class: 'bk-t' }, h('span', { text: 'Total normal' }), h('b', { text: money(b.normal) })),
      h('div', { class: 'bk-t' }, h('span', { text: 'Plancher du panier' }), h('b', { text: money(b.floor) })));
  }
  function paintMessages(scroll) {
    var box = S.ui.msgs; var nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    box.innerHTML = '';
    var list = S.detail.messages;
    if (!list.length) box.appendChild(h('div', { class: 'hint', text: 'Aucun message.' }));
    list.forEach(function (m) {
      var label = m.type === 'Contre-offre' ? 'Contre-offre · ' + money(m.price) : m.type === 'Acceptation' ? 'Prix accepté · ' + money(m.price) : m.type === 'Refus' ? 'Refus' : (m.from === 'client' && m.price ? 'Prix cité · ' + money(m.price) : '');
      box.appendChild(h('div', { class: 'mb ' + m.from + (m.type && m.type !== 'Texte' ? ' t-' + m.type : '') },
        label ? h('span', { class: 'ty', text: label }) : null, h('div', { text: m.text }),
        h('small', { text: clock(m.ts) + (m.by ? ' · ' + m.by : '') })));
    });
    if (scroll || nearBottom) box.scrollTop = box.scrollHeight;
  }

  // ── Fenêtre Contre-offre / Accepter / Refuser ──
  function sheet(kind) {
    touch(); var d = S.detail.thread, products = S.detail.products || [];
    var whole = d.kind === 'basket';
    var titles = { counter: whole ? 'Contre-offre sur le panier' : 'Faire une contre-offre', accept: whole ? 'Accepter un prix global' : 'Accepter un prix', refuse: 'Refuser la demande', link: 'Rattacher à un produit' };
    var intro = {
      counter: whole ? 'Indique le TOTAL que tu proposes pour tout le panier. Le client peut répondre d’un clic.' : 'Le client reçoit ton prix et peut répondre d’un clic.',
      accept: whole ? 'Le prix est le TOTAL du panier (' + (d.basket ? d.basket.count + ' article' + (d.basket.count > 1 ? 's' : '') : 'panier') + '). Le client reçoit un bouton « Commander à ce prix », valable 12 h, uniquement pour ce panier identique ; la remise est répartie sur les lignes.' : 'Le client reçoit un bouton « Commander à ce prix », valable 12 h, pour 1 unité.',
      refuse: 'Le client reçoit ton message. Il pourra proposer un autre prix.',
      link: 'Ancienne discussion sans produit : choisis l’article concerné. Il sera lié à cette discussion (prix affiché et plancher compris).'
    };
    var defaults = {
      counter: function (p) { return p ? (whole ? 'Je peux faire ' + money(p) + ' pour l’ensemble du panier.' : 'Je peux faire ' + money(p) + ' pour cet article.') : ''; },
      accept: function (p) { return p ? (whole ? 'C’est d’accord pour ' + money(p) + ' pour tout le panier ! Offre valable 12 h. Appuyez sur « Commander à ce prix » pour valider.' : 'C’est d’accord pour ' + money(p) + ' ! Offre valable 12 h. Appuyez sur « Commander à ce prix » pour valider.') : ''; },
      refuse: function () { return 'Désolé, nous ne pouvons pas descendre à ce prix.'; },
      link: function () { return ''; }
    };
    var price = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'Ex. 4500', value: kind === 'accept' && d.proposed ? String(d.proposed) : '' });
    var text = h('textarea', { maxlength: '2000' }); text.value = defaults[kind](Number(price.value) || 0);
    var sel = null;
    if ((kind === 'accept' || kind === 'link') && !d.productId && d.kind !== 'basket') {
      sel = h('select', {}, h('option', { value: '', text: 'Choisis le produit…' }));
      products.forEach(function (p) { sel.appendChild(h('option', { value: p.id, text: p.name + (p.price ? ' — ' + money(p.price) : '') })); });
      if (S.detail.suggestion) sel.value = S.detail.suggestion;   // suggestion d'après le message du client : à vérifier
    }
    var note = h('div', {});
    var ok = h('button', { class: 'btn ' + (kind === 'refuse' ? 'bad' : kind === 'accept' ? 'ok' : ''), type: 'button', text: kind === 'refuse' ? 'Envoyer le refus' : kind === 'accept' ? 'Accepter ce prix' : kind === 'link' ? 'Rattacher ce produit' : 'Envoyer la contre-offre' });
    var cancel = h('button', { class: 'btn sec', type: 'button', text: 'Annuler', onclick: close });
    var box = h('div', { class: 'sh-box', role: 'dialog', 'aria-modal': 'true', 'aria-label': titles[kind] },
      h('h2', { text: titles[kind] }), h('p', { text: intro[kind] }),
      kind === 'refuse' || kind === 'link' ? null : h('label', { text: kind === 'accept' ? (whole ? 'Prix global accepté (FCFA)' : 'Prix accepté (FCFA)') : (whole ? 'Ta contre-offre pour le panier (FCFA)' : 'Ta contre-offre (FCFA)') }), kind === 'refuse' || kind === 'link' ? null : price,
      sel ? h('label', { text: S.detail.suggestion ? 'Produit concerné (suggéré d’après le message : vérifie-le)' : 'Produit concerné' }) : null, sel,
      kind === 'link' ? null : h('label', { text: 'Message au client' }), kind === 'link' ? null : text, note, h('div', { class: 'sh-row' }, cancel, ok));
    var ov = h('div', { class: 'sh', onclick: function (e) { if (e.target === ov) close(); } }, box);
    function close() { if (ov.parentNode) ov.parentNode.removeChild(ov); }
    var lastAuto = text.value;
    function floorNow() {
      if (d.floor !== null && d.floor !== undefined) return d.floor;
      var chosen = sel && sel.value ? products.filter(function (p) { return p.id === sel.value; })[0] : null;
      return chosen && chosen.floor !== null && chosen.floor !== undefined ? chosen.floor : null;
    }
    function shownNow() {
      var chosen = sel && sel.value ? products.filter(function (p) { return p.id === sel.value; })[0] : null;
      return d.shown || (chosen && chosen.price) || 0;
    }
    function check() {
      var v = Math.round(Number(String(price.value).replace(/\D/g, ''))) || 0; var floor = floorNow(), shown = shownNow();
      if (text.value === lastAuto || !text.value) { text.value = defaults[kind](v); lastAuto = text.value; }
      note.innerHTML = ''; var blocked = false;
      if (kind !== 'refuse' && kind !== 'link' && !v) blocked = true;
      if (kind === 'link') { ok.disabled = !(sel && sel.value); return; }
      if (kind === 'accept' && v) {
        if (floor !== null && v < floor) { blocked = true; note.appendChild(h('div', { class: 'msg-bad', text: 'Sous le ' + (whole ? 'plancher du panier' : 'prix plancher') + ' (' + money(floor) + ') : tu ne peux pas accepter ce prix. Fais une contre-offre ou refuse.' })); }
        else if (shown && (whole ? v >= shown : v > shown)) { blocked = true; note.appendChild(h('div', { class: 'msg-bad', text: (whole ? 'Le prix global doit être inférieur au total normal du panier (' : 'Le prix accepté ne peut pas dépasser le prix affiché (') + money(shown) + ').' })); }
        if (sel && !sel.value) blocked = true;
      }
      if (kind === 'counter' && v && floor !== null && v < floor) note.appendChild(h('div', { class: 'msg-warn', text: 'Cette contre-offre est sous le plancher (' + money(floor) + '). Elle sera envoyée, mais tu ne pourras pas l’accepter ensuite.' }));
      if (kind === 'refuse') blocked = false;
      ok.disabled = blocked;
    }
    price.addEventListener('input', check); text.addEventListener('input', function () { if (text.value !== lastAuto) lastAuto = '\u0000'; check(); }); if (sel) sel.addEventListener('change', check);
    ok.addEventListener('click', function () {
      ok.disabled = true; touch();
      api(kind, { id: d.id, text: text.value.trim(), price: Math.round(Number(String(price.value).replace(/\D/g, ''))) || undefined, productId: sel ? sel.value : undefined })
        .then(function (j) { close(); toast(kind === 'link' ? 'Produit rattaché' : kind === 'accept' ? 'Prix accepté — code ' + (j.code || '') : kind === 'counter' ? 'Contre-offre envoyée' : 'Refus envoyé'); return loadDetail(false); }).then(function () { refreshList(); })
        .catch(function (e) { if (e.message === 'auth') return; ok.disabled = false; note.innerHTML = ''; note.appendChild(h('div', { class: 'msg-bad', text: e.message })); });
    });
    document.body.appendChild(ov); check(); (kind === 'refuse' ? text : kind === 'link' ? sel : price).focus();
  }

  // ── Suppression d'une discussion (serveur) ──
  function closeDetail() {
    S.openId = ''; S.detail = null; S.ui.root.className = 'nz'; S.ui.detail.innerHTML = '';
    S.ui.detail.appendChild(h('div', { class: 'hint', text: 'Choisis une discussion pour répondre au client.' }));
    S.ui.msgs = null; try { history.replaceState(null, '', location.pathname); } catch (e) {}
  }
  function confirmDelete() {
    touch(); var d = S.detail.thread, n = S.detail.messages.length, prev = document.activeElement;
    var warn = [];
    if (d.status === 'Acceptée' && d.until && d.until > Date.now() && !d.ordered) warn.push('L’offre en cours (' + money(d.accepted) + ', code ' + d.code + ') sera annulée : le client ne pourra plus commander à ce prix.');
    if (d.ordered) warn.push('Une commande est liée à cette négociation : la commande n’est pas supprimée, seule la discussion l’est.');
    var err = h('div', { class: 'msg-bad', style: 'display:none', role: 'alert' });
    var yes = h('button', { class: 'btn del', type: 'button', text: 'Supprimer définitivement' });
    var no = h('button', { class: 'btn sec', type: 'button', text: 'Annuler' });
    var box = h('div', { class: 'sh-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dl-t' },
      h('h2', { id: 'dl-t', text: 'Supprimer cette discussion ?' }),
      h('p', { text: d.name + ' · ' + (d.kind === 'basket' ? 'panier entier' : (d.product || 'produit non précisé')) + ' · ' + n + ' message' + (n > 1 ? 's' : '') + '.' }),
      h('p', { text: 'Elle sera supprimée définitivement du serveur, côté équipe ET côté client (elle disparaîtra aussi du téléphone du client à sa prochaine ouverture). Cette action est irréversible.' }),
      warn.map(function (t) { return h('div', { class: 'msg-warn', text: t }); }), err,
      h('div', { class: 'sh-row' }, no, yes));
    var ov = h('div', { class: 'sh', onclick: function (e) { if (e.target === ov) shut(); } }, box);
    function onKey(e) {
      if (e.key === 'Escape') { shut(); return; }
      if (e.key === 'Tab') { var list = [no, yes].filter(function (b) { return !b.disabled; }); if (!list.length) return; var i = list.indexOf(document.activeElement); e.preventDefault(); list[(i + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus(); }
    }
    function shut() { document.removeEventListener('keydown', onKey, true); if (ov.parentNode) ov.parentNode.removeChild(ov); if (prev && prev.focus) { try { prev.focus(); } catch (e) {} } }
    no.onclick = shut;
    yes.onclick = function () {
      yes.disabled = true; no.disabled = true; yes.textContent = 'Suppression…'; err.style.display = 'none';
      api('delete', { id: d.id }).then(function () { return true; }, function (e) { if (e.status === 404) return true; throw e; })
        .then(function () { shut(); toast('Discussion supprimée'); if (S.known) delete S.known[d.id]; delete S.seen[d.id]; ls(KSEEN, JSON.stringify(S.seen)); closeDetail(); S.threads = S.threads.filter(function (t) { return t.id !== d.id; }); paintList(); refreshList(); })
        .catch(function (e) { if (e.message === 'auth') { shut(); return; } yes.disabled = false; no.disabled = false; yes.textContent = 'Supprimer définitivement'; err.textContent = e.message || 'Suppression impossible pour le moment.'; err.style.display = ''; });
    };
    document.body.appendChild(ov); document.addEventListener('keydown', onKey, true); no.focus();
  }

  // ── Actualisation à la demande (aucune minuterie : le quota Airtable est limité) ──
  // Les nouveaux messages sont signalés par Telegram. La page se recharge à l'ouverture, avec ↻, après une action,
  // et au retour sur l'onglet si la dernière lecture date de plus de 2 minutes.
  var STALE_MS = 2 * 60 * 1000, lastRead = 0;
  document.addEventListener('visibilitychange', function () {
    if (!S.token || document.hidden || Date.now() - lastRead < STALE_MS) return;
    refreshList(); if (S.openId) loadDetail(false);
  });
  window.addEventListener('hashchange', function () { var id = location.hash.slice(1); if (/^rec[A-Za-z0-9]{14}$/.test(id) && id !== S.openId && S.ui.items) openThread(id); });

  // ── Démarrage ──
  function start() {
    try { S.seen = JSON.parse(ls(KSEEN) || '{}') || {}; } catch (e) { S.seen = {}; }
    try { var st = JSON.parse(ls(KSET) || '{}'); if (st && st.sound === false) S.sound = false; } catch (e) {}
    build();
    refreshList(true).then(function () {
      var id = location.hash.slice(1);
      if (/^rec[A-Za-z0-9]{14}$/.test(id)) openThread(id);
    });
  }
  var saved = null; try { saved = JSON.parse(ls(KEY) || 'null'); } catch (e) {}
  if (saved && saved.token) { S.token = saved.token; S.who = saved.who || ''; api('me').then(function (j) { S.who = j.who || S.who; start(); }).catch(function (e) { if (e.message !== 'auth') loginView(); }); }
  else loginView();
})();
