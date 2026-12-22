/* NordShop — nouvelle page d'accueil (modèle « e-shop »).
   ➜ Textes et coordonnées : modifier CFG ci-dessous. Un champ vide affiche un libellé. */
(function () {
  'use strict';
  var B = window.BRAND || {};
  var CFG = {
    adresse: 'Garoua, Cameroun', telephone: '+237 6XX XX XX XX',
    facebook: '', twitter: '', instagram: '',
    heroTitre: 'Des essentiels du quotidien et de beauté, à petits prix.',
    heroTexte: 'Livraison disponible. Commandez en ligne ou directement sur WhatsApp.',
    heroImage: '' /* ex. '/img/hero.jpg' ; vide = photos de vos produits */
  };
  var wa = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, '') || '237000000000';
  var waUrl = 'https://wa.me/' + wa + '?text=' + encodeURIComponent('Bonjour, je voudrais commander.');
  var P = [], cat = 'all', q = '', low = false;

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA'; }
  function ico(d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>'; }
  var I = {
    pin: 'M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 8v4m-2-2h4', tel: 'M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', cart: 'M3 4h2l2.500 11h10L20 7H6M9 20h.01M17 20h.01', user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 6 0 0 1 16 0',
    menu: 'M4 7h16M4 12h16M4 17h16', head: 'M4 14v-3a8 8 0 0 1 16 0v3M4 13h3v6H4zM17 13h3v6h-3z', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-6',
    truck: 'M3 6h11v11H3zM14 10h4l3 3v4h-7M7 19h.01M17 19h.01', back: 'M4 12a8 8 0 1 0 3-6M4 4v5h5', share: 'M6 12h.01M18 6h.01M18 18h.01M8 11l8-4M8 13l8 4'
  };
  function soon(label) { return '<button type="button" data-soon="' + esc(label) + '">' + label + '</button>'; }
  function toast(m) {
    var t = $('#es-toast'); if (!t) { t = document.createElement('div'); t.id = 'es-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = m; t.className = 'on'; clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, 2500);
  }
  function social(k, l) { return CFG[k] ? '<a href="' + esc(CFG[k]) + '" target="_blank" rel="noopener">' + l + '</a>' : '<button type="button" data-soon="' + k + '">' + l + '</button>'; }

  function shell() {
    var feats = [[I.head, 'Disponible', 'Service client sur WhatsApp'], [I.shield, 'Sécurisé', 'MTN MoMo, Orange Money'], [I.truck, 'Livraison', 'Livraison à domicile'], [I.back, 'Transparent', 'Politique de retour : à préciser']];
    
    $('#root').innerHTML = '<div id="es">' +
      '<div class="es-top es-wrap"><span>' + ico(I.pin) + esc(CFG.adresse) + '</span><a class="es-wa" href="' + waUrl + '" target="_blank" rel="noopener">' + ico(I.tel) + 'WhatsApp</a></div>' +
      '<header class="es-head es-wrap"><a class="es-logo" href="/"><img src="/favicon.svg?v=2" alt="" width="34" height="34">' + esc(B.name || 'NordShop') + '<b>.</b></a>' +
      '<form class="es-search" role="search"><input type="search" placeholder="Rechercher un produit…" aria-label="Rechercher un produit"><button aria-label="Rechercher">' + ico(I.search) + '</button></form>' +
      '<button type="button" class="es-act" data-go="cart">' + ico(I.cart) + '<em id="es-n">0</em><span>Panier<strong id="es-total">0 FCFA</strong></span></button>' +
      '<button type="button" class="es-act" data-go="menu" aria-label="Ouvrir Mon espace"><b>Mon espace</b><i aria-hidden="true">‹</i></button></header>' +
      '<nav class="es-nav"><div class="es-wrap"><div class="es-dd"><button type="button" data-dd>' + ico(I.menu) + 'Menu</button><ul class="es-menulist">' +
      '<li><a href="/">Accueil</a></li><li><a href="#boutique">Toute la boutique</a></li><li><button type="button" class="cs-fav-open">Mes favoris</button></li>' +
      '<li><a href="/suivi">Suivre une commande</a></li><li><a href="#contact">Nous contacter</a></li><li><button type="button" data-theme-toggle>Mode sombre</button></li></ul></div>' +
      soon('Blog') + '<a href="#contact">Contact</a><i></i>' +
      '<button type="button" data-go="low">Offres limitées</button>' + soon('Meilleures ventes') + soon('Nouveautés') + '</div></nav>' +
      '<section class="es-hero es-wrap"><div><h1>' + CFG.heroTitre + '</h1><p>' + esc(CFG.heroTexte) + '</p><a class="es-btn" href="#boutique">Acheter maintenant</a></div><div class="es-art"></div></section>' +
      '<ul class="es-feats es-wrap">' + feats.map(function (f) { return '<li>' + ico(f[0]) + '<p><b>' + f[1] + '</b>' + f[2] + '</p></li>'; }).join('') + '</ul>' +
      '<section class="es-wrap"><div class="es-title"><h2>Produits à la une</h2><a class="es-btn es-more" href="#boutique">Voir tout ⟶</a></div><div class="es-grid es-feat" id="es-feat"></div></section>' +
      '<section class="es-banners es-wrap"><div><h3>Livraison<br>à domicile</h3><p>Frais et délais confirmés à la commande.</p><a class="es-btn" href="#boutique">Commander</a></div>' +
      '<div><h3>Grande<br>promotion</h3><p>Aucune promotion en cours.</p><button type="button" class="es-btn" data-soon="Promotion">Voir l’offre</button></div></section>' +
      '<section class="es-wrap" id="boutique"><div class="es-title"><h2 id="es-h">Tous les produits</h2><div class="es-dd es-cats" id="categories"><button type="button" data-dd aria-label="Choisir une catégorie"><span id="es-cat-label">Toutes les catégories</span> ⌄</button><ul class="es-catlist"></ul></div></div><div class="es-grid" id="es-all"></div></section>' +
            '<footer id="contact" class="es-wrap"><b>' + esc(B.name || 'NordShop') + '.</b><p>' + esc(CFG.adresse) + '</p><a class="es-btn" href="' + waUrl + '" target="_blank" rel="noopener">Discuter sur WhatsApp</a><a href="/suivi">Suivre ma commande</a></footer></div>';
  }

  function addBtn(p) {
    return Number(p.stock) <= 0 ? '<button type="button" class="es-add" disabled>Rupture de stock</button>'
      : '<button type="button" class="es-add" data-add="' + esc(p.name) + '">' + ico(I.cart) + '<span>Ajouter au panier</span></button>';
  }
  var slide = 0;
  function hero() {
    var box = $('.es-art'), list = P.filter(function (p) { return p.imageUrl && Number(p.stock) > 0; }).slice(0, 8);
    if (CFG.heroImage) { box.innerHTML = '<img src="' + esc(CFG.heroImage) + '" alt="">'; return; }
    if (!list.length) { box.innerHTML = '<span class="es-noimg">Image principale</span>'; return; }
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

  function card(p) {
    var stock = Number(p.stock), href = p.slug ? '/produit/' + encodeURIComponent(p.slug) : '';
    var badge = stock <= 0 ? 'Rupture' : stock <= 3 ? 'Stock limité' : '';
    var img = p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '" loading="lazy">' : '<span class="es-noimg">Image à venir</span>';
    return '<article class="cs-pcard es-card" data-product-name="' + esc(norm(p.name)) + '">' + (badge ? '<span class="es-badge">' + badge + '</span>' : '') +
      (href ? '<a class="es-img" href="' + href + '">' + img + '</a>' : '<div class="es-img">' + img + '</div>') +
      '<div class="es-acts">' +
      '<button type="button" data-share="' + esc(href || '/') + '" aria-label="Partager" title="Partager">' + ico(I.share) + '</button></div>' +
      '<p class="cs-pcard-cat">' + esc(p.category || 'Produit') + '</p><h3 class="cs-pcard-name">' + (href ? '<a href="' + href + '">' + esc(p.name) + '</a>' : esc(p.name)) + '</h3>' +
      '<p class="es-stars">☆☆☆☆☆ <small>(0 avis)</small></p><p class="es-price cs-hc-price">' + money(p.price) + '</p>' + addBtn(p) + '</article>';
  }
  function fill() {
    var none = '<p class="es-empty">Aucun produit disponible pour le moment.</p>';
    var list = P.filter(function (p) { return (cat === 'all' || p.category === cat) && (!low || Number(p.stock) <= 3) && norm(p.name + ' ' + p.category).indexOf(norm(q)) > -1; });
    $('#es-all').innerHTML = list.map(card).join('') || none;
    $('#es-h').textContent = low ? 'Offres limitées' : 'Tous les produits';
    $('#es-cat-label').textContent = cat === 'all' ? 'Toutes les catégories' : cat;
  }
  function render() {
    var cats = []; P.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    var items = '<li><button type="button" data-cat="all">Toutes les catégories</button></li>' + cats.map(function (c) { return '<li><button type="button" data-cat="' + esc(c) + '">' + esc(c) + '</button></li>'; }).join('');
    document.querySelectorAll('.es-dd ul:first-of-type:not(.es-menulist)').forEach(function (u) { u.innerHTML = items; });
    $('#es-feat').innerHTML = P.slice(0, 5).map(card).join('') || '<p class="es-empty">Aucun produit disponible pour le moment.</p>';
    hero();
    fill(); total();
  }
  function total() {
    var c = [], t = 0, n = 0;
    try { c = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]') || []; } catch (e) {}
    c.forEach(function (i) { var p = P.filter(function (x) { return x.name === i.name; })[0]; n += i.quantity; if (p) t += p.price * i.quantity; });
    if ($('#es-n')) { $('#es-n').textContent = n; $('#es-total').textContent = money(t); }
  }
  function goShop() { fill(); $('#boutique').scrollIntoView({ behavior: 'smooth' }); }
  function choose(c) { cat = c || 'all'; low = false; goShop(); }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-slide],[data-add],[data-soon],[data-go],[data-dd],[data-cat],[data-share],.es-ar') : null;
    var dd = el && el.hasAttribute('data-dd') ? el.parentNode : null;
    document.querySelectorAll('.es-dd').forEach(function (d) { d.classList.toggle('open', d === dd && !d.classList.contains('open')); });
    if (!el) return;
    if (el.dataset.soon) toast('Bientôt disponible');
    if (el.dataset.add) { var x = document.createElement('span'); x.setAttribute('data-add-product', el.dataset.add); x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); var s = el.querySelector('span'); if (s) { s.textContent = 'Ajouté au panier ✓'; setTimeout(function () { s.textContent = 'Ajouter au panier'; }, 1500); } }
    if (el.dataset.slide) { slide = Number(el.dataset.slide); hero(); }
    if (el.dataset.cat) choose(el.dataset.cat);
    if (el.dataset.go === 'cart') $('#cs-cart-launch').click();
    if (el.dataset.go === 'menu') { var m = $('#cs-menu-launch'); if (m) m.click(); }
    if (el.dataset.go === 'low') { low = true; cat = 'all'; goShop(); }
    if (el.classList.contains('es-ar')) el.parentNode.querySelector('.es-track').scrollBy({ left: el.classList.contains('es-next') ? 420 : -420, behavior: 'smooth' });
    if (el.dataset.share) {
      var url = location.origin + el.dataset.share;
      if (navigator.share) navigator.share({ url: url }).catch(function () {});
      else navigator.clipboard.writeText(url).then(function () { toast('Lien copié'); }, function () { toast(url); });
    }
  });
  window.addEventListener('cs-cat', function (e) { choose(e.detail); });

  function hideBoot() { var b = $('#cs-boot'); if (b) { b.classList.add('cs-boot-hide'); setTimeout(function () { b.remove(); }, 600); } }
  function load(url) { return fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw 0; return r.json(); }); }

  shell();
  $('.es-search').addEventListener('submit', function (e) { e.preventDefault(); goShop(); });
  $('.es-search input').addEventListener('input', function (e) { q = e.target.value; low = false; fill(); });
  document.addEventListener('DOMContentLoaded', function () {
    var c = document.getElementById('cs-float-count'); if (c) new MutationObserver(total).observe(c, { childList: true, characterData: true, subtree: true });
    total();
  });
  load('/api/catalogue').catch(function () { return load('/api/products'); })
    .then(function (d) { P = (d.products || []).filter(function (p) { return p && p.name; }); })
    .catch(function () { toast('Catalogue indisponible, réessayez.'); })
    .then(function () { render(); hideBoot(); });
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
