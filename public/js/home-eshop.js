/* NordShop — nouvelle page d'accueil (modèle « e-shop »).
   ➜ Textes et coordonnées : modifier CFG ci-dessous. Un champ vide affiche un libellé. */
(function () {
  'use strict';
  var B = window.BRAND || {};
  var CFG = {
    adresse: 'Garoua, Cameroun', telephone: '+237 6XX XX XX XX',
    facebook: '', twitter: '', instagram: '',
    heroTitre: 'Vos essentiels du quotidien, à petits prix.',
    heroTexte: 'Livraison à Garoua en 24 à 48 h. Commandez en ligne, en quelques minutes.',
    heroImage: '' /* ex. '/img/hero.jpg' ; vide = photos de vos produits */
  };
  var wa = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, ''); // vide = boutons WhatsApp masqués
  var waUrl = 'https://wa.me/' + wa + '?text=' + encodeURIComponent('Bonjour, je voudrais commander.');
  var P = [], cat = 'all', q = '', low = false, view = '', O = [];
  var APERCU = new URLSearchParams(location.search).get('apercu') || '';
  function inOffer(p) { return Number(p.oldPrice) > Number(p.price) || O.some(function (o) { return o.type === 'lot' && window.nsOffers.live(o) && o.products.indexOf(p.name) > -1; }); }
  function hasOffers() { return P.some(inOffer); }

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA'; }
  function ico(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var I = {
    pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8v4m-2-2h4', tel: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
    chat: 'M3 21l1.700-5A8.500 8.500 0 1 1 8 19.300zM8.500 10h.01M12 10h.01M15.500 10h.01',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', cart: 'M3 4h2l2.500 11h10L20 7H6M9 20h.01M17 20h.01', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 6 0 0 1 16 0',
    menu: 'M4 7h16M4 12h16M4 17h16', head: 'M4 14v-3a8 8 0 0 1 16 0v3M4 13h3v6H4zM17 13h3v6h-3z', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-6',
    truck: 'M3 6h11v11H3zM14 10h4l3 3v4h-7M7 19h.01M17 19h.01', back: 'M4 12a8 8 0 1 0 3-6M4 4v5h5', share: 'M6 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M18 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M18 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M8.3 10.9l7.4-3.8M8.3 13.1l7.4 3.8'
  };
  function soon(label) { return '<button type="button" data-soon="' + esc(label) + '">' + label + '</button>'; }
  function toast(m) {
    var t = $('#es-toast'); if (!t) { t = document.createElement('div'); t.id = 'es-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.className = 'on'; clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, 2500);
  }
  function social(k, l) { return CFG[k] ? '<a href="' + esc(CFG[k]) + '" target="_blank" rel="noopener">' + l + '</a>' : '<button type="button" data-soon="' + k + '">' + l + '</button>'; }

  function shell() {
    var feats = [[I.head, 'Disponible', wa ? 'Service client sur WhatsApp' : 'Service client à votre écoute'], [I.shield, 'Sécurisé', 'MTN MoMo, Orange Money'], [I.truck, 'Livraison', 'Livraison à domicile']];
    
    $('#root').innerHTML = '<div id="es">' +
      '<div class="es-top es-wrap"><span>' + ico(I.pin) + esc(CFG.adresse) + '</span>' + (wa ? '<a class="es-wa" href="' + waUrl + '" target="_blank" rel="noopener">' + ico(I.chat) + 'WhatsApp</a>' : '') + '<nav class="es-links" aria-label="Liens utiles"><a href="/suivi">Suivre ma commande</a></nav></div>' +
      '<header class="es-head es-wrap"><a class="es-logo" href="/"><span class="es-mark" aria-hidden="true">' + (B.logoSvg || '') + '</span>' + esc(B.name || 'NordShop') + '<b>.</b></a>' +
      '<form class="es-search" role="search"><input type="search" placeholder="Rechercher un produit…" aria-label="Rechercher un produit"><button aria-label="Rechercher">' + ico(I.search) + '</button></form>' +
      '<a class="es-act es-me" href="/mon-espace">' + ico(I.user) + '<span>Mon<strong>espace</strong></span></a>' +
      '<button type="button" class="es-act es-cartbtn" data-go="cart">' + ico(I.cart) + '<em id="es-n">0</em><span>Panier<strong id="es-total">0 FCFA</strong></span></button>' +
      '<button type="button" class="es-act ux-gear" data-theme-toggle aria-label="Mode sombre"></button></header>' +
      '<nav class="ux-chips es-wrap" aria-label="Rayons"></nav>' +
      '<section class="es-hero es-wrap"><div><h1>' + CFG.heroTitre + '</h1><p>' + esc(CFG.heroTexte) + '</p></div><div class="es-art"></div></section>' +
      '<section class="es-offres ns-bf es-wrap" id="ns-bf" hidden></section>' +
      '<section class="es-offres es-wrap" id="es-offres" hidden></section>' +
      '<ul class="es-feats es-wrap">' + feats.map(function (f) { return '<li>' + ico(f[0]) + '<p><b>' + f[1] + '</b>' + f[2] + '</p></li>'; }).join('') + '</ul>' +
      '<section class="es-wrap"><div class="es-title"><h2>Produits à la une</h2><a class="es-btn es-more" href="#boutique">Voir tout ⟶</a></div><div class="es-grid es-feat" id="es-feat"></div></section>' +
      '<section class="es-banners es-wrap"><div><h3>Livraison<br>à domicile</h3><p>Frais et délais confirmés à la commande.</p><a class="es-btn" href="#boutique">Commander</a></div>' +
      '<div id="es-promo"><h3>Grande<br>promotion</h3><p>Aucune promotion en cours.</p></div></section>' +
      '<section class="es-wrap" id="boutique"><div class="es-title"><h2 id="es-h">Tous les produits</h2><div class="es-dd es-cats" id="categories"><button type="button" data-dd aria-label="Choisir une catégorie"><span id="es-cat-label">Toutes les catégories</span> ⌄</button><ul class="es-catlist"></ul></div></div><aside class="es-side" aria-label="Rayons"></aside><div class="es-grid" id="es-all"></div></section>' +
            '<section id="contact" class="es-wrap es-contact"><h2>Contact</h2><ul>' +
      (wa ? '<li><b>Écrire</b><a class="es-btn" href="' + waUrl + '" target="_blank" rel="noopener">' + ico(I.chat) + 'WhatsApp</a></li>' : '') +
      '<li><b>Nous trouver</b><span>' + esc(CFG.adresse) + '</span></li>' +
      '<li><b>Paiement mobile</b><span>' + [['Orange Money', 'orangeMoney'], ['MTN MoMo', 'mtnMomo']].filter(function (m) { return B.payment && B.payment[m[1]]; }).map(function (m) { return m[0] + ' : ' + esc(B.payment[m[1]]); }).join('<br>') + '</span></li>' +
      '<li><b>Mes commandes</b><a href="/suivi">Suivre mes commandes ⟶</a></li></ul></section>' +
      '<footer class="es-wrap"><b>' + esc(B.name || 'NordShop') + '.</b><a class="es-regles" href="/livraison-retours">Livraison et retours</a></footer></div>';
    if (window.nsThemeLabels) window.nsThemeLabels();
  }

  function addBtn(p) {
    return Number(p.stock) <= 0 ? '<button type="button" class="es-add" disabled>Rupture de stock</button>'
      : '<button type="button" class="es-add" data-add="' + esc(p.name) + '">' + ico(I.cart) + '<span>Ajouter au panier</span></button>';
  }
  var slide = 0;
  function hero() {
    var box = $('.es-art'), list = P.filter(function (p) { return p.imageUrl && Number(p.stock) > 0; }).slice(0, 8);
    var lot = O.filter(function (o) { return o.type === 'lot' && window.nsOffers.live(o); }), top = null;
    lot.forEach(function (o) { if (top) return; var p = P.filter(function (x) { return x.name === o.products[0]; })[0]; var l = p && lotOf(p); if (l) top = { o: o, l: l }; });
    $('.es-hero').classList.toggle('ux-offer', !!top);
    if (top) {
      var pics = top.o.products.map(function (n) { var x = P.filter(function (i) { return i.name === n; })[0]; return x && x.imageUrl ? '<img src="' + esc(x.imageUrl) + '" alt="' + esc(n) + '">' : ''; }).join('');
      box.innerHTML = '<div class="ux-deal">' + (pics ? '<span class="ux-deal-img">' + pics + '</span>' : '') + (top.o.end ? '<small>' + window.nsOffers.endText(top.o.end) + '</small>' : '') + '<b>' + esc(top.o.name) + '</b><p>' + money(top.l.price) + ' <s>' + money(top.l.value) + '</s></p><button type="button" data-lot="' + esc(top.l.id) + '">Ajouter le lot</button></div>';
      return;
    }
    if (CFG.heroImage) { box.innerHTML = '<img src="' + esc(CFG.heroImage) + '" alt="">'; return; }
    if (!list.length) { box.innerHTML = ''; return; }
    slide = (slide + list.length) % list.length;
    var p = list[slide], href = p.slug ? '/produit/' + encodeURIComponent(p.slug) : '#boutique';
    box.innerHTML = '<div class="es-slide"><a href="' + href + '"><img src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '"><b>' + esc(p.name) + '</b><span>' + money(p.price) + '</span></a>' + addBtn(p) +
      '<div class="es-dots">' + list.map(function (x, i) { return '<button type="button" data-slide="' + i + '" aria-label="Produit ' + (i + 1) + '"' + (i === slide ? ' class="on"' : '') + '></button>'; }).join('') + '</div></div>';
  }
  /* Défilement automatique (comme l'ancien carrousel) : pause au survol, onglet masqué ou animations réduites. */
  var holdUntil = 0, still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function busy(el) { return window.matchMedia('(hover: hover)').matches && el.matches(':hover'); }
  function visible(el) { var r = el.getBoundingClientRect(); return r.bottom > 80 && r.top < window.innerHeight - 80; }
  setInterval(function () {
    if (still.matches || document.hidden || Date.now() < holdUntil) return;
    var h = $('.es-hero');
    if (h && P.length && visible(h) && !busy(h)) { slide++; hero(); }
  }, 3000);
  document.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('.es-car,.es-hero')) holdUntil = Date.now() + 7000; });

  // Lot en cours contenant ce produit (seulement s'il est complet, en stock et vraiment moins cher).
  function lotOf(p) {
    var found = null;
    O.forEach(function (o) {
      if (found || o.type !== 'lot' || !window.nsOffers.live(o) || o.products.indexOf(p.name) < 0) return;
      var each = o.qty > 0 ? Math.floor(o.qty) : 1, value = 0;
      var ok = o.products.every(function (n) { var x = P.filter(function (i) { return i.name === n; })[0]; if (!x || Number(x.stock) < each) return false; value += x.price * each; return true; });
      var price = o.price > 0 ? o.price : Math.round(value * (1 - o.pct / 100));
      if (ok && price < value) found = { id: o.id, price: price, value: value, others: o.products.filter(function (n) { return n !== p.name; }) };
    });
    return found;
  }
  function lotHtml(p) {
    var l = lotOf(p); if (!l) return '';
    return '<button type="button" class="of-card" data-lot="' + esc(l.id) + '"><b>Offre lot : ' + money(l.price) + ' <s>' + money(l.value) + '</s></b>' +
      (l.others.length ? '<span>avec ' + l.others.map(esc).join(' + ') + '</span>' : '') + '<u>Ajouter le lot</u></button>';
  }

  function card(p) {
    var stock = Number(p.stock), href = p.slug ? '/produit/' + encodeURIComponent(p.slug) : '';
    var badge = stock <= 0 ? 'Rupture' : p.deal ? window.nsOffers.DEALS[p.deal] : lotOf(p) || Number(p.oldPrice) > Number(p.price) ? 'Offre' : stock <= 3 ? 'Stock limité' : '';
    var img = p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '" loading="lazy">' : '<span class="es-noimg">Image à venir</span>';
    return '<article class="cs-pcard es-card" data-product-name="' + esc(norm(p.name)) + '">' + (badge ? '<span class="es-badge">' + badge + '</span>' : '') +
      (href ? '<a class="es-img" href="' + href + '">' + img + '</a>' : '<div class="es-img">' + img + '</div>') +
      '<div class="es-acts">' +
      '<button type="button" data-share="' + esc(href || '/') + '" aria-label="Partager" title="Partager">' + ico(I.share) + '</button></div>' +
      '<p class="cs-pcard-cat">' + esc(p.category || 'Produit') + '</p><h3 class="cs-pcard-name">' + (href ? '<a href="' + href + '">' + esc(p.name) + '</a>' : esc(p.name)) + '</h3>' +
      '<p class="es-price cs-hc-price">' + money(p.price) + '</p>' + window.nsOffers.promoHtml(p) + lotHtml(p) + addBtn(p) + '</article>';
  }
  function fill() {
    if ($('.ux-chips') && $('.ux-chips').firstChild) chips();
    var none = '<p class="es-empty">Aucun produit disponible pour le moment.</p>';
    var list = P.filter(function (p) { return (cat === 'all' || p.category === cat) && (!low || (hasOffers() ? inOffer(p) : Number(p.stock) <= 3)) && norm(p.name + ' ' + p.category).indexOf(norm(q)) > -1; });
    if (view === 'best') { list = list.filter(function (p) { return p.bestRank; }).sort(function (a, b) { return a.bestRank - b.bestRank; }); none = '<p class="es-empty">Le classement apparaîtra après les premières ventes.</p>'; }
    if (view === 'new') { list = list.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 8); }
    $('#es-all').innerHTML = list.map(card).join('') || none;
    $('#es-h').textContent = low ? (hasOffers() ? 'Offres en cours' : 'Offres limitées') : view === 'best' ? 'Meilleures ventes' : view === 'new' ? 'Nouveautés' : cat !== 'all' ? cat : 'Tous les produits';
    $('#es-cat-label').textContent = cat === 'all' ? 'Toutes les catégories' : cat;
  }
  // Black Friday et ventes flash : mêmes blocs que « Offres en cours », juste au-dessus.
  function deals(kind) { return P.filter(function (p) { return p.deal === kind && Number(p.stock) > 0; }).sort(function (a, b) { return a.price / a.oldPrice - b.price / b.oldPrice; }); }
  function pic(p) { return p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="" loading="lazy">' : '<i></i>'; }
  function offreRow(cls, pics, name, price, old, note, btn) {
    var pct = old > price ? '<em>-' + Math.round((1 - price / old) * 100) + '%</em>' : '';
    return '<article class="es-of ' + cls + '"><div class="es-of-img">' + pics + '</div><div class="es-of-txt"><b>' + name + '</b>' +
      (price ? '<p><strong>' + money(price) + '</strong> <s>' + money(old) + '</s> ' + pct + '</p>' : '') +
      (note ? '<small>' + note + '</small>' : '') + '</div>' + btn + '</article>';
  }
  function produitRow(p, note) {
    var href = p.slug ? '/produit/' + encodeURIComponent(p.slug) : '';
    return offreRow('', href ? '<a href="' + href + '">' + pic(p) + '</a>' : pic(p), href ? '<a href="' + href + '">' + esc(p.name) + '</a>' : esc(p.name), p.price, p.oldPrice, note,
      '<button type="button" data-add="' + esc(p.name) + '"><span>Ajouter au panier</span></button>');
  }
  // Nombre d'offres montrées d'emblée : 2 sur téléphone, 6 sur ordinateur (deux rangées de 3). Le bouton n'apparaît qu'au-delà.
  var large = window.matchMedia('(min-width:900px)');
  function visibles() { return large.matches ? 6 : 2; }
  large.addEventListener('change', function () { blackFriday(); offres(); });
  var bfOuvert = false;
  function blackFriday() {
    var box = $('#ns-bf'); if (!box) return;
    function note(p) {
      var left = p.dealLeft ? (p.dealLeft > 10 ? 'Quantité limitée' : p.dealLeft > 1 ? 'Plus que ' + p.dealLeft + ' à ce prix' : 'Dernier à ce prix') : '';
      return [left, p.deal === 'flash' ? '1 par commande' : ''].filter(Boolean).join(' · ');
    }
    function part(title, list, all) {
      if (!list.length) return '';
      var end = list.map(function (p) { return p.offerEnd; }).filter(Boolean).sort()[0];   // l'échéance la plus proche
      return '<div class="es-title"><h2>' + title + '</h2>' + (end ? '<p class="bf-fin">Fin dans <b data-ns-fin="' + esc(end) + '">' + window.nsOffers.clock(end) + '</b></p>' : '') + '</div>' +
        '<div class="es-of-list' + (all ? ' bf-rail' : '') + '">' + list.slice(0, all ? list.length : visibles()).map(function (p) { return produitRow(p, note(p)); }).join('') + '</div>';
    }
    var bf = deals('bf'), html = part('Vente flash', deals('flash'), true) + part('Black Friday', bf, bfOuvert);
    box.hidden = !html;
    box.innerHTML = html ? (APERCU ? '<p class="bf-apercu">Aperçu : les offres non activées ne sont visibles que par ce lien.</p>' : '') + html +
      (bf.length > visibles() ? '<button type="button" class="es-of-more" aria-expanded="' + bfOuvert + '">' + (bfOuvert ? 'Réduire le Black Friday' : 'Découvrir tout le Black Friday') + '</button>' : '') : '';
    var more = box.querySelector('.es-of-more');
    if (more) more.addEventListener('click', function () { bfOuvert = !bfOuvert; blackFriday(); if (!bfOuvert) box.scrollIntoView({ block: 'start' }); });
  }
  var offresOuvertes = false;
  // Les offres en cours, juste après le carrousel : lots, prix réduits, livraison offerte.
  function offres() {
    var box = $('#es-offres'); if (!box) return;
    var rows = [];
    function row(cls, pics, name, price, old, end, btn, rank) { return { rank: rank || 999, html: offreRow(cls, pics, name, price, old, end ? window.nsOffers.endText(end) : '', btn) }; }
    O.filter(window.nsOffers.live).forEach(function (o) {
      if (o.type === 'delivery') rows.push(row('es-of-del', ico(I.truck), 'Livraison offerte' + (o.min ? ' dès ' + money(o.min) : ''), 0, 0, o.end, ''));
      if (o.type !== 'lot') return;
      var each = o.qty > 0 ? Math.floor(o.qty) : 1, value = 0, ok = true, pics = '';
      o.products.forEach(function (n) { var p = P.filter(function (x) { return x.name === n; })[0]; if (!p || Number(p.stock) < each) { ok = false; return; } value += p.price * each; pics += pic(p); });
      var price = o.price > 0 ? o.price : Math.round(value * (1 - o.pct / 100));
      if (ok && price < value) rows.push(row('es-of-lot', pics, esc(o.name), price, value, o.end, '<button type="button" data-lot="' + esc(o.id) + '">Ajouter le lot</button>', o.offerRank));
    });
    P.forEach(function (p) {
      if (p.deal || !(Number(p.oldPrice) > Number(p.price)) || Number(p.stock) <= 0) return;   // Black Friday et ventes flash : section à part
      rows.push({ rank: p.offerRank || 999, html: produitRow(p, p.offerEnd ? window.nsOffers.endText(p.offerEnd) : '') });
    });
    // Les offres les mieux classées (rang calculé par le serveur) ; les autres s'ouvrent avec le bouton.
    rows.sort(function (a, b) { return a.rank - b.rank; });
    box.hidden = !rows.length;
    box.innerHTML = rows.length ? '<div class="es-title"><h2>Offres en cours</h2></div><div class="es-of-list">' +
      rows.map(function (r, i) { return i < visibles() || offresOuvertes ? r.html : ''; }).join('') + '</div>' +
      (rows.length > visibles() ? '<button type="button" class="es-of-more" aria-expanded="' + offresOuvertes + '">' + (offresOuvertes ? 'Réduire les offres' : 'Découvrir toutes nos offres') + '</button>' : '') : '';
    var more = box.querySelector('.es-of-more');
    if (more) more.addEventListener('click', function () { offresOuvertes = !offresOuvertes; offres(); if (!offresOuvertes) box.scrollIntoView({ block: 'start' }); });
  }
  // Encart des offres : lots (avec bouton d'ajout), livraison offerte, promos.
  function promoBox() {
    var box = $('#es-promo'); if (!box) return;
    var html = '';
    O.filter(window.nsOffers.live).forEach(function (o) {
      if (o.type === 'delivery') html += '<div class="of-item"><b>' + esc(o.name) + '</b><p>Livraison offerte' + (o.min ? ' dès ' + money(o.min) + ' d’achat' : '') + (o.products.length ? ' pour : ' + o.products.map(esc).join(', ') : '') + '.</p></div>';
      if (o.type !== 'lot') return;
      var each = o.qty > 0 ? Math.floor(o.qty) : 1, value = 0, ok = true;
      var items = o.products.map(function (n) { var p = P.filter(function (x) { return x.name === n; })[0]; if (!p || Number(p.stock) < each) { ok = false; return ''; } value += p.price * each; return (each > 1 ? each + ' × ' : '') + esc(n); });
      var price = o.price > 0 ? o.price : Math.round(value * (1 - o.pct / 100));
      if (!ok || !(price < value)) return;
      html += '<div class="of-item"><b>' + esc(o.name) + '</b><p>' + items.join(' + ') + ' : <strong>' + money(price) + '</strong> <s>' + money(value) + '</s>' + (o.end ? '<br>' + window.nsOffers.endText(o.end) : '') + '</p><button type="button" class="es-btn" data-lot="' + esc(o.id) + '">Ajouter le lot</button></div>';
    });
    var n = P.filter(function (p) { return Number(p.oldPrice) > Number(p.price); }).length;
    if (n) html += '<div class="of-item"><b>Prix promo</b><p>' + n + (n > 1 ? ' produits' : ' produit') + ' à prix réduit.</p><button type="button" class="es-btn" data-go="low">Voir les offres</button></div>';
    box.innerHTML = html ? '<h3>Offres en cours</h3>' + html : '<h3>Grande<br>promotion</h3><p>Aucune promotion en cours.</p>';
  }
  function addLot(id) {
    var o = O.filter(function (x) { return x.id === id; })[0]; if (!o) return;
    var each = o.qty > 0 ? Math.floor(o.qty) : 1;
    o.products.forEach(function (name) {
      for (var i = 0; i < each; i++) { var x = document.createElement('span'); x.setAttribute('data-add-product', name); x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }
    });
    toast('Lot ajouté au panier');
  }
 // Rayons visibles sous la recherche.
  function chips() {
    var cats = []; P.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    var on = view || (low ? 'low' : cat);
    var list = [['data-cat', 'all', 'Tout']].concat(cats.map(function (c) { return ['data-cat', c, c]; }));
    if (deals('bf').length) list.splice(1, 0, ['data-go', 'bf', 'Black Friday']);
    else if (deals('flash').length) list.splice(1, 0, ['data-go', 'bf', 'Vente flash']);
    if (hasOffers()) list.push(['data-go', 'low', 'Offres']);
    list.push(['data-go', 'new', 'Nouveautés'], ['data-go', 'best', 'Meilleures ventes']);
    $('.ux-chips').innerHTML = list.map(function (x) { return '<button type="button" ' + x[0] + '="' + esc(x[1]) + '" aria-pressed="' + (on === x[1]) + '">' + esc(x[2]) + '</button>'; }).join('') + '<a href="/blog">Blog</a><a href="#contact">Contact</a>';
    var side = $('.es-side');
    if (side) side.innerHTML = '<h3>Rayons</h3>' + [['all', 'Tous les produits', P.length]].concat(cats.map(function (c) { return [c, c, P.filter(function (p) { return p.category === c; }).length]; })).map(function (x) { return '<button type="button" data-cat="' + esc(x[0]) + '" aria-pressed="' + (on === x[0]) + '"><span>' + esc(x[1]) + '</span><small>' + x[2] + '</small></button>'; }).join('') +
      '<h3>Sélections</h3>' + (deals('bf').length ? [['bf', 'Black Friday']] : deals('flash').length ? [['bf', 'Vente flash']] : []).concat(hasOffers() ? [['low', 'Offres']] : []).concat([['new', 'Nouveautés'], ['best', 'Meilleures ventes']]).map(function (x) { return '<button type="button" data-go="' + x[0] + '" aria-pressed="' + (on === x[0]) + '"><span>' + x[1] + '</span></button>'; }).join('');
  }
  // La colonne fixe des rayons commence juste sous la ligne du menu, qu'on soit en haut de page ou non.
  function placeSide() {
    var head = $('.es-head'), nav = $('.ux-chips'), es = $('#es');
    if (!head || !nav || !es) return;
    es.style.setProperty('--ns-head-h', head.offsetHeight + 'px');
    var r = nav.getBoundingClientRect(), b = nav.children;
    es.style.setProperty('--ns-side-top', Math.max(0, r.bottom) + 80 + 'px');   // espace entre la ligne et les rayons
    // La ligne dépasse légèrement les boutons, sans aller jusqu'aux bords.
    if (b.length) {
      nav.style.setProperty('--l', Math.max(12, b[0].getBoundingClientRect().left - r.left - 28) + 'px');
      nav.style.setProperty('--r', Math.max(12, r.right - b[b.length - 1].getBoundingClientRect().right - 28) + 'px');
    }
  }
  document.addEventListener('scroll', placeSide, { passive: true, capture: true });
  addEventListener('resize', placeSide);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeSide);
  function render() {
    setTimeout(placeSide, 0);
    var cats = []; P.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    var items = '<li><button type="button" data-cat="all">Toutes les catégories</button></li>' + cats.map(function (c) { return '<li><button type="button" data-cat="' + esc(c) + '">' + esc(c) + '</button></li>'; }).join('');
    document.querySelectorAll('.es-dd ul:first-of-type:not(.es-menulist)').forEach(function (u) { u.innerHTML = items; });
    $('#es-feat').innerHTML = P.slice().sort(function (a, b) { return inOffer(b) - inOffer(a); }).slice(0, 5).map(card).join('') || '<p class="es-empty">Aucun produit disponible pour le moment.</p>';
    chips();
    hero();
    promoBox();
    blackFriday();
    offres();
    fill(); total();
  }
  function total() {
    var c = [], t = 0, n = 0;
    try { c = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]') || []; } catch (e) {}
    var lines = c.map(function (i) { var p = P.filter(function (x) { return x.name === i.name; })[0]; n += i.quantity; return { key: i.name, qty: i.quantity, price: p ? p.price : 0 }; });
    t = window.nsOffers.compute(lines, O.filter(function (o) { return o.type !== 'promo'; })).subtotal;
    if ($('#es-n')) { $('#es-n').textContent = n; $('#es-total').textContent = money(t); }
  }
  function goShop() { fill(); $('#boutique').scrollIntoView({ behavior: 'smooth' }); }
  function choose(c) { cat = c || 'all'; low = false; view = ''; goShop(); }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-lot],[data-slide],[data-add],[data-soon],[data-go],[data-dd],[data-cat],[data-share],.es-ar') : null;
    var dd = el && el.hasAttribute('data-dd') ? el.parentNode : null;
    document.querySelectorAll('.es-dd').forEach(function (d) { d.classList.toggle('open', d === dd && !d.classList.contains('open')); });
    if (!el) return;
    if (el.dataset.lot) addLot(el.dataset.lot);
    if (el.dataset.soon) toast('Bientôt disponible');
    if (el.dataset.add) { var x = document.createElement('span'); x.setAttribute('data-add-product', el.dataset.add); x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); var s = el.querySelector('span'); if (s) { s.textContent = 'Ajouté au panier ✓'; setTimeout(function () { s.textContent = 'Ajouter au panier'; }, 1500); } }
    if (el.dataset.slide) { slide = Number(el.dataset.slide); hero(); }
    if (el.dataset.cat) choose(el.dataset.cat);
    if (el.dataset.go === 'cart') $('#cs-cart-launch').click();
    if (el.dataset.go === 'menu') { var m = $('#cs-menu-launch'); if (m) m.click(); }
    if (el.dataset.go === 'bf') $('#ns-bf').scrollIntoView({ behavior: 'smooth' });
    if (el.dataset.go === 'low') { low = true; view = ''; cat = 'all'; goShop(); }
    if (el.dataset.go === 'best' || el.dataset.go === 'new') { view = el.dataset.go; low = false; cat = 'all'; q = ''; $('.es-search input').value = ''; goShop(); }
    if (el.classList.contains('es-ar')) el.parentNode.querySelector('.es-track').scrollBy({ left: el.classList.contains('es-next') ? 420 : -420, behavior: 'smooth' });
    if (el.dataset.share) {
      var url = location.origin + el.dataset.share;
      if (navigator.share) navigator.share({ url: url }).catch(function () {});
      else navigator.clipboard.writeText(url).then(function () { toast('Lien copié'); }, function () { toast(url); });
    }
  });
  // Aperçu du gérant : rien ne part au panier, les prix préparés ne sont pas encore valables.
  if (APERCU) document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('[data-add],[data-lot],.es-of a,.es-img,.cs-pcard-name a')) return;
    e.preventDefault(); e.stopImmediatePropagation(); toast('Aperçu : la commande est désactivée ici.');
  }, true);
  // Une offre vient de se terminer : la boutique reprend les prix du moment.
  window.addEventListener('ns-offre-finie', function () {
    if (!APERCU) setTimeout(function () { load('/api/catalogue', 'reload').then(function (d) { O = d.offers || []; P = (d.products || []).filter(function (p) { return p && p.name; }); render(); }, function () {}); }, 1500);
  });
  window.addEventListener('cs-cat', function (e) { choose(e.detail); });

  function hideBoot() { var b = $('#cs-boot'); if (b) { b.classList.add('cs-boot-hide'); setTimeout(function () { b.remove(); }, 600); } }
  function load(url, mode) { return fetch(url, { cache: mode || 'default', headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }

  // Liens venant des autres pages : /?cat=maison, /?go=boutique, /?go=contact
  function arrivee() {
    var u = new URLSearchParams(location.search), c = (u.get('cat') || '').toLowerCase(), go = u.get('go');
    // anciens liens encore en mémoire dans certains téléphones : /#boutique, /#categories, /#contact
    var h = location.hash.slice(1); if (!go && (h === 'boutique' || h === 'categories' || h === 'contact')) go = h === 'contact' ? h : 'boutique';
    var trouve = c && P.map(function (p) { return p.category || ''; }).filter(function (n) { return n.toLowerCase().indexOf(c) >= 0; })[0];
    if (c) setTimeout(function () { choose(trouve || 'all'); }, 700);
    else if (go === 'boutique' || go === 'contact') setTimeout(function () { var x = document.getElementById(go); if (x) x.scrollIntoView(); }, 700);
  }
  shell();
  $('.es-search').addEventListener('submit', function (e) { e.preventDefault(); });
  var motCle = new URLSearchParams(location.search).get('q');
  if (motCle) { q = motCle; $('.es-search input').value = motCle; fill(); setTimeout(goShop, 600); }
  // La saisie ne filtre plus la page (les suggestions suffisent) ; champ vidé = tous les produits.
  $('.es-search input').addEventListener('input', function (e) { if (!e.target.value && q) { q = ''; fill(); } });
  document.addEventListener('DOMContentLoaded', function () {
    var c = document.getElementById('cs-float-count'); if (c) new MutationObserver(total).observe(c, { childList: true, characterData: true, subtree: true });
    total();
  });
  (APERCU ? load('/api/apercu-offres?cle=' + encodeURIComponent(APERCU)).catch(function () { APERCU = ''; return load('/api/catalogue'); }) : load('/api/catalogue')).catch(function () { return load('/api/products'); })
    .then(function (d) { O = d.offers || []; P = (d.products || []).filter(function (p) { return p && p.name; }); })
    .catch(function () { toast('Catalogue indisponible, réessayez.'); })
    .then(function () { render(); hideBoot(); arrivee(); });
})();

/* Les menus déroulants se ferment dès qu'on fait défiler la page. */
(function () {
  var opened = 0;
  function close() { document.querySelectorAll('.es-dd.open').forEach(function (d) { d.classList.remove('open'); }); }
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-dd]')) opened = Date.now(); }, true);
  function gesture(e) { if (!(e.target.closest && e.target.closest('.es-dd.open ul'))) close(); }
  document.addEventListener('touchmove', gesture, { passive: true });
  document.addEventListener('wheel', gesture, { passive: true });
  document.addEventListener('scroll', function (e) {
    var t = e.target;
    if ((t === document || t.id === 'root') && Date.now() - opened > 900) close();
  }, true);
})();
