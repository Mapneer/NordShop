/* NordShop — mode sombre (gris doux). Le choix est mémorisé sur toutes les pages.
   Les règles claires des feuilles de style sont recopiées en version sombre sous html.ns-dark. */
(function () {
  'use strict';
  var ROND = '<span><svg class="tg-sol" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg><svg class="tg-lune" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.2 3.2A9 9 0 1 0 20.9 14.6 8.2 8.2 0 0 1 10.2 3.2Z"/></svg></span>';
  var root = document.documentElement, KEY = 'ns_theme';
  var BG = '#121316', CARD = '#1c1e22', RAISED = '#272a30', LINE = '#373b43', TEXT = '#f2f2f3', MUTED = '#a9a9b1';
  function dark() { return root.classList.contains('ns-dark'); }
  try { if (localStorage.getItem(KEY) === 'dark') root.classList.add('ns-dark'); } catch (e) {}

  function map(value, kind) {
    return value.replace(/rgba?\(([^)]+)\)|#[0-9a-f]{3,8}\b|\bwhite\b|\bblack\b/gi, function (tok) {
      var c = rgb(tok); if (!c || c[3] < 0.05) return tok;
      var max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]);
      var l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, grey = max - min < 45;
      if (kind === 'bg') return l > 0.97 ? CARD : l > 0.8 ? RAISED : tok;
      if (kind === 'line') return l > 0.7 || grey ? LINE : tok;
      return grey && l < 0.35 ? TEXT : grey && l < 0.65 ? MUTED : tok;
    });
  }
  function rgb(t) {
    if (/^white$/i.test(t)) return [255, 255, 255, 1];
    if (/^black$/i.test(t)) return [0, 0, 0, 1];
    if (t[0] === '#') {
      var h = t.slice(1); if (h.length < 6) h = h.replace(/./g, '$&$&');
      return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }).concat(h.length === 8 ? parseInt(h.substr(6), 16) / 255 : 1);
    }
    var p = t.replace(/^rgba?\(|\)$/g, '').split(/[\s,\/]+/).map(parseFloat);
    return isNaN(p[2]) ? null : [p[0], p[1], p[2], isNaN(p[3]) ? 1 : p[3]];
  }
  var PROPS = [['background-color', 'bg'], ['background-image', 'bg'], ['color', 'text'], ['border-top-color', 'line'], ['border-right-color', 'line'], ['border-bottom-color', 'line'], ['border-left-color', 'line']];
  function convert(rules) {
    var out = '';
    Array.prototype.forEach.call(rules, function (r) {
      if (r.media && r.cssRules) { out += '@media ' + r.media.mediaText + '{' + convert(r.cssRules) + '}'; return; }
      if (!r.selectorText) return;
      // Une règle déjà écrite pour le mode sombre garde ses couleurs (et passe devant les versions calculées).
      function corps(deja) {
        var body = '', conv = function (v, k) { return deja ? v : map(v, k); };
        PROPS.forEach(function (p) {
          var v = r.style.getPropertyValue(p[0]);
          if (v) body += p[0] + ':' + conv(v, p[1]) + (r.style.getPropertyPriority(p[0]) ? '!important' : '') + ';';
        });
        var sh = r.style.getPropertyValue('background'); /* raccourci avec var() */
        if (sh && sh.indexOf('var(') > -1) body += 'background:' + conv(sh, 'bg') + (r.style.getPropertyPriority('background') ? '!important' : '') + ';';
        return body;
      }
      var clair = [], sombre = [];
      r.selectorText.split(/,(?![^(]*\))/).forEach(function (s) {
        s = s.trim();
        if (/^html:not\(\.ns-dark\)/.test(s)) return;
        (/^html\.ns-dark/.test(s) ? sombre : clair).push(/^(html|:root)/.test(s) ? s.replace(/^(html|:root)/, 'html.ns-dark') : 'html.ns-dark ' + s);
      });
      [[clair, false], [sombre, true]].forEach(function (g) {
        var body = g[0].length ? corps(g[1]) : '';
        if (body) out += g[0].join(',') + '{' + body + '}';
      });
    });
    return out;
  }
  var auto = document.createElement('style'), fixed = document.createElement('style'), timer;
  auto.id = 'ns-dark-auto'; fixed.id = 'ns-dark-fixed';
  fixed.textContent =
    'html.ns-dark{color-scheme:dark}' +
    'html.ns-dark:root{--muted:' + MUTED + ';--line:' + LINE + '}' +
    'html.ns-dark,html.ns-dark body,html.ns-dark #root,html.ns-dark #es{background:' + BG + '!important;color:' + TEXT + '}' +
    'html.ns-dark #es{--t:' + TEXT + ';--m:' + MUTED + ';--g:' + CARD + '}' +
    'html.ns-dark #es article.es-card,html.ns-dark #es .es-hero,html.ns-dark #es .es-banners>div{background:' + CARD + '!important;border:1px solid ' + LINE + '!important}' +
    'html.ns-dark #es article.es-card h3,html.ns-dark #es article.es-card .es-price{color:' + TEXT + '!important}' +
    'html.ns-dark #es article.es-card .cs-pcard-cat{color:' + MUTED + '!important}' +
    'html.ns-dark #es .es-img img{border-radius:6px}' +
    'html.ns-dark #es .es-top{box-shadow:inset 0 -1px 0 ' + LINE + '}' +
    'html.ns-dark #es .es-dd ul{background:' + RAISED + ';border:1px solid ' + LINE + '}' +
    'html.ns-dark #es .es-search,html.ns-dark input,html.ns-dark select,html.ns-dark textarea{border-color:' + LINE + '!important;color:' + TEXT + '!important}' +
    'html.ns-dark #ns-tabbar{background:' + CARD + '!important;border:1px solid ' + LINE + '!important}' +
    '.ns-theme-btn{display:flex!important;align-items:center;justify-content:space-between;width:100%}' +
    '.ns-theme-btn::after{content:"";width:46px;height:26px;border-radius:13px;background:radial-gradient(circle at 13px 13px,#fff 10px,transparent 11px),#c9ccd1;transition:background .2s}' +
    '.ns-theme-btn[aria-pressed="true"]::after{background:radial-gradient(circle at 33px 13px,#fff 10px,transparent 11px),#ff624c}';

  function build() {
    if (!dark()) return;
    var css = '';
    Array.prototype.forEach.call(document.styleSheets, function (s) {
      if (s.ownerNode === auto || s.ownerNode === fixed) return;
      try { css += convert(s.cssRules); } catch (e) {} /* polices externes */
    });
    if (auto.textContent !== css) auto.textContent = css;
    placer();
  }
  // Place des règles sombres : juste avant le repère <meta name="ns-sombre">, donc avant les feuilles écrites pour les deux modes.
  function placer() {
    var repere = document.querySelector('meta[name="ns-sombre"]');
    if (repere) { if (repere.previousSibling !== fixed) repere.before(auto, fixed); }
    else if (document.head.lastChild !== fixed) document.head.append(auto, fixed);
  }
  window.nsTheme = function () { placer(); build(); }; // appelé à la fin de l'en-tête : la première image est déjà la bonne
  function later() { clearTimeout(timer); timer = setTimeout(build, 60); }
  document.head.append(auto, fixed);
  build();
  new MutationObserver(function (list) {
    if (list.some(function (m) { return Array.prototype.some.call(m.addedNodes, function (n) { return n !== auto && n !== fixed && /^(STYLE|LINK)$/.test(n.nodeName); }); })) later();
  }).observe(root, { childList: true, subtree: true });
  document.addEventListener('load', function (e) { if (e.target.nodeName === 'LINK') later(); }, true);
  window.addEventListener('load', later);

  function labels() {
    Array.prototype.forEach.call(document.querySelectorAll('.ns-theme-btn,[data-theme-toggle]'), function (b) {
      if (b.classList.contains('ns-theme-btn')) b.textContent = '🌙 Mode sombre';
      else { // interrupteur : lune en mode clair, soleil en mode sombre (l'icône montre le mode proposé)
        if (!b.querySelector('svg')) { b.innerHTML = ROND; b.setAttribute('role', 'switch'); }
        b.setAttribute('aria-label', 'Mode sombre'); b.title = dark() ? 'Passer en mode clair' : 'Passer en mode sombre';
      }
      b.setAttribute(b.getAttribute('role') === 'switch' ? 'aria-checked' : 'aria-pressed', String(dark()));
    });
  }
  window.nsThemeLabels = labels;
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.ns-theme-btn,[data-theme-toggle]')) return;
    root.classList.toggle('ns-dark');
    try { localStorage.setItem(KEY, dark() ? 'dark' : 'light'); } catch (err) {}
    build(); labels();
  });
  document.addEventListener('DOMContentLoaded', function () {
    var links = document.querySelector('#cs-menu-panel .cs-menu-links');
    if (links) { var b = document.createElement('button'); b.type = 'button'; b.className = 'ns-theme-btn'; links.appendChild(b); }
    build(); labels();
  });
})();

/* Confort visuel (mode clair) : fond blanc cassé, moins agressif pour les yeux ; boutons WhatsApp corail ; « Mon espace » lisible. */
(function () {
  var L = 'html:not(.ns-dark)', M = 'html body #cs-menu-overlay #cs-menu-panel';
  var st = document.createElement('style');
  st.textContent =
    L + ' body,' + L + ' #root,' + L + ' body #es{background:#f3efea!important}' +
    L + ' body #es article.es-card,' + L + ' body .card,' + L + ' body .cs-pcard,' + L + ' body .es-search,' + L + ' body .es-contact li,' + L + ' body #cs-menu-panel,' + L + ' body #pc-panel,' + L + ' body .cs-cart,' + L + ' body .site-footer{background-color:#fbf9f6!important}' +
    L + ' body #es .es-hero,' + L + ' body #es .es-banners>div{background:#eae5de!important}' +
    'html body a[href*="wa.me/"].ico,html body .ico-wa,html body .btn-wa,html body .es-wa,html body .foot-wa,html body .ns-foot-wa,html body #hp.hp-inner .hp-wa,html body #hp#hp .hp-wa{background:#ff624c!important;border-color:#ff624c!important;color:#fff!important}' +
    M + ' .cs-menu-links #cs-menu-cats{display:block}' +
    M + ' .cs-menu-links :is(a,button):not(.ns-theme-btn){display:flex!important;align-items:center;gap:8px;font-weight:700!important;font-size:14px!important;border-bottom:1px solid rgba(128,128,128,.18)!important;border-radius:0!important;margin:0 8px;width:auto!important;padding:11px 6px!important;box-sizing:border-box;align-self:stretch;width:calc(100% - 16px)!important}' +
    M + ' .cs-menu-links :is(a,button):not(.ns-theme-btn)::after{content:"›";margin-left:auto;color:#ff624c;font-size:18px;line-height:1}' +
    M + ' :is(.cs-menu-label,.cs-menu-history-heading):not(#a):not(#b):not(#c):not(#d):not(#e):not(#f):not(#g){color:#ff624c!important;background:rgba(255,98,76,.12);border-radius:8px;padding:6px 10px!important;margin:12px 8px 2px!important}' +
    '#es .es-contact{padding-top:30px;padding-bottom:24px;scroll-margin-top:12px}#es .es-contact h2{font-size:20px;margin-bottom:12px}#es .es-contact ul{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}#es .es-contact li{border-radius:10px;padding:16px;display:flex;flex-direction:column;align-items:flex-start;gap:8px}#es .es-contact .es-btn{display:inline-flex;gap:8px;align-items:center}' +
    'html body .rel-card .card-image{display:block;overflow:hidden}html body .rel-card .card-image img{border-radius:0!important;margin:0!important}.rel-card a{text-decoration:none}html body .rel-card .card-name{display:block;color:#191c1f!important}html body .rel-card .card-price{color:#191c1f!important}html body .rel-card .card-category{color:#6c7278!important}html.ns-dark body .rel-card :is(.card-name,.card-price){color:#f2f2f3!important}' +
    '.rel-add{margin-top:10px;width:100%;border:0;border-radius:999px;background:#ff624c;color:#fff;font:600 13px/1 Poppins,sans-serif;padding:11px;cursor:pointer}.rel-add:disabled{background:#b8bec8}';
  (document.body || document.documentElement).appendChild(st);
})();
