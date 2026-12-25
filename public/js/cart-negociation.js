/* NordShop — négociation depuis le panier (accueil ET fiches produit).
   Le bouton « Négocier le prix » du panier propose :
     · TOUT LE PANIER  → discussion « Panier entier » : le contenu du panier (articles, quantités) est envoyé au serveur et enregistré
                         côté équipe ; le prix accepté s'applique au panier identique (voir js/basket-offer.js) ;
     · UN ARTICLE      → discussion « Par article » sur ce produit (js/negociation.js).
   Les deux ouvrent la même messagerie (negociation.js). */
(function () {
  'use strict';
  var KC = 'cs_cart_v1';
  // Les deux paniers du site : celui de l'accueil (order.js) et celui des fiches produit (product-cart.js).
  var CARTS = [
    { id: 'cs-cart-content', row: '.cs-cart-row', total: '.cs-cart-total', close: 'cs-cart-close' },
    { id: 'pc-content', row: '.pc-row', total: '.pc-total', close: 'pc-close' }
  ];
  function cart() { try { var c = JSON.parse(localStorage.getItem(KC) || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function lines() {
    return cart().filter(function (i) { return i && i.name; }).map(function (i) { return { name: i.name, sku: i.sku || '', qty: Number(i.quantity) || 1 }; });
  }
  // Un article en offre (prix réduit, Black Friday, vente flash, lot) ne se négocie pas : le serveur le refuse aussi.
  var catalogue = null;
  function loadOffers() {
    return fetch('/api/catalogue', { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) {
        catalogue = { offers: d.offers || [], byName: {} };
        (d.products || []).forEach(function (p) { catalogue.byName[p.name] = p; });
        CARTS.forEach(mount);
      }).catch(function () {});
  }
  function onOffer(l) {
    if (!catalogue || !window.nsOffers) return false;
    var p = catalogue.byName[l.name];
    return Boolean(p && Number(p.oldPrice) > Number(p.price)) || window.nsOffers.onOffer(l.name, 0, catalogue.offers);
  }
  function closeCart() { CARTS.forEach(function (c) { var b = document.getElementById(c.close); if (b && b.offsetParent !== null) b.click(); }); }

  function openTotal() {
    var L = lines(); if (!L.length) return;
    closeCart(); closeSheet();
    if (typeof window.nsOpenBasketNegotiation === 'function') window.nsOpenBasketNegotiation(L); else location.href = '/negociations';
  }
  function openOne(l) {
    closeCart(); closeSheet();
    if (typeof window.nsOpenNegotiation === 'function') window.nsOpenNegotiation('', l.name); else location.href = '/negociations';
  }
  window.csNegotiateBasket = openTotal;       // appelé par « Renégocier le panier » (order.js, product-cart.js)

  /* ── Fenêtre de choix ── */
  var sheet;
  function closeSheet() { if (sheet && sheet.parentNode) sheet.parentNode.removeChild(sheet); sheet = null; document.removeEventListener('keydown', onKey, true); }
  function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeSheet(); } }
  function openSheet() {
    var L = lines(); if (!L.length) return; closeSheet();
    var offers = L.filter(onOffer).length;
    var units = L.reduce(function (a, l) { return a + l.qty; }, 0);
    sheet = document.createElement('div'); sheet.id = 'ns-cn'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Négocier');
    sheet.innerHTML = '<div class="ns-cn-box"><h3>Que voulez-vous négocier ?</h3>' +
      '<button type="button" class="ns-cn-opt ns-cn-all"><b>Tout le panier</b><span>Un prix global pour ' + L.length + ' article' + (L.length > 1 ? 's' : '') + ' · ' + units + ' unité' + (units > 1 ? 's' : '') + (offers ? '. Les articles en offre gardent leur prix.' : '') + '</span></button>' +
      '<p class="ns-cn-or">ou un seul article</p><div class="ns-cn-list">' +
      L.map(function (l, n) { return onOffer(l) ? '<div class="ns-cn-opt ns-cn-fixe"><b>' + esc(l.name) + '</b><span>En offre : prix non négociable</span></div>' : '<button type="button" class="ns-cn-opt" data-n="' + n + '"><b>' + esc(l.name) + '</b><span>quantité ' + l.qty + '</span></button>'; }).join('') +
      '</div><button type="button" class="ns-cn-x">Fermer</button></div>';
    sheet.addEventListener('click', function (e) {
      if (e.target === sheet || e.target.closest('.ns-cn-x')) { closeSheet(); return; }
      var o = e.target.closest('button.ns-cn-opt'); if (!o) return;
      if (o.classList.contains('ns-cn-all')) openTotal(); else openOne(lines()[Number(o.getAttribute('data-n'))]);
    });
    document.body.appendChild(sheet); document.addEventListener('keydown', onKey, true);
    var f = sheet.querySelector('.ns-cn-all'); if (f) f.focus();
  }

  /* ── Bouton dans le panier (re-posé après chaque rendu du panier) ── */
  function mount(cfg) {
    var content = document.getElementById(cfg.id); if (!content) return;
    var old = content.querySelector('.ns-cn-btn');
    var note = content.querySelector('.ns-cn-note');
    if (!content.querySelector(cfg.row) && note) note.remove();
    if (!content.querySelector(cfg.row)) { if (old) old.remove(); return; }
    // Que des articles en offre : rien à négocier.
    if (lines().every(onOffer)) { if (old) old.remove(); if (note) note.remove(); return; }
    if (old) return;
    var tot = content.querySelector(cfg.total); if (!tot) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ns-cn-btn';
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.59 13.41l-7.18 7.18a2 2 0 0 1-2.82 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/></svg><span>Négocier le prix</span>';
    b.addEventListener('click', openSheet);
    tot.parentNode.insertBefore(b, tot.nextSibling);
    var p = document.createElement('p'); p.className = 'ns-cn-note';
    p.innerHTML = '<b>Négociation : une fois par jour, à partir de 12 h.</b> Ajoutez tous vos achats de la journée au panier avant de négocier.';
    tot.parentNode.insertBefore(p, b.nextSibling);
  }
  // Le panier des fiches produit est créé à la demande : on attend son apparition.
  function watch(cfg) {
    var content = document.getElementById(cfg.id);
    if (content) { new MutationObserver(function () { mount(cfg); }).observe(content, { childList: true }); mount(cfg); return; }
    if (cfg.id !== 'pc-content') return;
    var wait = new MutationObserver(function () { if (document.getElementById(cfg.id)) { wait.disconnect(); watch(cfg); } });
    wait.observe(document.body, { childList: true });
  }
  function boot() { CARTS.forEach(watch); loadOffers(); setInterval(function () { if (!document.hidden && lines().length) loadOffers(); }, 5 * 60 * 1000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
