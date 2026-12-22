/* NordShop — Évite que le panier flottant passe sous une barre fixée en bas de l'écran (ex. Accueil / Catégories / Suivi / Négocier / WhatsApp).
   Détection automatique : on repère un élément « position: fixed » collé en bas, quasi pleine largeur, de 40 à 130 px de haut.
   Résultat : la variable CSS --cs-bottom-bar (utilisée par cart-float.css). Ne modifie ni ne cache aucune barre. */
(function () {
  'use strict';
  function mesurer() {
    var h = 0, W = window.innerWidth, H = window.innerHeight;
    var els = document.querySelectorAll('body > *, #root > *, nav, footer, aside');
    for (var i = 0; i < els.length; i++) {
      var e = els[i];
      if (e.id === 'cs-cart-float' || e.id === 'hp') continue;
      var cs = window.getComputedStyle(e);
      if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      var r = e.getBoundingClientRect();
      if (r.width >= W * 0.9 && r.height >= 40 && r.height <= 130 && Math.abs(r.bottom - H) <= 2) h = Math.max(h, Math.round(r.height));
    }
    document.documentElement.style.setProperty('--cs-bottom-bar', h + 'px');
  }
  var t;
  function plusTard() { clearTimeout(t); t = setTimeout(mesurer, 150); }
  function go() {
    mesurer();
    [600, 1500, 3500].forEach(function (d) { setTimeout(mesurer, d); });
    window.addEventListener('resize', plusTard);
    window.addEventListener('orientationchange', plusTard);
    if (window.MutationObserver) new MutationObserver(plusTard).observe(document.body, { childList: true, subtree: false });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
