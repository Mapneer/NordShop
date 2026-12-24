/* NordShop — blog. Pour ajouter un article : copier un bloc de ARTICLES.
   « products » = fin de l'adresse de la fiche produit (/produit/xxx). Un produit retiré de la vente disparaît tout seul. */
(function () {
  'use strict';
  var ARTICLES = [
    {
      id: 'saison-seche', title: 'Saison sèche : prendre soin de sa peau',
      body: '<p>Avec l’air sec et la poussière, la peau tiraille plus vite. Trois gestes simples aident.</p>' +
        '<h3>Nourrir les zones sèches</h3><p>Coudes, genoux et mains sèchent les premiers. La Mixa Crème Cica Réparation est prévue pour ces zones.</p>' +
        '<h3>Nettoyer sans excès</h3><p>PanOxyl est un nettoyant au peroxyde de benzoyle (4 %) pour la peau à boutons. Il peut dessécher : hydratez ensuite et mettez une protection solaire. Il peut aussi décolorer les serviettes et les vêtements.</p>' +
        '<h3>Masque noir, avec prudence</h3><p>Appliquez une couche fine, laissez sécher, retirez puis rincez. Évitez le contour des yeux. Il contient de l’alcool et du parfum : essayez d’abord sur une petite zone.</p>' +
        '<p><small>En cas d’irritation, arrêtez. Pour des boutons qui persistent, demandez l’avis d’un professionnel de santé.</small></p>',
      products: ['mixa-creme-cica-reparation', 'panoxyl-acne-creamy-wash', 'aichun-beauty-black-mask']
    },
    {
      id: 'parfum', title: 'Bien porter son parfum',
      body: '<p>Quelques habitudes pour en profiter plus longtemps.</p>' +
        '<h3>Où vaporiser ?</h3><p>Sur les points de pulsation : poignets, cou, derrière les oreilles. Une ou deux pressions suffisent souvent.</p>' +
        '<h3>À éviter</h3><p>Ne frottez pas les poignets l’un contre l’autre. Gardez le flacon à l’abri du soleil et de la chaleur, et loin des flammes : le parfum est inflammable.</p>' +
        '<h3>Lequel choisir ?</h3><p>Une senteur se juge sur soi. Une question avant de commander ? <a href="/#contact">Contactez-nous</a>.</p>',
      products: ['fair-annoy-black-parfum-50-ml', 'fair-annoy-silver-parfum-50-ml', 'cocosiliya-eau-de-parfum-noir']
    },
    {
      id: 'jauge', title: 'Découper autour d’un tuyau sans se tromper',
      body: '<p>Poser du carrelage, du stratifié ou de la moquette autour d’un tuyau ou d’un pilier devient simple avec une jauge de contour.</p>' +
        '<h3>En quatre étapes</h3><p>1. Remettez toutes les tiges au même niveau.<br>2. Appuyez la jauge contre la forme à copier.<br>3. Reportez le tracé sur le matériau.<br>4. Découpez un peu à l’intérieur du trait, puis ajustez.</p>' +
        '<p>La jauge copie des formes jusqu’à 32 mm de profondeur.</p>',
      products: ['jauge-de-contour-general-tools-10-pouces']
    }
  ];
  var P = {};
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function money(n) { return new Intl.NumberFormat('fr-FR').format(Number(n) || 0) + ' FCFA'; }
  function cart() { try { var c = JSON.parse(localStorage.getItem('cs_cart_v1') || '[]'); return Array.isArray(c) ? c : []; } catch (e) { return []; } }
  function count() { $('#bl-n').textContent = cart().reduce(function (n, i) { return n + (Number(i.quantity) || 0); }, 0); }
  function toast(m) { var t = $('#bl-toast'); t.textContent = m; t.className = 'on'; clearTimeout(t._t); t._t = setTimeout(function () { t.className = ''; }, 2500); }

  function card(slug) {
    var p = P[slug]; if (!p) return '';
    var out = Number(p.stock) <= 0, href = '/produit/' + encodeURIComponent(p.slug);
    return '<div class="bl-prod">' + (p.imageUrl ? '<img src="' + esc(p.imageUrl) + '" alt="' + esc(p.name) + '" loading="lazy">' : '') +
      '<a href="' + href + '">' + esc(p.name) + '</a><strong>' + money(p.price) + '</strong>' + window.nsOffers.promoHtml(p) +
      '<button type="button" data-add="' + esc(p.slug) + '"' + (out ? ' disabled' : '') + '>' + (out ? 'Rupture de stock' : 'Ajouter au panier') + '</button></div>';
  }
  function render() {
    $('.bl-toc').innerHTML = '<b>Articles</b>' + ARTICLES.map(function (a) { return '<a href="#' + a.id + '">' + a.title + '</a>'; }).join('');
    $('#bl-articles').innerHTML = ARTICLES.map(function (a) {
      return '<article id="' + a.id + '"><h2>' + a.title + '</h2>' + a.body + '<div class="bl-prods">' + a.products.map(card).join('') + '</div>' +
        '<button type="button" class="bl-share" data-share="' + a.id + '">Partager l’article</button></article>';
    }).join('');
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-add],[data-share]') : null;
    if (!b) return;
    if (b.dataset.share) {
      var url = location.origin + '/blog#' + b.dataset.share;
      if (navigator.share) navigator.share({ url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Lien copié'); }, function () { toast(url); });
      else toast(url);
      return;
    }
    var p = P[b.dataset.add]; if (!p) return;
    var c = cart(), it = c.filter(function (x) { return x.name === p.name; })[0], have = it ? it.quantity : 0;
    if (have >= Math.min(99, Number(p.stock))) { toast('Quantité maximale atteinte dans votre panier.'); return; }
    if (it) it.quantity++; else c.push({ name: p.name, sku: p.sku || '', quantity: 1 });
    try { localStorage.setItem('cs_cart_v1', JSON.stringify(c)); } catch (err) {}
    count(); toast('Ajouté au panier ✓');
  });
  window.addEventListener('pageshow', count);

  var mark = $('#bl-mark'); if (mark && window.BRAND && window.BRAND.logoSvg) mark.innerHTML = window.BRAND.logoSvg;
  render(); // le texte s'affiche tout de suite, les produits arrivent ensuite
  count();
  fetch('/api/catalogue', { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
    .then(function (d) { (d.products || []).forEach(function (p) { P[p.slug] = p; }); render(); if (location.hash) { var t = document.getElementById(location.hash.slice(1)); if (t) t.scrollIntoView(); } })
    .catch(function () {});
})();
