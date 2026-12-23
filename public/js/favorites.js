/* NordShop — favoris (téléphone, tablette et ordinateur, accueil et fiche produit).
   - bouton cœur sur chaque carte produit, sur le carrousel du héros et sur la fiche produit ;
   - liste enregistrée sur l'appareil (localStorage « cs_favs_v1 »), conservée après fermeture du site ;
   - accès : bouton cœur flottant (accueil), lien « Mes favoris » du menu, cœur de l'en-tête (fiche produit) ;
   - panneau « Mes favoris » : voir le produit, retirer, tout effacer.
   Aucune dépendance : lit les cartes déjà affichées par app.js / product.js. */
(function () {
  'use strict';
  var KEY = 'cs_favs_v1';
  var HEART = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 2.6 5 6.1 5c2 0 3.4 1.1 4.2 2.4h3.4C14.5 6.1 15.9 5 17.9 5c3.5 0 5.2 3.6 3.7 6.9C19.5 16.4 12 21 12 21z"/></svg>';
  var panel = null, floatBtn = null, lastFocus = null;

  function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  function load() {
    try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }
  function has(id) { return load().some(function (f) { return f.id === id; }); }
  function txt(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }

  /* ---------- lecture d'un produit depuis le DOM ---------- */
  function fromCard(card) {
    var name = txt(card.querySelector('.cs-pcard-name, .cs-hc-name, .card-name'));
    if (!name) return null;
    var link = card.matches('a[href^="/produit/"]') ? card : card.querySelector('a[href^="/produit/"]');
    var href = link ? link.getAttribute('href') : '';
    var img = card.querySelector('img');
    var price = txt(card.querySelector('.cs-pcard-pill, .cs-hc-price, .card-price'));
    var cat = txt(card.querySelector('.cs-pcard-cat, .cs-hc-tag, .card-category'));
    return { id: href || 'n:' + norm(name), name: name, href: href, img: img ? img.getAttribute('src') : '', price: price, category: cat };
  }
  function fromProductPage() {
    var h1 = document.querySelector('.product-title');
    if (!h1) return null;
    var slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
    var href = '/produit/' + encodeURIComponent(slug);
    var img = document.querySelector('.main-photo img');
    return { id: href, name: txt(h1), href: href, img: img ? img.getAttribute('src') : '', price: txt(document.querySelector('.price')), category: txt(document.querySelector('.eyebrow')) };
  }

  /* ---------- actions ---------- */
  function toggle(p) {
    if (!p) return;
    var list = load(), i = -1;
    list.forEach(function (f, k) { if (f.id === p.id) i = k; });
    if (i >= 0) list.splice(i, 1); else list.unshift(p);
    save(list);
    refresh();
  }
  function removeId(id) { save(load().filter(function (f) { return f.id !== id; })); refresh(); }

  /* ---------- boutons cœur ---------- */
  function heartFor(getP) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'cs-fav-btn';
    b.innerHTML = HEART;
    b.__getP = getP;
    return b;
  }
  function decorate() {
    // cartes de l'accueil (grille + carrousel du héros) et cartes « Vous aimerez aussi »
    document.querySelectorAll('.cs-pcard, .cs-hc-card, .card').forEach(function (card) {
      if (card.querySelector(':scope > .cs-fav-btn')) return;
      if (!card.querySelector('.cs-pcard-name, .cs-hc-name, .card-name')) return;
      card.classList.add('cs-fav-host');
      card.appendChild(heartFor(function () { return fromCard(card); }));
    });
    // fiche produit : cœur sur la photo + bouton texte sous « Ajouter au panier »
    var photo = document.querySelector('.main-photo');
    if (photo && !photo.querySelector(':scope > .cs-fav-btn')) {
      photo.classList.add('cs-fav-host');
      photo.appendChild(heartFor(fromProductPage));
    }
    var actions = document.getElementById('product-actions');
    if (actions && !actions.querySelector('.cs-fav-wide')) {
      var w = document.createElement('button');
      w.type = 'button';
      w.className = 'btn cs-fav-wide';
      w.__getP = fromProductPage;
      actions.appendChild(w);
    }
    // en-tête de la fiche produit
    var icons = document.querySelector('.hdr-icons');
    if (icons && !icons.querySelector('.cs-fav-open')) {
      var o = document.createElement('button');
      o.type = 'button';
      o.className = 'ico cs-fav-open';
      o.setAttribute('aria-label', 'Mes favoris');
      o.title = 'Mes favoris';
      o.innerHTML = HEART + '<span class="ico-count cs-fav-count" hidden>0</span>';
      icons.insertBefore(o, icons.firstChild);
    }
    // accueil : bouton flottant + lien dans le menu
    if (!icons && !floatBtn && document.getElementById('root')) {
      floatBtn = document.createElement('button');
      floatBtn.type = 'button';
      floatBtn.id = 'cs-fav-float';
      floatBtn.className = 'cs-fav-open';
      floatBtn.setAttribute('aria-label', 'Mes favoris');
      floatBtn.title = 'Mes favoris';
      floatBtn.innerHTML = HEART + '<span class="cs-fav-count" hidden>0</span>';
      document.body.appendChild(floatBtn);
    }
    var links = document.querySelector('#cs-menu-panel .cs-menu-links');
    if (links && !links.querySelector('.cs-fav-menu')) {
      var a = document.createElement('a');
      a.href = '#favoris';
      a.className = 'cs-fav-open cs-fav-menu';
      a.innerHTML = '♥ Mes favoris <span class="cs-fav-menu-count"></span>';
      var after = links.querySelector('#cs-menu-track');
      links.insertBefore(a, after || null);
    }
  }

  /* ---------- mise à jour de l'affichage ---------- */
  function refresh(skipPanel) {
    var list = load(), ids = {};
    list.forEach(function (f) { ids[f.id] = 1; });
    document.querySelectorAll('.cs-fav-btn, .cs-fav-wide').forEach(function (b) {
      var p = b.__getP && b.__getP();
      var on = !!(p && ids[p.id]);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
      if (b.classList.contains('cs-fav-wide')) {
        var html = HEART + '<span>' + (on ? 'Retirer des favoris' : 'Ajouter aux favoris') + '</span>';
        if (b.__html !== html) { b.__html = html; b.innerHTML = html; }   // évite de relancer l'observateur pour rien
      } else {
        b.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris');
        b.title = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
      }
    });
    document.querySelectorAll('.cs-fav-count').forEach(function (c) {
      var v = list.length > 99 ? '99+' : String(list.length);
      if (c.textContent !== v) c.textContent = v;
      c.hidden = list.length === 0;
    });
    document.querySelectorAll('.cs-fav-menu-count').forEach(function (c) { var v = list.length ? '(' + list.length + ')' : ''; if (c.textContent !== v) c.textContent = v; });
    if (!skipPanel && panel && panel.classList.contains('open')) renderPanel();
  }

  /* ---------- panneau « Mes favoris » ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'cs-fav-overlay';
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = '<section id="cs-fav-panel" role="dialog" aria-modal="true" aria-labelledby="cs-fav-title">' +
      '<div class="cs-fav-head"><h2 id="cs-fav-title">Mes favoris</h2><button type="button" id="cs-fav-close" aria-label="Fermer mes favoris">×</button></div>' +
      '<div id="cs-fav-list"></div><div class="cs-fav-foot"><button type="button" id="cs-fav-clear">Tout effacer</button></div></section>';
    document.body.appendChild(panel);
    return panel;
  }
  function renderPanel() {
    var list = load(), box = document.getElementById('cs-fav-list');
    var foot = panel.querySelector('.cs-fav-foot');
    foot.hidden = !list.length;
    if (!list.length) {
      box.innerHTML = '<p class="cs-fav-empty">Aucun favori pour le moment. Touchez le cœur ♡ d’un produit pour le retrouver ici.</p>';
      return;
    }
    box.innerHTML = list.map(function (f) {
      var open = f.href ? 'href="' + esc(f.href) + '"' : 'href="/#boutique"';
      return '<div class="cs-fav-row">' +
        '<a class="cs-fav-thumb" ' + open + '>' + (f.img ? '<img src="' + esc(f.img) + '" alt="" loading="lazy">' : '') + '</a>' +
        '<div class="cs-fav-info"><div class="cs-fav-cat">' + esc(f.category) + '</div><a class="cs-fav-name" ' + open + '>' + esc(f.name) + '</a><div class="cs-fav-price">' + esc(f.price) + '</div></div>' +
        '<button type="button" class="cs-fav-remove" data-id="' + esc(f.id) + '" aria-label="Retirer ' + esc(f.name) + ' des favoris">Retirer</button></div>';
    }).join('');
  }
  function openPanel() {
    ensurePanel();
    lastFocus = document.activeElement;
    renderPanel();
    panel.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    document.body.classList.add('cs-fav-lock');
    document.getElementById('cs-fav-close').focus();
  }
  function closePanel() {
    if (!panel) return;
    panel.classList.remove('open');
    panel.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('cs-fav-lock');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) {} }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var heart = t.closest('.cs-fav-btn, .cs-fav-wide');
    if (heart) { e.preventDefault(); e.stopPropagation(); toggle(heart.__getP && heart.__getP()); return; }
    var opener = t.closest('.cs-fav-open');
    if (opener) {
      e.preventDefault();
      var menu = document.getElementById('cs-menu-close');
      if (opener.classList.contains('cs-fav-menu') && menu) menu.click();   // referme le menu avant d'ouvrir les favoris
      openPanel();
      return;
    }
    if (t.closest('#cs-fav-close')) { closePanel(); return; }
    if (panel && t === panel) { closePanel(); return; }
    var rm = t.closest('.cs-fav-remove');
    if (rm) { removeId(rm.getAttribute('data-id')); return; }
    if (t.closest('#cs-fav-clear')) { if (confirm('Effacer tous les favoris ?')) { save([]); refresh(); } }
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel && panel.classList.contains('open')) closePanel(); });
  window.addEventListener('storage', function (e) { if (e.key === KEY) refresh(); });
  window.addEventListener('pageshow', refresh);

  var queued = false;
  new MutationObserver(function () {
    if (queued) return;
    queued = true;
    (window.requestAnimationFrame || setTimeout)(function () { queued = false; decorate(); refresh(true); });
  }).observe(document.body, { childList: true, subtree: true });
  decorate();
  refresh();
})();
