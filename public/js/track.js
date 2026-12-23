(function () {
  'use strict';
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
  var MINI_SHORT = ['Reçue', 'Frais\nvérifiés', 'Confirmée', 'En\npréparation', 'En\nlivraison', 'Livrée'];
  var MINI_FULL = ['Commande reçue', 'Frais vérifiés', 'Confirmée', 'En préparation', 'En livraison', 'Livrée'];
  function miniTracker(ref) { return miniTrackerFor(statusByRef[String(ref || '').toUpperCase()]); }
  function miniTrackerFor(d) {
    if (!d) return null;
    var box = document.createElement('div');
    box.className = 'mini-track';
    var st = String(d.orderStatus || '').trim();
    var bad = st === 'Annulée' ? 'Commande annulée' : st === 'Rejetée' ? 'Commande rejetée'
      : (d.deliveryStatus === 'Retournée' ? 'Commande retournée' : (d.deliveryStatus === 'Échec' ? 'Livraison non aboutie' : ''));
    if (bad) { var c = document.createElement('div'); c.className = 'mini-foot cancel'; c.textContent = bad; box.appendChild(c); return box; }
    var idx = stepIndex(d);
    var ol = document.createElement('ol');
    ol.className = 'mini-stepper';
    MINI_SHORT.forEach(function (label, i) {
      var li = document.createElement('li');
      li.className = 'mini-step ' + (i <= idx ? 'done' : 'pending') + (i === idx ? ' now' : '');
      var lab = document.createElement('span'); lab.className = 'mini-lab'; lab.textContent = label;
      var dot = document.createElement('span'); dot.className = 'mini-dot'; dot.textContent = i <= idx ? '✓' : '';
      li.appendChild(lab); li.appendChild(dot); ol.appendChild(li);
    });
    box.appendChild(ol);
    var foot = document.createElement('div'); foot.className = 'mini-foot';
    foot.textContent = 'Étape ' + (idx + 1) + '/6 · ' + MINI_FULL[idx];
    box.appendChild(foot);
    return box;
  }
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
        cards.push({ order: first, refs: g.references, items: g.items || o.items || [], amount: g.total, docs: g.documents || {}, data: Object.assign({}, d, g.status || {}), grouped: true });
      } else {
        cards.push({ order: o, refs: [o.ref], items: o.items || [], amount: o.amount, docs: (d && d.documents) || {}, data: d, grouped: false });
      }
    });
    cards.forEach(function (c, index) {
      var o = c.order;
      var link = document.createElement('button');
      link.type = 'button';
      link.className = 'history-item';
      link.setAttribute('aria-pressed', 'false');
      link.addEventListener('click', function () { selectRecentOrder(o, link); });
      var orderItems = Array.isArray(c.items) ? c.items : [];
      var thumbs = document.createElement('div');
      thumbs.className = 'history-thumbs';
      var visibleItems = orderItems.slice(0, 3);
      if (visibleItems.length) {
        visibleItems.forEach(function (item) {
          var imageUrl = item && (item.imageUrl || item.image || item.photoUrl || item.image_url);
          if (imageUrl) {
            var img = document.createElement('img');
            img.className = 'history-thumb';
            img.src = imageUrl;
            img.alt = item.name ? 'Photo de ' + item.name : 'Article commandé';
            img.loading = 'lazy';
            img.onerror = function () { img.replaceWith(makeImagePlaceholder()); };
            thumbs.appendChild(img);
          } else { thumbs.appendChild(makeImagePlaceholder()); }
        });
        if (orderItems.length > 3) {
          var more = document.createElement('span');
          more.className = 'history-thumb-more';
          more.textContent = '+' + (orderItems.length - 3);
          thumbs.appendChild(more);
        }
      } else { thumbs.appendChild(makeImagePlaceholder()); }
      link.appendChild(thumbs);
      var copy = document.createElement('div');
      copy.className = 'history-copy';
      var title = document.createElement('strong');
      if (c.grouped) {
        var refsBox = document.createElement('span');
        refsBox.className = 'grp-refs';
        var badge = document.createElement('span');
        badge.className = 'grp-badge';
        badge.textContent = 'Livraison regroupée · ' + c.refs.length + ' commandes';
        title.appendChild(badge);
        c.refs.forEach(function (r) { var b = document.createElement('b'); b.textContent = r; refsBox.appendChild(b); });
        title.appendChild(refsBox);
      } else {
        title.appendChild(document.createTextNode('Commande récente ' + (index + 1)));
        var refSpan = document.createElement('span'); refSpan.className = 'ref-nw'; refSpan.textContent = o.ref; title.appendChild(refSpan);
      }
      var date = document.createElement('span');
      date.textContent = new Date(Number(o.at) || Date.now()).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
      copy.appendChild(title);
      copy.appendChild(date);
      var details = document.createElement('span');
      details.textContent = orderItems.length
        ? orderItems.map(function (item) { return String(item.name || 'Article') + ' × ' + Math.max(1, Number(item.quantity) || 1); }).join(' · ')
        : 'Détails de cette commande non disponibles';
      copy.appendChild(details);
      if (c.amount !== null && c.amount !== undefined && Number.isFinite(Number(c.amount))) {
        var amount = document.createElement('span');
        amount.className = 'hist-total';
        amount.textContent = (c.grouped ? 'Total regroupé : ' : 'Montant indicatif (livraison incluse) : ') + new Intl.NumberFormat('fr-FR').format(Number(c.amount)) + ' FCFA';
        copy.appendChild(amount);
      }
      link.appendChild(copy);
      var mini = c.grouped ? miniTrackerFor(c.data) : miniTracker(o.ref);
      if (mini) link.appendChild(mini);
      // Facture disponible directement dans la liste.
      var inv = c.docs && c.docs.invoice;
      if (inv && inv.url) {
        var wrap = document.createElement('div');
        wrap.className = 'history-doc-row';
        wrap.style.gridColumn = '1/-1';
        var a = document.createElement('a');
        a.className = 'hist-doc'; a.href = inv.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = 'Télécharger la facture';
        a.addEventListener('click', function (ev) { ev.stopPropagation(); });
        wrap.appendChild(a);
        if (c.data && c.data.invoicePaymentStatus) {
          var invoiceState = document.createElement('span');
          invoiceState.className = 'invoice-payment-state ' + (c.data.invoicePaymentStatus === 'Payé' ? 'is-paid' : 'is-due');
          invoiceState.textContent = 'Facture : ' + c.data.invoicePaymentStatus;
          wrap.appendChild(invoiceState);
        }
        link.appendChild(wrap);
      }
      // Carte + bouton « Supprimer » (supprime seulement l'entrée de cet appareil, pas la commande elle-même).
      var cardWrap = document.createElement('div');
      cardWrap.className = 'history-card';
      cardWrap.appendChild(link);
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'history-del';
      del.innerHTML = TRASH_SVG;
      del.setAttribute('aria-label', 'Supprimer cette commande de la liste');
      del.title = 'Supprimer cette commande';
      var armTimer = null;
      del.addEventListener('click', function () {
        if (!del.dataset.arm) {
          del.dataset.arm = '1';
          del.innerHTML = TRASH_SVG + '<span>Confirmer ?</span>';
          del.classList.add('is-armed');
          armTimer = setTimeout(function () { del.dataset.arm = ''; del.innerHTML = TRASH_SVG; del.classList.remove('is-armed'); }, 4000);
          return;
        }
        clearTimeout(armTimer);
        removeOrders(c.refs);
      });
      cardWrap.appendChild(del);
      historyBox.appendChild(cardWrap);
    });
    syncClearButton();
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
  function selectRecentOrder(order, button) {
    Array.prototype.forEach.call(historyBox.querySelectorAll('.history-item'), function (item) { item.setAttribute('aria-pressed', item === button ? 'true' : 'false'); });
    // La sélection d'une commande récente lance son suivi directement.
    // Le formulaire du bas reste indépendant pour une recherche manuelle.
    msg.textContent = '';
    result.textContent = '';
    if (selectedBox) {
      selectedBox.className = 'selected-order';
      selectedBox.textContent = '';
      var first = (order.items || [])[0] || {};
      var imageUrl = first.imageUrl || first.image || first.photoUrl || first.image_url;
      if (imageUrl) { var photo = document.createElement('img'); photo.src = imageUrl; photo.alt = first.name ? 'Photo de ' + first.name : 'Article commandé'; photo.onerror = function () { photo.remove(); }; selectedBox.appendChild(photo); }
      var summary = document.createElement('div');
      var name = document.createElement('strong'); name.textContent = order.ref || 'Commande'; summary.appendChild(name);
      var desc = document.createElement('span'); desc.textContent = (order.items || []).map(function (i) { return String(i.name || 'Article') + ' × ' + Math.max(1, Number(i.quantity) || 1); }).join(' · ') || 'Détails des articles non disponibles'; summary.appendChild(desc);
      selectedBox.appendChild(summary);
    }
    if (/^\d{4}$/.test(order.last4 || '')) {
      lookupOrder(order.ref, order.last4);
    } else {
      // Cas d'une ancienne entrée locale qui ne contient pas les 4 chiffres.
      // On préremplit seulement la référence pour faciliter la recherche manuelle.
      document.getElementById('ref').value = order.ref || '';
      if (selectedBox) {
        var hint = el('div', 'note', 'Pour cette ancienne commande, saisis les quatre derniers chiffres du téléphone dans le formulaire en bas de page afin de consulter son état.');
        selectedBox.appendChild(hint);
      }
    }
  }
  function makeImagePlaceholder() {
    var box = document.createElement('div');
    box.className = 'history-thumb-placeholder';
    box.textContent = 'Photo article';
    return box;
  }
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
      result.appendChild(el('div', 'note cancel', 'Cette commande n’a pas pu être acceptée. Contactez-nous sur WhatsApp pour en savoir plus.'));
      return;
    }
    if (view.orderStatus === 'Annulée') {
      result.appendChild(el('div', 'note cancel', 'Cette commande a été annulée. Contactez-nous sur WhatsApp si vous avez une question.'));
      return;
    }
    if (view.deliveryStatus === 'Retournée' || view.receipt === 'Retournée') {
      result.appendChild(el('div', 'note cancel', 'Cette commande a été retournée. Contactez-nous sur WhatsApp pour la suite.'));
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
          else if (view.feeState === 'Échoué') m = 'Preuve non validée : contacte-nous sur WhatsApp';
        }
        row.appendChild(el('span', 'tl-msg', m));
        box.appendChild(row);
      });
      if (sec.steps.indexOf(5) !== -1 && idx === 5) box.appendChild(el('p', 'tl-final', 'Votre commande a bien été livrée.'));
      result.appendChild(box);
    });
    var note = null;
    if (view.feeState === 'À vérifier') note = 'Votre preuve de paiement des frais est bien reçue. Nous la vérifions.';
    else if (view.feeState === 'Échoué') note = 'Votre preuve de paiement n’a pas pu être validée. Contactez-nous sur WhatsApp.';
    else if (idx === 1) note = 'Frais validés. Votre commande sera confirmée dès que le stock est réservé.';
    else if (idx === 5) note = 'Merci pour votre commande !';
    if (note) result.appendChild(el('div', 'note', note));
  }

  function lookupOrder(reference, phone) {
    msg.textContent = '';
    result.textContent = '';
    if (!reference || !/^\d{4}$/.test(phone)) { msg.textContent = 'Saisissez la référence et exactement 4 chiffres.'; return; }
    btn.disabled = true;
    result.appendChild(el('div', 'note', 'Récupération de l’état de la commande…'));
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reference: reference, phone: phone }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; }); })
      .then(function (x) { if (!x.ok || x.data.ok !== true) throw new Error(x.data.error || 'Suivi indisponible.'); render(x.data); })
      .catch(function (err) { result.textContent = ''; msg.textContent = err.message || 'Erreur de connexion. Réessayez.'; })
      .then(function () { btn.disabled = false; });
  }
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var reference = document.getElementById('ref').value.trim();
    var phone = document.getElementById('ph').value.replace(/\D/g, '');
    lookupOrder(reference, phone);
  });
  if (autoRun) { lookupOrder(document.getElementById('ref').value.trim(), document.getElementById('ph').value); } else if (document.getElementById('ref').value && selectedBox) { selectedBox.textContent = 'Référence chargée. Complète les quatre derniers chiffres du téléphone dans le formulaire en bas de page.'; }
})();
