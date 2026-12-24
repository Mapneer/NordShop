/* NordShop — page équipe « Ma tournée » (/tournee) : lecture seule. Départ et encaissement se font dans le bot Livraison.
   La dernière tournée lue reste sur le téléphone jusqu'à minuit pour être consultée sans réseau ; la déconnexion l'efface. */
(function () {
  'use strict';
  var KEY = 'ns_tournee_v1', KDATA = 'ns_tournee_data_v1', KNEGO = 'ns_nego_admin_v1';
  var app = document.getElementById('app');
  var S = { token: '', who: '', data: null, vue: 'liste', filtre: null, ouvert: '', choisi: '', moi: null, horsLigne: false, charge: false };
  var ICONES = { tel: 'M6 3h4l2 5-2.5 1.5a11 11 0 0 0 5 5L16 12l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2z', aller: 'M21 3 3 10.5l7.5 3L13.5 21z', msg: 'M4 5h16v11H9l-5 4z', ok: 'm5 12 5 5L20 7', retour: 'm15 5-7 7 7 7', maj: 'M20 11a8 8 0 1 0-2.3 6M20 5v6h-6', sortie: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', cible: 'M12 2v4M12 18v4M2 12h4M18 12h4M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0z', son: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12', muet: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', droite: 'M6 21v-8a4 4 0 0 1 4-4h9M14 4l5 5-5 5', gauche: 'M18 21v-8a4 4 0 0 0-4-4H5M10 4 5 9l5 5', droit: 'M12 21V4M6 10l6-6 6 6', demi: 'M7 21V10a5 5 0 0 1 10 0v6M13 12l4 4 4-4', rond: 'M12 21v-5M12 16a5 5 0 1 1 5-5M14 8l3 3 3-3', arrivee: 'M6 21V4h12l-3 4 3 4H6', nego: 'M20 12 12 20 4 12V4h8zM8.5 8.5h.01' };

  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { var v = attrs[k]; if (v == null || v === false) return; if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); });
    (function add(l) { l.forEach(function (c) { if (c == null || c === false) return; if (Array.isArray(c)) add(c); else e.appendChild(typeof c === 'object' ? c : document.createTextNode(c)); }); })([].slice.call(arguments, 2));
    return e;
  }
  function ic(n) { var N = 'http://www.w3.org/2000/svg', s = document.createElementNS(N, 'svg'), p = document.createElementNS(N, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONES[n]); s.appendChild(p); return s; }
  function lire(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function ecrire(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function argent(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0F'; }
  function du(a) { return a.du === null ? 'À vérifier' : a.du > 0 ? argent(a.du) : 'Déjà payé'; }
  function pl(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }
  function memeJour(t) { return new Date(t).toDateString() === new Date().toDateString(); }
  function heure(t) { return new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function lieu(a) { return a.repere || a.ville || 'Repère non précisé'; }
  function norm(s) { return String(s || '').trim().toLowerCase(); }

  function api(corps) {
    return fetch('/api/tournee', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token }, body: JSON.stringify(corps) }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) { var e = new Error(j.error || 'Service indisponible.'); e.code = j.code; e.serveur = true; throw e; } return j; });
    });
  }

  // ── Connexion ──
  function connexion(message) {
    document.body.className = '';
    var qui = h('input', { id: 'q', autocomplete: 'given-name', maxlength: 60, required: true, value: S.who }), mdp = h('input', { id: 'm', type: 'password', autocomplete: 'current-password', required: true });
    var err = h('div', { class: 'err', role: 'alert' }, message || ''), bouton = h('button', { class: 'b fort', type: 'submit' }, 'Se connecter');
    app.replaceChildren(h('div', { class: 'entree' }, h('form', { onsubmit: function (e) {
      e.preventDefault(); bouton.disabled = true; err.textContent = '';
      api({ action: 'login', who: qui.value, password: mdp.value }).then(function (j) { S.token = j.token; S.who = j.who; S.filtre = null; ecrire(KEY, { token: j.token, who: j.who }); charger(false); })
        .catch(function (x) { err.textContent = x.serveur ? x.message : 'Pas de réseau. Réessaie.'; bouton.disabled = false; });
    } }, h('h1', {}, 'Ma tournée'), h('p', {}, 'Espace réservé à l’équipe NordShop.'), h('label', { for: 'q' }, 'Ton prénom'), qui, h('label', { for: 'm' }, 'Mot de passe'), mdp, bouton, err)));
  }
  function quitter(message) { ecrire(KEY, null); ecrire(KDATA, null); S.token = ''; S.data = null; S.ouvert = ''; connexion(typeof message === 'string' ? message : ''); }
  function sortir() { ecrire(KNEGO, null); quitter(); } // même appareil : ferme aussi la session des négociations

  function charger(frais) {
    S.charge = true; peindre();
    return api({ action: 'liste', fresh: frais }).then(function (j) { S.data = j; S.who = j.who; S.horsLigne = false; S.erreur = ''; ecrire(KDATA, j); choisirFiltre(); })
      .catch(function (e) { if (e.code === 'auth') { quitter(e.message); throw e; } S.horsLigne = !e.serveur; S.erreur = e.serveur ? e.message : ''; })
      .then(function () { S.charge = false; peindre(); }, function () { S.charge = false; });
  }
  function noms() { var o = {}; S.data.arrets.forEach(function (a) { a.livreurs.forEach(function (n) { o[n] = 1; }); }); return Object.keys(o).sort(); }
  function choisirFiltre() { // un livreur voit d'abord ses livraisons
    var l = noms();
    if (S.filtre !== null && S.filtre !== '*' && l.indexOf(S.filtre) < 0) S.filtre = null;
    if (S.filtre === null) S.filtre = l.filter(function (n) { return n && norm(n) === norm(S.who); })[0] || '*';
  }
  function arrets() {
    var l = S.data.arrets.filter(function (a) { return S.filtre === '*' || a.livreurs.indexOf(S.filtre) >= 0; });
    if (S.moi) l = depuisMoi(l);
    return l;
  }
  function dist(a, b) { return Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180)); }
  function depuisMoi(l) {
    var ici = S.moi, sortie = [];
    [true, false].forEach(function (c) {
      var lot = l.filter(function (a) { return a.lat !== null && a.enCours === c; });
      while (lot.length) { lot.sort(function (a, b) { return dist(ici, a) - dist(ici, b); }); ici = lot.shift(); sortie.push(ici); }
    });
    return sortie.concat(l.filter(function (a) { return a.lat === null; }));
  }
  function position(apres) {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(function (p) { S.moi = { lat: p.coords.latitude, lng: p.coords.longitude }; S.avis = ''; peindre(); if (apres) apres(); },
      function () { S.avis = 'Position du téléphone introuvable : active la localisation.'; peindre(); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  // ── Actions ──
  // Ouvrir une application de guidage. Android : lien « intent » adressé à l'application choisie (sinon, page de secours).
  // MAPS.ME n'accepte plus les liens d'itinéraire sur Android : on lui envoie le point (geo:), le livreur touche « Itinéraire ».
  // Organic Maps (mêmes cartes hors ligne, gratuit) accepte l'itinéraire complet : départ, arrivée, mode.
  var MODES = [['vehicle', 'Moto / voiture', 'driving', 'd'], ['pedestrian', 'À pied', 'walking', 'w']];
  var ANDROID = /Android/i.test(navigator.userAgent), IPHONE = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  var INTEGRE = Boolean(window.TelegramWebview || window.TelegramWebviewProxy) || /; wv\)|FBAN|FBAV|Instagram|WhatsApp|Telegram/i.test(navigator.userAgent);
  function intent(corps, schema, paquet, secours) { return 'intent:' + corps + '#Intent;scheme=' + schema + ';package=' + paquet + ';S.browser_fallback_url=' + encodeURIComponent(secours) + ';end'; }
  function magasin(paquet) { return 'https://play.google.com/store/apps/details?id=' + paquet; }
  function googleWeb(a, mode) { return 'https://www.google.com/maps/dir/?api=1&destination=' + a.lat + ',' + a.lng + '&travelmode=' + mode[2] + '&dir_action=navigate'; }
  function google(a, mode) { return ANDROID ? intent('q=' + a.lat + ',' + a.lng + '&mode=' + mode[3], 'google.navigation', 'com.google.android.apps.maps', googleWeb(a, mode)) : googleWeb(a, mode); }
  function mapsme(a) {
    var p = a.lat + ',' + a.lng, nom = encodeURIComponent(a.client.replace(/[()]/g, ' '));
    return ANDROID ? intent(p + '?q=' + p + '(' + nom + ')', 'geo', 'com.mapswithme.maps.pro', magasin('com.mapswithme.maps.pro')) : 'mapsme://map?v=1&ll=' + p + '&n=' + nom;
  }
  function organic(a, mode, ici) {
    var fin = a.lat + ',' + a.lng, nom = encodeURIComponent(a.client);
    var corps = ici ? '//route?sll=' + ici.lat + ',' + ici.lng + '&saddr=' + encodeURIComponent('Ma position') + '&dll=' + fin + '&daddr=' + nom + '&type=' + mode[0] : '//map?v=1&ll=' + fin + '&n=' + nom;
    return ANDROID ? intent(corps, 'om', 'app.organicmaps', magasin('app.organicmaps')) : 'om:' + corps;
  }
  function copier(texte, bouton) {
    function ok() { bouton.textContent = 'Copié : ' + texte; }
    function manuel() { var t = h('textarea', { readonly: true, style: 'position:fixed;opacity:0' }); t.value = texte; bouton.parentNode.appendChild(t); t.select(); var r = false; try { r = document.execCommand('copy'); } catch (e) {} t.remove(); if (r) ok(); else bouton.textContent = texte; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texte).then(ok, manuel); else manuel();
  }
  function metres(a, b) { var d = dist(a, b) * 111195; return d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(d < 10000 ? 1 : 0).replace('.', ',') + ' km'; }
  function itineraire(a) {
    var mode = MODES.filter(function (m) { return m[0] === lire('ns_tournee_mode'); })[0] || MODES[0], ici = null, echec = '', dlg = h('dialog', { class: 'feuille', 'aria-label': 'Itinéraire vers ' + a.client });
    function fermer() { dlg.close(); }
    function peindreFeuille() {
      var tel = ANDROID || IPHONE;
      function choix(classe, href, titre, aide) { return h('a', { class: 'b ' + classe, href: href, rel: 'noopener' }, h('span', {}, titre, h('small', {}, aide))); }
      dlg.replaceChildren.apply(dlg, [h('div', { class: 'l1' }, h('div', { class: 't' }, h('h2', {}, 'Aller chez ' + a.client), h('p', {}, lieu(a) + (ici ? ' · à ' + metres(ici, a) + ' à vol d’oiseau' : ''))), h('button', { class: 'ic', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, '✕')),
        INTEGRE && h('div', { class: 'avis' }, 'Cette page est ouverte dans une autre application, qui peut bloquer les cartes. Ouvre-la dans Chrome : menu ⋮, puis « Ouvrir dans le navigateur ».'),
        h('div', { class: 'modes' }, MODES.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(m === mode), onclick: function () { mode = m; ecrire('ns_tournee_mode', m[0]); peindreFeuille(); } }, m[1]); })),
        h('div', { class: 'applis' },
          tel && choix('fort', mapsme(a), 'MAPS.ME', 'Sans réseau · montre le point, choisis « Itinéraire »'),
          choix('', google(a, mode), 'Google Maps', 'Avec réseau · guidage direct'),
          tel && choix('', organic(a, mode, ici), 'Organic Maps', 'Sans réseau · ' + (ici ? 'chemin déjà tracé' : echec ? 'point seulement, active le GPS' : 'recherche de ta position…'))),
        h('button', { class: 'lien', type: 'button', onclick: function () { copier(a.lat + ', ' + a.lng, this); } }, 'Rien ne s’ouvre ? Copier la position')].filter(Boolean));
    }
    function trouve(p) { ici = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }; echec = ''; if (dlg.open) peindreFeuille(); }
    peindreFeuille(); document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg) fermer(); });
    dlg.showModal();
    var rate = function () { echec = '1'; if (dlg.open) peindreFeuille(); };
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition(trouve, rate, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }); else rate();
  }
  function appeler(a) { return a.tel ? h('a', { class: 'b', href: 'tel:+' + a.tel }, ic('tel'), 'Appeler') : h('button', { class: 'b', disabled: true }, 'Pas de numéro'); }
  function aller(a, texte) { return a.lat === null ? h('button', { class: 'b', disabled: true }, 'Pas de position') : h('button', { class: 'b fort', type: 'button', onclick: function () { guider(a); } }, ic('aller'), texte || 'Y aller'); }

  // ── Écrans ──
  function peindre() {
    if (!S.token) return;
    var a = S.ouvert && S.data && S.data.arrets.filter(function (x) { return x.id === S.ouvert; })[0];
    if (a) return fiche(a);
    S.ouvert = '';
    var l = S.data ? arrets() : [], total = l.reduce(function (s, x) { return s + (x.du || 0); }, 0), averif = l.filter(function (x) { return x.du === null; }).length;
    var jour = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    var titre = !S.data ? 'Ma tournée' : S.filtre === '*' ? 'Toutes les livraisons' : S.filtre ? 'Tournée de ' + S.filtre : 'Sans livreur';
    var bloc = [h('header', { class: 'tete' },
      h('div', { class: 'l1' }, h('div', { class: 't' }, h('small', {}, jour.charAt(0).toUpperCase() + jour.slice(1)), h('h1', {}, titre)),
        S.data && S.data.equipe && h('a', { class: 'ic', href: '/negociations', 'aria-label': 'Négociations', title: 'Négociations' }, ic('nego')),
        h('button', { class: 'ic', type: 'button', 'aria-label': 'Actualiser', title: 'Actualiser', disabled: S.charge, onclick: function () { charger(true); } }, ic('maj')),
        h('button', { class: 'ic', type: 'button', 'aria-label': 'Se déconnecter', title: 'Se déconnecter', onclick: sortir }, ic('sortie'))),
      S.data && h('div', { class: 'tot' }, h('span', {}, pl(l.length, 'arrêt')), h('span', {}, 'À encaisser', h('strong', {}, argent(total)), averif ? ' + ' + averif + ' à vérifier' : '')))];
    if (S.horsLigne) bloc.push(h('div', { class: 'info', role: 'status' }, S.data ? 'Pas de réseau : tournée de ' + heure(S.data.at) + '.' : 'Pas de réseau. Connecte-toi à Internet pour charger la tournée.'));
    if (S.erreur || S.avis) bloc.push(h('div', { class: 'info', role: 'alert' }, S.erreur || S.avis));
    if (!S.data) { bloc.push(h('div', { class: 'vide' }, S.charge ? 'Chargement des livraisons…' : 'Tournée non chargée.')); document.body.className = ''; return poser(bloc); }
    bloc.push(h('div', { class: 'ong', role: 'tablist' }, [['liste', 'Liste'], ['carte', 'Carte']].map(function (o) {
      return h('button', { type: 'button', role: 'tab', 'aria-selected': String(S.vue === o[0]), onclick: function () { S.vue = o[0]; peindre(); } }, o[1]);
    })));
    var n = noms();
    if (n.length > 1) bloc.push(h('div', { class: 'filtres' }, ['*'].concat(n).map(function (x) {
      return h('button', { type: 'button', 'aria-pressed': String(S.filtre === x), onclick: function () { S.filtre = x; S.choisi = ''; vueCarte = null; peindre(); } }, x === '*' ? 'Tous' : x || 'Sans livreur');
    })));
    if (S.vue === 'carte') { document.body.className = 'plein'; bloc.push(n.length > 1 && h('div', { style: 'height:12px' })); poser(bloc.concat(carte(l))); return; }
    document.body.className = '';
    var corps = h('main', { class: 'corps' });
    if (!l.length) corps.appendChild(h('div', { class: 'vide' }, 'Aucune livraison à faire pour le moment.'));
    else if (!S.moi && l.length > 2) corps.appendChild(h('button', { class: 'b nu', type: 'button', style: 'margin-bottom:12px', onclick: function () { position(); } }, ic('cible'), 'Classer depuis ma position'));
    l.forEach(function (x, i) { corps.appendChild(arret(x, i, i === 0)); });
    poser(bloc.concat(corps));
  }
  function poser(l) { app.replaceChildren.apply(app, l.filter(Boolean)); }
  function arret(a, i, un) {
    var nb = a.colis.length, ar = a.colis.reduce(function (s, c) { return s + c.articles.reduce(function (n, t) { return n + (Number((/×\s*(\d+)$/.exec(t) || [])[1]) || 1); }, 0); }, 0);
    return h('article', { class: 'arret' + (un ? ' un' : '') },
      h('button', { class: 'voir', type: 'button', onclick: function () { ouvrir(a.id); } }, h('span', { class: 'num' }, String(i + 1)),
        h('span', { class: 'qui' }, h('b', {}, a.client), h('span', {}, lieu(a)), h('span', {}, nb > 1 ? pl(nb, 'colis').replace('coliss', 'colis') : pl(ar, 'article')), a.lat === null ? h('span', { class: 'rouge' }, 'Sans position GPS') : !a.enCours && h('span', {}, 'Pas encore partie')),
        h('span', { class: 'du' }, du(a))),
      un && h('div', { class: 'deux' }, appeler(a), aller(a)));
  }
  function ouvrir(id) { S.ouvert = id; history.pushState({ a: id }, ''); peindre(); scrollTo(0, 0); }
  var guidage = null;
  addEventListener('popstate', function () { if (guidage) return guidage(); if (S.ouvert) { S.ouvert = ''; peindre(); } });

  function fiche(a) {
    document.body.className = '';
    var rang = arrets().map(function (x) { return x.id; }).indexOf(a.id) + 1, plusieurs = a.colis.length > 1;
    var flou = a.lat !== null && (!a.precision || a.precision > 50);
    var corps = h('main', { class: 'corps' },
      h('div', { class: 'gros' }, h('span', {}, a.du === 0 ? 'Rien à encaisser' : 'À encaisser'), h('strong', {}, du(a))),
      h('div', { class: 'deux', style: 'margin-bottom:10px' }, appeler(a), a.wa ? h('a', { class: 'b', href: 'https://wa.me/' + a.wa, rel: 'noopener' }, ic('msg'), 'WhatsApp') : h('button', { class: 'b', disabled: true }, 'WhatsApp')),
      aller(a, 'Itinéraire'),
      a.lat === null ? h('div', { class: 'avis' }, 'Pas de position GPS : appelle le client pour trouver l’adresse.') : flou && h('div', { class: 'avis' }, a.precision ? 'Position approximative (' + a.precision + ' m) : appelle avant de partir.' : 'Position imprécise : appelle avant de partir.'),
      h('section', { class: 'bloc' }, h('h2', {}, 'Lieu'), h('p', {}, lieu(a)), a.repere && a.ville && norm(a.ville) !== norm(a.repere) && h('p', { style: 'font-size:15px' }, a.ville),
        a.lat !== null && h('p', { style: 'font-size:15px;margin-top:6px' }, h('a', { href: 'https://www.google.com/maps/search/?api=1&query=' + a.lat + ',' + a.lng, rel: 'noopener' }, 'Voir sur Google Maps'))),
      a.colis.map(function (c, i) {
        return h('section', { class: 'bloc' }, h('h2', {}, (plusieurs ? 'Colis ' + (i + 1) + ' sur ' + a.colis.length : 'À remettre') + (c.remise ? ' · ' + c.remise : '')),
          h('ul', {}, c.articles.map(function (t) { var m = /^(.*?)\s*×\s*(\d+)$/.exec(t); return h('li', {}, h('span', {}, m ? m[1] : t), h('span', {}, m ? '× ' + m[2] : '')); }), plusieurs && h('li', {}, h('span', {}, 'À encaisser'), h('span', {}, c.du === null ? 'À vérifier' : argent(c.du)))),
          h('h2', { style: 'margin:6px 0 0' }, c.ref + (plusieurs && c.enCours !== a.enCours ? ' · pas encore partie' : '')));
      }));
    poser([h('header', { class: 'tete' }, h('div', { class: 'l1' }, h('button', { class: 'ic', type: 'button', 'aria-label': 'Retour à la tournée', onclick: function () { history.back(); } }, ic('retour')), h('div', { class: 't' }, h('h1', {}, (rang ? rang + '. ' : '') + a.client)))), corps,
      S.data.bot && h('footer', { class: 'bas' }, h('a', { class: 'b vert', href: S.data.bot, rel: 'noopener' }, ic(a.enCours ? 'ok' : 'aller'), a.enCours ? 'Livré : saisir le montant' : 'Partir avec ce colis'), h('small', {}, 'S’ouvre dans le bot Livraison, sur Telegram'))]);
  }

  // ── Carte (fond OpenStreetMap, sans bibliothèque) ──
  var vueCarte = null;
  function mx(lng, z) { return (lng + 180) / 360 * 256 * Math.pow(2, z); }
  function my(lat, z) { var s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * Math.pow(2, z); }
  function monde(p) { return { x: mx(p.lng, 0), y: my(p.lat, 0) }; }
  // Plan : tuiles, points posés dans « couche » (propriété _p), tracé facultatif, déplacement au doigt.
  function moteur(plan, tuiles, couche, surVue, surGeste) {
    var V, cache = {}, M = { zoomer: zoomer, voir: function (v) { V = v; dessiner(); }, vue: function () { return V; }, dessiner: function () { if (V) dessiner(); }, cadrer: cadrer };
    function dessiner() {
      var W = plan.clientWidth, H = plan.clientHeight, f = Math.pow(2, V.z), gx = V.x * f - W / 2, gy = V.y * f - H / 2, vus = {}, max = f;
      for (var tx = Math.floor(gx / 256); tx * 256 < gx + W; tx++) for (var ty = Math.floor(gy / 256); ty * 256 < gy + H; ty++) {
        if (ty < 0 || ty >= max) continue;
        var k = V.z + '/' + ((tx % max) + max) % max + '/' + ty, im = cache[k]; vus[k] = 1;
        if (!im) { im = cache[k] = h('img', { alt: '', draggable: 'false', src: 'https://tile.openstreetmap.org/' + k + '.png' }); im.onerror = function () { this.style.visibility = 'hidden'; }; tuiles.appendChild(im); }
        im.style.left = Math.round(tx * 256 - gx) + 'px'; im.style.top = Math.round(ty * 256 - gy) + 'px';
      }
      Object.keys(cache).forEach(function (k2) { if (!vus[k2]) { cache[k2].remove(); delete cache[k2]; } });
      [].forEach.call(couche.children, function (e) { e.style.left = (e._p.x * f - gx) + 'px'; e.style.top = (e._p.y * f - gy) + 'px'; });
      if (M.trace) M.trace.setAttribute('d', M.points.map(function (p, n) { return (n ? 'L' : 'M') + (p.x * f - gx).toFixed(1) + ' ' + (p.y * f - gy).toFixed(1); }).join(''));
      surVue(V);
    }
    function zoomer(d, cx, cy) {
      var z = Math.max(5, Math.min(18, V.z + d)); if (z === V.z) return; if (surGeste && cx != null) surGeste();
      var dx = (cx == null ? 0 : cx - plan.clientWidth / 2), dy = (cy == null ? 0 : cy - plan.clientHeight / 2), a = Math.pow(2, V.z), b = Math.pow(2, z);
      V = { x: V.x + dx / a - dx / b, y: V.y + dy / a - dy / b, z: z }; dessiner();
    }
    function cadrer(l, marge) {
      var xs = l.map(function (p) { return p.x; }), ys = l.map(function (p) { return p.y; });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys), z = 16;
      while (z > 5 && ((x1 - x0) * Math.pow(2, z) > plan.clientWidth - marge || (y1 - y0) * Math.pow(2, z) > plan.clientHeight - marge)) z--;
      V = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z }; dessiner();
    }
    var doigts = {}, ecart = 0, bouge = false;
    plan.addEventListener('pointerdown', function (e) { if (e.target.closest('.zoom,.osm')) return; doigts[e.pointerId] = { x: e.clientX, y: e.clientY }; ecart = 0; bouge = false; });
    plan.addEventListener('pointermove', function (e) {
      var d = doigts[e.pointerId]; if (!d) return;
      var ids = Object.keys(doigts);
      if (ids.length === 1) {
        if (!bouge && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        if (!bouge) { bouge = true; if (surGeste) surGeste(); try { plan.setPointerCapture(e.pointerId); } catch (x) {} }
        var f = Math.pow(2, V.z); V = { x: V.x - (e.clientX - d.x) / f, y: V.y - (e.clientY - d.y) / f, z: V.z };
      }
      d.x = e.clientX; d.y = e.clientY;
      if (ids.length === 2) {
        var p = doigts[ids[0]], q = doigts[ids[1]], t = Math.hypot(p.x - q.x, p.y - q.y), r = plan.getBoundingClientRect();
        if (!ecart) ecart = t; else if (t / ecart > 1.6 || t / ecart < 0.625) { zoomer(t > ecart ? 1 : -1, (p.x + q.x) / 2 - r.left, (p.y + q.y) / 2 - r.top); ecart = t; }
        bouge = true;
      } else dessiner();
    });
    ['pointerup', 'pointercancel'].forEach(function (n) { plan.addEventListener(n, function (e) { delete doigts[e.pointerId]; ecart = 0; }); });
    plan.addEventListener('wheel', function (e) { e.preventDefault(); if (Math.abs(e.deltaY) < 4) return; var r = plan.getBoundingClientRect(); zoomer(e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    return M;
  }
  function carte(l) {
    var pts = l.filter(function (a) { return a.lat !== null; });
    if (!pts.length) return [h('div', { class: 'vide' }, 'Aucune livraison avec position GPS.')];
    var sel = pts.filter(function (a) { return a.id === S.choisi; })[0] || pts[0]; S.choisi = sel.id;
    var plan = h('div', { class: 'plan', role: 'group', 'aria-label': 'Carte des livraisons' }), tuiles = h('div', {}), couche = h('div', {}), sous = h('div', { class: 'sous' }, arret(sel, l.indexOf(sel), true));
    plan.append(tuiles, couche, h('div', { class: 'zoom' },
      h('button', { type: 'button', 'aria-label': 'Zoomer', onclick: function () { M.zoomer(1); } }, '+'), h('button', { type: 'button', 'aria-label': 'Dézoomer', onclick: function () { M.zoomer(-1); } }, '−'),
      h('button', { type: 'button', 'aria-label': 'Voir ma position', onclick: function () { position(function () { vueCarte = { x: mx(S.moi.lng, 0), y: my(S.moi.lat, 0), z: 15 }; peindre(); }); } }, ic('cible'))),
      h('a', { class: 'osm', href: 'https://www.openstreetmap.org/copyright', rel: 'noopener' }, '© OpenStreetMap'));
    var M = moteur(plan, tuiles, couche, function (v) { vueCarte = v; });
    pts.slice().reverse().forEach(function (a) {
      var b = h('button', { class: 'pt' + (a.id === sel.id ? ' on' : ''), type: 'button', 'aria-label': 'Livraison ' + (l.indexOf(a) + 1) + ', ' + a.client }, String(l.indexOf(a) + 1));
      b._p = { x: mx(a.lng, 0), y: my(a.lat, 0) };
      b.addEventListener('click', function () { S.choisi = a.id; [].forEach.call(couche.children, function (e) { e.classList.toggle('on', e === b); }); sous.replaceChildren(arret(a, l.indexOf(a), true)); });
      couche.appendChild(b);
    });
    if (S.moi) { var m = h('div', { class: 'moi' }); m._p = { x: mx(S.moi.lng, 0), y: my(S.moi.lat, 0) }; couche.appendChild(m); }
    requestAnimationFrame(function () { // cadre les arrêts proches du premier : un point très éloigné ne doit pas écraser la ville
      if (vueCarte) M.voir(vueCarte); else M.cadrer(pts.filter(function (a) { return dist(pts[0], a) < 0.25; }).map(monde), 90);
    });
    return [plan, sous];
  }

  // ── Guidage dans la page : chemin tracé, position en direct, prochaine direction, voix ──
  function km(m) { return m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',') + ' km'; }
  function guider(a) {
    var G = { ici: null, chemin: null, cumul: [], suivre: true, son: lire('ns_tournee_son') !== false, dit: {}, hors: 0, dernier: 0, calcul: false, fini: false, erreur: '' };
    var mode = MODES.filter(function (m) { return m[0] === lire('ns_tournee_mode'); })[0] || MODES[0], veille = null, watch = null;
    var N = 'http://www.w3.org/2000/svg', svg = document.createElementNS(N, 'svg'), fond = document.createElementNS(N, 'path'), trait = document.createElementNS(N, 'path');
    svg.setAttribute('class', 'trace'); fond.setAttribute('class', 'f'); svg.append(fond, trait);
    var plan = h('div', { class: 'plan' }), tuiles = h('div', {}), couche = h('div', {}), haut = h('div', { class: 'consigne', role: 'status' }), bas = h('div', { class: 'gbas' });
    var but = h('div', { class: 'pt on' }, ic('arrivee')), moi = h('div', { class: 'moi' }), recentrer = h('button', { class: 'b recentrer', type: 'button', hidden: true, onclick: function () { G.suivre = true; recentrer.hidden = true; suivre(); recentrer.className = 'b recentrer'; recentrer.lastChild.textContent = 'Recentrer'; } }, ic('cible'), 'Démarrer');
    but._p = monde(a); couche.appendChild(but);
    plan.append(tuiles, svg, couche, h('div', { class: 'zoom' }, h('button', { type: 'button', 'aria-label': 'Zoomer', onclick: function () { M.zoomer(1); } }, '+'), h('button', { type: 'button', 'aria-label': 'Dézoomer', onclick: function () { M.zoomer(-1); } }, '−')), recentrer,
      h('span', { class: 'osm' }, h('a', { href: 'https://www.openstreetmap.org/copyright', rel: 'noopener' }, '© OpenStreetMap'), ' · FOSSGIS · ', h('a', { href: 'https://www.openstreetmap.org/fixthemap', rel: 'noopener' }, 'Corriger la carte')));
    var ecran = h('div', { class: 'guide', role: 'dialog', 'aria-label': 'Chemin vers ' + a.client }, haut, plan, bas);
    var M = moteur(plan, tuiles, couche, function () { fond.setAttribute('d', trait.getAttribute('d') || ''); }, function () { if (G.ici) { G.suivre = false; recentrer.hidden = false; } });
    M.trace = trait; M.points = [];

    function dire(t) { if (!G.son || !window.speechSynthesis) return; try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; speechSynthesis.speak(u); } catch (e) {} }
    function eveil() { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(function (v) { if (G.fini) v.release(); else veille = v; }).catch(function () {}); }
    function visible() { if (!document.hidden) eveil(); }
    function fermer() {
      if (G.fini) return; G.fini = true;
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      if (veille) veille.release().catch(function () {});
      if (window.speechSynthesis) speechSynthesis.cancel();
      document.removeEventListener('visibilitychange', visible); removeEventListener('resize', M.dessiner); guidage = null; ecran.remove();
    }
    guidage = fermer;
    function suivre() { if (G.ici) M.voir({ x: moi._p.x, y: moi._p.y, z: Math.max(M.vue() ? M.vue().z : 0, 16) }); }

    function avancer() { // place la position sur le chemin : distance parcourue, écart, prochaine consigne
      var l = G.chemin.ligne, cos = Math.cos(G.ici.lat * Math.PI / 180), best = { e: Infinity, s: 0 };
      for (var i = 1; i < l.length; i++) {
        var ax = (l[i - 1][1] - G.ici.lng) * cos, ay = l[i - 1][0] - G.ici.lat, bx = (l[i][1] - G.ici.lng) * cos, by = l[i][0] - G.ici.lat, dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy;
        var t = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, e = Math.hypot(ax + t * dx, ay + t * dy) * 111195;
        if (e < best.e) best = { e: e, s: G.cumul[i - 1] + t * (G.cumul[i] - G.cumul[i - 1]) };
      }
      return best;
    }
    function peindreGuide() {
      var titre, detail = '', sens = 'droit', reste = '', duree = '';
      if (G.erreur) { titre = G.erreur; sens = 'cible'; }
      else if (!G.ici) { titre = 'Recherche de ta position…'; sens = 'cible'; }
      else if (dist(G.ici, a) * 111195 < 35) { titre = 'Tu es arrivé'; detail = 'Appelle le client pour le retrouver.'; sens = 'arrivee'; if (!G.dit.fin) { G.dit.fin = 1; dire('Tu es arrivé.'); } }
      else if (!G.chemin) { titre = 'Calcul du chemin…'; }
      else {
        var p = avancer(), total = G.cumul[G.cumul.length - 1], ech = G.chemin.distance ? total / G.chemin.distance : 1;
        var suite = G.chemin.etapes.filter(function (e, i) { return i > 0 && e.d * ech > p.s + 8; })[0] || G.chemin.etapes[G.chemin.etapes.length - 1], d = Math.max(0, suite.d * ech - p.s);
        titre = suite.sens === 'arrivee' ? 'Arrivée' : suite.texte; sens = suite.sens; detail = 'Dans ' + km(d);
        reste = km(total - p.s); duree = Math.max(1, Math.round(G.chemin.duree * (total - p.s) / (total || 1) / 60)) + ' min environ';
        var k = suite.d + suite.texte;
        if (d < 50 && !G.dit[k + 'b']) { G.dit[k + 'b'] = G.dit[k + 'a'] = 1; dire(suite.sens === 'arrivee' ? 'Tu arrives.' : suite.texte); }
        else if (d < 250 && !G.dit[k + 'a']) { G.dit[k + 'a'] = 1; dire('Dans ' + Math.max(50, Math.round(d / 50) * 50) + ' mètres, ' + (suite.sens === 'arrivee' ? 'tu arrives.' : suite.texte)); }
        G.hors = p.e > Math.max(60, (G.ici.precision || 0) * 1.5) ? G.hors + 1 : 0;
        if (G.hors >= 3 && !G.calcul && Date.now() - G.dernier > 20000) calculer('Nouveau calcul.');
      }
      haut.replaceChildren(ic(sens), h('div', { class: 't' }, detail && sens !== 'arrivee' ? h('small', {}, detail) : null, h('b', {}, titre), sens === 'arrivee' && detail ? h('small', {}, detail) : ''), h('button', { class: 'ic', type: 'button', 'aria-label': G.son ? 'Couper la voix' : 'Activer la voix', onclick: function () { G.son = !G.son; ecrire('ns_tournee_son', G.son); if (!G.son && window.speechSynthesis) speechSynthesis.cancel(); peindreGuide(); } }, ic(G.son ? 'son' : 'muet')));
      bas.replaceChildren.apply(bas, [h('div', { class: 'l1' }, h('div', { class: 't' }, h('b', {}, reste ? reste + ' · ' + duree : a.client), h('small', {}, reste ? a.client + ' · ' + lieu(a) : lieu(a))), h('button', { class: 'b quitter', type: 'button', onclick: function () { history.back(); } }, 'Quitter')),
        h('div', { class: 'modes' }, MODES.map(function (m) { return h('button', { type: 'button', 'aria-pressed': String(m === mode), onclick: function () { if (m === mode) return; mode = m; ecrire('ns_tournee_mode', m[0]); G.chemin = null; M.points = []; if (G.ici) calculer(); peindreGuide(); } }, m[1]); })),
        G.erreur && G.ici && h('button', { class: 'b fort', type: 'button', style: 'margin-bottom:10px', onclick: function () { calculer(); } }, 'Réessayer'),
        h('div', { class: 'deux' }, appeler(a), h('button', { class: 'b', type: 'button', onclick: function () { itineraire(a); } }, 'Autre application'))].filter(Boolean));
      M.dessiner();
    }
    var numero = 0;
    function calculer(annonce) {
      var n = ++numero; G.calcul = true; G.dernier = Date.now(); G.erreur = ''; if (annonce) dire(annonce);
      api({ action: 'chemin', de: { lat: G.ici.lat, lng: G.ici.lng }, vers: { lat: a.lat, lng: a.lng }, mode: mode[0] }).then(function (j) {
        if (n !== numero || G.fini) return;
        var premier = !G.chemin; G.calcul = false; G.hors = 0; G.chemin = j; G.cumul = [0]; G.dit = { fin: G.dit.fin };
        for (var i = 1; i < j.ligne.length; i++) G.cumul.push(G.cumul[i - 1] + dist({ lat: j.ligne[i - 1][0], lng: j.ligne[i - 1][1] }, { lat: j.ligne[i][0], lng: j.ligne[i][1] }) * 111195);
        M.points = j.ligne.map(function (p) { return monde({ lat: p[0], lng: p[1] }); });
        if (premier && !G.vu) { G.vu = true; M.cadrer(M.points.concat(moi._p), 120); G.suivre = false; recentrer.hidden = false; recentrer.className = 'b fort recentrer'; dire('Chemin trouvé. ' + km(j.distance).replace(' km', ' kilomètres').replace(/ m$/, ' mètres') + '.'); } // vue d'ensemble d'abord
        peindreGuide();
      }).catch(function (e) {
        if (n !== numero || G.fini) return; G.calcul = false;
        if (e.code === 'auth') { fermer(); return quitter(e.message); }
        if (!G.chemin) G.erreur = e.serveur ? e.message : 'Pas de réseau pour calculer le chemin.';
        peindreGuide();
      });
    }
    function bouge(p) {
      if (G.fini) return;
      var premier = !G.ici; if (premier) G.erreur = '';
      G.ici = { lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }; moi._p = monde(G.ici);
      var cap = p.coords.heading; moi.classList.toggle('cap', cap != null && !isNaN(cap)); moi.style.setProperty('--cap', (cap || 0) + 'deg');
      if (premier) { couche.appendChild(moi); M.cadrer([moi._p, but._p], 120); calculer(); }
      peindreGuide();
      if (G.suivre && G.chemin) suivre();
    }
    function rate(e) { if (G.ici || G.fini) return; G.erreur = e && e.code === 1 ? 'Autorise la localisation pour ce site.' : 'Position introuvable : active le GPS.'; peindreGuide(); }

    document.body.appendChild(ecran); history.pushState({ g: 1 }, '');
    M.voir({ x: but._p.x, y: but._p.y, z: 15 }); peindreGuide(); eveil();
    document.addEventListener('visibilitychange', visible); addEventListener('resize', M.dessiner);
    if (navigator.geolocation) watch = navigator.geolocation.watchPosition(bouge, rate, { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }); else rate();
  }
  addEventListener('resize', function () { if (S.vue === 'carte' && !S.ouvert && S.data) peindre(); });
  addEventListener('online', function () { if (S.token && S.horsLigne) charger(false); });

  // ── Démarrage ──
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/tournee-sw.js', { scope: '/tournee' }).catch(function () {});
  var s = lire(KEY) || lire(KNEGO), d = lire(KDATA);
  if (d && !memeJour(d.at)) { ecrire(KDATA, null); d = null; }
  if (!s || !s.token) return connexion('');
  S.token = s.token; S.who = s.who || '';
  if (d) { S.data = d; choisirFiltre(); }
  charger(false);
})();
