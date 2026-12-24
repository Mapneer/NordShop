/* NordShop — pied de page mobile commun (accueil, suivi, produit) : même modèle que la fiche produit. */
(function () {
  'use strict';
  function build() {
    if (document.querySelector('.ns-foot')) return true;
    var host = document.querySelector('#es footer') || document.querySelector('.site-footer');
    if (!host) {
      if (!/suivi/.test(location.pathname)) return false;
      host = document.createElement('footer'); host.id = 'contact'; document.body.appendChild(host);
    }
    if (host.querySelector('.ns-foot')) return true;
    var B = window.BRAND || {}, name = String(B.name || 'NordShop').replace(/[&<>"]/g, '');
    var num = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, '');
    var d = document.createElement('div'); d.className = 'ns-foot';
    d.innerHTML = (num ? '<p class="ns-foot-title">Une question ? Commandez en un message.</p>' +
      '<a class="ns-foot-wa" target="_blank" rel="noopener" href="https://wa.me/' + num + '?text=' + encodeURIComponent('Bonjour, je voudrais commander.') + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.99 16.34a2 2 0 0 1 .1 1.17l-1.07 3.29a1 1 0 0 0 1.24 1.17l3.41-1a2 2 0 0 1 1.1.09 10 10 0 1 0-4.78-4.72"/></svg>Discuter sur WhatsApp</a>' : '') +
      '<p class="ns-foot-name">' + name + '</p><p>Des essentiels du quotidien et de beauté, à petits prix.</p>' +
      '<a class="ns-foot-link" href="/#boutique">Voir la boutique</a><p>Livraison disponible · Paiement à la livraison selon disponibilité.</p>' +
      '<p><a class="ns-foot-regles" href="/livraison-retours">Livraison et retours</a></p>';
    host.classList.add('ns-foot-host'); host.appendChild(d);
    return true;
  }
  function start() {
    var n = 0;
    (function again() { build(); if (++n < 20) setTimeout(again, 300); })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
