(function () {
  'use strict';
  // « sur WhatsApp » seulement si le numéro est publié dans brand.js.
  var SUR_WA = window.BRAND && window.BRAND.payment && window.BRAND.payment.whatsapp ? ' sur WhatsApp' : '';
  var TRASH_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>';
  var form = document.getElementById('track-form');
  if (!form) return;
  var msg = document.getElementById('msg');
  var result = document.getElementById('result');
  var btn = document.getElementById('go');
  var historyBox = document.getElementById('track-history');
  var selectedBox = document.getElementById('selected-order');
  var recentOrders = [];
  var statusByRef = {};
  // Un seul appel par numéro (4 derniers chiffres) : la réponse contient toutes les commandes du client.
  function loadStatuses() {
    var groups = {};
    recentOrders.forEach(function (o) { if (/^\d{4}$/.test(o.last4 || '')) { (groups[o.last4] = groups[o.last4] || []).push(o); } });
    Object.keys(groups).forEach(function (l4) {
      fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CS-Cache': '1' }, body: JSON.stringify({ reference: groups[l4][0].ref, phone: l4 }) })
        .then(function (r) { return r.ok ? r.json() : Promise.reject(); })
        .then(function (data) {
          if (!data || data.ok !== true) return;
          (data.orders || [data]).forEach(function (x) { if (x && x.reference) statusByRef[String(x.reference).toUpperCase()] = x; });
          renderRecentHistory();
        }).catch(function () {});
    });
  }
  function renderRecentHistory() {
    if (!historyBox) return;
    historyBox.textContent = '';
    if (!recentOrders.length) {
      var empty = document.createElement('div');
      empty.className = 'history-empty';
      empty.textContent = 'Aucune commande récente enregistrée sur cet appareil.';
      historyBox.appendChild(empty);
      return;
    }
    var seenGroups = {};
    var cards = [];
    recentOrders.forEach(function (o) {
      var d = statusByRef[String(o.ref || '').toUpperCase()];
      var g = d && d.deliveryGroup && Array.isArray(d.deliveryGroup.references) && d.deliveryGroup.references.length > 1 ? d.deliveryGroup : null;
      if (g) {
        var key = g.references.slice().sort().join('+');
        if (seenGroups[key]) return;
        seenGroups[key] = true;
        var first = recentOrders.filter(function (x) { return String(x.ref).toUpperCase() === String(g.references[0]).toUpperCase(); })[0] || o;
        cards.push({ order: first, refs: g.references, items: g.items || o.items || [], amount: g.total, docs: g.documents || {}, data: Object.assign({}, d, g.status || {}), date: g.date, grouped: true });
      } else {
        cards.push({ order: o, refs: [o.ref], items: o.items || [], amount: o.amount, docs: (d && d.documents) || {}, data: d, grouped: false });
      }
    });
    cards.forEach(function (c) {
      var o = c.order, d = c.data;
      var card = el('article', 'oc');
      var head = el('div', 'oc-head');
      var id = el('div', 'oc-id');
      if (c.grouped) id.appendChild(el('span', 'oc-tag', 'Livraison regroupée · ' + c.refs.length + ' commandes'));
      c.refs.forEach(function (r) { id.appendChild(el('span', 'oc-ref', r)); });
      id.appendChild(el('span', 'oc-muted', new Date(Number(o.at) || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })));
      head.appendChild(id);
      var del = el('button', 'oc-del');
      del.type = 'button';
      del.innerHTML = TRASH_SVG;
      del.setAttribute('aria-label', 'Retirer cette commande de la liste');
      del.title = 'Retirer de la liste';
      var armTimer = null;
      del.addEventListener('click', function () {
        if (!del.dataset.arm) {
          del.dataset.arm = '1'; del.innerHTML = TRASH_SVG + '<span>Retirer ?</span>'; del.classList.add('is-armed');
          armTimer = setTimeout(function () { del.dataset.arm = ''; del.innerHTML = TRASH_SVG; del.classList.remove('is-armed'); }, 4000);
          return;
        }
        clearTimeout(armTimer);
        removeOrders(c.refs);
      });
      head.appendChild(del);
      card.appendChild(head);

      if (d) card.appendChild(statusBlock(d, c.date));

      var items = Array.isArray(c.items) ? c.items : [];
      var list = el('ul', 'oc-items');
      items.forEach(function (item) {
        var li = el('li', '');
        var url = item && (item.imageUrl || item.image || item.photoUrl || item.image_url);
        if (url) {
          var img = el('img', ''); img.src = url; img.alt = ''; img.loading = 'lazy';
          img.onerror = function () { img.replaceWith(el('span', 'oc-noimg')); };
          li.appendChild(img);
        } else li.appendChild(el('span', 'oc-noimg'));
        li.appendChild(el('span', 'oc-name', String(item.name || 'Article')));
        li.appendChild(el('span', 'oc-muted', '× ' + Math.max(1, Number(item.quantity) || 1)));
        list.appendChild(li);
      });
      if (!items.length) list.appendChild(el('li', 'oc-muted', 'Détails de cette commande non disponibles'));
      card.appendChild(list);

      if (c.amount !== null && c.amount !== undefined && Number.isFinite(Number(c.amount))) {
        var total = el('div', 'oc-total');
        total.appendChild(el('span', '', c.grouped ? 'Total regroupé' : 'Total indicatif, livraison incluse'));
        total.appendChild(el('span', 'oc-b', new Intl.NumberFormat('fr-FR').format(Number(c.amount)) + ' FCFA'));
        card.appendChild(total);
      }
      var inv = c.docs && c.docs.invoice;
      if (inv && inv.url) {
        var foot = el('div', 'oc-foot');
        if (d && d.invoicePaymentStatus) foot.appendChild(el('span', 'oc-pay ' + (d.invoicePaymentStatus === 'Payé' ? 'is-paid' : 'is-due'), 'Facture : ' + d.invoicePaymentStatus));
        var a = el('a', 'oc-doc', 'Télécharger la facture');
        a.href = inv.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        foot.appendChild(a);
        card.appendChild(foot);
      }
      historyBox.appendChild(card);
    });
    syncClearButton();
  }
  // Preuve de paiement refusée ou jamais arrivée : le client en envoie une ici, sans avoir à contacter la boutique.
  function lireCapture(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var r = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * r)); c.height = Math.max(1, Math.round(img.naturalHeight * r));
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.82).split(',')[1]);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Image illisible. Choisissez une capture d’écran JPG ou PNG.')); };
      img.src = url;
    });
  }
  var champs = 0;
  function preuve(box, d) {
    var p = d.proofRetry, montant = new Intl.NumberFormat('fr-FR').format(Number(p.amount) || 0) + ' FCFA', pay = (window.BRAND && window.BRAND.payment) || {};
    box.className += ' is-bad';
    box.appendChild(el('div', 'oc-now oc-b', p.refused ? 'Paiement non validé' : 'Capture du paiement à envoyer'));
    box.appendChild(el('div', 'oc-msg', (p.refused ? 'Nous n’avons pas pu valider votre capture. ' : 'Votre commande est enregistrée, mais votre capture ne nous est pas parvenue. ') +
      'Envoyez une capture qui montre bien le paiement de ' + montant + ' et le numéro (ID) de la transaction.'));
    var nums = [['Orange Money', pay.orangeMoney], ['MTN MoMo', pay.mtnMomo]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' : ' + String(x[1]).replace(/ /g, '\u00a0'); }).join(' · ');
    if (nums) box.appendChild(el('div', 'oc-msg oc-nums', 'Pas encore payé ? ' + nums));
    var id = 'preuve-' + (++champs), lab = el('label', 'oc-envoi', p.refused ? 'Envoyer une nouvelle capture' : 'Envoyer ma capture'), input = el('input', 'oc-fichier'), info = el('div', 'oc-msg');
    lab.htmlFor = id; input.type = 'file'; input.id = id; input.accept = 'image/*'; info.setAttribute('role', 'status');
    input.addEventListener('change', function () {
      var file = input.files && input.files[0]; if (!file) return;
      input.disabled = true; lab.classList.add('is-busy'); info.textContent = 'Envoi de la capture…';
      lireCapture(file).then(function (image) {
        return fetch('/api/payment-proof', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId: p.orderId, proofToken: p.proofToken, image: image }) });
      }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (x) { if (!r.ok || x.ok !== true) throw new Error(x.error || 'Envoi impossible. Réessayez dans un instant.'); }); })
        .then(function () { // la commande repart : preuve en cours de vérification
          delete d.proofRetry; d.feeState = 'À vérifier'; d.orderStatus = 'À confirmer'; d.stage = 'En attente de confirmation';
          renderRecentHistory();
        }).catch(function (e) { input.disabled = false; input.value = ''; lab.classList.remove('is-busy'); info.textContent = e.message || 'Erreur de connexion. Réessayez.'; });
    });
    box.appendChild(input); box.appendChild(lab); box.appendChild(info);
  }
  // Bloc d'état : l'étape en cours en grand, une barre à 6 segments, le détail à la demande.
  var openSteps = {};
  function statusBlock(d, orderDate) {
    var box = el('div', 'oc-status');
    var st = String(d.orderStatus || '').trim();
    if (d.proofRetry) { preuve(box, d); return box; }
    var bad = st === 'Annulée' ? 'Commande annulée' : st === 'Rejetée' || d.stage === 'Rejetée' ? 'Commande rejetée'
      : d.deliveryStatus === 'Retournée' || d.receipt === 'Retournée' ? 'Commande retournée'
      : d.deliveryStatus === 'Échec' ? 'Livraison non aboutie' : '';
    if (bad) {
      box.className += ' is-bad';
      box.appendChild(el('div', 'oc-now oc-b', bad));
      box.appendChild(el('div', 'oc-msg', 'Contactez-nous' + SUR_WA + ' pour la suite.'));
      return box;
    }
    var idx = stepIndex(d);
    var MSG = ['Votre commande a bien été enregistrée.', 'Les frais de livraison sont validés.', 'Votre commande est confirmée.', 'Nous préparons votre colis.', 'Votre colis est en route.', 'Merci pour votre commande !'];
    var msgText = MSG[idx];
    if (idx === 0 && d.feeState === 'À vérifier') msgText = 'Preuve de paiement reçue, vérification en cours.';
    if (idx === 0 && d.feeState === 'Échoué') msgText = 'Preuve de paiement non validée : contactez-nous' + SUR_WA + '.';
    box.appendChild(el('div', 'oc-now oc-b', STEPS[idx]));
    box.appendChild(el('div', 'oc-msg', msgText));
    var bar = el('div', 'oc-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', 'Étape ' + (idx + 1) + ' sur 6');
    STEPS.forEach(function (_, i) { bar.appendChild(el('i', i <= idx ? 'on' : '')); });
    box.appendChild(bar);
    var meta = el('div', 'oc-meta');
    meta.appendChild(el('span', '', 'Étape ' + (idx + 1) + ' sur 6'));
    box.appendChild(meta);
    // La suite est annoncée par une phrase au futur : elle ne peut pas être prise pour l'étape en cours.
    var suite = SUITE[idx];
    if (idx === 0 && d.feeState === 'À vérifier') suite = 'Dès que votre paiement est validé, nous confirmerons votre commande.';
    if (idx === 0 && d.feeState === 'Échoué') suite = '';
    if (suite) {
      var next = el('div', 'oc-next');
      next.appendChild(el('span', 'oc-b', 'Et après ? '));
      next.appendChild(document.createTextNode(suite));
      box.appendChild(next);
    }
    var more = el('details', 'oc-more');
    var key = String(d.reference || '');
    more.open = openSteps[key] === true;   // replié : le client l'ouvre s'il veut le détail
    more.addEventListener('toggle', function () { openSteps[key] = more.open; });
    more.appendChild(el('summary', '', 'Voir l’historique'));
    var ol = el('ol', '');
    var dates = [orderDate || d.date, '', d.confirmedAt, d.preparingAt, d.deliveringAt, d.deliveredAt];
    STEPS.forEach(function (label, i) {
      var li = el('li', (i <= idx ? 'on' : '') + (i === idx ? ' now' : ''));
      li.appendChild(el('span', '', i <= idx ? label : A_FAIRE[i]));
      if (i <= idx && dates[i]) li.appendChild(el('small', '', fmtDate(dates[i])));
      ol.appendChild(li);
    });
    more.appendChild(ol);
    box.appendChild(more);
    return box;
  }
  // Suppression des commandes récentes mémorisées sur cet appareil (localStorage « cs_orders_v1 »).
  function removeOrders(refs) {
    var set = {};
    (refs || []).forEach(function (r) { set[String(r).toUpperCase()] = true; });
    try {
      var saved = JSON.parse(localStorage.getItem('cs_orders_v1') || '[]');
      if (Array.isArray(saved)) {
        saved = saved.filter(function (o) { return !(o && set[String(o.ref).toUpperCase()]); });
        localStorage.setItem('cs_orders_v1', JSON.stringify(saved));
      }
    } catch (e) {}
    recentOrders = recentOrders.filter(function (o) { return !set[String(o.ref).toUpperCase()]; });
    renderRecentHistory();
  }
  function syncClearButton() {
    var b = document.getElementById('history-clear');
    if (!b) return;
    b.hidden = !recentOrders.length;
    b.dataset.arm = '';
    b.innerHTML = TRASH_SVG;
    b.classList.remove('is-armed');
  }
  (function () {
    var b = document.getElementById('history-clear');
    if (!b) return;
    var t = null;
    b.addEventListener('click', function () {
      if (!b.dataset.arm) {
        b.dataset.arm = '1'; b.innerHTML = TRASH_SVG + '<span>Tout supprimer ?</span>'; b.classList.add('is-armed');
        t = setTimeout(function () { b.dataset.arm = ''; b.innerHTML = TRASH_SVG; b.classList.remove('is-armed'); }, 4000);
        return;
      }
      clearTimeout(t);
      try { localStorage.setItem('cs_orders_v1', '[]'); } catch (e) {}
      recentOrders = [];
      renderRecentHistory();
    });
  })();
  try {
    var savedOrders = JSON.parse(localStorage.getItem('cs_orders_v1') || '[]');
    recentOrders = Array.isArray(savedOrders) ? savedOrders.filter(function (o) { return o && /^[A-Za-z0-9-]{6,60}$/.test(o.ref || ''); }).slice(0, 10) : [];
  } catch (e) { recentOrders = []; }
  renderRecentHistory();
  loadStatuses();
  // Les anciennes commandes peuvent ne pas avoir conservé la photo : on la récupère du catalogue.
  if (recentOrders.some(function (o) { return Array.isArray(o.items) && o.items.some(function (i) { return i && !(i.imageUrl || i.image || i.photoUrl || i.image_url); }); })) {
    fetch('/api/catalogue', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : Promise.reject(); }).then(function (data) {
      var byName = {};
      (data.products || []).forEach(function (p) { if (p && p.name && p.imageUrl) byName[String(p.name).toLowerCase()] = p.imageUrl; });
      recentOrders.forEach(function (o) { (o.items || []).forEach(function (i) { if (i && !(i.imageUrl || i.image || i.photoUrl || i.image_url)) i.imageUrl = byName[String(i.name || '').toLowerCase()] || ''; }); });
      renderRecentHistory();
    }).catch(function () {});
  }
  // Retrouver une commande passée sur un autre appareil : bouton sous la liste, le formulaire s'ouvre à la demande.
  var wrap = document.querySelector('.track-form-wrap');
  function ouvrirRecherche(focus) {
    document.body.classList.add('ns-cherche'); wrap.hidden = false; opener.hidden = true;
    if (focus) { wrap.scrollIntoView({ behavior: 'smooth', block: 'start' }); document.getElementById(parRef ? 'ref' : 'nom').focus({ preventScroll: true }); }
  }
  // Deux façons de chercher : nom + numéro (par défaut), ou référence + 4 derniers chiffres (détail complet).
  var parRef = false, formMsg = document.getElementById('ns-form-msg'), trouve = document.getElementById('ns-trouve');
  function choisirMode(ref) {
    parRef = ref;
    document.getElementById('mode-ref').hidden = !ref; document.getElementById('mode-tel').hidden = ref;
    document.getElementById('ns-mode').textContent = ref ? 'Je n’ai pas ma référence' : 'J’ai ma référence';
    wrap.querySelector('.lead').textContent = ref ? 'Entrez la référence et les quatre derniers chiffres du téléphone de la commande.' : 'Entrez le nom et le numéro de téléphone donnés lors de la commande.';
    formMsg.textContent = ''; trouve.textContent = '';
  }
  document.getElementById('ns-mode').addEventListener('click', function () { choisirMode(!parRef); });
  function chercherParTel() {
    var nom = document.getElementById('nom').value.trim(), tel = document.getElementById('tel').value.replace(/\D/g, '');
    formMsg.textContent = ''; trouve.textContent = '';
    if (!nom || tel.length < 9) { formMsg.textContent = 'Saisissez votre nom et votre numéro complet (9 chiffres).'; return; }
    btn.disabled = true;
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: nom, phone: tel }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok !== true) throw new Error(d.error || 'Suivi indisponible.'); return d; }); })
      .then(function (d) {
        d.orders.forEach(function (o) {
          var card = el('article', 'oc'), head = el('div', 'oc-head'), id = el('div', 'oc-id');
          id.appendChild(el('span', 'oc-ref', 'Commande du ' + fmtDate(String(o.date || '').slice(0, 10))));
          id.appendChild(el('span', 'oc-muted', o.reference));
          head.appendChild(id); card.appendChild(head);
          card.appendChild(statusBlock(o, o.date));
          if (o.total !== null) {
            var total = el('div', 'oc-total');
            total.appendChild(el('span', '', 'Total, livraison incluse'));
            total.appendChild(el('span', 'oc-b', new Intl.NumberFormat('fr-FR').format(o.total) + ' FCFA'));
            card.appendChild(total);
          }
          trouve.appendChild(card);
        });
        trouve.appendChild(el('p', 'oc-muted', 'Pour protéger vos informations, les articles et la facture s’affichent seulement avec la référence complète.'));
        trouve.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
      .catch(function (err) { formMsg.textContent = err.message || 'Erreur de connexion. Réessayez.'; })
      .then(function () { btn.disabled = false; });
  }
  var opener = el('button', '', 'Retrouver une commande');
  opener.type = 'button'; opener.id = 'ns-retrouver';
  if (wrap) { wrap.parentNode.insertBefore(opener, wrap); opener.addEventListener('click', function () { ouvrirRecherche(true); }); }
  // Étapes pas encore atteintes : ce qui reste à faire, et non un résultat déjà obtenu.
  var A_FAIRE = ['', 'Vérification du paiement des frais', 'Confirmation de la commande', 'Préparation du colis', 'Départ du colis', 'Remise du colis'];
  var SUITE = ['Nous allons vérifier votre commande, puis la confirmer.', 'Nous allons confirmer votre commande.', 'Nous allons préparer votre colis.', 'Votre colis partira en livraison.', 'Vous allez recevoir votre colis.', ''];
  var STEPS = ['Commande reçue', 'Frais de livraison vérifiés', 'Commande confirmée', 'En préparation', 'En cours de livraison', 'Livrée'];

  // Pré-remplissage depuis /suivi?ref=CS-...
  var autoRun = false;
  try {
    var q = new URLSearchParams(location.search).get('ref');
    if (q) {
      q = q.slice(0, 60);
      document.getElementById('ref').value = q;
      // Commande passée depuis cet appareil : on retrouve les 4 chiffres mémorisés et on lance le suivi.
      var saved = JSON.parse(localStorage.getItem('cs_orders_v1') || '[]');
      var hit = Array.isArray(saved) && saved.filter(function (o) { return o && String(o.ref).toUpperCase() === q.toUpperCase() && /^\d{4}$/.test(o.last4 || ''); })[0];
      if (hit) { document.getElementById('ph').value = hit.last4; autoRun = true; }
    }
  } catch (e) {}

  // Comparaison tolérante : sans accents, sans majuscules, sans espaces en trop.
  function normTxt(v) {
    var t = String(v == null ? '' : v);
    try { t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) {}
    return t.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function stepIndex(d) {
    // 1) Source de vérité : « Étape de suivi » (COMMANDES), calculée par Airtable pour le site.
    //    Valeurs : En attente de confirmation / Paiement confirmé / En préparation /
    //    En cours de livraison / Livrée (Annulée et Rejetée sont traitées dans render()).
    var stg = normTxt(d.stage);
    var feeOk = normTxt(d.feeState) === 'confirme';
    if (stg === 'livree') return 5;
    if (stg === 'en cours de livraison') return 4;
    if (stg === 'en preparation') return 3;
    if (stg === 'paiement confirme') return 2;
    if (stg === 'en attente de confirmation') return feeOk ? 1 : 0;

    // 2) Repli (ancienne réponse sans « stage ») : statut de commande Airtable.
    var st = normTxt(d.orderStatus);
    if (st === 'terminee' || st === 'termine' || st === 'livree') return 5;
    if (st === 'en cours de livraison') return 4;
    if (st === 'en preparation') return 3;
    if (st === 'confirmee' || st === 'confirme') return 2;
    return feeOk ? 1 : 0;
  }

  function fmtDate(v) {
    if (!v) return '';
    var dt = new Date(v);
    if (isNaN(dt.getTime())) return '';
    var hasTime = String(v).length > 10;
    var o = { day: 'numeric', month: 'long', year: 'numeric', timeZone: hasTime ? 'Africa/Douala' : 'UTC' };
    if (hasTime) { o.hour = '2-digit'; o.minute = '2-digit'; }
    try { return dt.toLocaleString('fr-FR', o); } catch (e) { return ''; }
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  function render(d) {
    result.textContent = '';
    var group = d && d.deliveryGroup && Array.isArray(d.deliveryGroup.references) && d.deliveryGroup.references.length > 1
      ? d.deliveryGroup : null;
    var view = group && group.status ? Object.assign({}, d, group.status) : d;
    var refs = group ? group.references : [d.reference];
    result.appendChild(el('div', 'ref', group ? 'Livraison regroupée : ' + refs.length + ' commandes livrées ensemble' : 'Commande ' + d.reference));

    if (view.orderStatus === 'Rejetée' || view.stage === 'Rejetée') {
      result.appendChild(el('div', 'note cancel', 'Cette commande n’a pas pu être acceptée. Contactez-nous' + SUR_WA + ' pour en savoir plus.'));
      return;
    }
    if (view.orderStatus === 'Annulée') {
      result.appendChild(el('div', 'note cancel', 'Cette commande a été annulée. Contactez-nous' + SUR_WA + ' si vous avez une question.'));
      return;
    }
    if (view.deliveryStatus === 'Retournée' || view.receipt === 'Retournée') {
      result.appendChild(el('div', 'note cancel', 'Cette commande a été retournée. Contactez-nous' + SUR_WA + ' pour la suite.'));
      return;
    }
    if (view.deliveryStatus === 'Échec') {
      result.appendChild(el('div', 'note cancel', 'La livraison n’a pas abouti. Nous vous contactons pour convenir d’une nouvelle tentative.'));
      return;
    }

    if (group) {
      var groupedBox = el('section', 'grouped-delivery');
      var groupedTitle = el('h3', '', 'Livraison regroupée (' + refs.length + ' commandes)');
      groupedBox.appendChild(groupedTitle);
      groupedBox.appendChild(el('p', 'grouped-note', 'Ces commandes sont livrées ensemble (même client, même jour, même adresse). L’étape affichée plus bas est celle de la commande la moins avancée du groupe.'));
      var ordersList = el('ul', 'grouped-orders');
      var known = Array.isArray(d.orders) ? d.orders : [];
      refs.forEach(function (r) {
        var found = known.filter(function (x) { return String(x.reference).toUpperCase() === String(r).toUpperCase(); })[0] || {};
        var li = el('li', '');
        li.appendChild(el('span', 'go-ref', r));
        if (String(r).toUpperCase() === String(d.reference).toUpperCase()) li.appendChild(el('span', 'go-here', 'recherchée'));
        var n = Array.isArray(found.items) ? found.items.reduce(function (s, it) { return s + Math.max(1, Number(it.quantity) || 1); }, 0) : 0;
        var bits = [found.orderStatus || '', n ? n + ' article' + (n > 1 ? 's' : '') : ''].filter(Boolean).join(' · ');
        if (bits) li.appendChild(el('span', 'go-state', bits));
        ordersList.appendChild(li);
      });
      groupedBox.appendChild(ordersList);
      groupedBox.appendChild(el('h3', '', 'Contenu total de la livraison'));
      var itemsList = el('ul', 'grouped-items');
      (group.items || []).forEach(function (item) {
        var quantity = Math.max(1, Number(item.quantity) || 1);
        itemsList.appendChild(el('li', '', String(item.name || 'Article') + ' × ' + quantity));
      });
      if (itemsList.children.length) groupedBox.appendChild(itemsList);
      var total = Number(group.total);
      if (Number.isFinite(total)) {
        groupedBox.appendChild(el('p', 'grouped-total', 'Montant indicatif (livraison incluse) : ' +
          new Intl.NumberFormat('fr-FR').format(total) + ' FCFA'));
      }
      var docs = group.documents || {};
      if (view.invoicePaymentStatus) groupedBox.appendChild(el('p', 'invoice-payment-state ' + (view.invoicePaymentStatus === 'Payé' ? 'is-paid' : 'is-due'), 'Statut de la facture : ' + view.invoicePaymentStatus));
      [['deliverySheet', 'Télécharger la fiche de livraison'], ['invoice', 'Télécharger la facture']].forEach(function (entry) {
        var doc = docs[entry[0]];
        if (doc && doc.url) {
          var link = el('a', 'grouped-document', entry[1]);
          link.href = doc.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          groupedBox.appendChild(link);
        }
      });
      result.appendChild(groupedBox);
    }

    if (!group && d.documents) {
      var dl = el('div', 'doc-links');
      if (d.invoicePaymentStatus) dl.appendChild(el('span', 'invoice-payment-state ' + (d.invoicePaymentStatus === 'Payé' ? 'is-paid' : 'is-due'), 'Statut de la facture : ' + d.invoicePaymentStatus));
      [['deliverySheet', 'Télécharger la fiche de livraison'], ['invoice', 'Télécharger la facture']].forEach(function (entry) {
        var doc = d.documents[entry[0]];
        if (doc && doc.url) { var l = el('a', 'grouped-document', entry[1]); l.href = doc.url; l.target = '_blank'; l.rel = 'noopener noreferrer'; dl.appendChild(l); }
      });
      if (dl.children.length) result.appendChild(dl);
    }

    var idx = stepIndex(view);
    try { var sp = document.querySelector('.status-panel'); if (sp && sp.scrollIntoView) setTimeout(function () { sp.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); } catch (e) {}
    // Frise de suivi : pastilles vertes cochées pour les étapes atteintes, puis détail par section.
    var SHORT = ['Reçue', 'Frais vérifiés', 'Confirmée', 'Préparation', 'En livraison', 'Livrée'];
    var stepper = el('ol', 'tl-stepper');
    STEPS.forEach(function (label, i) {
      var reached = i <= idx;
      var li = el('li', 'tl-step ' + (reached ? 'done' : 'pending') + (i === idx && idx < 5 ? ' now' : ''));
      if (i === idx) li.setAttribute('aria-current', 'step');
      var dot = el('span', 'tl-dot');
      dot.appendChild(el('span', 'tl-in', reached ? '✓' : ''));
      li.appendChild(dot);
      var lab = el('span', 'tl-label');
      lab.appendChild(el('span', 'tl-full', label));
      lab.appendChild(el('span', 'tl-short', SHORT[i]));
      li.appendChild(lab);
      stepper.appendChild(li);
    });
    result.appendChild(stepper);

    var DONE_MSG = ['Votre commande a bien été enregistrée', 'Les frais de livraison sont validés', 'Votre commande est confirmée', 'Votre commande est en cours de préparation', 'Votre colis est parti en livraison', 'Votre commande a été livrée'];
    var WAIT_MSG = ['', 'En attente du paiement des frais de livraison', 'En attente de confirmation', 'À venir', 'À venir', 'À venir'];
    var SECTIONS = [
      { title: 'Commande', color: '#ff624c', steps: [0, 1] },
      { title: 'Préparation', color: '#ff624c', steps: [2, 3] },
      { title: 'Livraison', color: '#ff624c', steps: [4, 5] }
    ];
    SECTIONS.forEach(function (sec) {
      var box = el('section', 'tl-sec');
      var h = el('h3', '', sec.title);
      h.style.borderLeftColor = sec.color;
      box.appendChild(h);
      sec.steps.forEach(function (i) {
        var reached = i <= idx;
        var row = el('div', 'tl-row ' + (reached ? 'done' : 'pending'));
        row.appendChild(el('span', 'tl-name', STEPS[i]));
        var stepDates = [group && group.date ? group.date : d.date, '', view.confirmedAt, view.preparingAt, view.deliveringAt, view.deliveredAt];
        row.appendChild(el('span', 'tl-date', reached ? fmtDate(stepDates[i]) : ''));
        var m = reached ? DONE_MSG[i] : WAIT_MSG[i];
        if (i === 1 && !reached) {
          if (view.feeState === 'À vérifier') m = 'Preuve de paiement reçue, vérification en cours';
          else if (view.feeState === 'Échoué') m = 'Preuve non validée : contactez-nous' + SUR_WA;
        }
        row.appendChild(el('span', 'tl-msg', m));
        box.appendChild(row);
      });
      if (sec.steps.indexOf(5) !== -1 && idx === 5) box.appendChild(el('p', 'tl-final', 'Votre commande a bien été livrée.'));
      result.appendChild(box);
    });
    var note = null;
    if (view.feeState === 'À vérifier') note = 'Votre preuve de paiement des frais est bien reçue. Nous la vérifions.';
    else if (view.feeState === 'Échoué') note = 'Votre preuve de paiement n’a pas pu être validée. Contactez-nous' + SUR_WA + '.';
    else if (idx === 1) note = 'Frais validés. Votre commande sera confirmée dès que le stock est réservé.';
    else if (idx === 5) note = 'Merci pour votre commande !';
    if (note) result.appendChild(el('div', 'note', note));
  }

  // Commande retrouvée : elle rejoint la liste (même présentation que les autres) et reste sur cet appareil.
  function ajouter(d, last4) {
    var ref = String(d.reference || '');
    (d.orders || [d]).forEach(function (x) { if (x && x.reference) statusByRef[String(x.reference).toUpperCase()] = x; });
    statusByRef[ref.toUpperCase()] = d;
    var entry = { ref: ref, last4: last4, at: Date.parse(d.date) || Date.now(), amount: d.total, items: d.items || [] };
    recentOrders = [entry].concat(recentOrders.filter(function (o) { return String(o.ref).toUpperCase() !== ref.toUpperCase(); })).slice(0, 10);
    try { localStorage.setItem('cs_orders_v1', JSON.stringify(recentOrders)); } catch (e) {}
    result.textContent = '';
    renderRecentHistory();
    document.body.classList.remove('ns-cherche'); if (wrap) { wrap.hidden = true; opener.hidden = false; }
    historyBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function lookupOrder(reference, phone) {
    formMsg.textContent = ''; msg.textContent = '';
    result.textContent = '';
    if (!reference || !/^\d{4}$/.test(phone)) { formMsg.textContent = 'Saisissez la référence et exactement 4 chiffres.'; return; }
    btn.disabled = true;
    result.appendChild(el('div', 'note', 'Récupération de l’état de la commande…'));
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reference: reference, phone: phone }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; }); })
      .then(function (x) { if (!x.ok || x.data.ok !== true) throw new Error(x.data.error || 'Suivi indisponible.'); ajouter(x.data, phone); })
      .catch(function (err) { result.textContent = ''; formMsg.textContent = err.message || 'Erreur de connexion. Réessayez.'; })
      .then(function () { btn.disabled = false; });
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!parRef) { chercherParTel(); return; }
    var reference = document.getElementById('ref').value.trim();
    var phone = document.getElementById('ph').value.replace(/\D/g, '');
    lookupOrder(reference, phone);
  });
  if (wrap && document.getElementById('ref').value && !autoRun) { choisirMode(true); ouvrirRecherche(false); }
  if (autoRun) { lookupOrder(document.getElementById('ref').value.trim(), document.getElementById('ph').value); } else if (document.getElementById('ref').value && selectedBox) { selectedBox.textContent = 'Référence chargée. Complétez les quatre derniers chiffres du téléphone dans le formulaire en bas de page.'; }
})();
