/* NordShop — mêmes boutons et mêmes fonctions sur TOUTES les pages et tous les écrans.
   L'accueil a déjà son en-tête complet ; les pages Produit et Suivi reçoivent ici les mêmes boutons :
   Menu (catégories) · Recherche · Livraison · Aide · Suivi · WhatsApp · Panier · liens de navigation.
   La grille elle-même est dans /css/action-grid.css. */
(function () {
  'use strict';
  var I = {
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.8"/><path d="M12 17h.01"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    chat: '<svg viewBox="-2.5 -2.5 29 29" aria-hidden="true" style="fill:currentColor;stroke:none"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>',
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.2a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 8H6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'
  };
  var B = window.BRAND || {};
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function waHref(text) {
    var known = document.querySelector('a[href*="wa.me/"]:not(.ns-tile)');
    var num = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, '');
    var base = known ? known.getAttribute('href').split('?')[0] : (num ? 'https://wa.me/' + num : '');
    return base ? base + '?text=' + encodeURIComponent(text) : '/#contact';
  }
  function city() {
    try { var d = JSON.parse(localStorage.getItem('cs_last_delivery_v1') || 'null'); return d && d.city ? String(d.city).trim() : ''; } catch (e) { return ''; }
  }

  function buildSecondaryHeader() {
    var header = document.querySelector('header.site-header');
    if (!header || header.getAttribute('data-ns-grid')) return;
    header.setAttribute('data-ns-grid', '1');
    header.classList.add('ns-header');
    var logo = header.querySelector('.logo');
    var count = header.querySelector('#track-cart-count');
    var onTrack = /^\/suivi/.test(location.pathname);
    var survey = (B.links && B.links.survey) || waHref('Bonjour, je voudrais donner mon avis.');

    var menu = '<a class="ns-menu" href="/#categories" aria-label="Catégories" title="Catégories">' + I.menu + '<span class="ns-menu-label">Menu</span></a>';
    var tiles =
      '<div class="ns-actions">' +
      '<button class="ns-tile" id="ns-help-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="ns-help-panel" aria-label="Centre d’aide" title="Centre d’aide">' + I.help + '<span class="ns-label">Aide</span></button>' +
      '<a class="ns-tile ns-light" href="' + (onTrack ? '#mes-commandes' : '/suivi') + '" aria-label="Suivre ma commande" title="Suivre ma commande"' + (onTrack ? ' aria-current="page"' : '') + '>' + I.box + '<span class="ns-label">Suivi</span></a>' +
      '<a class="ns-tile ns-wa" id="track-wa" href="' + esc(waHref('Bonjour, je voudrais commander.')) + '" target="_blank" rel="noreferrer" aria-label="Discuter sur WhatsApp" title="Discuter sur WhatsApp">' + I.chat + '<span class="ns-label">WhatsApp</span></a>' +
      '<a class="ns-tile ns-light" href="/#panier" aria-label="Mon panier" title="Mon panier">' + I.cart + '<span class="ns-label">Panier</span></a>' +
      '</div>';
    var deliv = '<div class="ns-deliv" title="Adresse de livraison"><span>Adresse de livraison :</span> <b id="ns-deliv-text">' + esc(city() || 'Non renseignée') + '</b></div>';
    // Page « Suivi » : pas de barre de recherche produit (on y suit une commande, on n'y cherche pas d'article).
    var searchForm = onTrack ? '' :
      '<form class="ns-search" role="search" action="/" method="get"><input type="search" name="q" placeholder="Rechercher…" aria-label="Rechercher un produit" autocomplete="off"><button type="submit" aria-label="Rechercher">' + I.search + '</button></form>';
    var strip = '<div class="ns-strip">' + menu + searchForm + '</div>';
    var nav =
      '<nav class="site-nav" aria-label="Navigation principale"><a href="/#boutique">Boutique</a><a href="/#categories">Maison &amp; Pratique</a><a href="/#categories">Beauté &amp; Soins</a><a href="/#contact">Contact</a></nav>';

    header.innerHTML = '';
    if (logo) header.appendChild(logo);
    header.insertAdjacentHTML('beforeend', tiles + deliv + strip + nav);
    var cartTile = header.querySelectorAll('.ns-tile')[3];
    if (cartTile) {
      var badge = count || document.createElement('span');
      badge.id = 'track-cart-count'; badge.className = 'ico-count ns-count';
      if (!count) { badge.textContent = '0'; badge.hidden = true; }
      cartTile.appendChild(badge);
    }

    // Panneau « Centre d'aide » (mêmes entrées que sur l'accueil)
    var panel = document.createElement('div');
    panel.id = 'ns-help-panel'; panel.setAttribute('aria-label', 'Centre d’aide');
    panel.innerHTML =
      '<div class="ns-hp-title">Centre d’aide</div>' +
      '<a href="/suivi"><b>Suivre ma commande</b><small>Où en est ma commande ?</small></a>' +
      '<a href="' + esc(waHref('Bonjour, j’ai une question.')) + '" target="_blank" rel="noreferrer"><b>Écrire sur WhatsApp</b><small>Poser une question au vendeur</small></a>' +
      '<a href="' + esc(survey) + '"' + (/^https?:/.test(survey) ? ' target="_blank" rel="noreferrer"' : '') + '><b>Questionnaire</b><small>Donner mon avis</small></a>' +
      '<a href="/#contact"><b>Nous contacter</b><small>Coordonnées de la boutique</small></a>';
    document.body.appendChild(panel);
    var btn = document.getElementById('ns-help-btn');
    function setOpen(o) { panel.classList.toggle('open', o); btn.setAttribute('aria-expanded', String(o)); }
    btn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(!panel.classList.contains('open')); });
    document.addEventListener('click', function (e) { if (!panel.contains(e.target) && !btn.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
    window.addEventListener('storage', function () { var el = document.getElementById('ns-deliv-text'); if (el) el.textContent = city() || 'Non renseignée'; });
  }

  // Recherche depuis une autre page : /?q=mot remplit la barre de recherche de l'accueil.
  function applySearchFromUrl() {
    var q = '';
    try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) {}
    q = q.trim().slice(0, 80);
    if (!q || !document.querySelector('header.cs-header')) return;
    var tries = 0;
    (function fill() {
      var input = document.querySelector('.cs-searchbar input[type="search"]');
      if (!input) { if (tries++ < 40) setTimeout(fill, 150); return; }
      var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, q);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      var form = input.form;
      if (form && form.requestSubmit) { try { form.requestSubmit(); } catch (e) {} }
      var target = document.getElementById('boutique'); if (target && target.scrollIntoView) target.scrollIntoView();
    })();
  }

  function init() { buildSecondaryHeader(); applySearchFromUrl(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
