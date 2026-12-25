/* NordShop — calcul des offres (prix promo, lots, livraison offerte).
   Le même fichier sert au serveur (qui fait foi) et au navigateur (affichage) : les deux totaux ne peuvent pas diverger.
   Offre : { id, name, type: 'promo'|'lot'|'delivery', products: [clé], qty, price, pct, min, start, end }
   La clé d'un produit est son identifiant côté serveur, son nom côté navigateur. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.nsOffers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function live(offer, now) {
    now = now || Date.now();
    return !(offer.start && Date.parse(offer.start) > now) && !(offer.end && Date.parse(offer.end) <= now);
  }
  function reduced(base, offer) {
    if (Number(offer.price) > 0) return Math.round(Number(offer.price));
    var pct = Number(offer.pct);
    return pct > 0 && pct < 100 ? Math.round(base * (1 - pct / 100)) : base;
  }
  // Meilleur prix promo d'un produit (jamais au-dessus du prix normal).
  function promo(key, price, offers, now) {
    var best = { price: price, offer: null };
    (offers || []).forEach(function (o) {
      if (o.type !== 'promo' || !live(o, now) || o.products.indexOf(key) < 0) return;
      var p = reduced(price, o);
      if (p > 0 && p < best.price) best = { price: p, offer: o };
    });
    return best;
  }

  // RÈGLE : un article concerné par une offre en cours (prix réduit, Black Friday, vente flash, lot, livraison offerte
  // sur cet article) ne se négocie pas. Une offre sans article désigné (livraison offerte pour tous) ne bloque rien.
  function onOffer(key, price, offers, now) {
    return Boolean(promo(key, price, offers, now).offer) || (offers || []).some(function (o) {
      return o.type !== 'promo' && live(o, now) && o.products.indexOf(key) > -1;
    });
  }

  /* lines : [{ key, qty, price (prix normal), negotiated (prix négocié pour 1 unité, facultatif) }]
     Règle : le prix négocié ne se cumule pas avec une offre ; le client paie le moins cher des deux. */
  function compute(lines, offers, now) {
    var units = [];
    var out = lines.map(function (line, i) {
      var price = Number(line.price) || 0, qty = Number(line.qty) || 0;
      var unit = promo(line.key, price, offers, now).price;
      var nego = Number(line.negotiated) > 0 && Number(line.negotiated) < unit && qty > 0;
      var rest = nego ? qty - 1 : qty;
      for (var n = 0; n < rest; n++) units.push({ line: i, key: line.key, value: unit, used: false });
      var total = rest * unit + (nego ? Number(line.negotiated) : 0);
      return { normal: price * qty, total: total, negotiated: nego };
    });

    var lots = {};
    for (;;) {
      var best = null;
      (offers || []).forEach(function (o) {
        if (o.type !== 'lot' || !live(o, now) || !o.products.length) return;
        var each = Number(o.qty) > 0 ? Math.floor(Number(o.qty)) : 1;
        var set = [];
        var complete = o.products.every(function (key) {
          var found = units.filter(function (u) { return !u.used && u.key === key; }).slice(0, each);
          set = set.concat(found);
          return found.length === each;
        });
        if (!complete || set.length < 2) return;
        var value = set.reduce(function (s, u) { return s + u.value; }, 0);
        var saving = value - reduced(value, o);
        if (saving > 0 && saving < value && (!best || saving > best.saving)) best = { offer: o, set: set, value: value, saving: saving };
      });
      if (!best) break;
      var left = best.saving;
      best.set.forEach(function (u, n) {
        u.used = true;
        var part = n === best.set.length - 1 ? left : Math.min(left, Math.round(best.saving * u.value / best.value));
        left -= part;
        out[u.line].total -= part;
      });
      var id = best.offer.id;
      if (!lots[id]) lots[id] = { id: id, name: best.offer.name, times: 0, saving: 0 };
      lots[id].times += 1;
      lots[id].saving += best.saving;
    }

    var subtotal = out.reduce(function (s, l) { return s + l.total; }, 0);
    var ship = delivery(lines.filter(function (l) { return Number(l.qty) > 0; }).map(function (l) { return l.key; }), subtotal, offers, now);

    return {
      lines: out,
      normal: out.reduce(function (s, l) { return s + l.normal; }, 0),
      subtotal: subtotal,
      lots: Object.keys(lots).map(function (k) { return lots[k]; }),
      freeDelivery: ship.free,
      missingForDelivery: ship.missing
    };
  }

  // Livraison offerte pour ces produits et ce montant d'articles (après remises).
  function delivery(keys, amount, offers, now) {
    var free = false, threshold = null;
    (offers || []).forEach(function (o) {
      if (o.type !== 'delivery' || !live(o, now)) return;
      if (o.products.length && !keys.some(function (k) { return o.products.indexOf(k) > -1; })) return;
      var min = Number(o.min) || 0;
      if (amount > 0 && amount >= min) free = true;
      else if (min > amount && (threshold === null || min < threshold)) threshold = min;
    });
    return { free: free, missing: free || threshold === null ? 0 : threshold - amount };
  }

  // ---- Affichage (navigateur) ----
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA'; }
  function endText(end) {
    var left = Date.parse(end) - Date.now();
    if (!(left > 0)) return '';
    var h = Math.floor(left / 3600000);
    if (h < 1) return '⏳ Moins d’une heure';
    if (h < 24) return '⏳ Encore ' + h + ' h';
    if (h < 168) return '⏳ Encore ' + Math.floor(h / 24) + ' j ' + (h % 24) + ' h';
    return 'Jusqu’au ' + new Date(end).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  }
  // Ancien prix barré, pourcentage et échéance ; chaîne vide si le produit n'est pas en promo.
  // Compte à rebours en direct (Black Friday, vente flash) : le texte de [data-ns-fin] est mis à jour chaque seconde.
  function clock(end) {
    var s = Math.floor((Date.parse(end) - Date.now()) / 1000);
    if (!(s > 0)) return '';
    function two(n) { return ('0' + n).slice(-2); }
    var d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600);
    return (d ? d + ' j ' : '') + two(h) + ' h ' + two(Math.floor(s % 3600 / 60)) + ' min ' + two(s % 60) + ' s';
  }
  var DEALS = { bf: 'Black Friday', flash: 'Vente flash' };
  function promoHtml(p) {
    if (!p || !(Number(p.oldPrice) > Number(p.price))) return '';
    var end = p.offerEnd ? endText(p.offerEnd) : '';
    if (p.deal && end) end = '<b data-ns-fin="' + p.offerEnd + '">' + clock(p.offerEnd) + '</b>';
    if (p.deal) end = DEALS[p.deal] + (end ? ' : ' + end : '');
    return '<div class="of-line"><s>' + money(p.oldPrice) + '</s><em>-' + Math.round((1 - p.price / p.oldPrice) * 100) + '%</em>' + (end ? '<span>' + end + '</span>' : '') + '</div>';
  }
  if (typeof document !== 'undefined') {
    var st = document.createElement('style');
    st.textContent = '.of-line{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px;font-size:12px;line-height:1.4}' +
      '.of-line s{opacity:.6}.of-line em{font-style:normal;font-weight:700;background:#ff624c;color:#fff;border-radius:999px;padding:1px 8px}' +
      '.of-row{display:flex;justify-content:space-between;gap:10px}.of-line span{color:#c23d2a;font-weight:600}.of-line span b{font-weight:600;font-variant-numeric:tabular-nums}.of-win,.of-win *{color:#1F8A5B!important;font-weight:700}';
    document.head.appendChild(st);
    setInterval(function () {
      var over = false;
      document.querySelectorAll('[data-ns-fin]').forEach(function (el) {
        var t = clock(el.getAttribute('data-ns-fin'));
        if (!t) { over = true; el.removeAttribute('data-ns-fin'); }
        el.textContent = t || 'terminé';
      });
      if (over) window.dispatchEvent(new Event('ns-offre-finie'));
    }, 1000);
  }

  return { live: live, promo: promo, onOffer: onOffer, compute: compute, delivery: delivery, endText: endText, promoHtml: promoHtml, clock: clock, DEALS: DEALS };
});
