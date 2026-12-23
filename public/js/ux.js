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
  var bar = document.createElement('div'); bar.className = 'ux-buy'; bar.hidden = true;
  bar.innerHTML = '<button type="button"></button>';
  document.body.appendChild(bar);
  var btn = bar.firstChild;
  btn.addEventListener('click', function () { var a = document.getElementById('add-cart'); if (a) a.click(); });
  setInterval(function () {
    var a = document.getElementById('add-cart'), price = document.querySelector('.price');
    bar.hidden = !a;
    if (!a) return;
    btn.disabled = a.disabled;
    var t = a.disabled ? a.textContent : a.textContent + (price ? ' · ' + price.textContent : '');
    if (btn.textContent !== t) btn.textContent = t;
  }, 300);
})();
// Fenêtre « Réglages » (accueil) : apparence de la boutique. Le compte est dans la page « Mon espace ».
(function () {
  var opener = null;
  var bg = document.createElement('div'); bg.className = 'ux-set'; bg.hidden = true;
  bg.innerHTML = '<div class="ux-set-box" role="dialog" aria-modal="true" aria-labelledby="ux-set-t">' +
    '<div class="ux-set-head"><h2 id="ux-set-t">Réglages</h2><button type="button" class="ux-set-x" aria-label="Fermer">×</button></div>' +
    '<p>Apparence</p><button type="button" class="ns-theme-btn">🌙 Mode sombre</button>' +
    '<a class="ux-set-me" href="/mon-espace">Mon espace ›</a></div>';
  document.body.appendChild(bg);
  function close() { bg.hidden = true; if (opener) opener.focus(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-reglages]');
    if (b) { opener = b; bg.hidden = false; bg.querySelector('.ux-set-x').focus(); return; }
    if (e.target === bg || e.target.closest('.ux-set-x')) close();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !bg.hidden) close(); });
})();
// Arrivée depuis « Mon espace » : ouvrir les négociations.
window.addEventListener('load', function () {
  if (location.hash !== '#negociations') return;
  setTimeout(function () {
    if (window.nsNegocier) window.nsNegocier();
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }, 600);
});
