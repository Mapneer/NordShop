/* NordShop — ergonomie : étapes de commande, barre d'achat toujours visible, retour depuis la fiche produit. */
(function () {
  'use strict';
  function steps(n) {
    var ol = document.createElement('ol'); ol.className = 'ux-steps'; ol.setAttribute('aria-label', 'Étapes de la commande');
    ol.innerHTML = ['Panier', 'Livraison', 'Paiement'].map(function (t, i) { return '<li' + (i === n ? ' aria-current="step"' : '') + '>' + (i + 1) + '. ' + t + '</li>'; }).join('');
    return ol;
  }
  var title = document.getElementById('cs-cart-title'); if (title) title.parentNode.insertBefore(steps(0), title);
  var form = document.getElementById('cs-order-form'); if (form) form.insertBefore(steps(1), form.firstChild);

  if (!/^\/produit\//.test(location.pathname)) return;
  document.body.classList.add('ux-product');
  var back = document.createElement('div'); back.className = 'ux-back';
  back.innerHTML = '<a href="/#boutique">‹ Boutique</a><a href="/">NordShop</a>';
  document.body.insertBefore(back, document.body.firstChild);
  var find = document.createElement('form'); find.className = 'ux-find'; find.action = '/'; find.method = 'get'; find.setAttribute('role', 'search');
  find.innerHTML = '<input type="search" name="q" placeholder="Rechercher un produit…" aria-label="Rechercher un produit" required>';
  back.parentNode.insertBefore(find, back.nextSibling);
  var bar = document.createElement('div'); bar.className = 'ux-buy'; bar.hidden = true;
  bar.innerHTML = '<button type="button"></button>';
  document.body.appendChild(bar);
  var btn = bar.firstChild;
  btn.addEventListener('click', function () { var a = document.getElementById('add-cart'); if (a) a.click(); });
  setInterval(function () {
    var a = document.getElementById('add-cart'), price = document.querySelector('.price');
    var r = a && a.getBoundingClientRect();
    bar.hidden = !a || (r.top < window.innerHeight - 150 && r.bottom > 0);
    if (!a) return;
    btn.disabled = a.disabled;
    var t = a.disabled ? a.textContent : a.textContent + (price ? ' · ' + price.textContent : '');
    if (btn.textContent !== t) btn.textContent = t;
  }, 300);
})();
// Arrivée depuis « Mon espace » : ouvrir les négociations.
window.addEventListener('load', function () {
  if (location.hash !== '#negociations') return;
  setTimeout(function () {
    if (window.nsNegocier) window.nsNegocier();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }, 600);
});
