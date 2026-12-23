/* NordShop — redesign : petits ajustements d'affichage par-dessus l'app compilée.
   Ne modifie aucune donnée ni aucune logique de commande. Retirer ce fichier = retour à l'état d'avant. */
(function () {
  'use strict';
  /* Table des catégories : nom (sans accents, minuscules) -> clé de teinte (--cat-<clé>) + icône.
     Nouvelle catégorie = 1 variable dans redesign.css + 1 ligne ici. */
  var CATS = [
    ['beaut', 'beaute', '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.500-7 10-7 10z"/>'],
    ['maison', 'maison', '<path d="M4 11 12 4l8 7v9H4z"/><path d="M10 20v-5h4v5"/>'],
    ['cuisine', 'cuisine', '<path d="M5 11h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M8 7c0-1.500 1-1.500 1-3M12 7c0-1.500 1-1.500 1-3M16 7c0-1.500 1-1.500 1-3"/>'],
    ['electro', 'electro', '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>'],
    ['bijou', 'bijoux', '<circle cx="12" cy="14" r="6"/><path d="m9 4 3 3 3-3"/>'],
    ['chauss', 'chaussures', '<path d="M3 16c0-3 2-4 4-5l3-6 3 3c2 1 5 2 8 4v4H3z"/>']
  ];
  function norm(t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
  function lookup(t) { t = norm(t); for (var i = 0; i < CATS.length; i++) if (t.indexOf(CATS[i][0]) === 0 || t.indexOf(CATS[i][0]) > -1) return CATS[i]; return null; }
  function tag(el, text) {
    if (!el) return;
    var c = lookup(text), k = c ? c[1] : 'default';
    if (el.getAttribute('data-cat') !== k) el.setAttribute('data-cat', k);
  }
  function waBase() { var P = (window.BRAND && window.BRAND.payment) || {}, n = String(P.whatsapp || '').replace(/\D/g, ''); return n ? 'https://wa.me/' + n : ''; }
  function city() { try { var d = JSON.parse(localStorage.getItem('cs_last_delivery_v1') || 'null'); return d && d.city ? String(d.city).trim() : ''; } catch (e) { return ''; } }

  function tagAll() {
    document.querySelectorAll('.cs-ctile').forEach(function (el) {
      var n = el.querySelector('.cs-ctile-name'); tag(el, n && n.textContent);
      var c = lookup(n && n.textContent);
      if (c && !el.querySelector('.ns-ico')) {
        var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ns-ico'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = c[2];
        el.insertBefore(s, el.firstChild);
      }
    });
    document.querySelectorAll('.cs-pcard').forEach(function (el) { var c = el.querySelector('.cs-pcard-cat'); tag(el, c && c.textContent); });
    document.querySelectorAll('.cs-bgroup').forEach(function (el) { var h = el.querySelector('h3'); tag(el, h && h.textContent); });
    document.querySelectorAll('#boutique>div.flex>button').forEach(function (b) { tag(b, b.textContent.replace(/\(\d+\)/, '')); });
    var eb = document.querySelector('.eyebrow'), mp = document.querySelector('.main-photo');
    if (eb && mp) tag(mp, eb.textContent);
    document.querySelectorAll('.card').forEach(function (el) { var c = el.querySelector('.card-category'); tag(el.querySelector('.card-image'), c && c.textContent); });
  }

  /* Bannière : bouton « Commander sur WhatsApp » */
  function hero() {
    var copy = document.querySelector('.cs-hero .cs-hero-copy');
    if (!copy || !waBase() || copy.querySelector('.ns-hero-cta')) return;
    var a = document.createElement('a');
    a.className = 'ns-hero-cta'; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = 'Commander sur WhatsApp';
    var base = waBase();
    a.href = base ? base + '?text=' + encodeURIComponent('Bonjour, je souhaite commander.') : '#contact';
    copy.appendChild(a);
  }

  /* Livraison : « Choisir ville / quartier » + panneau depuis le bas (mémorisé dans cs_last_delivery_v1, réutilisé dans le formulaire de commande) */
  function delivery() {
    var box = document.querySelector('.cs-deliv');
    if (!box) return;
    if (!box.dataset.nsBound) {
      box.dataset.nsBound = '1'; box.setAttribute('role', 'button'); box.setAttribute('tabindex', '0');
      box.addEventListener('click', openSheet);
      box.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSheet(); } });
    }
    var txt = box.querySelector('.cs-deliv-text'), k = box.querySelector('.cs-deliv-k'), c = city();
    if (txt && k) {
      if (c) { if (txt.textContent !== c) txt.textContent = c; if (k.textContent !== 'Livraison :') k.textContent = 'Livraison :'; }
      else { if (k.textContent !== 'Choisir ville / quartier') k.textContent = 'Choisir ville / quartier'; if (txt.textContent) txt.textContent = ''; }
    }
  }
  function openSheet() {
    if (document.getElementById('ns-deliv-sheet')) return;
    var cur = city(), parts = cur.split(',');
    var bg = document.createElement('div'); bg.id = 'ns-deliv-sheet'; bg.className = 'ns-sheet-bg open';
    bg.innerHTML = '<div class="ns-sheet" role="dialog" aria-modal="true" aria-labelledby="ns-ds-t"><button class="ns-close" type="button" aria-label="Fermer">×</button><h2 id="ns-ds-t">Choisir ville / quartier</h2>' +
      '<label for="ns-ds-city">Ville</label><input id="ns-ds-city" autocomplete="address-level2" maxlength="60" value="' + (parts[0] || '').trim().replace(/"/g, '&quot;') + '">' +
      '<label for="ns-ds-q">Quartier</label><input id="ns-ds-q" maxlength="60" value="' + (parts.slice(1).join(',') || '').trim().replace(/"/g, '&quot;') + '">' +
      '<p class="ns-size-msg">Le délai et les frais de livraison de votre zone sont confirmés à la commande.</p><button class="ns-ok" type="button">Valider</button></div>';
    bg.addEventListener('click', function (e) {
      if (e.target === bg || e.target.closest('.ns-close')) bg.remove();
      else if (e.target.closest('.ns-ok')) {
        var v = bg.querySelector('#ns-ds-city').value.trim(), q = bg.querySelector('#ns-ds-q').value.trim();
        if (!v) { bg.querySelector('#ns-ds-city').focus(); return; }
        var full = q ? v + ', ' + q : v;
        if (typeof window.csSaveLastDelivery === 'function') window.csSaveLastDelivery({ city: full });
        else { try { localStorage.setItem('cs_last_delivery_v1', JSON.stringify({ city: full, reception: '', address: '', at: Date.now() })); } catch (x) {} }
        bg.remove(); delivery();
      }
    });
    document.body.appendChild(bg);
    setTimeout(function () { var i = bg.querySelector('#ns-ds-city'); if (i) i.focus(); }, 30);
  }

  /* Sections par catégorie : 4 produits + « Voir tout » ; vue d'une catégorie : 8 produits + « Voir plus » */
  var expanded = {};
  function sections() {
    var pills = document.querySelectorAll('#boutique>div.flex>button');
    var single = document.querySelectorAll('.cs-bgroup').length === 1;
    pills.forEach(function (b) { /* pastille active = fond bleu nuit côté app */
      var bg = getComputedStyle(b).backgroundColor, on = /rgb\(1[0-9], ?[0-9]{2}, ?[0-9]{2}\)|rgb\(12, ?29, ?57\)|rgb\(13, ?31, ?63\)/.test(bg) && getComputedStyle(b).color === 'rgb(255, 255, 255)';
      if (b.getAttribute('data-active') !== (on ? '1' : '0')) b.setAttribute('data-active', on ? '1' : '0');
    });
    document.querySelectorAll('.cs-bgroup').forEach(function (g, gi) {
      var cards = g.querySelectorAll('.cs-pcard'), limit = single ? 8 : 4, key = (g.querySelector('h3') || {}).textContent + (single ? ':s' : ':a');
      cards.forEach(function (c, i) { var h = i >= limit && !expanded[key]; if (c.classList.contains('ns-hide') !== h) c.classList.toggle('ns-hide', h); });
      var count = g.querySelector('.cs-bgroup-count');
      if (count && !single) {
        if (count.textContent !== 'Voir tout') count.textContent = 'Voir tout';
        count.setAttribute('role', 'button'); count.setAttribute('tabindex', '0');
        if (!count.dataset.nsBound) { count.dataset.nsBound = '1'; var go = function () { var t = (g.querySelector('h3') || {}).textContent; document.querySelectorAll('#boutique>div.flex>button').forEach(function (b) { if (b.textContent.replace(/\s*\(\d+\)\s*$/, '').trim() === t) b.click(); }); }; count.addEventListener('click', go); count.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); }); }
      } else if (count && single) { count.style.display = 'none'; }
      var more = g.querySelector('.ns-more');
      if (single && cards.length > limit && !expanded[key]) {
        if (!more) { more = document.createElement('button'); more.type = 'button'; more.className = 'ns-more'; more.textContent = 'Voir plus'; more.addEventListener('click', function () { expanded[key] = true; more.remove(); sections(); }); g.appendChild(more); }
      } else if (more) more.remove();
    });
  }

  /* Panier (accueil) : « Finaliser sur WhatsApp » à côté de « Valider ma commande », même importance */
  function cartWhatsApp() {
    var actions = document.querySelector('#cs-cart-panel .cs-cart-actions');
    if (!actions || !waBase() || actions.querySelector('.ns-cart-wa')) return;
    var a = document.createElement('a'); a.className = 'ns-cart-wa'; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = 'Finaliser sur WhatsApp';
    a.addEventListener('click', function (e) {
      var base = waBase(), cart = [];
      try { cart = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]'); } catch (x) {}
      if (!base || !cart.length) { e.preventDefault(); return; }
      var lines = cart.map(function (i) { return i.name + (i.size ? ', taille ' + i.size : '') + ', quantité ' + i.quantity; }).join(' ; ');
      var c = city();
      a.href = base + '?text=' + encodeURIComponent('Bonjour, je souhaite commander : ' + lines + '.' + (c ? ' Ville : ' + c + '.' : ''));
    });
    a.href = waBase() || '#';
    actions.appendChild(a);
  }
  function cartUi() { cartWhatsApp(); }

  var pending = false;
  function run() { pending = false; try { tagAll(); hero(); delivery(); sections(); cartUi(); } catch (e) { if (window.console) console.warn('redesign', e); } }
  function sched() { if (pending) return; pending = true; (window.requestAnimationFrame || setTimeout)(run); }
  run();
  new MutationObserver(sched).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('storage', sched);
})();
