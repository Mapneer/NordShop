/* NordShop — panier des pages produit.
   Un clic sur « Panier » (en-tête, grille d'actions ou bouton flottant) ouvre le panier SUR PLACE,
   sans renvoyer vers l'accueil. « Valider ma commande » continue vers le formulaire de commande de l'accueil. */
(function () {
  'use strict';
  var KEY = 'cs_cart_v1';
  var DELIVERY_FEE = 500; // identique à DELIVERY_FEE dans order.js
  var info = {};          // nom du produit -> { price, img, stock }
  var catalogueState = 0; // 0 = pas demandé, 1 = en cours, 2 = chargé
  var overlay = null, panel = null, content = null, checkoutBtn = null, lastFocus = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA'; }
  function load() {
    try {
      var x = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(x) ? x.filter(function (i) { return i && typeof i.name === 'string' && i.name.trim() && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 99; }) : [];
    } catch (e) { return []; }
  }
  function save(cart) {
    try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {}
    if (typeof window.updateFloatCount === 'function') window.updateFloatCount();
    try { window.dispatchEvent(new Event('cs-cart-changed')); } catch (e) {}
  }
  function stockOf(name) {
    var s = info[name] && info[name].stock;
    return (s === undefined || s === null || !isFinite(Number(s))) ? null : Number(s);
  }
  function canAdd(item) { var s = stockOf(item.name); return s === null || item.quantity < s; }
  // Prix négocié (1 unité) ajouté par la messagerie de négociation ; le serveur re-vérifie le code à la commande.
  // Prix négocié pour TOUT le panier (js/basket-offer.js) : recalculé à chaque affichage ; s'il est valable, il remplace les prix par article.
  var curBasket = null;
  function negoLive(it) { return !!(it && it.offer && Number(it.offerPrice) > 0 && (!it.offerUntil || Number(it.offerUntil) > Date.now())); }
  function offerOn(it) { return !curBasket && negoLive(it) && Number(it.offerPrice) < (Number((info[it.name] || {}).price) || Infinity); }
  function lineTotal(it, price) { return offerOn(it) ? Math.min(Number(it.offerPrice), price || Number(it.offerPrice)) + (it.quantity - 1) * price : price * it.quantity; }

  // ---- Prix négocié : badge, compte à rebours, lien vers la discussion, « Offre expirée » + Renégocier (même rendu que le panier de l'accueil) ----
  function leftTxt(ts) { var m = Math.max(1, Math.round((ts - Date.now()) / 60000)); return m >= 60 ? Math.floor(m / 60) + ' h ' + ('0' + (m % 60)).slice(-2) : m + ' min'; }
  function negoLink(it, label) { return '<button type="button" class="ng-link" data-nego-pid="' + esc(it.offerPid || '') + '" data-nego-name="' + esc(it.name) + '">' + label + '</button>'; }
  function offerLines(it, price) {
    if (curBasket) return '<div class="pc-sub">Prix unitaire : ' + money(price) + ' · inclus dans le prix global négocié</div>';
    if (!(it.offer && Number(it.offerPrice) > 0)) return '<div class="pc-sub">Prix unitaire : ' + money(price) + '</div>';
    if (negoLive(it) && !offerOn(it)) return '<div class="pc-sub">Prix unitaire : ' + money(price) + ' · offre plus avantageuse que le prix négocié</div>';
    if (offerOn(it)) return '<div class="pc-sub"><span class="ng-badge">Négocié</span> ' + money(it.offerPrice) + ' pour 1 unité · les autres unités sont au prix normal (' + money(price) + ')</div>' +
      '<div class="pc-sub ng-cd">' + (Number(it.offerUntil) > 0 ? '⏳ encore <b class="ng-left" data-until="' + Number(it.offerUntil) + '">' + leftTxt(Number(it.offerUntil)) + '</b> · ' : '') + negoLink(it, 'Voir la discussion') + '</div>';
    return '<div class="pc-sub"><span class="ng-badge ng-badge--off">Offre expirée</span> Prix normal : ' + money(price) + '</div><div class="pc-sub ng-cd">' + negoLink(it, 'Renégocier') + '</div>';
  }
  // Encart « prix global » : offre valable (compte à rebours), panier modifié depuis la négociation, ou offre expirée.
  function basketNotice(cart, normal) {
    var st = window.nsBasket ? window.nsBasket.state(cart) : 'none', o = window.nsBasket ? window.nsBasket.read() : null;
    if (st === 'none' || !o) return '';
    if (st === 'live') return '<div class="pc-sub ng-basket"><span class="ng-badge">Prix global négocié</span> ' + money(o.price) + ' au lieu de ' + money(normal) + '</div>' +
      '<div class="pc-sub ng-cd">' + (Number(o.until) > 0 ? '⏳ encore <b class="ng-left" data-until="' + Number(o.until) + '">' + leftTxt(Number(o.until)) + '</b> · ' : '') +
      '<button type="button" class="ng-link" data-nego-pid="' + esc(o.pid || '') + '" data-nego-name="">Voir la discussion</button></div>';
    return '<div class="pc-sub ng-basket"><span class="ng-badge ng-badge--off">' + (st === 'expired' ? 'Offre expirée' : 'Panier modifié') + '</span> ' +
      (st === 'expired' ? 'Le prix global négocié a expiré.' : 'Le prix global ne s’applique plus : le panier n’est plus celui qui a été négocié.') + '</div>' +
      '<div class="pc-sub ng-cd"><button type="button" class="ng-link" data-nego-basket="1">Renégocier le panier</button></div>';
  }
  var cdTimer = null;
  function stopCd() { clearInterval(cdTimer); cdTimer = null; }
  function startCd() {
    stopCd();
    cdTimer = setInterval(function () {
      if (!overlay || !overlay.classList.contains('open')) { stopCd(); return; }
      var expired = false;
      content.querySelectorAll('.ng-left[data-until]').forEach(function (n) { var u = Number(n.getAttribute('data-until')); if (u <= Date.now()) expired = true; else n.textContent = leftTxt(u); });
      if (expired) render();
    }, 30000);
  }

  var shopOffers = [];
  function priced(cart) {
    return window.nsOffers.compute(cart.map(function (it) {
      var live = it.offer && Number(it.offerPrice) > 0 && (!it.offerUntil || Number(it.offerUntil) > Date.now());
      return { key: it.name, qty: it.quantity, price: Number((info[it.name] || {}).price) || 0, negotiated: live ? Number(it.offerPrice) : 0 };
    }), shopOffers.filter(function (o) { return o.type !== 'promo'; }));
  }

  function loadCatalogue() {
    if (catalogueState) return;
    catalogueState = 1;
    fetch('/api/catalogue', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
      .then(function (d) {
        shopOffers = d.offers || [];
        (d.products || []).forEach(function (p) { if (p && p.name) info[p.name] = { price: Number(p.price) || 0, img: p.imageUrl || '', stock: p.stock, oldPrice: p.oldPrice, offerEnd: p.offerEnd }; });
        catalogueState = 2;
        if (overlay && overlay.classList.contains('open')) render();
      })
      .catch(function () { catalogueState = 0; });
  }

  function build() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.id = 'pc-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML =
      '<section id="pc-panel" role="dialog" aria-modal="true" aria-labelledby="pc-title" tabindex="-1">' +
      '<h2 id="pc-title">Mon panier</h2><div id="pc-content"></div>' +
      '<div class="pc-actions"><button type="button" class="pc-secondary" id="pc-close">Continuer mes achats</button>' +
      '<button type="button" class="pc-primary" id="pc-checkout">Continuer vers la livraison</button></div></section>';
    document.body.appendChild(overlay);
    panel = overlay.querySelector('#pc-panel');
    content = overlay.querySelector('#pc-content');
    checkoutBtn = overlay.querySelector('#pc-checkout');
    overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
    overlay.querySelector('#pc-close').addEventListener('click', close);
    checkoutBtn.addEventListener('click', function () {
      if (!load().length) return;
      try { sessionStorage.setItem('cs_open_cart', '1'); sessionStorage.setItem('cs_open_checkout', '1'); } catch (e) {}
      location.href = '/#panier';
    });
    content.addEventListener('click', function (e) {
      var nb = e.target.closest ? e.target.closest('[data-nego-basket]') : null;
      if (nb) { e.preventDefault(); close(); if (typeof window.csNegotiateBasket === 'function') window.csNegotiateBasket(); return; }
      var ng = e.target.closest ? e.target.closest('[data-nego-pid]') : null;
      if (ng) {
        e.preventDefault(); close();
        if (typeof window.nsOpenNegotiation === 'function') window.nsOpenNegotiation(ng.getAttribute('data-nego-pid') || '', ng.getAttribute('data-nego-name') || '');
        return;
      }
      var b = e.target.closest ? e.target.closest('button[data-a]') : null;
      if (!b) return;
      var cart = load(), idx = Number(b.getAttribute('data-i')), it = cart[idx], act = b.getAttribute('data-a');
      if (!it) return;
      if (act === 'plus' && it.quantity < 99 && canAdd(it)) it.quantity++;
      if (act === 'minus') it.quantity--;
      if (act === 'remove' || it.quantity <= 0) cart.splice(idx, 1);
      save(cart);
      render();
    });
  }

  function render() {
    var cart = load();
    checkoutBtn.disabled = !cart.length;
    if (!cart.length) {
      content.innerHTML = '<div class="pc-empty"><p>Votre panier est vide.</p><span>Ajoutez des produits depuis la boutique pour commencer.</span></div>';
      return;
    }
    var total = 0, normal = 0;
    var deal = priced(cart);
    curBasket = window.nsBasket ? window.nsBasket.active(cart) : null;
    if (curBasket && !(Number(curBasket.price) < deal.subtotal)) curBasket = null;
    var rows = cart.map(function (it, n) {
      var d = info[it.name] || {};
      var price = Number(d.price) || 0;
      total += lineTotal(it, price);
      normal += price * it.quantity;
      var known = d.price !== undefined;
      var st = stockOf(it.name);
      var plusOn = canAdd(it);
      var limit = (st !== null && it.quantity >= st) ? '<div class="pc-limit">Stock limité : quantité maximale atteinte.</div>' : '';
      return '<div class="pc-row">' +
        '<div class="pc-thumb">' + (d.img ? '<img src="' + esc(d.img) + '" alt="' + esc(it.name) + '">' : '') + '</div>' +
        '<div class="pc-info"><div class="pc-name">' + esc(it.name) + '</div>' +
        (known ? (it.size ? '<div class="pc-sub">Taille : ' + esc(it.size) + '</div>' : '') + window.nsOffers.promoHtml({ price: price, oldPrice: d.oldPrice, offerEnd: d.offerEnd }) + offerLines(it, price) + '<div class="pc-sub">Quantité : ' + it.quantity + ' · Sous-total : ' + money(lineTotal(it, price)) + '</div>'
               : '<div class="pc-sub">Quantité : ' + it.quantity + '</div>') + limit + '</div>' +
        '<div class="pc-ctl"><button type="button" data-a="minus" data-i="' + n + '" aria-label="Diminuer">−</button><strong>' + it.quantity + '</strong>' +
        '<button type="button" data-a="plus" data-i="' + n + '" aria-label="Augmenter"' + (plusOn ? '' : ' disabled aria-disabled="true"') + '>+</button>' +
        '<button type="button" class="pc-rm" data-a="remove" data-i="' + n + '" aria-label="Retirer ' + esc(it.name) + '">×</button></div></div>';
    }).join('');
    total = curBasket ? Number(curBasket.price) : deal.subtotal;
    var ship = window.nsOffers.delivery(cart.map(function (it) { return it.name; }), total, shopOffers);
    var lotRows = curBasket ? '' : deal.lots.map(function (l) { return '<div class="pc-sub of-win">' + esc(l.name) + (l.times > 1 ? ' × ' + l.times : '') + ' : − ' + money(l.saving) + '</div>'; }).join('');
    content.innerHTML = rows + basketNotice(cart, normal) + lotRows +
      '<div class="pc-total"><span>Total indicatif</span><span>' + money(total) + '</span></div>' +
      '<p class="pc-note">Le montant définitif est recalculé à la validation. ' + (ship.free ? '<span class="of-win">Livraison offerte</span>' : 'Frais de livraison : ' + money(DELIVERY_FEE) + ', à régler avant la livraison.' + (ship.missing > 0 ? ' <b>Ajoutez ' + money(ship.missing) + ' d’articles pour la livraison offerte.</b>' : '')) + '</p>';
  }

  function open() {
    build();
    loadCatalogue();
    render();
    if (overlay.classList.contains('open')) return;
    lastFocus = document.activeElement;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('pc-lock');
    startCd();
    try { panel.focus({ preventScroll: true }); } catch (e) {}
  }
  function close() {
    if (!overlay || !overlay.classList.contains('open')) return;
    stopCd();
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.remove('pc-lock');
    try { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); } catch (e) {}
  }

  window.csOpenProductCart = open;

  // Tous les liens « Mon panier » de la fiche produit ouvrent le panier ici.
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href="/#panier"]') : null;
    if (!a) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    open();
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY && overlay && overlay.classList.contains('open')) render(); });
  window.addEventListener('pageshow', function () { if (overlay && overlay.classList.contains('open')) render(); });
})();
