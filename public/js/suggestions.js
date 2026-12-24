/* NordShop — suggestions sous la barre de recherche : toucher un produit ouvre sa page. */
(function () {
  'use strict';
  var FORMS = 'form.es-search, form.hp-find, form.ux-find';
  var list = null, products = null, loading = null, current = null;
  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function load() {
    if (products) return Promise.resolve(products);
    if (!loading) loading = fetch('/api/catalogue', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) { products = (d.products || []).filter(function (p) { return p.slug; }); return products; })
      .catch(function () { loading = null; return []; });
    return loading;
  }
  function matches(q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    if (norm(q).length < 2) return [];
    return (products || []).filter(function (p) {
      var t = norm(p.name + ' ' + (p.category || ''));
      return words.every(function (w) { return t.indexOf(w) > -1; });
    }).slice(0, 5);
  }
  function close() { if (list) list.hidden = true; }
  function place() {
    if (!list || list.hidden || !current) return;
    var r = current.closest('form').getBoundingClientRect();
    list.style.left = r.left + 'px';
    list.style.top = (r.bottom + 4) + 'px';
    list.style.width = r.width + 'px';
  }
  function show(input) {
    current = input;
    var found = matches(input.value);
    if (!found.length) return close();
    if (!list) {
      list = document.createElement('div');
      list.id = 'ns-sugg';
      list.setAttribute('role', 'listbox');
      list.setAttribute('aria-label', 'Suggestions de produits');
      document.body.appendChild(list);
    }
    list.innerHTML = found.map(function (p) {
      return '<a role="option" href="/produit/' + encodeURIComponent(p.slug) + '">' +
        (p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="">' : '<i></i>') +
        '<span><b>' + esc(p.name) + '</b><small>' + Number(p.price || 0).toLocaleString('fr-FR') + ' FCFA</small></span></a>';
    }).join('');
    list.hidden = false;
    place();
  }
  function track(q) {
    try {
      fetch('/api/search', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, page: location.pathname }) }).catch(function () {});
    } catch (e) {}
  }
  function searchInput(t) { return t && t.matches && t.matches('input[type="search"]') && t.closest(FORMS) ? t : null; }

  document.addEventListener('focusin', function (e) { var i = searchInput(e.target); if (i) load().then(function () { if (document.activeElement === i) show(i); }); });
  document.addEventListener('input', function (e) { var i = searchInput(e.target); if (i) load().then(function () { show(i); }); });
  // Entrée avec un seul produit correspondant : on ouvre directement sa page.
  window.addEventListener('submit', function (e) {
    var form = e.target, i = form.matches && form.matches(FORMS) && form.querySelector('input[type="search"]');
    if (!i) return;
    var found = matches(i.value);
    if (found.length === 1) {
      e.preventDefault(); e.stopImmediatePropagation();
      track(i.value.trim());
      location.href = '/produit/' + encodeURIComponent(found[0].slug);
    } else if (found.length > 1) show(i);
  }, true);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('#ns-sugg a');
    if (a) { if (current) track(current.value.trim()); return; }
    if (e.target !== current) close();
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  addEventListener('scroll', place, true);
  addEventListener('resize', place);
  addEventListener('pageshow', close);

  var st = document.createElement('style');
  st.textContent = '#ns-sugg{position:fixed;z-index:2147483000;background:#faf7f2;border:1px solid #111;box-shadow:0 10px 28px rgba(0,0,0,.14);max-height:60vh;overflow:auto;font-family:Poppins,sans-serif}' +
    '#ns-sugg[hidden]{display:none}#ns-sugg a{display:flex;align-items:center;gap:12px;padding:9px 12px;text-decoration:none;color:#111;border-bottom:1px solid #e8e2da}' +
    '#ns-sugg a:last-child{border-bottom:0}#ns-sugg a:hover,#ns-sugg a:focus{background:#eae5de}' +
    '#ns-sugg img,#ns-sugg i{width:44px;height:44px;object-fit:cover;background:#eae5de;flex:0 0 auto}' +
    '#ns-sugg b{display:block;font-weight:400;font-size:13px;line-height:1.35}#ns-sugg small{font-size:12px;color:#c23d2a}' +
    'html.ns-dark #ns-sugg{background:#1c1c1c;border-color:#888}html.ns-dark #ns-sugg a{color:#f2f2f2;border-color:#333}html.ns-dark #ns-sugg a:hover{background:#2a2a2a}';
  document.head.appendChild(st);
})();
