/* NordShop — petit bouton latéral : montre qu'il reste des choses plus bas et fait défiler d'une page. */
(function () {
  'use strict';
  var ECRANS = [
    { box: '#cs-order-dialog', cible: '#cs-order-form .cs-volet:not([hidden]) .cs-suivant', texte: 'Faites défiler pour valider' },
    { box: '#cs-cart-panel', cible: '#cs-cart-checkout', texte: 'Faites défiler pour commander' },
    { box: '#cs-fees', cible: null, texte: 'Voir la suite' }
  ];
  var b = document.createElement('button'); b.type = 'button'; b.id = 'ns-defiler'; b.hidden = true;
  var courant = null;
  b.setAttribute('aria-label', 'Voir la page suivante');
  b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  b.addEventListener('click', function () {
    if (!courant) return;
    var box = document.querySelector(courant.box);
    box.scrollBy({ top: box.clientHeight * 0.75, behavior: 'smooth' });
  });
  function ouvert(el) {
    if (!el || !el.getClientRects().length) return false;
    for (var n = el; n && n !== document.body; n = n.parentElement) {
      var s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || s.opacity === '0') return false;
    }
    return true;
  }
  function verifier() {
    var vv = window.visualViewport, clavier = vv && vv.height < window.innerHeight * 0.75;
    var trouve = null, rect = null;
    // du dernier écran ouvert au premier : paiement, puis formulaire, puis panier
    [ECRANS[2], ECRANS[0], ECRANS[1]].some(function (e) {
      var box = document.querySelector(e.box);
      if (!ouvert(box)) return false;
      var c = e.cible && box.querySelector(e.cible), r = box.getBoundingClientRect();
      var reste = c ? c.getBoundingClientRect().top > r.bottom - 30 : box.scrollHeight - box.scrollTop - box.clientHeight > 60;
      if (reste && !clavier) { trouve = e; rect = r; }
      return true;
    });
    courant = trouve; b.hidden = !trouve;
    if (!trouve) return;
    b.style.left = (Math.min(rect.right, window.innerWidth) - b.offsetWidth) + 'px';
    b.style.top = (Math.min(rect.bottom, window.innerHeight) - b.offsetHeight - 18) + 'px';
  }
  document.body.appendChild(b);
  setInterval(verifier, 250);
  document.addEventListener('scroll', verifier, true);
})();
