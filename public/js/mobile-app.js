/* NordShop — barre d'onglets mobile (style application).
   Boutons : Accueil · Catégories · Panier · Mon espace. WhatsApp est dans l'en-tête (à gauche du panier). Le panier : barre du bas + en-tête (bouton flottant sur ordinateur uniquement).
   POUR RETIRER UN BOUTON : supprime sa ligne dans la liste TABS.
   NÉGOCIER : plus tard, définis window.nsNegocier = function(){ ... } (ouvre ton futur écran de négociation).
   Tant qu'elle n'existe pas, le bouton ouvre une fenêtre qui renvoie vers WhatsApp. */
(function () {
  'use strict';
  if (document.getElementById('ns-tabbar')) return;
  var B = window.BRAND || {};
  var path = location.pathname;
  var onHome = path === '/' || /index\.html$/.test(path);
  var onTrack = /^\/suivi/.test(path);

  var S = 'viewBox="0 0 24 24" aria-hidden="true"';
  var ICON = {
    grid: '<svg ' + S + '><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>',
    user: '<svg ' + S + '><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.500-5.500 8-5.500s6.500 1.500 8 5.500"/></svg>',
    home: '<svg ' + S + '><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10.5V20h13v-9.5M10 20v-5.5h4V20"/></svg>',
    cart: '<svg ' + S + '><circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3.5H5l2.6 12h11l2.4-8.5H6"/></svg>',
    box:  '<svg ' + S + '><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>',
    tag:  '<svg ' + S + '><path d="M3 12.5V4h8.5L21 13.5 13.5 21z"/><circle cx="7.5" cy="8.5" r="1.2"/></svg>',
    chat: '<svg viewBox="-2.5 -2.5 29 29" aria-hidden="true" style="fill:currentColor;stroke:none"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>'
  };

  function waHref(text) {
    var num = String((B.payment && B.payment.whatsapp) || '').replace(/\D/g, '');
    var known = document.querySelector('a[href*="wa.me/"]');
    var base = num ? 'https://wa.me/' + num : (known ? known.getAttribute('href').split('?')[0] : '');
    return base ? base + '?text=' + encodeURIComponent(text) : '/#contact';
  }

  var TABS = [
    { id: 'home',  label: 'Accueil',    icon: ICON.home, current: onHome },
    { id: 'cats',  label: 'Catégories', icon: ICON.grid },
    { id: 'cart',  label: 'Panier',     icon: ICON.cart },
    { id: 'me',    label: 'Mon espace', icon: ICON.user, current: onTrack || /^\/mon-espace/.test(path) }
  ];

  /* La négociation se fait depuis le panier : pas d’onglet « Négocier ». */

  var bar = document.createElement('nav');
  bar.id = 'ns-tabbar'; bar.className = 'ns-tabbar' + ' ns-tabbar--4'; bar.setAttribute('aria-label', 'Navigation de l’application');
  bar.innerHTML = TABS.map(function (t) {
    return '<button type="button" class="ns-tab ' + (t.cls || '') + '" data-t="' + t.id + '"' + (t.current ? ' aria-current="page"' : '') + '>' +
      '<span class="ns-ico">' + t.icon + '</span><span class="ns-lb">' + t.label + '</span></button>';
  }).join('');

  var bg = document.createElement('div'); bg.className = 'ns-sheet-bg';
  var sheet = document.createElement('div');
  sheet.className = 'ns-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'ns-sheet-t');
  sheet.innerHTML = '<h2 id="ns-sheet-t">Négocier le prix</h2>' +
    '<p>La négociation en ligne arrive bientôt. En attendant, proposez votre prix directement au vendeur.</p>' +
    '<a id="ns-sheet-wa" target="_blank" rel="noopener" href="#">Proposer mon prix sur WhatsApp</a>' +
    '<button type="button" id="ns-sheet-x">Fermer</button>';

  function sheetOpen(o) {
    document.body.classList.toggle('ns-sheet-open', o);
    if (o) document.getElementById('ns-sheet-wa').href = waHref('Bonjour, je voudrais négocier le prix : ' + document.title);
  }

  function act(id) {
    if (id === 'home') {
      if (onHome) { var r = document.getElementById('root'); if (r) r.scrollTo({ top: 0, behavior: 'smooth' }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      else location.href = '/';
    } else if (id === 'cats') {
      var c = document.querySelector('.ux-chips');
      if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); else location.href = '/#categories';
    } else if (id === 'me') {
      // Menu simplifié « Mon espace » (avec le mode sombre / clair).
      var menu = document.getElementById('cs-menu-launch');
      if (menu && document.getElementById('cs-menu-overlay')) menu.click(); else location.href = '/#menu';
    } else if (id === 'cart') {
      if (typeof window.csOpenProductCart === 'function') window.csOpenProductCart();
      else if (typeof window.csOpenCart === 'function') window.csOpenCart();
      else { try { sessionStorage.setItem('cs_open_cart', '1'); } catch (e) {} location.href = '/#panier'; }
    } else if (id === 'track') {
      if (onTrack) { var m = document.getElementById('mes-commandes'); if (m) m.scrollIntoView({ behavior: 'smooth' }); }
      else location.href = '/suivi';
    } else if (id === 'neg') {
      if (typeof window.nsNegocier === 'function') window.nsNegocier(); else sheetOpen(true);
    }
  }

  /* Pastille : nombre d’articles dans le panier. */
  function count() {
    var el = bar.querySelector('.ns-badge'); if (!el) return;
    var n = 0;
    try { var c = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]'); (Array.isArray(c) ? c : []).forEach(function (i) { n += Math.max(0, Number(i && i.quantity) || 0); }); } catch (e) {}
    el.textContent = n > 99 ? '99+' : String(n); el.hidden = n < 1;
  }

  function init() {
    document.body.classList.add('ns-app');
    document.body.appendChild(bar); document.body.appendChild(bg); document.body.appendChild(sheet);
    bar.querySelector('[data-t="cart"]').insertAdjacentHTML('beforeend', '<i class="ns-badge" hidden></i>');
    count(); window.addEventListener('storage', count); window.addEventListener('pageshow', count); setInterval(count, 1000);
    bar.addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) act(b.getAttribute('data-t')); });
    bg.addEventListener('click', function () { sheetOpen(false); });
    sheet.querySelector('#ns-sheet-x').addEventListener('click', function () { sheetOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') sheetOpen(false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
