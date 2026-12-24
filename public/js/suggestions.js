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
    function has(text) { var t = norm(text); return words.every(function (w) { return t.indexOf(w) > -1; }); }
    var found = (products || []).filter(function (p) { return has(p.name + ' ' + (p.category || '')); });
    // Rien dans le nom : on regarde aussi la description.
    if (!found.length && norm(q).length > 2) found = (products || []).filter(function (p) { return has(p.name + ' ' + (p.description || '')); });
    return found.slice(0, 5);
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
    panel().innerHTML = found.map(function (p) {
      return '<a role="option" href="/produit/' + encodeURIComponent(p.slug) + '">' +
        (p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="">' : '<i></i>') +
        '<span><b>' + esc(p.name) + '</b><small>' + Number(p.price || 0).toLocaleString('fr-FR') + ' FCFA</small></span></a>';
    }).join('');
    list.hidden = false;
    place();
  }
  function panel() {
    if (!list) {
      list = document.createElement('div');
      list.id = 'ns-sugg';
      list.setAttribute('role', 'listbox');
      list.setAttribute('aria-label', 'Suggestions de produits');
      document.body.appendChild(list);
    }
    return list;
  }
  // Aucun produit : la recherche est enregistrée (pour orienter les achats) et le client le voit.
  function missing(input) {
    var q = input.value.trim();
    if (!products || norm(q).length < 3 || matches(q).length) return;
    current = input;
    track(q);
    panel().innerHTML = '<p role="status">« ' + esc(q) + ' » n’est pas disponible pour le moment.</p>';
    list.hidden = false;
    place();
  }
  var sent = {};
  function track(q) {
    var key = norm(q);
    if (key.length < 2 || sent[key]) return;
    sent[key] = true;
    try {
      fetch('/api/search', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q, page: location.pathname }) }).catch(function () {});
    } catch (e) {}
  }
  function searchInput(t) { return t && t.matches && t.matches('input[type="search"]') && t.closest(FORMS) ? t : null; }

  document.addEventListener('focusin', function (e) { var i = searchInput(e.target); if (i) load().then(function () { if (document.activeElement === i) show(i); }); });
  document.addEventListener('input', function (e) { var i = searchInput(e.target); if (i) load().then(function () { show(i); }); });
  // Champ quitté sans avoir lancé la recherche : un mot sans résultat est noté en silence (pour les achats).
  document.addEventListener('focusout', function (e) {
    var i = searchInput(e.target); if (!i) return;
    var q = i.value.trim();
    load().then(function () { if (products && norm(q).length > 2 && !matches(q).length) track(q); });
  });
  // Entrée : la page ne bouge pas. Un seul produit -> sa fiche ; plusieurs -> la liste ; aucun -> recherche enregistrée.
  window.addEventListener('submit', function (e) {
    var form = e.target, i = form.matches && form.matches(FORMS) && form.querySelector('input[type="search"]');
    if (!i) return;
    e.preventDefault(); e.stopImmediatePropagation();
    load().then(function () {
      var found = matches(i.value);
      if (found.length === 1) { track(i.value.trim()); location.href = '/produit/' + encodeURIComponent(found[0].slug); }
      else if (found.length) show(i);
      else missing(i);
    });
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
    '#ns-sugg[hidden]{display:none}#ns-sugg p{margin:0;padding:12px;font-size:13px;line-height:1.45}#ns-sugg a{display:flex;align-items:center;gap:12px;padding:9px 12px;text-decoration:none;color:#111;border-bottom:1px solid #e8e2da}' +
    '#ns-sugg a:last-child{border-bottom:0}#ns-sugg a:hover,#ns-sugg a:focus{background:#eae5de}' +
    '#ns-sugg img,#ns-sugg i{width:44px;height:44px;object-fit:cover;background:#eae5de;flex:0 0 auto}' +
    '#ns-sugg b{display:block;font-weight:400;font-size:13px;line-height:1.35}#ns-sugg small{font-size:12px;color:#c23d2a}' +
    'html.ns-dark #ns-sugg{background:#1c1c1c;border-color:#888;color:#f2f2f2}html.ns-dark #ns-sugg a{color:#f2f2f2;border-color:#333}html.ns-dark #ns-sugg a:hover{background:#2a2a2a}';
  document.head.appendChild(st);
})();
