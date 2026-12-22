/* NordShop — prix négocié pour TOUT le panier (partagé par order.js, product-cart.js, negociation.js et cart-negociation.js).
   Le prix accepté par l'équipe est stocké ici avec le contenu EXACT du panier négocié. Il ne s'applique que tant que le panier est
   identique (mêmes articles, mêmes quantités) et valable ; le serveur re-vérifie tout à la commande (code, contenu, plancher).
   Offre : { code, price, until, pid, normal, lines: [{ sku, name, qty }] }  — pid = identifiant « G… » de la discussion. */
(function () {
  'use strict';
  var KEY = 'ns_cart_offer_v1';

  function read() {
    try { var o = JSON.parse(localStorage.getItem(KEY) || 'null'); return o && o.code && Number(o.price) > 0 && Array.isArray(o.lines) ? o : null; } catch (e) { return null; }
  }
  function changed() { try { window.dispatchEvent(new Event('cs-cart-changed')); } catch (e) {} }
  function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} changed(); }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} changed(); }

  // Deux lignes désignent le même article : même SKU, ou à défaut même nom.
  function same(a, b) { return Boolean((a.sku && b.sku && a.sku === b.sku) || (a.name && a.name === b.name)); }
  // Le panier est-il identique à celui qui a été négocié ?
  function matches(o, cart) {
    var items = (cart || []).filter(function (i) { return i && i.name; });
    if (!o || items.length !== o.lines.length) return false;
    return items.every(function (i) {
      return o.lines.some(function (l) { return same({ sku: i.sku, name: i.name }, l) && Number(l.qty) === Number(i.quantity); });
    });
  }
  // 'none' (pas d'offre) · 'live' (applicable) · 'expired' · 'changed' (le panier n'est plus celui qui a été négocié)
  function state(cart) {
    var o = read(); if (!o) return 'none';
    if (o.until && Number(o.until) <= Date.now()) return 'expired';
    return matches(o, cart) ? 'live' : 'changed';
  }
  function active(cart) { return state(cart) === 'live' ? read() : null; }

  window.nsBasket = { read: read, write: write, clear: clear, state: state, active: active, matches: matches };
})();
