/* NordShop — page « Mon espace » : commandes, favoris et adresse mémorisés sur cet appareil. */
(function () {
  'use strict';
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(n) + ' FCFA'; }
  function list(k) { var v = read(k, []); return Array.isArray(v) ? v.filter(Boolean) : []; }

  var logo = document.getElementById('me-logo');
  if (logo && window.BRAND && window.BRAND.logoSvg) logo.innerHTML = window.BRAND.logoSvg;

  var orders = list('cs_orders_v1').slice(0, 5);
  var box = document.getElementById('orders');
  box.innerHTML = orders.length ? orders.map(function (o, i) {
    var items = Array.isArray(o.items) ? o.items : [];
    return '<div class="card"><div class="row"><b>' + esc(o.ref) + '</b><span>' + (o.amount != null ? money(o.amount) : '') + '</span></div>' +
      '<div class="muted">' + (o.at ? new Date(o.at).toLocaleDateString('fr-FR') + ' · ' : '') + items.map(function (x) { return esc(x.quantity + ' × ' + x.name); }).join(', ') + '</div>' +
      '<div class="actions"><a class="btn plein" href="/suivi?ref=' + encodeURIComponent(o.ref) + '">Suivre</a>' +
      (items.length ? '<button class="btn" data-again="' + i + '">Commander à nouveau</button>' : '') + '</div></div>';
  }).join('') : '<p class="muted">Aucune commande enregistrée sur ce téléphone.</p>';
  box.addEventListener('click', function (e) {
    var b = e.target.closest('[data-again]'); if (!b) return;
    var cart = list('cs_cart_v1');
    orders[Number(b.dataset.again)].items.forEach(function (x) {
      if (!cart.some(function (c) { return c.name === x.name; })) cart.push({ name: x.name, sku: '', quantity: x.quantity || 1 });
    });
    try { localStorage.setItem('cs_cart_v1', JSON.stringify(cart)); } catch (err) {}
    location.href = '/#panier';
  });

  function favs() {
    var f = list('cs_favs_v1');
    document.getElementById('favs').innerHTML = f.length ? f.map(function (p, i) {
      var href = /^\/produit\//.test(p.href || '') ? p.href : '/#boutique';
      return '<div class="card row"><a class="row" href="' + esc(href) + '">' + (p.img ? '<img alt="" src="' + esc(p.img) + '">' : '') + '<span>' + esc(p.name) + (p.price ? '<small>' + esc(p.price) + '</small>' : '') + '</span></a><button class="btn" data-del="' + i + '" aria-label="Retirer ' + esc(p.name) + '">Retirer</button></div>';
    }).join('') : '<p class="muted">Touchez le cœur d’un produit pour le retrouver ici.</p>';
  }
  document.getElementById('favs').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    var f = list('cs_favs_v1'); f.splice(Number(b.dataset.del), 1);
    try { localStorage.setItem('cs_favs_v1', JSON.stringify(f)); } catch (err) {}
    favs();
  });
  favs();
  // Les liens des photos expirent : on reprend photo et prix à jour dans le catalogue.
  if (list('cs_favs_v1').length) fetch('/api/catalogue', { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
    .then(function (d) {
      var f = list('cs_favs_v1'), by = {};
      (d.products || []).forEach(function (p) { by['/produit/' + encodeURIComponent(p.slug)] = p; });
      f.forEach(function (x) { var p = by[x.href]; if (p) { x.img = p.imageUrl || ''; x.price = money(p.price); } });
      try { localStorage.setItem('cs_favs_v1', JSON.stringify(f)); } catch (err) {}
      favs();
    }).catch(function () {});

  var d = read('cs_last_delivery_v1', null);
  var addr = d && [d.city, d.address, d.reception].filter(Boolean).join(' · ');
  if (addr) { document.getElementById('addr-box').hidden = false; document.getElementById('addr').textContent = addr; }

  var ev = null, btn = document.getElementById('install');
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ev = e; btn.hidden = false; });
  btn.addEventListener('click', function () { if (ev) { ev.prompt(); ev = null; btn.hidden = true; } });
})();
