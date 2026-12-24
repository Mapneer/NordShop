/* NordShop — ergonomie : étapes de commande, barre d'achat toujours visible, retour depuis la fiche produit. */
(function () {
  'use strict';
  function steps(n) {
    var ol = document.createElement('ol'); ol.className = 'ux-steps'; ol.setAttribute('aria-label', 'Étapes de la commande');
    ol.innerHTML = ['Panier', 'Livraison', 'Paiement'].map(function (t, i) { return '<li' + (i === n ? ' aria-current="step"' : '') + ' data-etape="' + i + '">' + (i + 1) + '. ' + t + '</li>'; }).join('');
    return ol;
  }
  var title = document.getElementById('cs-cart-title'); if (title) title.parentNode.insertBefore(steps(0), title);
  var form = document.getElementById('cs-order-form'); if (form) form.insertBefore(steps(1), form.firstChild);

  if (!/^\/produit\//.test(location.pathname)) return;
  document.body.classList.add('ux-product');
  var back = document.createElement('div'); back.className = 'ux-back';
  var B = window.BRAND || {}, nom = String(B.name || 'NordShop').replace(/[<>&"]/g, '');
  back.innerHTML = '<a class="ns-marque" href="/" aria-label="Accueil"><span class="ns-marque-logo" aria-hidden="true">' + (B.logoSvg || '') + '</span><span>' + nom + '<b>.</b></span></a><a href="/#boutique">‹ Boutique</a>';
  document.body.insertBefore(back, document.body.firstChild);
  var find = document.createElement('form'); find.className = 'ux-find'; find.action = '/'; find.method = 'get'; find.setAttribute('role', 'search');
  find.innerHTML = '<input type="search" name="q" placeholder="Rechercher un produit…" aria-label="Rechercher un produit" required>';
  back.parentNode.insertBefore(find, back.nextSibling);
})();
// Arrivée depuis « Mon espace » : ouvrir les négociations.
window.addEventListener('load', function () {
  if (location.hash !== '#negociations') return;
  setTimeout(function () {
    if (window.nsNegocier) window.nsNegocier();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }, 600);
});
