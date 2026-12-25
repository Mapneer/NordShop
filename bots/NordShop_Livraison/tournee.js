'use strict';
// « 🧭 Ma tournée » : un client à la fois, le suivant arrive tout seul. « 👥 Répartir » : partage les livraisons entre livreurs.
// Le calcul est dans lib/tournee.js ; les écritures Airtable passent par les fonctions du bot Livraison (reçues dans « io »).
const { grouper, ordonner, repartir, choisirLivreur } = require('../../lib/tournee');

module.exports = io => {
  const { telegram, airtable, clean, formatFcfa, can, seesAll, sameName, TABLES, F, LIVREUR } = io;
  const JOUR_MS = 14 * 3600 * 1000;
  // Mémoire de la tournée ouverte (perdue au redémarrage du serveur : il suffit de rappuyer sur « Ma tournée »).
  const tournees = new Map();
  const cle = (chatId, userId) => `${chatId}:${userId}`;
  function etat(chatId, userId) {
    const k = cle(chatId, userId); let t = tournees.get(k);
    if (!t || Date.now() - t.depuis > JOUR_MS) { t = { depuis: Date.now(), active: false, sautes: new Set(), derniere: null, faits: 0, recu: 0 }; tournees.set(k, t); }
    return t;
  }
  const sujet = threadId => (threadId ? { message_thread_id: threadId } : {});
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
  const sansLivreur = item => !item.livreur || item.livreur === 'Aucun';
  const aLivrer = item => ['En attente', 'En cours de livraison'].includes(item.delivStatus);

  async function mesArrets(actor, t) {
    const items = (await io.loadDeliveryBoard()).items.filter(aLivrer);
    // Le propriétaire (ou un responsable) fait les commandes à son nom et celles qui n'ont pas de livreur, jamais celles des autres.
    const miens = items.filter(item => (actor.name && sameName(item.livreur, actor.name)) || (seesAll(actor) && sansLivreur(item)));
    const tous = grouper(miens);
    const sautes = tous.filter(a => t.sautes.has(a.id)); const reste = tous.filter(a => !t.sautes.has(a.id));
    return [...ordonner(reste, t.derniere), ...sautes];
  }
  const lieu = a => clean(a.repere, 120) || 'repère non précisé';
  const totalDu = l => l.reduce((s, a) => s + (a.du || 0), 0);
  const montant = a => (a.du === null ? '⚠️ montant à vérifier' : a.du > 0 ? formatFcfa(a.du) : 'déjà payé');

  // Vue d'ensemble : la liste du jour et un seul bouton.
  async function ouvrir(chatId, actor, userId, threadId) {
    const t = etat(chatId, userId); const l = await mesArrets(actor, t);
    if (!l.length) {
      const fin = t.faits ? `🎉 Tournée terminée : ${pl(t.faits, 'client')} livré${t.faits > 1 ? 's' : ''}, ${formatFcfa(t.recu)} reçus.\nPense à remettre l’argent.` : '🧭 Aucune livraison pour toi en ce moment.';
      Object.assign(t, { active: false });
      await telegram('sendMessage', { chat_id: chatId, text: fin, ...sujet(threadId) }); return;
    }
    const lignes = [`🧭 MA TOURNÉE · ${pl(l.length, 'client')}`, `💰 À encaisser : ${formatFcfa(totalDu(l))}`, ''];
    l.slice(0, 40).forEach((a, i) => lignes.push(`${i + 1}. ${clean(a.client, 40)} · ${clean(lieu(a), 40)} · ${montant(a)}`));
    if (l.length > 40) lignes.push(`… et ${l.length - 40} de plus`);
    const sansGps = l.filter(a => a.lat === null).length;
    if (sansGps) lignes.push('', `📍 ${pl(sansGps, 'client')} sans position GPS, en fin de liste : il faudra appeler.`);
    await telegram('sendMessage', { chat_id: chatId, text: lignes.join('\n').slice(0, 3900), reply_markup: { inline_keyboard: [[{ text: t.active ? '▶️ Continuer' : '▶️ Démarrer ma tournée', callback_data: 'T:d' }], [{ text: '🗺️ Ma carte KML (MAPS.ME)', callback_data: 'T:k' }]] }, ...sujet(threadId) });
  }

  function boutons(a) {
    const rangs = [];
    if (a.lat !== null) rangs.push([{ text: '🧭 Y aller', url: `https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}&travelmode=driving&dir_action=navigate` }]);
    if (a.du !== null) rangs.push([{ text: a.du > 0 ? `✅ Livré · ${formatFcfa(a.du)} reçus` : '✅ Livré (déjà payé)', callback_data: `T:v:${a.id}` }]);
    const bas = [];
    if (a.tel) bas.push({ text: '💬 WhatsApp', url: `https://wa.me/${a.tel}` });
    if (a.du > 0) bas.push({ text: '✏️ Autre montant', callback_data: `T:a:${a.id}` });
    if (bas.length) rangs.push(bas);
    rangs.push([{ text: '⏭ Plus tard', callback_data: `T:n:${a.id}` }, { text: '📋 Ma liste', callback_data: 'T:l' }], [{ text: '📄 Fiche', callback_data: `f:${a.id}` }, { text: '🗺️ Ma carte KML (MAPS.ME)', callback_data: 'T:k' }]);
    return { inline_keyboard: rangs };
  }
  function fiche(a, reste) {
    const lignes = [`🧭 CLIENT SUIVANT · encore ${reste}`, '', `👤 ${clean(a.client, 80)}`, a.tel ? `📞 +${a.tel}` : '📞 pas de numéro', `📍 ${lieu(a)}`];
    if (a.lat === null) lignes.push('⚠️ Pas de position GPS : appelle le client.');
    else if (!a.precision || a.precision > 50) lignes.push(`⚠️ Position approximative${a.precision ? ` (${a.precision} m)` : ''} : appelle avant de partir.`);
    lignes.push('');
    for (const c of a.commandes) lignes.push(...(c.articles || []).map(x => `📦 ${clean(x, 120)}`));
    lignes.push('', a.du === null ? '⚠️ Montant introuvable : préviens le responsable.' : a.du > 0 ? `💰 À ENCAISSER : ${formatFcfa(a.du)}` : '💰 Déjà payé, rien à encaisser');
    return lignes.join('\n').slice(0, 3900);
  }

  // Le client affiché passe tout de suite « En cours de livraison » : le suivi du site est donc à jour sans geste en plus.
  // Retourne true si au moins une commande vient de partir (la fiche PDF est alors envoyée).
  async function partir(a) {
    let parti = false;
    for (const c of a.commandes) {
      if (c.orderStatus === 'En cours de livraison' && c.delivStatus === 'En cours de livraison') continue;
      const order = await airtable(`${TABLES.orders}/${c.orderId}?returnFieldsByFieldId=true`, 'GET');
      const delivery = await airtable(`${TABLES.deliveries}/${c.deliveryId}?returnFieldsByFieldId=true`, 'GET');
      if (!['En préparation', 'En cours de livraison'].includes(io.selectName(order.fields?.[F.orderStatus]))) continue;
      if (!['En attente', 'En cours de livraison'].includes(io.selectName(delivery.fields?.[io.DELIVERY_STATUS_FIELD]))) continue;
      await io.setOrderAndDeliveryInTransit(order, delivery, c.deliveryId);
      parti = true;
    }
    return parti;
  }
  async function suivant(chatId, actor, userId, threadId) {
    const t = etat(chatId, userId); const l = await mesArrets(actor, t);
    if (!l.length) return ouvrir(chatId, actor, userId, threadId);
    t.active = true; const a = l[0]; let note = ''; let parti = false;
    try { parti = await partir(a); } catch (error) { console.error('[TOURNEE] Départ :', a.id, error.message); note = '\n\n⚠️ Le départ n’a pas pu être enregistré. Appuie sur « Ma liste » puis « Continuer » avant de livrer.'; }
    await telegram('sendMessage', { chat_id: chatId, text: fiche(a, l.length) + note, reply_markup: boutons(a), ...sujet(threadId) });
    if (parti) io.sendDepartureSlips(chatId, a.commandes, threadId);
  }

  const verrous = new Set();
  async function clic(callback, ack, data, actor) {
    const chatId = callback.message?.chat?.id; const messageId = callback.message?.message_id; const userId = callback.from?.id;
    const threadId = callback.message?.is_topic_message ? callback.message.message_thread_id : undefined;
    const dire = (text, alerte) => ack({ callback_query_id: callback.id, text: String(text).slice(0, 190), show_alert: Boolean(alerte) });
    if (!can(actor, 'livraisons')) return dire('Cette partie ne t’est pas attribuée.', true);
    const [, action, id, somme] = /^T:([dlvanork])(?::(rec[A-Za-z0-9]{14}))?(?::(\d+))?$/.exec(data) || [];
    const t = etat(chatId, userId); const verrou = `${chatId}:${id || action}`;
    if (verrous.has(verrou)) return dire('Déjà en cours…');
    verrous.add(verrou);
    const clavier = markup => telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: markup }).catch(error => { if (!/not modified/i.test(error.message)) console.error('[TOURNEE] clavier :', error.message); });
    try {
      if (action === 'l') { await dire('Ta liste arrive.'); return await ouvrir(chatId, actor, userId, threadId); }
      if (action === 'k') { // carte hors ligne, avec les mêmes numéros que la liste
        await dire('Ta carte arrive.');
        const arrets = await mesArrets(actor, t); const infos = new Map((await io.avecClients(arrets.flatMap(a => a.commandes))).map(c => [c.orderId, c]));
        const carte = require('../../lib/carte-livraisons').carteLivraisons([], arrets.map(a => ({ ...a, commandes: a.commandes.map(c => infos.get(c.orderId) || c) })));
        return await io.envoyerCarte(chatId, carte, threadId, arrets.length ? '🗺️ Aucun de tes clients n’a donné sa position GPS.' : '🗺️ Aucune livraison pour toi en ce moment.', '🗺️ Ma tournée');
      }
      if (action === 'd') { await dire('C’est parti.'); await clavier({ inline_keyboard: [] }); return await suivant(chatId, actor, userId, threadId); }
      const l = await mesArrets(actor, t); const a = l.find(x => x.commandes.some(c => c.orderId === id));
      if (!a) { await dire('Cette livraison est déjà terminée ou n’est plus à toi.', true); return await clavier({ inline_keyboard: [] }); }
      if (action === 'n') {
        await dire('Remis à la fin de ta liste.'); t.sautes.delete(a.id); t.sautes.add(a.id);
        await clavier({ inline_keyboard: [] });
        if (l.length === 1) return await ouvrir(chatId, actor, userId, threadId);
        if (l.every(x => t.sautes.has(x.id))) { t.sautes.clear(); t.sautes.add(a.id); } // tout a été repoussé : on refait un tour
        return await suivant(chatId, actor, userId, threadId);
      }
      if (action === 'v') { // deuxième appui obligatoire : c'est de l'argent
        await dire('Confirme le montant.');
        return await clavier({ inline_keyboard: [[{ text: a.du > 0 ? `✅ Oui, j’ai reçu ${formatFcfa(a.du)}` : '✅ Oui, colis remis', callback_data: `T:o:${a.id}:${a.du}` }], [{ text: '↩️ Non, revenir', callback_data: `T:r:${a.id}` }]] });
      }
      if (action === 'r') { await dire('Rien n’a été enregistré.'); return await clavier(boutons(a)); }
      if (action === 'a') {
        await partir(a);
        // Une saisie par fiche : le bot demande la somme de ses commandes regroupées.
        const parFiche = new Map(a.commandes.filter(x => x.amountDue > 0 || a.commandes.length === 1).map(c => [c.deliveryId, c]));
        for (const c of parFiche.values()) {
          const r = await io.beginDeliveryAmountEntry(chatId, c.orderId, actor);
          if (!r.ok) return await dire(`Impossible : ${r.reason}`, true);
        }
        return await dire('Écris le montant reçu dans le message du bot.');
      }
      if (action === 'o') {
        if (a.du === null || Number(somme) !== a.du) { await dire('Le montant a changé. Vérifie et recommence.', true); return await clavier(boutons(a)); }
        await dire('Enregistrement…'); await clavier({ inline_keyboard: [] });
        await partir(a);
        const faits = []; let echec = '';
        for (const c of a.commandes) {
          const r = await io.cloturerExact(chatId, c.orderId, c.amountDue, actor);
          if (!r.ok) { echec = `${c.ref || c.orderId} : ${r.reason}`; break; }
          faits.push(c);
        }
        const recu = faits.reduce((s, c) => s + c.amountDue, 0); t.recu += recu;
        if (echec) {
          await telegram('sendMessage', { chat_id: chatId, text: `⚠️ ${clean(a.client, 60)} : ${faits.length ? `${pl(faits.length, 'commande')} enregistrée(s) (${formatFcfa(recu)}), mais ` : ''}une commande n’a pas été clôturée.\n${echec}`, reply_markup: { inline_keyboard: [[{ text: '🔁 Reprendre', callback_data: 'T:d' }, { text: '📋 Ma liste', callback_data: 'T:l' }]] }, ...sujet(threadId) });
          return undefined;
        }
        t.faits += 1; t.sautes.delete(a.id); if (a.lat !== null) t.derniere = { lat: a.lat, lng: a.lng };
        await telegram('sendMessage', { chat_id: chatId, text: `✅ ${clean(a.client, 60)} livré · ${recu > 0 ? `${formatFcfa(recu)} reçus` : 'rien à encaisser'}`, ...sujet(threadId) });
        return await suivant(chatId, actor, userId, threadId);
      }
      return await dire('Action inconnue.');
    } catch (error) {
      console.error('[TOURNEE]', data, error.message);
      await telegram('sendMessage', { chat_id: chatId, text: '⚠️ Airtable ne répond pas. Appuie sur « Ma liste » pour vérifier avant de recommencer.', reply_markup: { inline_keyboard: [[{ text: '📋 Ma liste', callback_data: 'T:l' }]] }, ...sujet(threadId) }).catch(() => {});
      return undefined;
    } finally { verrous.delete(verrou); }
  }
  // Après une clôture par « Autre montant » : le client suivant arrive aussi tout seul.
  async function apresCloture(chatId, actor, userId, orderId, recu, threadId) {
    const t = tournees.get(cle(chatId, userId));
    if (!t?.active) return;
    t.recu += recu; t.faits += 1; t.sautes.delete(orderId);
    await suivant(chatId, actor, userId, threadId);
  }

  // ── Répartition ──
  function livreurs() { // [{ nom, id, defaut }] : défaut = coché pour ceux qui ne font que des livraisons
    const vus = new Map();
    for (const [id, m] of io.teamMembers()) if (m.name && can({ role: 'staff', ...m }, 'livraisons') && !vus.has(m.name.toLowerCase())) vus.set(m.name.toLowerCase(), { nom: m.name, id, defaut: !seesAll({ role: 'staff', ...m }) });
    return [...vus.values()];
  }
  async function situation() {
    const items = (await io.loadDeliveryBoard()).items.filter(aLivrer);
    const charges = new Map(livreurs().map(x => [x.nom, grouper(items.filter(i => sameName(i.livreur, x.nom)))]));
    return { libres: grouper(items.filter(sansLivreur)), charges };
  }
  const caseTexte = (on, x, n) => `${on ? '☑' : '☐'} ${x.nom}${n ? ` (${n} déjà)` : ''}`;
  async function repartition(chatId, actor, threadId) {
    const eq = livreurs();
    if (!eq.length) { await telegram('sendMessage', { chat_id: chatId, text: '👥 Aucun livreur n’est enregistré dans le bot. Il faut les ajouter dans la variable TELEGRAM_LIVREURS.', ...sujet(threadId) }); return; }
    const { libres, charges } = await situation();
    if (!libres.length) {
      await telegram('sendMessage', { chat_id: chatId, text: ['👥 Toutes les livraisons ont un livreur.', '', ...eq.map(x => `• ${x.nom} : ${pl(charges.get(x.nom).length, 'client')}`)].join('\n'), ...sujet(threadId) }); return;
    }
    const defauts = eq.some(x => x.defaut) ? eq.filter(x => x.defaut) : eq;
    await telegram('sendMessage', { chat_id: chatId, text: `👥 ${pl(libres.length, 'client')} sans livreur.\nQui livre aujourd’hui ? Coche les noms, puis appuie sur « Répartir ».`,
      reply_markup: { inline_keyboard: [...eq.map((x, i) => [{ text: caseTexte(defauts.includes(x), x, charges.get(x.nom).length), callback_data: `R:~${i}` }]), [{ text: '👥 Répartir', callback_data: 'R:g' }]] }, ...sujet(threadId) });
  }
  async function attribuer(orderIds, nom) {
    for (let i = 0; i < orderIds.length; i += 10) {
      if (i) await io.sleep(250);
      await airtable(TABLES.orders, 'PATCH', { records: orderIds.slice(i, i + 10).map(id => ({ id, fields: { [LIVREUR]: nom } })) });
    }
  }
  async function clicRepartir(callback, ack, data, actor) {
    const chatId = callback.message?.chat?.id; const messageId = callback.message?.message_id;
    const dire = (text, alerte) => ack({ callback_query_id: callback.id, text: String(text).slice(0, 190), show_alert: Boolean(alerte) });
    if (!seesAll(actor)) return dire('Réservé au responsable.', true);
    const rangs = (callback.message?.reply_markup?.inline_keyboard || []).map(r => r.map(b => ({ ...b })));
    const coche = /^R:~(\d+)$/.exec(data);
    if (coche) {
      for (const b of rangs.flat()) if (b.callback_data === data) b.text = b.text.startsWith('☑') ? b.text.replace('☑', '☐') : b.text.replace('☐', '☑');
      await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: rangs } }).catch(() => {});
      return dire('OK');
    }
    const eq = livreurs();
    const choisis = eq.filter((x, i) => rangs.flat().some(b => b.callback_data === `R:~${i}` && b.text.startsWith(`☑ ${x.nom}`)));
    if (!choisis.length) return dire('Coche au moins un livreur.', true);
    if (verrous.has('repartir')) return dire('Répartition déjà en cours…');
    verrous.add('repartir');
    const lignes = ['👥 Répartition faite :']; let ecrits = false;
    try {
      await dire('Répartition en cours…');
      io.clearCache();
      const { libres, charges } = await situation();
      const plan = repartir(libres, choisis.map(x => x.nom), charges);
      for (const x of choisis) {
        const l = plan.get(x.nom); if (!l.length) { lignes.push(`• ${x.nom} : rien de nouveau (${pl(charges.get(x.nom).length, 'client')})`); continue; }
        await attribuer(l.flatMap(a => a.commandes.map(c => c.orderId)), x.nom); ecrits = true;
        const tout = l.length + charges.get(x.nom).length;
        const prevenu = await telegram('sendMessage', { chat_id: x.id, text: `🧭 Ta tournée est prête : ${pl(tout, 'client')}, ${formatFcfa(totalDu([...l, ...charges.get(x.nom)]))} à encaisser.`, reply_markup: { inline_keyboard: [[{ text: '📋 Ma liste', callback_data: 'T:l' }, { text: '▶️ Démarrer', callback_data: 'T:d' }]] } }).then(() => true, error => { console.warn('[TOURNEE] Livreur non prévenu :', x.nom, error.message); return false; });
        lignes.push(`• ${x.nom} : +${l.length} → ${pl(tout, 'client')}${prevenu ? '' : ' ⚠️ pas prévenu (il doit ouvrir le bot et envoyer /start)'}`);
      }
      if (libres.length === 0) lignes.push('Aucune livraison en attente de livreur.');
    } catch (error) {
      console.error('[TOURNEE] Répartition :', error.message);
      lignes.push('', `⚠️ ${ecrits ? 'Répartition incomplète' : 'Répartition impossible'} : ${clean(error.message, 160)}. Rappuie sur « Répartir » pour continuer.`);
      if (!ecrits) lignes.shift();
    } finally { verrous.delete('repartir'); }
    await telegram('editMessageText', { chat_id: chatId, message_id: messageId, text: lignes.join('\n').trim().slice(0, 3900), reply_markup: { inline_keyboard: [] } }).catch(error => console.error('[TOURNEE] editMessageText :', error.message));
    return undefined;
  }
  // À la préparation : si des livreurs ont déjà des livraisons en cours, la nouvelle commande va au plus proche. Sinon, « Répartir ».
  async function attribuerNouvelle(orderId) {
    const items = (await io.loadDeliveryBoard()).items; const item = items.find(i => i.orderId === orderId);
    if (!item || !sansLivreur(item)) return '';
    const charges = new Map(livreurs().map(x => [x.nom, grouper(items.filter(i => aLivrer(i) && sameName(i.livreur, x.nom)))]));
    const nom = choisirLivreur(grouper([item])[0], charges);
    if (nom) await attribuer([orderId], nom);
    return nom;
  }
  return { ouvrir, clic, apresCloture, repartition, clicRepartir, attribuerNouvelle, _tournees: tournees };
};
