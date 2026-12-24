/* NordShop — En-tête professionnel des pages intérieures (suivi, fiche produit).
   Même charte que l'accueil (header-pro.css). L'ancien en-tête est masqué, pas supprimé,
   pour que les scripts existants (track.js, product.js…) continuent de fonctionner.
   Pour modifier les liens : édite la liste LIENS ci-dessous. */
(function () {
  'use strict';
  var B = window.BRAND || {};
  var LIENS = [
    { texte: 'Boutique',          href: '/?go=boutique' },
    { texte: 'Beauté & Soins',    href: '/?cat=beaut' },
    { texte: 'Maison & Pratique', href: '/?cat=maison' },
    { texte: 'Contact',           href: '/?go=contact' }
  ];
  var SVG = {
    truck:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h13v10H3z"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7.5" cy="18" r="1.6"/><circle cx="17.5" cy="18" r="1.6"/></svg>',
    shield:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v5.5c0 4.4 3 8 7 9.5 4-1.5 7-5.1 7-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></svg>',
    box:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    cart:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.5l2.2 10.2h10.1L20 7H6.4"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/></svg>',
    wa:'<svg viewBox="-2.5 -2.5 29 29" aria-hidden="true" style="fill:currentColor;stroke:none"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>'
  };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function waUrl() {
    var num = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, '');
    return num && 'https://wa.me/' + num + '?text=' + encodeURIComponent('Bonjour, je voudrais commander.');
  }
  function build() {
    if (document.getElementById('hp')) return;
    var vieux = document.querySelector('header.site-header');
    var nom = esc(B.name || 'NordShop');
    var logo = B.logoSvg ? '<span class="hp-logo">' + B.logoSvg + '</span>' : '';
    var enSuivi = /\/suivi/.test(location.pathname);
    var liens = LIENS.map(function (l) { return '<a class="hp-link" href="' + esc(l.href) + '">' + esc(l.texte) + '</a>'; }).join('');
    var h = document.createElement('header');
    h.id = 'hp'; h.className = 'hp-inner';
    h.innerHTML =
      '<div class="hp-top"><div class="hp-wrap">' +
        '<p class="hp-top-msg"><span>' + SVG.truck + 'Livraison disponible</span><i></i><span>' + SVG.shield + 'Paiement à la livraison</span></p>' +
        '<div class="hp-top-links"><a href="/">Retour à l’accueil</a></div>' +
      '</div></div>' +
      '<div class="hp-main"><div class="hp-wrap hp-main-in">' +
        '<a class="hp-brand" href="/" aria-label="' + nom + ' — Accueil">' + logo +
          '<span class="hp-brand-t"><span class="hp-name" data-brand-name>' + nom + '</span><span class="hp-tag">Boutique en ligne</span></span></a>' +
        '<nav class="hp-links" aria-label="Navigation principale">' + liens + '</nav>' +
        '<form class="hp-find" role="search" action="/" method="get"><input type="search" name="q" placeholder="Rechercher un produit…" aria-label="Rechercher un produit" required></form>' +
        '<div class="hp-actions">' +
          '<a class="hp-act hp-act--suivi" href="/suivi"' + (enSuivi ? ' aria-current="page"' : '') + '>' + SVG.box + '<span>Mes commandes</span></a>' +
          '<a class="hp-act hp-act--cart" href="/#panier" aria-label="Mon panier">' + SVG.cart + '<span>Panier</span><i class="hp-badge" id="hp-cart-n" hidden>0</i></a>' +
          (waUrl() ? '<a class="hp-wa" href="' + esc(waUrl()) + '" target="_blank" rel="noopener" aria-label="Discuter sur WhatsApp">' + SVG.wa + '<span>WhatsApp</span></a>' : '') +
        '</div>' +
      '</div></div>';
    document.body.classList.add('hp-on');
    if (vieux && vieux.parentNode) vieux.parentNode.insertBefore(h, vieux);
    else document.body.insertBefore(h, document.body.firstChild);

    var tick = false;
    function maj() { document.body.classList.toggle('hp-scrolled', (window.scrollY || document.documentElement.scrollTop) > 12); tick = false; }
    window.addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(maj); } }, { passive: true });
    maj();
    panier();
    window.addEventListener('storage', panier);
    setInterval(panier, 2000);
  }
  function panier() {
    var el = document.getElementById('hp-cart-n'); if (!el) return;
    var n = 0;
    try { var c = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]'); (Array.isArray(c) ? c : []).forEach(function (i) { n += Math.max(0, Number(i && i.quantity) || 0); }); } catch (e) {}
    el.textContent = n > 99 ? '99+' : String(n); el.hidden = n < 1;
    document.body.classList.toggle('hp-cart-empty', n < 1);
    var f = document.getElementById('cs-cart-float');
    if (f && dernierN !== null && n > dernierN) { f.classList.remove('hp-bump'); void f.offsetWidth; f.classList.add('hp-bump'); }
    dernierN = n;
  }
  var dernierN = null;
  // Le script est placé juste après l'ancien en-tête : le nouveau le remplace avant le premier affichage.
  if (document.readyState !== 'loading' || document.querySelector('header.site-header')) build(); else document.addEventListener('DOMContentLoaded', build);
})();
