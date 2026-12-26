'use strict';

// =====================================================================================================
// NordShop — BOT LIVRAISON (bot Telegram dédié uniquement aux livraisons)
// Emplacement : bots/NordShop_Livraison/bot-livraison.js
//
// Point d'entrée : le SITE WEB, comme les autres bots.
//   Telegram  →  https://<ton-site>/api/telegram-livraison  →  netlify/functions/livraison.js  →  ce fichier
//   • Render / local : route POST /api/telegram-livraison dans server.js
//
// Ce bot reprend TOUT ce qui concernait les livraisons dans le bot commercial :
//   • « 📦 Démarrer la préparation » (message envoyé automatiquement par le bot commercial dès qu'un paiement est
//     confirmé et que la commande est confirmée : voir announceConfirmedOrder en bas de fichier) ;
//   • le tableau des livraisons : départ (seul ou en tournée), saisie du montant réellement encaissé, clôture ;
//   • « 💸 Argent à remettre à Ahidjo » (transmis ensuite au bot comptable).
// Le bot commercial ne garde que : confirmation des paiements (preuves), encaissements à vérifier, regroupements.
//
// Variables d'environnement (Render / Netlify / .env) — JAMAIS dans le code :
//   AIRTABLE_TOKEN, AIRTABLE_BASE_ID          même base que le site
//   TELEGRAM_LIVRAISON_BOT_TOKEN              jeton du bot Livraison (BotFather)
//   TELEGRAM_LIVRAISON_WEBHOOK_SECRET         secret du webhook (lettres, chiffres, _ et - uniquement)
//   TELEGRAM_CHAT_ID                          le propriétaire (tous les droits)
//   TELEGRAM_LIVRAISON_EQUIPE                 « 111111111:Alifa:livraisons,222222222:Abacar:livraisons_toutes »
//                                             (si absent : TELEGRAM_EQUIPE est utilisé ; seules les parties
//                                             preparation, livraisons, livraisons_toutes et tout comptent ici)
//   TELEGRAM_LIVREURS                         « Alifa:123456789,Ahidjo:987654321 » (inchangé)
//   TELEGRAM_LIVRAISON_GROUP_ID               groupe des livreurs (si absent : TELEGRAM_GROUP_ID)
//   TELEGRAM_TOPICS                           « livraisons:56 » (facultatif, comme avant)
//   TELEGRAM_COMPTA_BOT_TOKEN, COMPTA_EQUIPE  pour prévenir le bot comptable d'une remise d'argent
//   ACCOUNT_COD_TRANSIT_ID                    compte « Encaissements en transit — Livreurs » (valeur par défaut déjà prévue)
//   DOCS_WAIT_MS                              attente maximale des documents avant le bouton de préparation (120000)
// Guide : docs/BOT_LIVRAISON.md
// =====================================================================================================

const { randomUUID, timingSafeEqual } = require('crypto');
const AIRTABLE_API = 'https://api.airtable.com/v0';
const TELEGRAM_API = 'https://api.telegram.org';

const BASE_ID = require('../../lib/airtable-base').getBaseId();
const TABLES = {
  clients: 'tbloTw30Mi3qAS83d',
  orders: 'tblXE4ct4uX24SKDi',
  lines: 'tbl7mrLk4IoZ72W2C',
  products: 'tblaEnSAiYuXENghf',
  payments: 'tbljTA1HpCyOa5Yjo',
  deliveries: 'tblNDzf7BEtctjNE4',
  journal: 'tbl7gZr0R30CzSlsk',
  individualSearches: 'tblL7lstYzl82u4X2',
  groupedKeywords: 'tblTBVYS0qbzmD0sr'
};
const F = {
  clientName: 'fld2rAEyjSzsOKP8C', clientPhone: 'fldBs0hrtJUJbNYGG',
  clientWhatsApp: 'fldndFdMlM2cJSlMU', clientCity: 'fldi80SB4lIpd3462',
  clientChannel: 'fld9HMzLgiIIg9TlR', orderReference: 'fldBr8SDbD4CXJit6',
  orderDate: 'fldv6eE1NvkYc5VaO', salesChannel: 'fldT4goZzKo8nVU50',
  orderStatus: 'fldcLnBwBFdhhVpOA', paymentStatus: 'fldNZoo1f3n2OybdA',
  deliveryStatus: 'fldWpTJTkpsUwU2OI', deliveryFee: 'fld8VqtArmG9eroGB', orderTotal: 'fldQMSCCYI4ThiAtl',
  linkedClient: 'fldSPgDOOPAw24yFt',
  orderPayments: 'fldC05CO9vYMwioHM', orderClientName: 'fldWU8b9s4GF0YuUy', orderClientPhone: 'fldsy09l8dHsLXZIx',
  payRef: 'fldqnziY9VelcVmuD', payDate: 'fldlRudOyTlOfNULF', payAmount: 'fldjRsErAWzDFLSuo',
  payState: 'fldOUP003TZilflxg', payOrder: 'fldwI4Ybxk52r5gnY', payProof: 'fldxSJCCFQ0ZUrF4Q',
  payMethod: 'fldciWsfhpWJebgiA', payAccount: 'fld2wa03rcDh5tzi2', payJournalDone: 'fldaNpj9cdSv2JS7p',
  payJournalLink: 'fld15Uvts0xoyYF53',
  reception: 'fldNGNEWYLUPZ7AWc', address: 'fldIasbMvAEakke08',
  paymentMethod: 'fldC0nTGSc9NFgFcK', adSource: 'fldfrtc1JN6HyBiCU',
  lineReference: 'fldYVIDvweQ4m8Irw', lineQuantity: 'fldoodiXrbtzrpTyA',
  lineSalePrice: 'fldzxF9qLZZnqMz96', lineUnitCost: 'fldqQfYGnkI1PkgFk',
  lineDiscount: 'fldgkGihB00KKgHvd', lineOrder: 'fldmPMYGjimg36A5o',
  lineProduct: 'fldxWGL30PX9S1PF2', productName: 'fld7AZf4Fc21PLQ6T',
  productSalePrice: 'fldGeKprqlW2O91wu', productUnitCost: 'fldKJnpRLkhOTA6zv',
  productStock: 'fld7Q4tAKokD9bZOI', productNetStock: 'fldiKBV7FXai2nZbe', productActive: 'fldfZHcbPAaa8QVlZ',
  productCategory: 'fldmsklFmHIG8AsiA', productDescription: 'fld12yfcRva3tl66l',
  productImage: 'fldIxwDdLPtDBTVwE', productPublication: 'fldPH41H32fh8debw',
  productSku: 'fldMD1QmGiHrWoFlK',
  searchLabel: 'fld84kySRw4rIOuIg', searchRaw: 'fldr4eTI0rb0kwuJV',
  searchNormalized: 'fldQ2E1RmuH3Fzg7h', searchDate: 'fldxw3ur2WEszQKqR',
  searchResultCount: 'fldXaWdT2hI0Zu2gi', searchPage: 'fldC8LHKwocL88niL',
  searchGroupLink: 'fld9a12TSbQSrchQD', keywordSearches: 'fldxES1L0q8kKWldF',
  keywordNormalized: 'fldXDGs4Y0zkeNwMT', keywordExample: 'fldkRbNdgWAOL7dBO',
  keywordFirstDate: 'fldytCb5ARBSl5qRg', keywordLastDate: 'fldvDNNOhzrIOSFW8',
  keywordStatus: 'fldCpLd7iSRMsqFG4', keywordCategory: 'fldEe4xzaRIJb1I70',
  keywordProduct: 'fldiiuS4aAt645oyv', keywordNotes: 'fldOqF4GgCSQ8kp0k'
};

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  },
  body: JSON.stringify(body)
});
const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const escapeFormula = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
const selectName = value => String((value && typeof value === 'object' ? value.name : value) || '');
const firstOf = value => (Array.isArray(value) ? value[0] : value);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const asTextList = value => (Array.isArray(value) ? value : (value ? [value] : []))
  .map(item => (item && typeof item === 'object' ? (item.value ?? item.name ?? '') : item))
  .map(item => String(item ?? '').trim()).filter(Boolean);

// Cache mémoire partagé des lectures Airtable (voir lib/airtable-cache.js) : listes 60 s, catalogue 5 min,
// fiches PRODUITS/CLIENTS 2 min, appels identiques simultanés regroupés, copie récente servie si Airtable
// est indisponible, et tout le cache vidé après chaque écriture réussie.
const airtableCache = require('../../lib/airtable-cache');
function invalidateAirtableTableCache() { airtableCache.clearAll(); }

async function airtableRaw(path, method = 'GET', body) {
  if (!process.env.AIRTABLE_TOKEN) throw new Error('Airtable non configuré.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${AIRTABLE_API}/${BASE_ID}/${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('Airtable API error', response.status, data.error || data);
      const apiMessage = typeof data.error === 'string' ? data.error : (data.error?.message || data.error?.type || 'Erreur Airtable non détaillée.');
      const error = new Error(`Airtable HTTP ${response.status} : ${apiMessage}`);
      error.status = response.status;
      error.airtable = { status: response.status, message: apiMessage, type: data.error?.type || null };
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function airtable(path, method = 'GET', body) {
  return airtableCache.run(BASE_ID, path, method, () => airtableRaw(path, method, body));
}

async function listAirtableRecords(tableId, formula) {
  const records = [];
  let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
    if (formula) query.set('filterByFormula', formula);
    if (offset) query.set('offset', offset);
    const page = await airtable(`${tableId}?${query}`, 'GET');
    records.push(...(page.records || []));
    offset = page.offset;
  } while (offset && records.length < 1000);
  return records;
}

async function telegram(method, payload, form) {
  payload = require('../../lib/telegram-boutons').habiller(method, payload, form);
  const token = process.env.TELEGRAM_LIVRAISON_BOT_TOKEN;
  if (!token) throw new Error('Bot Livraison non configuré (TELEGRAM_LIVRAISON_BOT_TOKEN).');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, form
      ? { method: 'POST', body: form, signal: controller.signal }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw new Error(`Telegram ${method} : ${data.description || `HTTP ${response.status}`}`);
    return data.result;
  } finally {
    clearTimeout(timeout);
  }
}

const COD_TRANSIT_ACCOUNT_ID = process.env.ACCOUNT_COD_TRANSIT_ID || 'recLfTr9WDEIOtFOm';
const COD_TRANSIT_ACCOUNT_NAME = 'Encaissements en transit — Livreurs';
const ORDER_PAYMENT_CONTROL_FIELD = 'fldGMQuyzzxdKfjky'; // COMMANDES : formule « Contrôle paiement »
const DELIVERY_FIELDS = {
  ref: 'fldjFFixaEDwTbek4', order: 'fldk7z0Un6qxv8b3D', status: 'fldlQJ15d7OqL6M3L', collection: 'fldasq7RmRMlflTUk',
  cost: 'fldRYsgmVwJjKm8ex', groupDate: 'fldISQQbedlGYBSV5', groupPhone: 'fldP9paRiDrfX4FQp', groupAddress: 'fldvegA9rqRR0xxAz'
};
const FB_JOURNAL_FIELDS = {
  ref: 'fldWQnHYQhn6qbz3L', date: 'fldJok515gxH5KxWk', nature: 'fldFXojjXiVCCefPe', direction: 'fldrDTWNoGsU1XSGF',
  amount: 'fldNE7hdWqTw8Sec8', status: 'fldt2lbWup5vBu9ZP', payment: 'fldpVt1EVbw4rxnGZ', order: 'fldC3SJsQG11ScmzS',
  transaction: 'fldHy1SH5XwXBG6FW', account: 'fldx2k0LnfdbdGv6U'
};
const PAYMENT_TRANSACTION_FIELD = 'fldcWvl0FOJMlu4u0'; // PAIEMENTS : « Référence transaction »
const textOf = value => asTextList(value).join(' ').trim();
const collectionLocks = new Set();

// Boutons Telegram de suivi de livraison. La clôture enregistre le montant réellement déclaré,
// le statut d'encaissement, le statut livré et le statut commande « Terminée ».
const ORDER_DELIVERIES_FIELD = 'fld7u9kJMoZmM4Bmk';   // COMMANDES -> lien vers la fiche LIVRAISONS
const ORDER_AMOUNT_DUE_FIELD = 'flddQqHedAOSLxe1R';    // COMMANDES : Reste à encaisser (FCFA)
const DELIVERY_ORDERS_FIELD = 'fldk7z0Un6qxv8b3D';    // LIVRAISONS -> commandes liées (plusieurs si regroupées)
const DELIVERY_STATUS_FIELD = 'fldlQJ15d7OqL6M3L';    // LIVRAISONS : En attente / En cours de livraison / Reçu par le client / Retournée
const DELIVERY_COLLECTION_STATUS_FIELD = 'fldasq7RmRMlflTUk'; // LIVRAISONS : Statut encaissement livraison
const DELIVERY_COLLECTED_AMOUNT_FIELD = 'fldfPYJmv84Y44XXD';  // LIVRAISONS : Montant encaissé à la livraison (FCFA)
const DELIVERY_NOTES_FIELD = 'fldQMIZqKSan7sobE'; // LIVRAISONS : Notes
const DELIVERY_COD_PAYMENT_METHOD_FIELD = 'fld5yefwbbxWZp8Nc'; // LIVRAISONS : moyen d'encaissement COD déclaré par le livreur
const DELIVERY_JOURNAL_LINK_FIELD = 'fldGFJm3PKafl5g0b'; // LIVRAISONS : écritures du journal liées
const DELIVERY_ACCOUNT_FIELD = 'fld2qzhG3jKcLNmul'; // LIVRAISONS : compte final des encaissements COD
const DELIVERY_PAYMENT_CREATED_FIELD = 'fldUlVT40K9LrZiSf'; // LIVRAISONS : paiement COD créé
const DELIVERY_COD_ACCOUNTING_FIELD = 'fldZ1Ns8MgIxcwj4U'; // LIVRAISONS : comptabilisation COD effectuée
const JOURNAL_FIELDS = {
  reference: 'fldWQnHYQhn6qbz3L', date: 'fldJok515gxH5KxWk', nature: 'fldFXojjXiVCCefPe',
  direction: 'fldrDTWNoGsU1XSGF', amount: 'fldNE7hdWqTw8Sec8', status: 'fldt2lbWup5vBu9ZP',
  notes: 'fldpFpU0Xd0lPLwDF', payment: 'fldpVt1EVbw4rxnGZ', delivery: 'fldOFGRV7G7xNwGbo',
  order: 'fldC3SJsQG11ScmzS', account: 'fldx2k0LnfdbdGv6U'
};
const ORDER_PREPARING_AT_FIELD = 'fldHNvuoTwcKi8ARP'; // COMMANDES : « En préparation le » (dateTime)
const ORDER_STATUS_TERMINATED = 'Terminée'; // COMMANDES : valeur exacte du statut de clôture
const ORDER_DELIVERING_AT_FIELD = 'fldUV3kBxrdSGZ2Tg'; // COMMANDES : « En livraison le » (dateTime, frise de suivi du client)
const ORDER_DELIVERED_AT_FIELD = 'fldyadszRydOECApz';  // COMMANDES : « Livrée le » (dateTime, frise de suivi du client)
// Horodatage facultatif de la frise de suivi : une erreur ici n'annule jamais le changement de statut.
async function stampOrderDate(orderId, fieldId, currentValue) {
  if (!orderId || currentValue) return;
  await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [fieldId]: new Date().toISOString() } })
    .catch(error => console.warn('[LIVRAISON] Horodatage de suivi non renseigné :', orderId, fieldId, error.message));
}
// COMMANDES « Statut livraison » suit la fiche LIVRAISONS (valeurs exactes de la liste Airtable).
// Champ d'information : une erreur ici ne bloque jamais la livraison.
const ORDER_DELIVERY_STATUS = { transit: 'En transit', delivered: 'Livrée' };
async function setOrderDeliveryStatus(orderId, value, currentValue) {
  if (!orderId || selectName(currentValue) === value) return;
  await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.deliveryStatus]: value } })
    .catch(error => console.warn('[LIVRAISON] « Statut livraison » non mis à jour :', orderId, value, error.message));
}
const deliveryKeyboard = (code, label, orderId) => ({ inline_keyboard: [[{ text: label, callback_data: `${code}:${orderId}` }]] });

// Passage simultané de COMMANDES et LIVRAISONS à « En cours de livraison ».
// Airtable ne gère pas les transactions multi-tables : si le second PATCH échoue,
// on restaure le statut initial de COMMANDES pour éviter deux statuts contradictoires.
async function setOrderAndDeliveryInTransit(order, delivery, deliveryId) {
  const orderId = order.id;
  const previousOrderStatus = selectName(order.fields?.[F.orderStatus]);
  await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'En cours de livraison' } });
  try {
    await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: { [DELIVERY_STATUS_FIELD]: 'En cours de livraison' } });
    await stampOrderDate(orderId, ORDER_DELIVERING_AT_FIELD, order.fields?.[ORDER_DELIVERING_AT_FIELD]);
  } catch (error) {
    await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: previousOrderStatus } })
      .catch(rollbackError => console.error('[LIVRAISON] Rollback statut commande impossible :', orderId, rollbackError.message));
    throw error;
  }
  await setOrderDeliveryStatus(orderId, ORDER_DELIVERY_STATUS.transit, order.fields?.[F.deliveryStatus]);
}

function amountDueFromOrder(fields) {
  const raw = fields?.[ORDER_AMOUNT_DUE_FIELD];
  if (raw === null || raw === undefined || raw === '') return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount) : null;
}

// Fiche regroupée : le client remet l'argent en une seule fois. Le bot raisonne donc sur la SOMME de ses commandes ouvertes.
// { liste : commandes à livrer maintenant, enRetard : références pas encore préparées, total : somme à encaisser ou null }
const OUVERTES = ['En préparation', 'En cours de livraison'];
async function lireFicheRegroupee(order, delivery) {
  const liste = []; const enRetard = [];
  const liees = delivery.fields?.[DELIVERY_ORDERS_FIELD] || [];
  for (const id of liees.includes(order.id) ? liees : [order.id, ...liees]) { // même ordre partout : tableau, saisie, fiche PDF
    const record = id === order.id ? order : await airtable(`${TABLES.orders}/${id}?returnFieldsByFieldId=true`, 'GET');
    const statut = selectName(record.fields?.[F.orderStatus]);
    if (record.id === order.id || OUVERTES.includes(statut)) liste.push(record);
    else if (!['Terminée', 'Annulée', 'Rejetée'].includes(statut)) enRetard.push(clean(record.fields?.[F.orderReference], 60) || id);
  }
  const montants = liste.map(record => amountDueFromOrder(record.fields || {}));
  return { liste, enRetard, montants, total: montants.includes(null) ? null : montants.reduce((s, m) => s + m, 0) };
}
const refsCourtes = refs => refs.map((ref, i) => (i ? String(ref).split('-').pop() : ref)).join(' + ');
const detailSomme = montants => (montants.length > 1 ? ` (${montants.map(m => Math.round(m).toLocaleString('fr-FR')).join(' + ')})` : '');
// Tableau : les commandes d'une même fiche forment une seule ligne, avec leur somme.
function fusionnerFiches(items) {
  const parFiche = new Map();
  for (const item of items) {
    const cle = item.deliveryId || item.orderId;
    if (!parFiche.has(cle)) parFiche.set(cle, []);
    parFiche.get(cle).push(item);
  }
  return [...parFiche.values()].map(l => (l.length === 1 ? l[0] : {
    ...l[0], commandes: l, ref: refsCourtes(l.map(item => item.ref || item.orderId)), montants: l.map(item => item.amountDue),
    amountDue: l.some(item => item.amountDue === null) ? null : l.reduce((s, item) => s + item.amountDue, 0)
  }));
}

function formatFcfa(value) {
  return `${Math.round(Number(value) || 0).toLocaleString('fr-FR')} FCFA`;
}

function deliveryCollectionFields(amountDue, amountCollected) {
  const difference = amountCollected - amountDue;
  const hasDifference = difference < 0; // seul un MANQUE attend la validation du bot comptable ; un surplus est confirmé automatiquement
  return {
    [DELIVERY_COLLECTION_STATUS_FIELD]: hasDifference
      ? 'À vérifier par Ahidjo'
      : amountDue > 0 ? 'Collecté par le livreur' : 'Non concerné',
    [DELIVERY_COLLECTED_AMOUNT_FIELD]: amountCollected
  };
}

function parseFcfaInput(value) {
  const normalized = String(value ?? '').trim().replace(/(?:FCFA|XAF)/ig, '').replace(/[\s.,]/g, '');
  if (!/^\d{1,12}$/.test(normalized)) return null;
  const amount = Number(normalized);
  return Number.isSafeInteger(amount) ? amount : null;
}

function formatCollectionDifference(expected, actual) {
  const difference = actual - expected;
  if (difference === 0) return 'Aucun écart.';
  return difference < 0
    ? `Manque : ${formatFcfa(Math.abs(difference))}`
    : `Excédent : ${formatFcfa(difference)}`;
}

// Met à jour la facture (PDF rangé dans LIVRAISONS + lien du site) quand un paiement change :
// « PAYÉE » en vert dès que tout est réglé. Exécuté en arrière-plan, sans retarder la réponse Telegram.
const invoiceSyncTimers = new Map();
function syncInvoicePayment(orderId) {
  if (!orderId) return;
  clearTimeout(invoiceSyncTimers.get(orderId));
  invoiceSyncTimers.set(orderId, setTimeout(() => {
    invoiceSyncTimers.delete(orderId);
    Promise.resolve()
      .then(() => require('../../netlify/functions/documents').syncInvoicePayment(orderId))
      .then(result => { if (result && result.ok === false) console.warn('[DOCUMENTS] Statut de paiement de la facture non mis à jour :', orderId, result.error || ''); })
      .catch(error => console.error('[DOCUMENTS] Statut de paiement de la facture :', orderId, error.message));
  }, 2000));
}

// Garantit l'écriture « Vente client » du JOURNAL FINANCIER pour un paiement confirmé (même contenu que
// « Journal paiements »). Sans doublon : on cherche d'abord PAY-<id> et on relit la case anti-doublon.
async function ensureJournalEntry(paymentId) {
  const payment = await airtable(`${TABLES.payments}/${paymentId}?returnFieldsByFieldId=true`, 'GET');
  const f = payment.fields || {};
  const paymentState = selectName(f[F.payState]);
  const reference = `PAY-${paymentId}`;
  const found = await listAirtableRecords(TABLES.journal, `{Référence mouvement}='${reference}'`);
  if (!['Confirmé', 'À vérifier'].includes(paymentState)) return false;

  const accountId = firstOf(f[F.payAccount]);
  if (!accountId) throw new Error(`Paiement ${paymentId} sans compte : écriture du journal refusée.`);
  const journalFields = {
    [FB_JOURNAL_FIELDS.ref]: reference,
    [FB_JOURNAL_FIELDS.date]: f[F.payDate] || new Date().toISOString().slice(0, 10),
    [FB_JOURNAL_FIELDS.nature]: 'Vente client',
    [FB_JOURNAL_FIELDS.direction]: 'Entrée',
    [FB_JOURNAL_FIELDS.amount]: Number(f[F.payAmount]) || 0,
    [FB_JOURNAL_FIELDS.status]: paymentState,
    [FB_JOURNAL_FIELDS.payment]: [paymentId],
    ...(Array.isArray(f[F.payOrder]) && f[F.payOrder].length ? { [FB_JOURNAL_FIELDS.order]: f[F.payOrder] } : {}),
    ...(clean(f[PAYMENT_TRANSACTION_FIELD], 200) ? { [FB_JOURNAL_FIELDS.transaction]: clean(f[PAYMENT_TRANSACTION_FIELD], 200) } : {}),
    [FB_JOURNAL_FIELDS.account]: [accountId]
  };

  let journalId = found[0]?.id || '';
  if (journalId) {
    // Répare aussi les anciennes écritures sans compte ou rattachées au mauvais compte.
    await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', { fields: journalFields });
  } else {
    const created = await airtable(TABLES.journal, 'POST', { fields: journalFields });
    journalId = created.id || '';
    if (!journalId) throw new Error(`Airtable n'a pas confirmé l'écriture du journal pour ${paymentId}.`);
  }

  // Le paiement n'est marqué comme comptabilisé qu'après confirmation de l'écriture.
  await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', {
    fields: {
      [F.payJournalDone]: true,
      [F.payJournalLink]: [journalId]
    }
  });
  console.log('[AIRTABLE] Écriture du journal confirmée :', paymentId, journalId);
  return journalId;
}

// Remplace l'automatisation « Synchroniser Statut paiement COMMANDES » au moment de la validation du paiement :
// « Statut paiement » suit la formule « Contrôle paiement » (les statuts de remboursement ne sont jamais écrasés).
async function syncOrderPaymentStatus(orderId) {
  if (!orderId) return;
  try {
    const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
    const f = order.fields || {};
    const current = selectName(f[F.paymentStatus]);
    if (['Remboursé', 'Remboursement en cours'].includes(current)) return;
    const control = textOf(f[ORDER_PAYMENT_CONTROL_FIELD]);
    const target = control === 'Payé' ? 'Payé' : control === 'Paiement partiel' ? 'Partiellement payé' : control === 'Non encaissé' ? 'Non payé' : '';
    if (target && target !== current) await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.paymentStatus]: target } });
  } catch (error) {
    console.error('[AIRTABLE] Statut paiement non synchronisé :', orderId, error.message);
  }
}

// Telegram renvoie parfois la même mise à jour (réponse trop lente) : on ignore les doublons pendant 10 minutes.
const seenTelegramUpdates = new Map();
function hasSeenTelegramUpdate(update) {
  return update?.update_id !== undefined && update?.update_id !== null && seenTelegramUpdates.has(update.update_id);
}
function rememberTelegramUpdate(update) {
  if (update?.update_id === undefined || update?.update_id === null) return;
  const now = Date.now();
  seenTelegramUpdates.set(update.update_id, now);
  if (seenTelegramUpdates.size > 500) {
    for (const [key, at] of seenTelegramUpdates) {
      if (now - at > 600000) seenTelegramUpdates.delete(key);
    }
  }
}

// ===== Équipe, droits et notifications ==============================================================
// TELEGRAM_CHAT_ID = le propriétaire (tous les droits). TELEGRAM_LIVREURS = « Alifa:123456789,Ahidjo:987654321 » :
// chaque livreur ne voit et ne traite que les commandes dont la colonne « Livreur » porte son nom (orthographe d'Airtable).
// Équipe (6 personnes maximum) : TELEGRAM_LIVRAISON_EQUIPE (ou, à défaut, TELEGRAM_EQUIPE)
//   « 111111111:Alifa:livraisons,222222222:Abacar:livraisons_toutes+preparation »
// Parties utilisées ici : preparation, livraisons (ses commandes seulement), livraisons_toutes, tout.
// ===== Tableau /livraisons : tournée en une fois ====================================================
// Un seul message liste (a) les commandes « En préparation » dont la fiche LIVRAISONS est « En attente »
// et (b) celles dont la fiche est « En cours de livraison ». La sélection (☐/☑) est lue dans le clavier ;
// le montant réellement encaissé est saisi dans une réponse Telegram ForceReply.
// callback_data : t:Nom = tout cocher un livreur · s:rec = cocher/décocher · g:rec = partir (une commande) · k:rec = livré · L:g = partir avec la sélection · L:u = actualiser
const BOARD_MAX_A = 20;   // lignes affichées « à envoyer » (3 boutons chacune : cocher, fiche, partir)
const BOARD_MAX_B = 15;   // lignes affichées « en cours » (2 lignes de 1 bouton : fiche + encaissement) -> 3×20 + 2×15 + ~6 = 96 boutons (< 100)
const ORDER_GPS_FIELD = process.env.AIRTABLE_GPS_FIELD || 'fldTrezEDwCoqcZJw'; // COMMANDES : « Position GPS » (facultatif)
const ORDER_PAID_FIELD = 'fldlj481IcpY0R7F7';      // COMMANDES : « Paiements confirmés (FCFA) »
const ORDER_CREATED_FIELD = 'fldoUHwG5tNkyP7Wy';   // COMMANDES : « Créé le (Make) »
const ORDER_ARTICLES_FIELD = 'fld8muWb0gfEeQJ2l';  // COMMANDES : « Produits et quantités (Lookup) »
const ORDER_LIVREUR_FIELD = 'fld6Bp9v43cYNxI95';   // COMMANDES : colonne « Livreur » (26e champ) : Abacar / Alifa / Ahidjo / Aucun
const BOARD_ORDER_STATUS_NAME = 'Statut commande'; // nom exact de COMMANDES.fldcLnBwBFdhhVpOA, utilisé seulement dans filterByFormula
const sameName = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// TELEGRAM_CHAT_ID = le propriétaire (tous les droits). TELEGRAM_LIVREURS = « Alifa:123456789,Ahidjo:987654321 » :
// chaque livreur ne voit et ne traite que les commandes dont la colonne « Livreur » porte son nom (orthographe d'Airtable).
function livreurIds() {
  const map = new Map();
  for (const part of String(process.env.TELEGRAM_LIVREURS || '').split(',')) {
    const [name, id] = part.split(':').map(value => String(value || '').trim());
    if (name && /^\d{5,15}$/.test(id || '')) map.set(id, name);
  }
  return map;
}
const TEAM_MAX = 6;
function teamMembers() {
  const map = new Map();
  for (const part of String((process.env.TELEGRAM_LIVRAISON_EQUIPE || process.env.TELEGRAM_EQUIPE) || '').split(',')) {
    const [id, name, rights] = part.split(':').map(value => String(value || '').trim());
    if (!/^\d{5,15}$/.test(id || '') || map.size >= TEAM_MAX) continue;
    const perms = new Set(String(rights || '').toLowerCase().split('+').map(value => value.trim()).filter(Boolean));
    map.set(id, { name: name || '', perms });
  }
  for (const [id, name] of livreurIds()) {
    if (!map.has(id) && map.size < TEAM_MAX) map.set(id, { name, perms: new Set(['livraisons']) });
  }
  return map;
}
// Qui clique ? { role: 'owner' | 'staff', name, perms:Set } | null
function telegramActor(fromId) {
  const id = String(fromId || '');
  if (!id) return null;
  if (id === String(process.env.TELEGRAM_CHAT_ID || '')) return { role: 'owner', name: '', perms: new Set(['tout']) };
  const member = teamMembers().get(id);
  return member ? { role: 'staff', name: member.name, perms: member.perms } : null;
}
const can = (actor, part) => Boolean(actor) && (actor.role === 'owner' || actor.perms?.has('tout') || actor.perms?.has(part)
  || (part === 'livraisons' && actor.perms?.has('livraisons_toutes')));
const seesAll = actor => Boolean(actor) && (actor.role === 'owner' || actor.perms?.has('tout') || actor.perms?.has('livraisons_toutes'));
const canAct = (item, actor) => seesAll(actor) || sameName(item.livreur, actor.name);
const boardFor = (board, actor) => (seesAll(actor) ? board : { items: board.items.filter(item => canAct(item, actor)) });

// Où partent les notifications : le groupe des livreurs (TELEGRAM_LIVRAISON_GROUP_ID, sinon TELEGRAM_GROUP_ID),
// sinon le propriétaire en privé. La préparation est réservée au propriétaire (message privé).
function notifyTarget(topic) {
  const ownerOnly = topic === 'preparation' && process.env.TELEGRAM_CHAT_ID;
  const group = process.env.TELEGRAM_LIVRAISON_GROUP_ID || process.env.TELEGRAM_GROUP_ID;
  const chat_id = ownerOnly ? process.env.TELEGRAM_CHAT_ID : (group || process.env.TELEGRAM_CHAT_ID);
  const target = { chat_id };
  if (group && !ownerOnly) {
    for (const part of String(process.env.TELEGRAM_TOPICS || '').split(',')) {
      const [key, id] = part.split(':').map(value => String(value || '').trim());
      if (key === topic && /^\d+$/.test(id || '')) target.message_thread_id = Number(id);
    }
  }
  return target;
}

// Fonctions du (ancien) bot commercial, reprises par ce bot unique : paiements à valider, encaissements, regroupements.
// Elles vivent dans netlify/functions/orders.js (elles partagent le code du site) ; chargement à la demande.
const commercial = () => require('../../netlify/functions/orders.js').commercial;

const BUTTON_LABELS = {
  menu: '📋 Mon menu',
  paiements: '💳 Paiements à valider',
  encaissement: '💰 Encaissements à vérifier',
  regroupement: '🧩 Regroupements',
  stock_bas: '⚠️ Stock bas',
  recherche: '🔎 Recherche produit',
  bilan: '📊 Bilan complet',
  preparation: '📦 Préparation',
  livraisonsMes: '🚚 Mes livraisons',
  livraisonsToutes: '🚚 Toutes les livraisons',
  remise: '💸 Argent à remettre à Ahidjo',
  fiches: '📄 Fiches de livraison',
  carte: '🗺️ Carte du jour',
  tournee: '🧭 Ma tournée',
  repartir: '👥 Répartir',
  actualiser: '🔄 Actualiser',
  actualiserPreparation: '🔄 Actualiser la préparation',
  actualiserLivraisons: '🔄 Actualiser'
};
const chunkOf = (list, size) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };

function renderMenu(actor) {
  const buttons = [];
  if (can(actor, 'livraisons')) buttons.push({ text: BUTTON_LABELS.tournee, callback_data: 'm:tournee' });
  if (seesAll(actor)) buttons.push({ text: BUTTON_LABELS.repartir, callback_data: 'm:repartir' });
  if (can(actor, 'paiements')) buttons.push({ text: BUTTON_LABELS.paiements, callback_data: 'm:paiements' });
  if (can(actor, 'encaissement')) buttons.push({ text: BUTTON_LABELS.encaissement, callback_data: 'm:encaissement' });
  if (can(actor, 'preparation')) buttons.push({ text: BUTTON_LABELS.preparation, callback_data: 'm:preparation' });
  if (can(actor, 'livraisons')) buttons.push({ text: seesAll(actor) ? BUTTON_LABELS.livraisonsToutes : BUTTON_LABELS.livraisonsMes, callback_data: 'm:livraisons' });
  if (can(actor, 'regroupement')) buttons.push({ text: BUTTON_LABELS.regroupement, callback_data: 'm:regroupement' });
  if (can(actor, 'stock_bas')) buttons.push({ text: BUTTON_LABELS.stock_bas, callback_data: 'm:stock_bas' });
  if (can(actor, 'livraisons') || seesAll(actor)) buttons.push({ text: BUTTON_LABELS.remise, callback_data: 'm:remise' });
  if (can(actor, 'livraisons') || can(actor, 'preparation')) buttons.push({ text: BUTTON_LABELS.fiches, callback_data: 'm:fiches' }, { text: BUTTON_LABELS.carte, callback_data: 'm:carte' });
  if (can(actor, 'recherche')) buttons.push({ text: BUTTON_LABELS.recherche, callback_data: 'm:recherche_produit' });
  if (can(actor, 'bilan')) buttons.push({ text: BUTTON_LABELS.bilan, callback_data: 'm:bilan' });
  buttons.push({ text: BUTTON_LABELS.actualiser, callback_data: 'm:actualiser' });
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  const text = buttons.length > 1
    ? `📋 Menu NordShop${actor.name ? ` de ${actor.name}` : ''}\nChoisis l’espace à ouvrir :`
    : '📋 Aucune partie ne t’est attribuée. Demande au responsable de la boutique.';
  return { text, markup: { inline_keyboard: rows } };
}

// Boutons permanents en bas de l'écran (conversation privée seulement) : chacun ne voit que ses parties.
const KB_MENU = BUTTON_LABELS.menu;
function persistentKeyboard(actor) {
  const parts = [];
  if (can(actor, 'livraisons')) parts.push({ text: BUTTON_LABELS.tournee });
  if (seesAll(actor)) parts.push({ text: BUTTON_LABELS.repartir });
  if (can(actor, 'paiements')) parts.push({ text: BUTTON_LABELS.paiements });
  if (can(actor, 'encaissement')) parts.push({ text: BUTTON_LABELS.encaissement });
  if (can(actor, 'preparation')) parts.push({ text: BUTTON_LABELS.preparation });
  if (can(actor, 'livraisons')) parts.push({ text: seesAll(actor) ? BUTTON_LABELS.livraisonsToutes : BUTTON_LABELS.livraisonsMes });
  if (can(actor, 'regroupement')) parts.push({ text: BUTTON_LABELS.regroupement });
  if (can(actor, 'stock_bas')) parts.push({ text: BUTTON_LABELS.stock_bas });
  if (can(actor, 'livraisons') || seesAll(actor)) parts.push({ text: BUTTON_LABELS.remise });
  if (can(actor, 'livraisons') || can(actor, 'preparation')) parts.push({ text: BUTTON_LABELS.fiches }, { text: BUTTON_LABELS.carte });
  if (can(actor, 'recherche')) parts.push({ text: BUTTON_LABELS.recherche });
  if (can(actor, 'bilan')) parts.push({ text: BUTTON_LABELS.bilan });
  parts.push({ text: BUTTON_LABELS.actualiser });
  return {
    keyboard: [[{ text: KB_MENU }], ...chunkOf(parts, 2)],
    resize_keyboard: true,
    one_time_keyboard: false,
    is_persistent: true,
    input_field_placeholder: 'Choisis une action'
  };
}
let botMenuReady = false;
async function ensureBotMenu() { // une seule fois par démarrage : commandes + bouton « Menu » à côté du champ de saisie
  if (botMenuReady) return; botMenuReady = true;
  try {
    await telegram('setMyCommands', { commands: [
      { command: 'menu', description: 'Ouvrir le menu' }, { command: 'start', description: 'Afficher les boutons permanents' },
      { command: 'paiement', description: 'Paiements à valider' }, { command: 'encaissement', description: 'Encaissements à vérifier' },
      { command: 'regroupements', description: 'Regroupements' }, { command: 'stock', description: 'Stock bas' }, { command: 'bilan', description: 'Bilan complet' }, { command: 'preparation', description: 'Préparation' }, { command: 'livraisons', description: 'Livraisons' }
    ] });
    await telegram('setChatMenuButton', { menu_button: { type: 'commands' } });
  } catch (error) { botMenuReady = false; console.error('[LIVRAISON] Menu Telegram :', error.message); }
}
const restoreKeyboard = (chatId, actor) => telegram('sendMessage', { chat_id: chatId, text: '👇 Boutons permanents rétablis.', reply_markup: persistentKeyboard(actor) }).catch(() => {});
function keyboardAction(text) {
  const plain = String(text || '').normalize('NFC').replace(/[\uFE0E\uFE0F\u200B-\u200D]/g, '').replace(/^[^\p{L}]+/u, '').trim().toLowerCase();
  if (/^mon menu$/.test(plain)) return 'menu';
  if (/^paiements?( à valider)?$/.test(plain)) return 'paiements';
  if (/^encaissements à vérifier$/.test(plain)) return 'encaissement';
  if (/^regroupements?$/.test(plain)) return 'regroupement';
  if (/^stock bas$/.test(plain)) return 'stock_bas';
  if (/^recherche produit$/.test(plain)) return 'recherche_produit';
  if (/^bilan complet$/.test(plain)) return 'bilan';
  if (/^préparation$/.test(plain)) return 'preparation';
  if (/^(mes|toutes les) livraisons$/.test(plain)) return 'livraisons';
  if (/^argent à remettre à ahidjo$/.test(plain)) return 'remise';
  if (/^fiches? de livraison$/.test(plain)) return 'fiches';
  if (/^carte( du jour)?$/.test(plain)) return 'carte';
  if (/^ma tournée$/.test(plain)) return 'tournee';
  if (/^répartir$/.test(plain)) return 'repartir';
  if (/^actualiser$/.test(plain)) return 'actualiser';
  return '';
}

// ===== Préparation ==================================================================================
function orderStatus(record) { return selectName(record.fields?.[F.orderStatus]); }
function orderAmount(record) { const n = Number(record.fields?.[F.orderTotal]); return Number.isFinite(n) ? n : 0; }
function displayDate(value) { if (!value) return 'Date non renseignée'; const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value).slice(0,16) : d.toLocaleString('fr-FR', { dateStyle:'short', timeStyle:'short', timeZone:'Africa/Douala' }); }
async function sendPreparationBoard(chatId, actor, threadId) {
  if (!can(actor, 'preparation')) return;
  try {
    const orders = (await listAirtableRecords(TABLES.orders)).filter(r => orderStatus(r) === 'Confirmée').slice(0, 30);
    const lines = [`📦 COMMANDES À PRÉPARER (${orders.length})`, ''];
    const keyboard = [];
    for (const r of orders) {
      const f = r.fields || {}; const ref = clean(f[F.orderReference],60) || r.id.slice(-6);
      const client = clean(firstOf(f[F.orderClientName]),70) || 'Client';
      lines.push(`• ${ref} — ${client}`, `  Total : ${formatFcfa(orderAmount(r))}`, `  Date : ${displayDate(f[F.orderDate])}`, '');
      keyboard.push([{ text:`📦 Préparer ${ref}`.slice(0,40), callback_data:`p:${r.id}` }, { text:'📄 Fiche', callback_data:`f:${r.id}` }]);
    }
    if (!orders.length) lines.push('Aucune commande confirmée en attente de préparation.');
    keyboard.push([{ text:BUTTON_LABELS.actualiserPreparation, callback_data:'m:preparation' }]);
    await telegram('sendMessage', { chat_id:chatId, text:lines.join('\n').slice(0,3900), reply_markup:{inline_keyboard:keyboard}, ...(threadId?{message_thread_id:threadId}:{}) });
  } catch (error) {
    console.error('[LIVRAISON] Tableau préparation :', error.message);
    await telegram('sendMessage', { chat_id:chatId, text:`⚠️ Impossible de charger les préparations : ${clean(error.message,180)}` }).catch(()=>{});
  }
}

// Génération des documents (facture + fiche de livraison) : fournie par le bot commercial (avec son anti-doublon)
// ou, à défaut, appelée directement.
let injectedGenerateDocuments = null;
function generateDocumentsOnce(orderId, options) {
  if (injectedGenerateDocuments) return injectedGenerateDocuments(orderId, options);
  const generate = require('../../netlify/functions/documents').generateDocuments;
  return options === undefined ? generate(orderId) : generate(orderId, options);
}

// Étape 2 du bot : « Documents disponibles » -> second message avec le bouton « Démarrer la préparation ».
// Ne lève jamais d'erreur : un échec ici ne doit rien annuler.
async function sendPrepareMessage(outcome) {
  const target = notifyTarget('preparation');
  const chatId = target.chat_id;
  if (!chatId || !outcome?.orderId) return;
  try {
    if (!outcome.documentsOk) {
      if (outcome.documentsRetry && !outcome.retrying) {
        // La livraison (LIVRAISONS) est souvent créée par Make quelques secondes après la confirmation :
        // on réessaie en arrière-plan sans bloquer Telegram, puis on envoie le bouton dès que c'est prêt.
        outcome.retrying = true;
        waitForDocumentsThenPrompt(outcome).catch(error => console.error('[LIVRAISON] Attente des documents :', error.message));
        return;
      }
      await telegram('sendMessage', {
        ...target,
        text: `⚠️ Documents non générés pour la commande ${outcome.reference || outcome.orderId}${outcome.documentsError ? ` (${outcome.documentsError})` : ''}. Le bouton « Démarrer la préparation » n’est pas proposé : vérifie la facture et la fiche de livraison dans Airtable.`.slice(0, 1000)
      });
      return;
    }
    const lines = [
      '📄 Documents disponibles',
      `Commande : ${outcome.reference || outcome.orderId}`,
      outcome.invoiceNumber ? `Facture : ${outcome.invoiceNumber}` : '',
      '',
      'La facture et la fiche de livraison sont prêtes. Tu peux démarrer la préparation.'
    ].filter((line, index) => line || index === 3);
    await telegram('sendMessage', {
      ...target,
      text: lines.join('\n'),
      reply_markup: { inline_keyboard: [[{ text: '📦 Démarrer la préparation', callback_data: `p:${outcome.orderId}` }], [{ text: '📄 Fiche de livraison', callback_data: `f:${outcome.orderId}` }]] }
    });
  } catch (error) {
    console.error('[LIVRAISON] Message « Démarrer la préparation » non envoyé :', outcome?.orderId, error.message);
  }
}

// Réessaie la génération (sans danger : elle ne refait rien si les documents existent déjà) jusqu'à ce qu'elle réussisse,
// puis envoie le bouton. Délai maximal : 2 minutes (modifiable avec DOCS_WAIT_MS, en millisecondes).
async function waitForDocumentsThenPrompt(outcome) {
  const maxWait = Number(process.env.DOCS_WAIT_MS) > 0 ? Number(process.env.DOCS_WAIT_MS) : 120000;
  const deadline = Date.now() + maxWait;
  while (Date.now() + 5000 < deadline) {
    await sleep(5000);
    try {
      const result = await generateDocumentsOnce(outcome.orderId, { wait: false });
      if (result.ok) {
        outcome.documentsOk = true;
        outcome.invoiceNumber = String(result.invoiceNumber || '');
        outcome.documentsError = '';
        await sendPrepareMessage(outcome);
        return;
      }
      outcome.documentsError = result.error || result.detail || outcome.documentsError;
      if (!(result.code === 'NO_DELIVERY' || result.httpStatus === 502 || /pas encore confirmée/.test(result.error || ''))) break;
    } catch (error) {
      outcome.documentsError = error.message;
    }
  }
  await sendPrepareMessage(outcome); // retrying est déjà vrai : envoie l'avertissement final avec la raison
}

// Clic sur « Démarrer la préparation » : le bot écrit lui-même le statut « En préparation » dans Airtable
// (le scénario Make actif ne sert plus qu'aux e-mails et ne gère plus l'action « prepare »).
async function handlePrepare(callback, ack, orderId) {
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const text = callback.message?.text || '';
  const finishText = async (note, keyboard) => {
    if (chatId && messageId) {
      await telegram('editMessageText', { chat_id: chatId, message_id: messageId, text: `${text}\n\n${note}`.slice(0, 4000), reply_markup: keyboard || { inline_keyboard: [] } })
        .catch(error => console.error('[LIVRAISON] editMessageText :', error.message));
    }
  };
  try {
    const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
    const status = selectName(order.fields?.[F.orderStatus]);
    if (status === 'En préparation') {
      await ack({ callback_query_id: callback.id, text: 'Déjà en préparation.' });
      await finishText('📦 Déjà en préparation.', deliveryKeyboard('l', '🚚 En cours de livraison', orderId));
      return;
    }
    if (status !== 'Confirmée') {
      await ack({ callback_query_id: callback.id, text: `Impossible : la commande est « ${status || 'sans statut'} », pas « Confirmée ».`, show_alert: true });
      return;
    }
    await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'En préparation' } });
    // Horodatage « En préparation le » : facultatif, une erreur ici n'annule pas le changement de statut.
    if (!order.fields?.[ORDER_PREPARING_AT_FIELD]) {
      await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [ORDER_PREPARING_AT_FIELD]: new Date().toISOString() } })
        .catch(error => console.warn('[LIVRAISON] « En préparation le » non renseigné :', orderId, error.message));
    }
    console.log('[LIVRAISON] Commande passée à « En préparation » :', orderId);
    await ack({ callback_query_id: callback.id, text: 'Préparation démarrée.' });
    const livreur = await tournee.attribuerNouvelle(orderId).catch(error => { console.error('[TOURNEE] Attribution :', orderId, error.message); return ''; });
    await finishText(`📦 Préparation démarrée : la commande passe à « En préparation ».${livreur ? `\n🧭 Livreur : ${livreur}` : ''}`, deliveryKeyboard('l', '🚚 En cours de livraison', orderId));
  } catch (error) {
    console.error('[LIVRAISON] Démarrage de la préparation échoué :', orderId, error.message);
    // Le bouton reste affiché : tu peux réessayer. Le motif est indiqué pour faciliter le dépannage.
    await ack({ callback_query_id: callback.id, text: `Erreur : la préparation n’a pas pu être lancée (${clean(error.message, 120)}).`, show_alert: true });
  }
}

// Clic sur « 🚚 En cours de livraison » (l), puis saisie du montant réel (d).
// La clôture met à jour LIVRAISONS et COMMANDES après validation du montant.
async function handleDeliveryStep(callback, ack, orderId, step) {
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const text = callback.message?.text || '';
  const finishText = async (note, keyboard) => {
    if (chatId && messageId) {
      await telegram('editMessageText', { chat_id: chatId, message_id: messageId, text: `${text}\n\n${note}`.slice(0, 4000), reply_markup: keyboard || { inline_keyboard: [] } })
        .catch(error => console.error('[LIVRAISON] editMessageText :', error.message));
    }
  };
  try {
    const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
    const deliveryId = firstOf(order.fields?.[ORDER_DELIVERIES_FIELD]);
    if (!deliveryId) {
      await ack({ callback_query_id: callback.id, text: 'Aucune fiche de livraison liée à cette commande : vérifie dans Airtable.', show_alert: true });
      return;
    }
    const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
    const current = selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]);
    const orderStatus = selectName(order.fields?.[F.orderStatus]);

    if (step === 'l') {
      if (current === 'En cours de livraison') {
        // Répare aussi les anciennes commandes dont seule la fiche LIVRAISONS avait été mise à jour.
        if (orderStatus === 'En préparation') {
          await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'En cours de livraison' } });
          await stampOrderDate(orderId, ORDER_DELIVERING_AT_FIELD, order.fields?.[ORDER_DELIVERING_AT_FIELD]);
        }
        await setOrderDeliveryStatus(orderId, ORDER_DELIVERY_STATUS.transit, order.fields?.[F.deliveryStatus]);
        const { total: amountDue, montants } = await lireFicheRegroupee(order, delivery);
        await ack({ callback_query_id: callback.id, text: 'Déjà en cours de livraison.' });
        if (amountDue === null) await finishText('🚚 Déjà en cours de livraison. Montant dû indisponible : vérifie Airtable avant de clôturer.');
        else await finishText(`🚚 Déjà en cours de livraison. À encaisser : ${formatFcfa(amountDue)}${detailSomme(montants)}.`, deliveryKeyboard('d', amountDue > 0 ? `📥 Saisir montant (${formatFcfa(amountDue)})` : '📥 Confirmer livraison (0 FCFA)', orderId));
        return;
      }
      if (current === 'Reçu par le client') {
        await ack({ callback_query_id: callback.id, text: 'Déjà livré.' });
        await finishText('✅ Déjà livré.');
        return;
      }
      if (current !== 'En attente' || orderStatus !== 'En préparation') {
        await ack({ callback_query_id: callback.id, text: `Impossible : commande « ${orderStatus || 'sans statut'} », livraison « ${current || 'sans statut'} ». Il faut « En préparation » et « En attente ».`, show_alert: true });
        return;
      }
      const { liste, enRetard, montants, total: amountDue } = await lireFicheRegroupee(order, delivery);
      if (amountDue === null) {
        await ack({ callback_query_id: callback.id, text: 'Montant dû indisponible dans Airtable : départ non enregistré.', show_alert: true });
        return;
      }
      for (const record of liste) await setOrderAndDeliveryInTransit(record, delivery, deliveryId); // toute la fiche regroupée part ensemble
      const deliveryLabel = amountDue > 0 ? `📥 Saisir montant (${formatFcfa(amountDue)})` : '📥 Confirmer livraison (0 FCFA)';
      await ack({ callback_query_id: callback.id, text: 'En cours de livraison.' });
      await finishText(`🚚 En cours de livraison. À la remise du colis, encaisse ${formatFcfa(amountDue)}${detailSomme(montants)} puis confirme avec le bouton.${enRetard.length ? `\n⚠️ Même fiche, pas encore préparée : ${refsCourtes(enRetard)}.` : ''}`, deliveryKeyboard('d', deliveryLabel, orderId));
      sendDepartureSlips(chatId, [{ orderId, deliveryId }], callback.message?.is_topic_message ? callback.message.message_thread_id : undefined);
      return;
    }

    // step === 'd' : le bouton ouvre la saisie du montant réellement encaissé.
    const entry = await beginDeliveryAmountEntry(chatId, orderId, { role: 'owner', name: '' });
    if (!entry.ok) {
      await ack({ callback_query_id: callback.id, text: `Impossible : ${entry.reason}`, show_alert: true });
      await finishText(`⚠️ ${entry.reason}`);
      return;
    }
    await ack({ callback_query_id: callback.id, text: 'Saisis le montant réellement encaissé dans le message du bot.' });
    await finishText(`📥 Saisie demandée. Montant attendu : ${formatFcfa(entry.amountDue)}. Réponds au nouveau message du bot avec le montant réellement reçu.`);
  } catch (error) {
    console.error('[LIVRAISON] Suivi de livraison échoué :', orderId, step, error.message);
    // Le bouton reste affiché : tu peux réessayer.
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : rien n’a été modifié. Réessaie dans un instant.', show_alert: true });
  }
}

// Lit les commandes « En préparation » et « En cours de livraison », puis leurs fiches LIVRAISONS par lots.
async function loadDeliveryBoard() {
  let orders;
  try {
    orders = await listAirtableRecords(TABLES.orders, `OR({${BOARD_ORDER_STATUS_NAME}}='En préparation',{${BOARD_ORDER_STATUS_NAME}}='En cours de livraison')`);
  } catch (error) {
    if (error.status !== 422) throw error;
    // Le nom du champ dans la formule n'est pas reconnu : on lit tout et on filtre ici (plus lent, mais ça marche).
    console.warn('[LIVRAISON] filterByFormula refusée, filtrage local :', error.message);
    orders = (await listAirtableRecords(TABLES.orders)).filter(record => ['En préparation', 'En cours de livraison'].includes(selectName(record.fields?.[F.orderStatus])));
  }
  const items = orders.map(record => ({
    orderId: record.id,
    deliveryId: String(firstOf(record.fields?.[ORDER_DELIVERIES_FIELD]) || ''),
    ref: clean(record.fields?.[F.orderReference], 60),
    client: asTextList(record.fields?.[F.orderClientName])[0] || 'Client',
    date: String(record.fields?.[F.orderDate] || ''),
    livreur: selectName(record.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun',
    orderStatus: selectName(record.fields?.[F.orderStatus]),
    amountDue: amountDueFromOrder(record.fields),
    phone: asTextList(record.fields?.[F.orderClientPhone])[0] || '',
    address: String(record.fields?.[F.address] || ''),
    gps: record.fields?.[ORDER_GPS_FIELD] || '',
    articles: asTextList(record.fields?.[ORDER_ARTICLES_FIELD]),
    reception: selectName(record.fields?.[F.reception]),
    clientId: String(firstOf(record.fields?.[F.linkedClient]) || ''),
    total: record.fields?.[F.orderTotal] ?? null,
    frais: Number(record.fields?.[F.deliveryFee]) || 0,
    paye: Number(record.fields?.[ORDER_PAID_FIELD]) || 0,
    paiement: selectName(record.fields?.[F.paymentMethod]),
    createdAt: record.fields?.[ORDER_CREATED_FIELD] || record.createdTime || '',
    delivStatus: ''
  })).sort((a, b) => a.date.localeCompare(b.date));

  const deliveryIds = [...new Set(items.map(item => item.deliveryId).filter(Boolean))];
  const statuses = new Map();
  const parts = chunkOf(deliveryIds, 30);
  for (let i = 0; i < parts.length; i += 1) {
    if (i) await sleep(220); // Airtable : 5 requêtes/seconde
    const formula = `OR(${parts[i].map(id => `RECORD_ID()='${escapeFormula(id)}'`).join(',')})`;
    for (const record of await listAirtableRecords(TABLES.deliveries, formula)) statuses.set(record.id, selectName(record.fields?.[DELIVERY_STATUS_FIELD]));
  }
  for (const item of items) item.delivStatus = statuses.get(item.deliveryId) || '';
  return { items };
}

const boardLabel = item => `${item.ref || item.orderId} — ${item.client}`;
const boardButtonName = item => `${(item.commandes ? `${item.commandes.length} cmd` : item.ref.split('-').pop() || item.orderId.slice(-6))} ${item.client}`.slice(0, 24);
const markupRows = markup => (Array.isArray(markup) ? markup : []);
const isChecked = button => /^s:rec/.test(button?.callback_data || '') && String(button.text || '').startsWith('☑');
const selectedFromMarkup = markup => new Set(markupRows(markup).flat().filter(isChecked).map(button => button.callback_data.slice(2)));

const setBox = (text, on) => String(text).replace(/^[☐☑]/, on ? '☑' : '☐');
const livreurLabel = name => (name === 'Aucun' ? 'Sans livreur' : name);
function groupItems(items) { // regroupe par livreur (ordre alphabétique, « Aucun » en dernier), garde l'ordre par date dans chaque groupe
  const map = new Map();
  for (const item of items) { const key = item.livreur || 'Aucun'; if (!map.has(key)) map.set(key, []); map.get(key).push(item); }
  return [...map.entries()].sort(([a], [b]) => (a === 'Aucun') - (b === 'Aucun') || a.localeCompare(b, 'fr'));
}
// Retire l'ancien bouton « Partir avec N » puis le remet (avec le bon N) juste avant « Actualiser ».
function withGroupButton(rows) {
  const kept = rows.filter(row => !row.some(button => button.callback_data === 'L:g'));
  const count = kept.flat().filter(isChecked).length;
  if (count > 0) {
    const at = kept.findIndex(row => row.some(button => button.callback_data === 'L:u'));
    kept.splice(at < 0 ? kept.length : at, 0, groupRow(count));
  }
  return { rows: kept, count };
}

function groupRow(count) {
  return [{ text: `🚚 Partir avec ${count} livraison${count > 1 ? 's' : ''}`, callback_data: 'L:g' }];
}

// Construit le texte (≤ 4096 caractères) et le clavier (≤ 100 boutons) à partir des données lues.
function renderDeliveryBoard(board, { selected = new Set(), report = '', who = '' } = {}) {
  const fiches = fusionnerFiches(board.items);
  const waiting = groupItems(fiches.filter(item => item.delivStatus === 'En attente')).flatMap(([, list]) => list);
  const onRoad = groupItems(fiches.filter(item => item.delivStatus === 'En cours de livraison')).flatMap(([, list]) => list);
  const ignored = fiches.length - waiting.length - onRoad.length;
  const shownA = waiting.slice(0, BOARD_MAX_A);
  const shownB = onRoad.slice(0, BOARD_MAX_B);
  const groupsA = groupItems(shownA);
  const groupsB = groupItems(shownB);
  const needHeader = (groups, list) => groups.length >= 2 || list.length >= 2;
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const lines = [];
  if (report) lines.push(report, '');
  lines.push(`🚚 Livraisons${who ? ` de ${who}` : ''} · mis à jour à ${time}`, '');
  if (!waiting.length && !onRoad.length) lines.push('Aucune livraison à traiter pour le moment.');
  if (waiting.length) {
    lines.push(`📦 À envoyer (${waiting.length}) : coche puis « Partir avec N », ou « 🚚 Partir » seul`);
    for (const [name, list] of groupsA) {
      if (groupsA.length >= 2) lines.push(`👤 ${livreurLabel(name)} (${list.length})`);
      for (const item of list) lines.push(`• ${boardLabel(item)}${item.commandes && item.amountDue !== null ? ` — à encaisser : ${formatFcfa(item.amountDue)}${detailSomme(item.montants)}` : ''}`);
    }
    if (waiting.length > shownA.length) lines.push(`… et ${waiting.length - shownA.length} autre(s) : traite celles-ci puis « Actualiser ».`);
    lines.push('');
  }
  if (onRoad.length) {
    lines.push(`🚚 En cours de livraison (${onRoad.length}) : clique sur « Saisir montant » après remise du colis, puis déclare le montant réellement reçu`);
    for (const [name, list] of groupsB) {
      if (groupsB.length >= 2) lines.push(`👤 ${livreurLabel(name)} (${list.length})`);
      for (const item of list) {
        const dueLabel = item.amountDue === null ? 'montant dû indisponible' : item.amountDue > 0 ? `à encaisser : ${formatFcfa(item.amountDue)}${detailSomme(item.montants || [])}` : 'déjà payé — 0 FCFA restant';
        lines.push(`• ${boardLabel(item)} — ${dueLabel}`);
      }
    }
    if (onRoad.length > shownB.length) lines.push(`… et ${onRoad.length - shownB.length} autre(s) : traite celles-ci puis « Actualiser ».`);
    lines.push('');
  }
  if (ignored > 0) lines.push(`ℹ️ ${ignored} commande(s) « En préparation » sans fiche exploitable (fiche absente ou statut autre) : voir Airtable. Si un regroupement est en attente, il se valide dans le bot commercial.`);

  const rows = [];
  let count = 0;
  for (const [name, list] of groupsA) {
    // Un bouton par livreur : « tout cocher / décocher » ses commandes (la sélection reste dans le clavier).
    if (needHeader(groupsA, list)) rows.push([{ text: `👤 ${livreurLabel(name)} (${list.length}) · tout cocher`, callback_data: `t:${name.slice(0, 20)}` }]);
    for (const item of list) {
      const on = selected.has(item.orderId);
      if (on) count += 1;
      rows.push([
        { text: `${on ? '☑' : '☐'} ${boardButtonName(item)}`, callback_data: `s:${item.orderId}` },
        { text: '📄 Fiche', callback_data: `f:${item.orderId}` },
        { text: '🚚 Partir', callback_data: `g:${item.orderId}` }
      ]);
    }
  }
  for (const item of shownB) {
    const action = item.amountDue === null
      ? '⚠️ Montant dû indisponible'
      : item.amountDue > 0 ? `📥 Saisir montant encaissé (${formatFcfa(item.amountDue)})` : '📥 Confirmer livraison (0 FCFA)';
    rows.push([{ text: `📄 Fiche · ${boardButtonName(item)}`.slice(0, 64), callback_data: `f:${item.orderId}` }]);
    if (item.amountDue !== null) rows.push([{ text: `${action} · ${boardButtonName(item)}`.slice(0, 64), callback_data: `k:${item.orderId}` }]);
  }
  if (count > 0) rows.push(groupRow(count));
  rows.push([{ text: BUTTON_LABELS.actualiserLivraisons, callback_data: 'L:u' }]);
  return { text: lines.join('\n').trim().slice(0, 4000), markup: { inline_keyboard: rows } };
}

// Garde-fous appliqués commande par commande ; chaque départ met à jour COMMANDES et LIVRAISONS.
async function startDeliveries(board, orderIds, actor = { role: 'owner' }) {
  const done = [];
  const refused = [];
  const eligible = [];
  // Une fiche regroupée part en entier : ses autres commandes prêtes suivent celle qui a été choisie.
  const fichesChoisies = new Set(board.items.filter(item => orderIds.includes(item.orderId) && item.deliveryId).map(item => item.deliveryId));
  const suivent = board.items.filter(item => fichesChoisies.has(item.deliveryId) && item.orderStatus === 'En préparation' && item.delivStatus === 'En attente' && canAct(item, actor)).map(item => item.orderId);
  const parties = new Set();
  for (const orderId of [...new Set([...orderIds, ...suivent])]) {
    const item = board.items.find(entry => entry.orderId === orderId);
    if (!item) { refused.push({ item: { orderId, ref: '', client: '' }, reason: 'commande introuvable ou déjà clôturée' }); continue; }
    if (!canAct(item, actor)) { refused.push({ item, reason: 'pas attribuée à toi (colonne « Livreur »)' }); continue; }
    if (!item.deliveryId) { refused.push({ item, reason: 'aucune fiche LIVRAISONS liée' }); continue; }
    if (item.orderStatus !== 'En préparation') { refused.push({ item, reason: `commande « ${item.orderStatus || 'sans statut'} », il faut « En préparation »` }); continue; }
    if (item.delivStatus === 'En cours de livraison') { refused.push({ item, reason: 'déjà en cours de livraison' }); continue; }
    if (item.delivStatus === 'Reçu par le client') { refused.push({ item, reason: 'déjà livrée' }); continue; }
    if (item.delivStatus !== 'En attente') { refused.push({ item, reason: `fiche « ${item.delivStatus || 'sans statut'} », il faut « En attente »` }); continue; }
    eligible.push(item);
  }
  // Une commande à la fois : les deux tables sont mises à jour ensemble avec rollback si nécessaire.
  for (let i = 0; i < eligible.length; i += 1) {
    if (i) await sleep(1300); // 6 appels par commande (horodatage compris) : rester sous la limite Airtable de 5 requêtes/seconde
    const item = eligible[i];
    try {
      const order = await airtable(`${TABLES.orders}/${item.orderId}?returnFieldsByFieldId=true`, 'GET');
      const delivery = await airtable(`${TABLES.deliveries}/${item.deliveryId}?returnFieldsByFieldId=true`, 'GET');
      if (selectName(order.fields?.[F.orderStatus]) !== 'En préparation' || (selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]) !== 'En attente' && !parties.has(item.deliveryId))) {
        refused.push({ item, reason: 'statut modifié entre-temps ; actualise la liste', retry: true });
        continue;
      }
      await setOrderAndDeliveryInTransit(order, delivery, item.deliveryId);
      item.orderStatus = 'En cours de livraison';
      item.delivStatus = 'En cours de livraison';
      parties.add(item.deliveryId);
      done.push(item);
    } catch (error) {
      console.error('[LIVRAISON] Départ groupé : transition refusée :', item.orderId, error.message);
      refused.push({ item, reason: 'erreur Airtable ; actualise puis réessaie', retry: true });
    }
  }
  return { done, refused };
}

const refCommande = record => clean(record.fields?.[F.orderReference], 80) || record.id;
const ligneCommandes = liste => `Commande${liste.length > 1 ? `s regroupées (${liste.length})` : ''} : ${refsCourtes(liste.map(refCommande))}`;
// Le bouton de clôture ouvre une saisie libre : le livreur déclare le montant réellement reçu.
// Telegram utilise ForceReply ; le code de suivi dans le message permet de retrouver la commande
// sans mémoire serveur (important pour les fonctions serverless).
async function beginDeliveryAmountEntry(chatId, orderId, actor = { role: 'owner' }) {
  const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
  const deliveryId = firstOf(order.fields?.[ORDER_DELIVERIES_FIELD]);
  if (!deliveryId) return { ok: false, reason: 'aucune fiche de livraison liée à cette commande' };
  const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
  const orderStatus = selectName(order.fields?.[F.orderStatus]);
  const deliveryStatus = selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]);
  const livreur = selectName(order.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun';
  if (!seesAll(actor) && !sameName(livreur, actor.name)) return { ok: false, reason: 'cette commande ne t’est pas attribuée' };
  if (!['En cours de livraison', 'En préparation'].includes(orderStatus)) return { ok: false, reason: `la commande est « ${orderStatus || 'sans statut'} », pas « En cours de livraison »` };
  if (deliveryStatus !== 'En cours de livraison') return { ok: false, reason: `la livraison est « ${deliveryStatus || 'sans statut'} », pas « En cours de livraison »` };
  const { liste, enRetard, montants, total: amountDue } = await lireFicheRegroupee(order, delivery);
  if (amountDue === null) return { ok: false, reason: 'montant restant à encaisser indisponible dans Airtable' };
  const marker = `[NORDSHOP_AMOUNT|${orderId}|${amountDue}]`;
  await telegram('sendMessage', {
    chat_id: chatId,
    text: `📥 Saisie de l’encaissement\n${ligneCommandes(liste)}\nMontant attendu : ${formatFcfa(amountDue)}${detailSomme(montants)}${enRetard.length ? `\n⚠️ Même fiche, pas encore préparée (non comptée) : ${refsCourtes(enRetard)}` : ''}\n\nRéponds à ce message en indiquant le montant réellement encaissé, uniquement en chiffres (ex. : 8000).\nCode de suivi : ${marker}`,
    reply_markup: { force_reply: true, selective: true, input_field_placeholder: 'Montant reçu en FCFA' }
  });
  return { ok: true, amountDue };
}

// L'encaissement COD est créé ici après validation explicite du bouton Telegram.
// Chaque montant positif crée un paiement PAIEMENTS et son écriture JOURNAL FINANCIER liée à la livraison.

async function savePendingCollectionDraft(chatId, orderId, expectedAmount, actualAmount, explanation, actor, replyToMessageId, silencieux = false) {
  if (!actor || (!can(actor, 'livraisons') && !seesAll(actor))) return { ok: false, reason: 'tu n’as pas accès à la saisie des encaissements de livraison' };
  const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
  const deliveryId = firstOf(order.fields?.[ORDER_DELIVERIES_FIELD]);
  if (!deliveryId) return { ok: false, reason: 'fiche de livraison introuvable' };
  const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
  const orderStatus = selectName(order.fields?.[F.orderStatus]);
  const deliveryStatus = selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]);
  const livreur = selectName(order.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun';
  if (!seesAll(actor) && !sameName(livreur, actor.name)) return { ok: false, reason: 'cette commande ne t’est pas attribuée' };
  if (!['En cours de livraison', 'En préparation'].includes(orderStatus) || deliveryStatus !== 'En cours de livraison') {
    return { ok: false, reason: `état modifié (commande : ${orderStatus || 'sans statut'} ; livraison : ${deliveryStatus || 'sans statut'})` };
  }
  // silencieux = une seule commande (« Ma tournée », ou répartition d'une fiche regroupée) ; sinon, somme de toute la fiche.
  const groupe = silencieux ? null : await lireFicheRegroupee(order, delivery);
  const currentDue = groupe ? groupe.total : amountDueFromOrder(order.fields || {});
  if (currentDue === null || currentDue !== expectedAmount) {
    return { ok: false, reason: 'le montant restant a changé. Actualise /livraisons et recommence.' };
  }
  if (!Number.isSafeInteger(actualAmount) || actualAmount < 0) return { ok: false, reason: 'montant encaissé invalide' };

  const token = randomUUID();
  const encodedExplanation = Buffer.from(clean(explanation, 500), 'utf8').toString('base64url');
  const marker = `[NORDSHOP_PENDING_COLLECTION|${token}|${expectedAmount}|${actualAmount}|${encodedExplanation}]`;
  const notes = String(delivery.fields?.[DELIVERY_NOTES_FIELD] || '')
    .replace(/\[NORDSHOP_PENDING_COLLECTION\|[0-9a-f-]{36}\|\d+\|\d+\|[A-Za-z0-9_-]*\]/g, '')
    .trim();
  await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', {
    fields: { [DELIVERY_NOTES_FIELD]: [notes, marker].filter(Boolean).join('\n\n') }
  });

  if (silencieux) return { ok: true, token };
  const gapText = actualAmount !== expectedAmount
    ? `\n⚠️ ${formatCollectionDifference(expectedAmount, actualAmount)}\n📨 Cet écart sera traité dans le bot comptable. Tu peux quand même clôturer la commande ici.`
    : '';
  const amountText = `Montant attendu : ${formatFcfa(expectedAmount)}${detailSomme(groupe.montants)}\nMontant déclaré : ${formatFcfa(actualAmount)}${gapText}`;
  await telegram('sendMessage', {
    chat_id: chatId,
    text: `🧾 Encaissement prêt à être enregistré\n${ligneCommandes(groupe.liste)}\n${amountText}\n\nAppuie sur le bouton pour enregistrer le montant dans « ${COD_TRANSIT_ACCOUNT_NAME} ».`,
    reply_markup: {
      inline_keyboard: [[{
        text: '💰 Enregistrer dans Encaissements en transit',
        callback_data: `e:${orderId}:${token}`
      }]]
    },
    ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {})
  });
  return { ok: true, token };
}

// « Ma tournée » : le livreur a confirmé avoir reçu exactement le montant attendu.
async function cloturerExact(chatId, orderId, amount, actor) {
  if (collectionLocks.has(orderId)) return { ok: false, reason: 'enregistrement déjà en cours' };
  collectionLocks.add(orderId);
  try {
    const draft = await savePendingCollectionDraft(chatId, orderId, amount, amount, '', actor, undefined, true);
    return draft.ok ? await finalizeDeliveryCollection(orderId, draft.token, actor) : draft;
  } finally { collectionLocks.delete(orderId); }
}

async function finalizeDeliveryCollection(orderId, token, actor) {
  const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
  const deliveryId = firstOf(order.fields?.[ORDER_DELIVERIES_FIELD]);
  if (!deliveryId) return { ok: false, reason: 'fiche de livraison introuvable' };
  const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
  const orderStatus = selectName(order.fields?.[F.orderStatus]);
  const deliveryStatus = selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]);
  const livreur = selectName(order.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun';
  if (!seesAll(actor) && !sameName(livreur, actor.name)) return { ok: false, reason: 'cette commande ne t’est pas attribuée' };
  if (!['En cours de livraison', 'En préparation'].includes(orderStatus) || deliveryStatus !== 'En cours de livraison') {
    return { ok: false, reason: `état modifié entre-temps (commande : ${orderStatus || 'sans statut'} ; livraison : ${deliveryStatus || 'sans statut'})` };
  }

  const notesBefore = String(delivery.fields?.[DELIVERY_NOTES_FIELD] || '');
  const escapedToken = String(token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const markerPattern = new RegExp(`\\[NORDSHOP_PENDING_COLLECTION\\|${escapedToken}\\|(\\d+)\\|(\\d+)\\|([A-Za-z0-9_-]*)\\]`);
  const pendingMatch = markerPattern.exec(notesBefore);
  if (!pendingMatch) return { ok: false, reason: 'cette saisie a expiré ou a déjà été traitée. Relance la saisie du montant.' };

  const expectedAmount = Number(pendingMatch[1]);
  const actualAmount = Number(pendingMatch[2]);
  let explanation = '';
  try { explanation = Buffer.from(pendingMatch[3] || '', 'base64url').toString('utf8'); }
  catch { return { ok: false, reason: 'la justification enregistrée est illisible.' }; }

  const currentDue = amountDueFromOrder(order.fields || {});
  if (currentDue === null || currentDue !== expectedAmount) {
    return { ok: false, reason: 'le montant restant a changé depuis la saisie. Actualise /livraisons et recommence.' };
  }
  if (!Number.isSafeInteger(actualAmount) || actualAmount < 0) return { ok: false, reason: 'montant encaissé invalide' };

  const difference = actualAmount - expectedAmount;
  const collectionFields = deliveryCollectionFields(expectedAmount, actualAmount);
  // Fiche regroupée : elle reste « En cours de livraison » tant que ses autres commandes ne sont pas closes, et les montants s'additionnent.
  const autres = [];
  for (const id of (delivery.fields?.[DELIVERY_ORDERS_FIELD] || []).filter(id => id !== orderId)) {
    const autre = await airtable(`${TABLES.orders}/${id}?returnFieldsByFieldId=true`, 'GET');
    autres.push(selectName(autre.fields?.[F.orderStatus]));
  }
  const resteACloturer = autres.some(etat => !['Terminée', 'Annulée', 'Rejetée'].includes(etat));
  const dejaEncaisse = autres.includes(ORDER_STATUS_TERMINATED) ? Number(delivery.fields?.[DELIVERY_COLLECTED_AMOUNT_FIELD]) || 0 : 0;
  const ancienEncaissement = autres.includes(ORDER_STATUS_TERMINATED) ? selectName(delivery.fields?.[DELIVERY_COLLECTION_STATUS_FIELD]) : '';
  if (ancienEncaissement === 'À vérifier par Ahidjo' || (dejaEncaisse > 0 && collectionFields[DELIVERY_COLLECTION_STATUS_FIELD] === 'Non concerné')) {
    collectionFields[DELIVERY_COLLECTION_STATUS_FIELD] = ancienEncaissement || collectionFields[DELIVERY_COLLECTION_STATUS_FIELD];
  }
  const oldDeliveryFields = {
    [DELIVERY_STATUS_FIELD]: delivery.fields?.[DELIVERY_STATUS_FIELD]?.name || delivery.fields?.[DELIVERY_STATUS_FIELD] || 'En cours de livraison',
    [DELIVERY_COLLECTION_STATUS_FIELD]: delivery.fields?.[DELIVERY_COLLECTION_STATUS_FIELD]?.name || delivery.fields?.[DELIVERY_COLLECTION_STATUS_FIELD] || null,
    [DELIVERY_COLLECTED_AMOUNT_FIELD]: delivery.fields?.[DELIVERY_COLLECTED_AMOUNT_FIELD] ?? null,
    [DELIVERY_NOTES_FIELD]: delivery.fields?.[DELIVERY_NOTES_FIELD] ?? null,
    [DELIVERY_ACCOUNT_FIELD]: delivery.fields?.[DELIVERY_ACCOUNT_FIELD] || [],
    [DELIVERY_JOURNAL_LINK_FIELD]: delivery.fields?.[DELIVERY_JOURNAL_LINK_FIELD] || [],
    [DELIVERY_PAYMENT_CREATED_FIELD]: delivery.fields?.[DELIVERY_PAYMENT_CREATED_FIELD] ?? false,
    [DELIVERY_COD_ACCOUNTING_FIELD]: delivery.fields?.[DELIVERY_COD_ACCOUNTING_FIELD] ?? false
  };

  let notes = notesBefore.replace(pendingMatch[0], '').trim();
  if (difference !== 0) {
    const entry = `Écart d’encaissement déclaré via Telegram — attendu : ${formatFcfa(expectedAmount)} ; encaissé : ${formatFcfa(actualAmount)} ; ${formatCollectionDifference(expectedAmount, actualAmount)}${difference < 0 ? '. À valider dans le bot comptable.' : '. Surplus (gain) confirmé automatiquement.'}${clean(explanation, 500) ? ` Justification du livreur : ${clean(explanation, 500)}` : ''}`;
    notes = [notes, entry].filter(Boolean).join('\n\n');
  }

  let paymentId = '';
  let journalId = '';
  let createdPayment = false;
  if (actualAmount > 0) {
    const orderReference = clean(order.fields?.[F.orderReference], 80) || orderId;
    const transactionReference = `COD-${orderId}`;
    const paymentReference = `COD-${orderReference}`;
    invalidateAirtableTableCache(TABLES.payments);
    const existingPayments = await listAirtableRecords(
      TABLES.payments,
      `{Référence transaction}='${escapeFormula(transactionReference)}'`
    );
    let payment = existingPayments[0] || null;

    if (payment) {
      const existingAmount = Number(payment.fields?.[F.payAmount]) || 0;
      if (existingAmount !== actualAmount) {
        return { ok: false, reason: `un encaissement COD existe déjà pour un autre montant (${formatFcfa(existingAmount)}). Vérifie PAIEMENTS avant de continuer.` };
      }
      paymentId = payment.id;
      const existingAccount = firstOf(payment.fields?.[F.payAccount]);
      if (existingAccount !== COD_TRANSIT_ACCOUNT_ID) {
        await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', {
          fields: {
            [F.payAccount]: [COD_TRANSIT_ACCOUNT_ID],
            [F.payOrder]: [orderId],
            [F.payMethod]: 'Paiement à la livraison'
          }
        });
      }
    } else {
      const created = await airtable(TABLES.payments, 'POST', { fields: {
        [F.payRef]: paymentReference,
        [F.payDate]: new Date().toISOString().slice(0, 10),
        [F.payAmount]: actualAmount,
        [F.payMethod]: 'Paiement à la livraison',
        [F.payState]: 'À vérifier',
        [F.payOrder]: [orderId],
        [F.payAccount]: [COD_TRANSIT_ACCOUNT_ID],
        [PAYMENT_TRANSACTION_FIELD]: transactionReference,
        [F.payJournalDone]: false
      } });
      paymentId = created.id || '';
      if (!paymentId) throw new Error('Airtable n’a pas confirmé la création du paiement COD.');
      createdPayment = true;
    }

    try {
      const ensuredJournal = await ensureJournalEntry(paymentId);
      if (!ensuredJournal) throw new Error('L’écriture du JOURNAL FINANCIER n’a pas été confirmée.');
      journalId = typeof ensuredJournal === 'string' ? ensuredJournal : '';
      if (!journalId) {
        const rows = await listAirtableRecords(TABLES.journal, `{Référence mouvement}='PAY-${paymentId}'`);
        journalId = rows[0]?.id || '';
      }
      if (!journalId) throw new Error('L’écriture du journal est introuvable après sa création.');

      await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', {
        fields: { [JOURNAL_FIELDS.delivery]: [deliveryId] }
      });

      if (difference >= 0) { // exact ou surplus : confirmé tout de suite ; un manque reste « À vérifier » (bot comptable)
        await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', { fields: { [F.payState]: 'Confirmé' } });
        await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', { fields: { [FB_JOURNAL_FIELDS.status]: 'Confirmé' } });
      }
    } catch (journalError) {
      // Pas de mouvement sans écriture : si la création du journal échoue, on annule le paiement
      // fraîchement créé. Un paiement préexistant reste en attente et peut être réparé.
      if (createdPayment) {
        await airtable(`${TABLES.payments}/${paymentId}`, 'DELETE')
          .catch(rollbackError => console.error('[AIRTABLE] Suppression du paiement COD sans journal impossible :', rollbackError.message));
      }
      throw journalError;
    }
  }

  try {
    const journaux = [...new Set([...(dejaEncaisse > 0 ? delivery.fields?.[DELIVERY_JOURNAL_LINK_FIELD] || [] : []), ...(journalId ? [journalId] : [])])];
    const encaisse = dejaEncaisse + actualAmount;
    await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: {
      [DELIVERY_STATUS_FIELD]: resteACloturer ? 'En cours de livraison' : 'Reçu par le client',
      [DELIVERY_COLLECTION_STATUS_FIELD]: collectionFields[DELIVERY_COLLECTION_STATUS_FIELD],
      [DELIVERY_COLLECTED_AMOUNT_FIELD]: encaisse,
      [DELIVERY_NOTES_FIELD]: notes,
      // Le compte de transit est le compte de PASSAGE (écriture du paiement + journal) : on ne le met jamais dans le champ
      // « compte final », sinon le bot comptable ne peut plus transférer l'argent. Le compte final est choisi à la remise.
      [DELIVERY_ACCOUNT_FIELD]: encaisse > 0 ? (delivery.fields?.[DELIVERY_ACCOUNT_FIELD] || []).filter(id => id !== COD_TRANSIT_ACCOUNT_ID) : [],
      ...(encaisse > 0 && !delivery.fields?.[DELIVERY_COD_PAYMENT_METHOD_FIELD] ? { [DELIVERY_COD_PAYMENT_METHOD_FIELD]: 'Espèces' } : {}),
      [DELIVERY_JOURNAL_LINK_FIELD]: journaux,
      [DELIVERY_PAYMENT_CREATED_FIELD]: Boolean(paymentId) || encaisse > 0,
      [DELIVERY_COD_ACCOUNTING_FIELD]: journaux.length > 0 && !resteACloturer // la remise d'argent se déclare quand toute la fiche est close
    } });
    try {
      await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: ORDER_STATUS_TERMINATED } });
      await stampOrderDate(orderId, ORDER_DELIVERED_AT_FIELD, order?.fields?.[ORDER_DELIVERED_AT_FIELD]);
    } catch (orderError) {
      // Airtable n'offre pas de transaction multi-tables : on restaure la fiche livraison,
      // mais on conserve le paiement et son journal si l'argent a réellement été encaissé.
      await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: oldDeliveryFields })
        .catch(rollbackError => console.error('[LIVRAISON] Rollback livraison impossible :', orderId, rollbackError.message));
      throw orderError;
    }
  } catch (error) {
    console.error('[LIVRAISON] Clôture livraison/commande refusée :', orderId, error.message);
    return { ok: false, reason: `écriture Airtable impossible : ${clean(error.message, 180)}` };
  }
  await setOrderDeliveryStatus(orderId, ORDER_DELIVERY_STATUS.delivered, order.fields?.[F.deliveryStatus]);

  if (paymentId) {
    syncOrderPaymentStatus(orderId);
    if (difference >= 0) syncInvoicePayment(orderId);
  } else {
    syncInvoicePayment(orderId);
  }
  return {
    ok: true, deliveryId, expectedAmount, actualAmount, difference, resteACloturer, totalFiche: dejaEncaisse + actualAmount,
    collectionStatus: collectionFields[DELIVERY_COLLECTION_STATUS_FIELD],
    paymentId, journalId, paymentState: difference >= 0 ? 'Confirmé' : 'À vérifier'
  };
}

// Partage le montant reçu entre les commandes d'une fiche : chacune est soldée dans l'ordre, la dernière prend le surplus.
// Un manque reste ainsi sur un seul paiement partiel, que le bot comptable valide une seule fois.
function partagerMontant(montants, recu) {
  let reste = recu;
  return montants.map((du, i) => { const part = i === montants.length - 1 ? reste : Math.min(du, reste); reste -= part; return part; });
}
// Clôture d'une fiche regroupée en une seule saisie : chaque commande garde son paiement et son écriture de journal.
async function finalizeSlipCollection(orderId, token, actor) {
  const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
  const deliveryId = firstOf(order.fields?.[ORDER_DELIVERIES_FIELD]);
  const delivery = deliveryId ? await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET') : null;
  if (!delivery || !OUVERTES.includes(selectName(order.fields?.[F.orderStatus]))) return finalizeDeliveryCollection(orderId, token, actor);
  const { liste, montants, total } = await lireFicheRegroupee(order, delivery);
  if (liste.length < 2) return finalizeDeliveryCollection(orderId, token, actor);

  const saisie = new RegExp(`\\[NORDSHOP_PENDING_COLLECTION\\|${String(token).replace(/[^0-9a-f-]/gi, '')}\\|(\\d+)\\|(\\d+)\\|`).exec(String(delivery.fields?.[DELIVERY_NOTES_FIELD] || ''));
  if (!saisie) return { ok: false, reason: 'cette saisie a expiré ou a déjà été traitée. Relance la saisie du montant.' };
  const attendu = Number(saisie[1]); const recu = Number(saisie[2]);
  if (total === null || total !== attendu) return { ok: false, reason: 'le montant total de la fiche a changé depuis la saisie. Actualise /livraisons et recommence.' };
  if (!seesAll(actor) && liste.some(record => !sameName(selectName(record.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun', actor.name))) return { ok: false, reason: 'une commande de cette fiche est attribuée à un autre livreur' };

  const autres = liste.map(record => record.id).filter(id => id !== orderId);
  if (autres.some(id => collectionLocks.has(id))) return { ok: false, reason: 'enregistrement déjà en cours' };
  autres.forEach(id => collectionLocks.add(id));
  try {
    const parts = partagerMontant(montants, recu);
    const faits = []; let dernier = null;
    for (let i = 0; i < liste.length; i += 1) {
      let r;
      try {
        const saisieCommande = await savePendingCollectionDraft(null, liste[i].id, montants[i], parts[i], '', actor, undefined, true);
        r = saisieCommande.ok ? await finalizeDeliveryCollection(liste[i].id, saisieCommande.token, actor) : saisieCommande;
      } catch (error) {
        console.error('[LIVRAISON] Fiche regroupée :', liste[i].id, error.message);
        r = { ok: false, reason: 'Airtable ne répond pas' };
      }
      if (!r.ok) {
        if (!faits.length) return r;
        const note = parts.slice(0, faits.length).reduce((s, m) => s + m, 0);
        return { ok: false, partiel: true, reason: `${refCommande(liste[i])} : ${r.reason}.\nDéjà enregistré : ${refsCourtes(faits)}, ${formatFcfa(note)} sur ${formatFcfa(recu)} reçus.\nOuvre /livraisons et saisis le reste : ${formatFcfa(recu - note)}.` };
      }
      dernier = r; faits.push(refCommande(liste[i]));
    }
    const difference = recu - attendu;
    if (difference !== 0) { // dernière ligne « attendu ; encaissé » de la note : c'est celle que lit le bot comptable
      const fiche = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
      const bilan = `Total de la fiche regroupée (${liste.length} commandes) — attendu : ${formatFcfa(attendu)} ; encaissé : ${formatFcfa(recu)} ; ${formatCollectionDifference(attendu, recu)}.`;
      await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: { [DELIVERY_NOTES_FIELD]: [String(fiche.fields?.[DELIVERY_NOTES_FIELD] || '').trim(), bilan].filter(Boolean).join('\n\n') } })
        .catch(error => console.error('[LIVRAISON] Bilan de la fiche regroupée non noté :', deliveryId, error.message));
    }
    return { ...dernier, expectedAmount: attendu, actualAmount: recu, difference, commandes: ligneCommandes(liste) };
  } finally { autres.forEach(id => collectionLocks.delete(id)); }
}

async function handleCollectionSaveCallback(callback, ack, orderId, token, actor) {
  const chatId = callback.message?.chat?.id;
  if (!chatId || (!can(actor, 'livraisons') && !seesAll(actor))) {
    await ack({ callback_query_id: callback.id, text: 'Action non autorisée.', show_alert: true });
    return;
  }
  if (collectionLocks.has(orderId)) {
    await ack({ callback_query_id: callback.id, text: 'Enregistrement déjà en cours…' });
    return;
  }
  collectionLocks.add(orderId);
  try {
    const result = await finalizeSlipCollection(orderId, token, actor);
    if (result.partiel) { // l'argent déjà enregistré doit rester lisible : message, pas simple bulle
      await ack({ callback_query_id: callback.id, text: 'Enregistrement incomplet.', show_alert: true });
      await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Enregistrement incomplet\n${result.reason}` });
      return;
    }
    if (!result.ok) {
      await ack({ callback_query_id: callback.id, text: result.reason.slice(0, 180), show_alert: true });
      return;
    }
    await ack({ callback_query_id: callback.id, text: 'Encaissement enregistré.' });
    const details = result.difference === 0
      ? `Montant confirmé : ${formatFcfa(result.actualAmount)}`
      : result.difference > 0
        ? `Montant confirmé : ${formatFcfa(result.actualAmount)}\n${formatCollectionDifference(result.expectedAmount, result.actualAmount)} (gain) — confirmé automatiquement, facture réglée.`
        : `Montant encaissé : ${formatFcfa(result.actualAmount)}\n${formatCollectionDifference(result.expectedAmount, result.actualAmount)}\n📨 L’écart (gain ou perte) est transmis au bot comptable pour validation. La commande reste clôturée.`;
    await telegram('sendMessage', {
      chat_id: chatId,
      text: `✅ Livraison clôturée.\n${result.commandes ? `${result.commandes}\n` : ''}Commande : ${ORDER_STATUS_TERMINATED}\n${details}\nCompte : ${COD_TRANSIT_ACCOUNT_NAME}\nJournal financier : ${result.journalId ? 'écriture créée' : 'aucun mouvement (montant nul)'}.`
      ,reply_markup: result.deliveryId && result.totalFiche > 0 && !result.resteACloturer ? { inline_keyboard: [[{ text: '💸 Argent remis à Ahidjo', callback_data: `h:${result.deliveryId}` }]] } : undefined
    });
    const sujet = callback.message?.is_topic_message ? callback.message.message_thread_id : undefined;
    await tournee.apresCloture(chatId, actor, callback.from?.id, orderId, result.actualAmount, sujet).catch(error => console.error('[TOURNEE] Client suivant :', error.message));
  } catch (error) {
    console.error('[LIVRAISON] Enregistrement encaissement transit :', orderId, error.message);
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : aucun nouvel enregistrement confirmé. Réessaie.', show_alert: true });
  } finally {
    collectionLocks.delete(orderId);
  }
}

// ---- « Argent remis à Ahidjo » : coche LIVRAISONS › « Argent remis à Ahidjo ? » puis transmet au bot comptable ----
const DELIVERY_HANDED_FIELD = 'flddOtKfVXXYxSKg4'; // LIVRAISONS : « Argent remis à Ahidjo ? » (case à cocher)
const handedLocks = new Set();

// Envoie la demande d'enregistrement de la remise via le BOT COMPTABLE (c'est lui qui doit recevoir le clic sur ses boutons).
// Destinataires : le propriétaire (TELEGRAM_CHAT_ID) et les « valideur » de COMPTA_EQUIPE.
async function notifyComptaHandover(deliveryId, reference, amount, who) {
  const token = process.env.TELEGRAM_COMPTA_BOT_TOKEN;
  if (!token) return { sent: 0, reason: 'TELEGRAM_COMPTA_BOT_TOKEN absent' };
  const targets = new Set([String(process.env.TELEGRAM_CHAT_ID || '')]);
  for (const part of String(process.env.COMPTA_EQUIPE || '').split(',')) {
    const [id, , role] = part.split(':').map(value => String(value || '').trim());
    if (id && role === 'valideur') targets.add(id);
  }
  targets.delete('');
  let sent = 0;
  for (const chat_id of targets) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id,
          text: `💸 Remise déclarée — ${reference}\nMontant attendu : ${formatFcfa(amount)}\nDéclarée par : ${who}\nCompte : ${COD_TRANSIT_ACCOUNT_NAME} → compte final.\nEnregistre la remise pour créer les écritures TRF-OUT / TRF-IN du JOURNAL FINANCIER.`,
          reply_markup: { inline_keyboard: [[{ text: `💸 ${reference}`.slice(0, 40), callback_data: `r:${deliveryId}` }, { text: '✏️ Autre montant', callback_data: `d:${deliveryId}` }]] }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok !== false) sent += 1; else console.error('[COMPTA-NOTIF] Telegram :', data.description || res.status);
    } catch (error) { console.error('[COMPTA-NOTIF] Échec :', error.message); }
  }
  return { sent };
}

async function handleHandedCallback(callback, ack, deliveryId, actor) {
  if (!can(actor, 'livraisons') && !seesAll(actor)) {
    await ack({ callback_query_id: callback.id, text: 'Action non autorisée.', show_alert: true });
    return;
  }
  if (handedLocks.has(deliveryId)) { await ack({ callback_query_id: callback.id, text: 'Déjà en cours…' }); return; }
  handedLocks.add(deliveryId);
  const chatId = callback.message?.chat?.id;
  try {
    const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
    const f = delivery.fields || {};
    const reference = clean(f[DELIVERY_FIELDS.ref], 60) || deliveryId.slice(-6);
    const amount = Number(f[DELIVERY_COLLECTED_AMOUNT_FIELD]) || 0;
    if (!f[DELIVERY_COD_ACCOUNTING_FIELD] || amount <= 0) {
      await ack({ callback_query_id: callback.id, text: 'Encaissement pas encore comptabilisé : rien à remettre.', show_alert: true });
      return;
    }
    if (f[DELIVERY_HANDED_FIELD]) { await ack({ callback_query_id: callback.id, text: 'Remise déjà déclarée.' }); return; }
    const who = `${actor.name || 'Propriétaire'} (${callback.from?.id})`;
    const note = `[${new Date().toISOString().slice(0, 10)}] Remise déclarée à Ahidjo par ${who} via le bot livraison.`;
    await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: {
      [DELIVERY_HANDED_FIELD]: true,
      [DELIVERY_NOTES_FIELD]: [String(f[DELIVERY_NOTES_FIELD] || '').trim(), note].filter(Boolean).join('\n')
    } });
    const notif = await notifyComptaHandover(deliveryId, reference, amount, who);
    await ack({ callback_query_id: callback.id, text: 'Remise déclarée.' });
    if (chatId) {
      await telegram('sendMessage', { chat_id: chatId, text: notif.sent
        ? `✅ Remise déclarée (${formatFcfa(amount)}). Le bot comptable a été prévenu : il enregistre le transfert vers le compte final.`
        : `✅ Remise déclarée (${formatFcfa(amount)}), mais le bot comptable n’a pas pu être prévenu (${notif.reason || 'envoi échoué'}). Ouvre « 💸 Remises & transferts » dans le bot comptable.` });
    }
    if (callback.message?.message_id && chatId) {
      const rows = (callback.message.reply_markup?.inline_keyboard || []).map(row => row.filter(button => button.callback_data !== `h:${deliveryId}`)).filter(row => row.length);
      await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: callback.message.message_id, reply_markup: { inline_keyboard: rows } }).catch(() => {});
    }
  } catch (error) {
    console.error('[LIVRAISON] Remise à Ahidjo :', deliveryId, error.message);
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : remise non enregistrée. Réessaie.', show_alert: true });
  } finally { handedLocks.delete(deliveryId); }
}

// Tableau permanent « 💸 Argent à remettre à Ahidjo » : une ligne + un bouton par livraison encaissée dont l'argent n'a pas encore été remis.
// Un livreur ne voit que ses livraisons ; le propriétaire / « tout » voient tout.
async function sendHandoverBoard(chatId, actor, threadId) {
  if (!can(actor, 'livraisons') && !seesAll(actor)) return;
  try {
    const [deliveries, orders] = await Promise.all([listAirtableRecords(TABLES.deliveries), listAirtableRecords(TABLES.orders)]);
    const orderById = new Map(orders.map(record => [record.id, record]));
    const items = deliveries
      .filter(d => d.fields?.[DELIVERY_COD_ACCOUNTING_FIELD] && (Number(d.fields?.[DELIVERY_COLLECTED_AMOUNT_FIELD]) || 0) > 0
        && !d.fields?.[DELIVERY_HANDED_FIELD] && !d.fields?.['fld8tehLwUhrZdb3L'])
      .map(d => {
        const order = orderById.get(firstOf(d.fields?.[DELIVERY_FIELDS.order]));
        return {
          id: d.id,
          ref: clean(d.fields?.[DELIVERY_FIELDS.ref], 60) || d.id.slice(-6),
          amount: Number(d.fields?.[DELIVERY_COLLECTED_AMOUNT_FIELD]) || 0,
          livreur: selectName(order?.fields?.[ORDER_LIVREUR_FIELD]) || 'Aucun',
          client: asTextList(order?.fields?.[F.orderClientName])[0] || ''
        };
      })
      .filter(item => seesAll(actor) || sameName(item.livreur, actor.name));
    const shown = items.slice(0, 12);
    const total = items.reduce((sum, item) => sum + item.amount, 0);
    const lines = [`💸 ARGENT À REMETTRE À AHIDJO (${items.length})`];
    if (!items.length) lines.push('', '✅ Aucun argent à remettre pour le moment.');
    else {
      lines.push(`Total : ${formatFcfa(total)}`, '', 'Quand tu as remis l’argent à Ahidjo, appuie sur le bouton de la livraison. Le bot comptable est prévenu et enregistre le transfert vers le compte final.', '');
      for (const item of shown) lines.push(`• ${item.ref}${item.client ? ` — ${item.client}` : ''} — ${formatFcfa(item.amount)}${seesAll(actor) ? ` — ${item.livreur}` : ''}`);
      if (items.length > shown.length) lines.push(`… et ${items.length - shown.length} autre(s).`);
    }
    const keyboard = shown.map(item => [{ text: `💸 Remis à Ahidjo : ${item.ref.split('-').pop()} · ${formatFcfa(item.amount)}`.slice(0, 60), callback_data: `h:${item.id}` }]);
    keyboard.push([{ text: '🔄 Actualiser', callback_data: 'm:remise' }]);
    await telegram('sendMessage', { chat_id: chatId, text: lines.join('\n').slice(0, 3900), reply_markup: { inline_keyboard: keyboard }, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[LIVRAISON] Tableau argent à remettre :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Impossible de charger l’argent à remettre : ${clean(error.message, 180)}` }).catch(() => {});
  }
}

async function handleDeliveryReply(message, actor) {
  const replyText = String(message.reply_to_message?.text || '');
  const chatId = message.chat?.id;
  if (!chatId) return false;
  const amountMatch = /\[NORDSHOP_AMOUNT\|(rec[A-Za-z0-9]{14})\|(\d+)\]/.exec(replyText);
  const reasonMatch = /\[NORDSHOP_REASON\|(rec[A-Za-z0-9]{14})\|(\d+)\|(\d+)\]/.exec(replyText);
  if (!amountMatch && !reasonMatch) return false;
  if (!actor) {
    await telegram('sendMessage', { chat_id: chatId, text: '⛔ Tu n’es pas autorisé à déclarer cet encaissement.' });
    return true;
  }
  if (amountMatch) {
    const [, orderId, expectedRaw] = amountMatch;
    const expected = Number(expectedRaw);
    const actual = parseFcfaInput(message.text);
    if (actual === null) {
      await telegram('sendMessage', { chat_id: chatId, text: '⚠️ Montant invalide. Envoie un nombre entier en FCFA, par exemple : 8000.', reply_to_message_id: message.message_id });
      return true;
    }
    // Excédent ou manque : le premier bot ne demande plus de justification et ne traite plus l'écart.
    // Il prépare quand même la clôture ; l'écart (gain ou perte) est repris par le bot comptable.
    const result = await savePendingCollectionDraft(chatId, orderId, expected, actual, '', actor, message.message_id);
    if (!result.ok) await telegram('sendMessage', { chat_id: chatId, text: `❌ Encaissement non préparé : ${result.reason}`, reply_to_message_id: message.message_id });
    return true;
  }
  const [, orderId, expectedRaw, actualRaw] = reasonMatch;
  const explanation = clean(message.text, 500);
  if (explanation.length < 3) {
    await telegram('sendMessage', { chat_id: chatId, text: '⚠️ La justification est trop courte. Explique la différence en quelques mots.', reply_to_message_id: message.message_id });
    return true;
  }
  const expected = Number(expectedRaw);
  const actual = Number(actualRaw);
  const result = await savePendingCollectionDraft(chatId, orderId, expected, actual, explanation, actor, message.message_id);
  if (!result.ok) await telegram('sendMessage', { chat_id: chatId, text: `❌ Encaissement non préparé : ${result.reason}`, reply_to_message_id: message.message_id });
  return true;
}

function reportLines(title, done, refused) {
  const lines = [title];
  for (const item of done) lines.push(`✅ ${boardLabel(item)}`);
  for (const entry of refused) lines.push(`❌ ${entry.item.ref || entry.item.client ? boardLabel(entry.item) : entry.item.orderId} : ${entry.reason}`);
  return lines.join('\n').slice(0, 1200);
}

async function editBoardMessage(chatId, messageId, view) {
  if (!chatId || !messageId) return;
  await telegram('editMessageText', { chat_id: chatId, message_id: messageId, text: view.text, reply_markup: view.markup })
    .catch(error => { if (!/not modified/i.test(error.message)) console.error('[LIVRAISON] editMessageText :', error.message); });
}

// Commande /livraisons : envoie le tableau dans une conversation autorisée.
async function sendDeliveryBoard(chatId, actor = { role: 'owner', perms: new Set(['tout']) }, threadId) {
  try {
    const view = renderDeliveryBoard(boardFor(await loadDeliveryBoard(), actor), { who: seesAll(actor) ? '' : actor.name });
    await telegram('sendMessage', { chat_id: chatId, text: view.text, reply_markup: view.markup, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[LIVRAISON] /livraisons :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Liste des livraisons indisponible (${clean(error.message, 200)}). Réessaie dans un instant.` })
      .catch(sendError => console.error('[LIVRAISON] sendMessage :', sendError.message));
  }
}

// Bouton permanent « 📄 Fiches de livraison » : liste les commandes en préparation / en cours (celles du livreur seulement)
// avec un bouton par commande qui envoie la fiche PDF (lien GPS cliquable).
async function sendSlipBoard(chatId, actor, threadId) {
  try {
    const board = boardFor(await loadDeliveryBoard(), actor);
    const fiches = fusionnerFiches(board.items);
    const items = fiches.slice(0, 40);
    const lines = [`📄 FICHES DE LIVRAISON (${fiches.length})`, ''];
    const keyboard = items.map(item => [{ text: `📄 ${boardLabel(item)}`.slice(0, 60), callback_data: `f:${item.orderId}` }]);
    if (!items.length) lines.push('Aucune commande en préparation ou en cours de livraison.');
    else lines.push('Appuie sur une commande pour recevoir sa fiche (PDF).');
    keyboard.push([{ text: '🔄 Actualiser', callback_data: 'm:fiches' }]);
    await telegram('sendMessage', { chat_id: chatId, text: lines.join('\n').slice(0, 3900), reply_markup: { inline_keyboard: keyboard }, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[LIVRAISON] Fiches de livraison :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Liste des fiches indisponible (${clean(error.message, 160)}). Réessaie dans un instant.` }).catch(() => {});
  }
}

// Livraisons à faire, avec la ville et le WhatsApp de la fiche client : « Carte du jour ».
async function loadDeliveryStops(actor) {
  const board = boardFor(await loadDeliveryBoard(), actor);
  return avecClients(board.items.filter(item => ['En attente', 'En cours de livraison', ''].includes(item.delivStatus)));
}
async function avecClients(items) {
  const clients = new Map();
  const clientIds = [...new Set(items.map(item => item.clientId).filter(id => /^rec\w+$/.test(id)))];
  for (const part of chunkOf(clientIds, 30)) { // sans ces fiches, la tournée s'affiche quand même
    await listAirtableRecords(TABLES.clients, `OR(${part.map(id => `RECORD_ID()='${id}'`).join(',')})`)
      .then(list => list.forEach(record => clients.set(record.id, record.fields || {})))
      .catch(error => console.warn('[LIVRAISON] Carte, fiches clients :', error.message));
  }
  return items.map(item => ({
    ...item, date: item.createdAt, ville: clean(clients.get(item.clientId)?.[F.clientCity], 80), whatsapp: clean(clients.get(item.clientId)?.[F.clientWhatsApp], 30)
  }));
}
// Bouton « 🗺️ Carte du jour » : fichier KML à ouvrir avec MAPS.ME (carte hors ligne). Chacun reçoit seulement ses livraisons.
async function sendDeliveryMap(chatId, actor, threadId) {
  const topic = threadId ? { message_thread_id: threadId } : {};
  try {
    const items = await loadDeliveryStops(actor);
    await envoyerCarte(chatId, require('../../lib/carte-livraisons').carteLivraisons(items), threadId, items.length
      ? '🗺️ Aucune livraison avec position GPS pour le moment.'
      : seesAll(actor) ? '🗺️ Aucune commande en préparation ou en cours de livraison.' : '🗺️ Aucune livraison ne t’est attribuée pour le moment.');
  } catch (error) {
    console.error('[LIVRAISON] Carte du jour :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Carte indisponible (${clean(error.message, 160)}). Réessaie dans un instant.`, ...topic }).catch(() => {});
  }
}
// Envoie le fichier KML, puis la liste des commandes sans position. « vide » : message quand il n'y a aucun point.
async function envoyerCarte(chatId, carte, threadId, vide, titre = '🗺️ Carte du jour') {
  const topic = threadId ? { message_thread_id: threadId } : {};
  const manquantes = carte.sansGps.length
    ? ['', `📍 Sans position GPS (${carte.sansGps.length}), absentes de la carte :`,
      ...carte.sansGps.slice(0, 20).map(o => `• ${o.ref} — ${o.client}${o.phone ? ` · ${o.phone}` : ''}${o.repere ? ` · ${clean(o.repere, 80)}` : ''}`),
      ...(carte.sansGps.length > 20 ? [`… et ${carte.sansGps.length - 20} autre(s) : voir « ${BUTTON_LABELS.fiches} ».`] : [])]
    : [];
  if (!carte.points) {
    await telegram('sendMessage', { chat_id: chatId, text: [vide, ...manquantes].join('\n').slice(0, 3900), ...topic });
    return;
  }
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (threadId) form.append('message_thread_id', String(threadId));
  form.append('caption', [`${titre} : ${carte.points} point${carte.points > 1 ? 's' : ''} à livrer`,
    'Ouvre le fichier et choisis MAPS.ME.', '🔴 en cours · 🟠 à livrer, argent à encaisser', '🟢 à livrer, rien à encaisser · 🟣 montant à vérifier', 'Avant une nouvelle carte, supprime l’ancienne liste dans MAPS.ME.'].join('\n'));
  form.append('document', new Blob([carte.kml], { type: 'application/vnd.google-earth.kml+xml' }), carte.nomFichier);
  await telegram('sendDocument', null, form);
  if (manquantes.length) await telegram('sendMessage', { chat_id: chatId, text: manquantes.slice(1).join('\n').slice(0, 3900), ...topic });
}

// Bouton « 📄 Fiche » : génère la fiche de livraison à jour (avec le lien GPS cliquable du client) et l'envoie en PDF.
// Un livreur ne peut recevoir que les fiches de SES commandes ; le propriétaire / « livraisons_toutes » les voit toutes.
const escapeHtml = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Envoie le PDF de la fiche, avec le montant à récupérer sous le document.
async function sendSlipPdf(chatId, orderId, threadId) {
  const slip = await require('../../netlify/functions/documents').getDeliverySlip(orderId);
  const caption = [
    `📄 Fiche de livraison ${escapeHtml(slip.reference)}`,
    slip.remaining > 0 ? `💰 À encaisser : <b>${formatFcfa(slip.remaining)}</b>` : '💰 Déjà payé, rien à encaisser',
    `👤 ${escapeHtml(slip.clientName)}${slip.clientPhone ? ` · ${escapeHtml(slip.clientPhone)}` : ''}`,
    slip.gps
      ? `📍 <a href="${escapeHtml(slip.gps.url)}">Ouvrir la position GPS du client</a>${slip.gpsCount > 1 ? ` (+${slip.gpsCount - 1} autre(s) sur la fiche)` : ''}`
      : '📍 Pas de position GPS : se référer à l’adresse écrite sur la fiche.'
  ].join('\n').slice(0, 1000);
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (threadId) form.append('message_thread_id', String(threadId));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('document', new Blob([slip.bytes], { type: 'application/pdf' }), slip.filename);
  await telegram('sendDocument', null, form);
}
// Au départ d'une livraison, la fiche arrive toute seule dans la discussion. Une seule par fiche regroupée, l'une après l'autre,
// sans faire attendre le bouton. Un échec ne touche pas au départ : le livreur peut la redemander.
let slipQueue = Promise.resolve();
function sendDepartureSlips(chatId, departures, threadId) {
  if (!chatId) return slipQueue;
  const unique = [...new Map(departures.map(d => [d.deliveryId || d.orderId, d])).values()];
  slipQueue = slipQueue.then(async () => {
    for (const { orderId } of unique) {
      try { await sendSlipPdf(chatId, orderId, threadId); }
      catch (error) {
        console.error('[LIVRAISON] Fiche au départ :', orderId, error.message);
        await telegram('sendMessage', { chat_id: chatId, text: '⚠️ Le départ est enregistré, mais la fiche PDF n’a pas pu être envoyée.', reply_markup: { inline_keyboard: [[{ text: '📄 Recevoir la fiche', callback_data: `f:${orderId}` }]] }, ...(threadId ? { message_thread_id: threadId } : {}) })
          .catch(sendError => console.error('[LIVRAISON] sendMessage :', sendError.message));
      }
      if (unique.length > 1) await sleep(1300); // limite Airtable de 5 requêtes/seconde
    }
  });
  return slipQueue;
}

async function sendDeliverySlip(callback, ack, orderId, actor) {
  const chatId = callback.message?.chat?.id;
  const threadId = callback.message?.is_topic_message ? callback.message.message_thread_id : undefined;
  if (!can(actor, 'livraisons') && !can(actor, 'preparation')) {
    await ack({ callback_query_id: callback.id, text: 'Cette action ne fait pas partie de tes attributions.', show_alert: true });
    return;
  }
  try {
    if (!seesAll(actor)) {
      const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      if (!canAct({ livreur: selectName(order.fields?.[ORDER_LIVREUR_FIELD]) }, actor)) {
        await ack({ callback_query_id: callback.id, text: 'Cette commande n’est pas la tienne.', show_alert: true });
        return;
      }
    }
    await ack({ callback_query_id: callback.id, text: '📄 Préparation de la fiche…' });
    await sendSlipPdf(chatId, orderId, threadId);
  } catch (error) {
    console.error('[LIVRAISON] Fiche de livraison :', orderId, error.message);
    await ack({ callback_query_id: callback.id, text: 'Fiche indisponible pour le moment.' }).catch(() => {});
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Fiche de livraison indisponible (${clean(error.message, 160)}). Réessaie dans un instant.`, ...(threadId ? { message_thread_id: threadId } : {}) })
      .catch(sendError => console.error('[LIVRAISON] sendMessage :', sendError.message));
  }
}

// Clics du tableau : s (cocher), f (fiche de livraison), g (partir), k (saisir l'encaissement/clôturer), u (actualiser), G (partir avec la sélection).
async function handleBoardCallback(callback, ack, code, orderId, actor = { role: 'owner', name: '' }) {
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const markup = callback.message?.reply_markup?.inline_keyboard;
  const selected = selectedFromMarkup(markup);

  if (code === 'f') { // « 📄 Fiche » : envoie la fiche de livraison (PDF) de cette commande dans la conversation
    await sendDeliverySlip(callback, ack, orderId, actor);
    return;
  }

  if (code === 's') { // aucune lecture Airtable : on bascule ☐/☑ dans le clavier du message
    if (!markupRows(markup).length) {
      await ack({ callback_query_id: callback.id, text: 'Liste trop ancienne : appuie sur « Actualiser » ou renvoie /livraisons.', show_alert: true });
      return;
    }
    const { rows, count } = withGroupButton(markupRows(markup).map(row => row.map(button => (button.callback_data === `s:${orderId}`
      ? { ...button, text: setBox(button.text, !String(button.text).startsWith('☑')) }
      : button))));
    await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: rows } })
      .catch(error => { if (!/not modified/i.test(error.message)) console.error('[LIVRAISON] editMessageReplyMarkup :', error.message); });
    await ack({ callback_query_id: callback.id, text: count ? `${count} livraison(s) cochée(s).` : 'Sélection vide.' });
    return;
  }

  if (code === 't') { // « tout cocher » les commandes d'un livreur : lignes qui suivent son en-tête, jusqu'au prochain en-tête
    const all = markupRows(markup).map(row => row.map(button => ({ ...button })));
    const start = all.findIndex(row => row[0]?.callback_data === `t:${orderId}`);
    if (start < 0) {
      await ack({ callback_query_id: callback.id, text: 'Liste trop ancienne : appuie sur « Actualiser » ou renvoie /livraisons.', show_alert: true });
      return;
    }
    let end = start + 1;
    while (end < all.length && /^s:rec/.test(all[end][0]?.callback_data || '')) end += 1;
    const block = all.slice(start + 1, end);
    const turnOn = !(block.length && block.every(row => isChecked(row[0])));
    for (const row of block) row[0].text = setBox(row[0].text, turnOn);
    const { rows, count } = withGroupButton(all);
    await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: rows } })
      .catch(error => { if (!/not modified/i.test(error.message)) console.error('[LIVRAISON] editMessageReplyMarkup :', error.message); });
    await ack({ callback_query_id: callback.id, text: count ? `${count} livraison(s) cochée(s).` : 'Sélection vide.' });
    return;
  }

  if (code === 'G' && !selected.size) {
    await ack({ callback_query_id: callback.id, text: 'Aucune commande cochée.', show_alert: true });
    return;
  }

  try {
    const board = await loadDeliveryBoard();
    let report = '';
    let toast = 'Liste actualisée.';
    let alert = false;
    let keep = selected;
    let departed = [];
    if (code === 'g' || code === 'G') {
      const ids = code === 'g' ? [orderId] : [...selected];
      const { done, refused } = await startDeliveries(board, ids, actor);
      departed = done;
      report = reportLines(code === 'g' ? '🚚 Départ' : `🚚 Tournée : ${done.length} partie(s), ${refused.length} refusée(s)`, done, refused);
      toast = refused.length ? `${done.length} partie(s), ${refused.length} refusée(s).` : (code === 'g' ? 'En cours de livraison.' : `${done.length} commande(s) en cours de livraison.`);
      alert = refused.length > 0 && done.length === 0;
      keep = new Set(refused.filter(entry => entry.retry).map(entry => entry.item.orderId)); // erreurs Airtable : on garde ☑ pour réessayer
    } else if (code === 'k') {
      const result = await beginDeliveryAmountEntry(chatId, orderId, actor);
      report = result.ok
        ? `📥 Saisie du montant réel demandée : ${boardLabel(fusionnerFiches(board.items).find(item => item.orderId === orderId || item.commandes?.some(c => c.orderId === orderId)) || { ref: orderId, client: '' })}`
        : `❌ ${orderId} : ${result.reason}`;
      toast = result.ok ? 'Indique le montant réellement encaissé dans le message du bot.' : `Impossible : ${result.reason}`.slice(0, 190);
      alert = !result.ok;
    }
    await ack({ callback_query_id: callback.id, text: toast, show_alert: alert });
    await editBoardMessage(chatId, messageId, renderDeliveryBoard(boardFor(board, actor), { selected: keep, report, who: seesAll(actor) ? '' : actor.name }));
    if (departed.length) sendDepartureSlips(chatId, departed, callback.message?.is_topic_message ? callback.message.message_thread_id : undefined);
  } catch (error) {
    console.error('[LIVRAISON] Tableau de livraisons :', code, error.message);
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : rien n’a été modifié. Réessaie dans un instant.', show_alert: true });
  }
}

// « Ma tournée » et « Répartir » : voir tournee.js.
const tournee = require('./tournee')({
  telegram, airtable, clean, formatFcfa, can, seesAll, sameName, selectName, sleep, teamMembers, loadDeliveryBoard, setOrderAndDeliveryInTransit,
  sendDepartureSlips, beginDeliveryAmountEntry, cloturerExact, avecClients, envoyerCarte, clearCache: () => airtableCache.clearAll(), TABLES, F, DELIVERY_STATUS_FIELD, LIVREUR: ORDER_LIVREUR_FIELD
});

// ===== Webhook Telegram du bot Livraison ===========================================================
async function processTelegramWebhook(event) {
  const secret = process.env.TELEGRAM_LIVRAISON_WEBHOOK_SECRET;
  if (!process.env.TELEGRAM_LIVRAISON_BOT_TOKEN || !secret) return json(503, { error: 'Bot Livraison non configuré.' });
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
  if (!safeEqual(headers['x-telegram-bot-api-secret-token'] || '', secret)) return json(403, { error: 'Accès refusé.' });

  let update;
  try { update = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON invalide.' }); }
  await ensureBotMenu();
  const allowedChat = String(process.env.TELEGRAM_CHAT_ID || '');
  const ack = payload => telegram('answerCallbackQuery', payload).catch(error => console.error('[LIVRAISON] answerCallbackQuery :', error.message));

  if (update.message && typeof update.message.text === 'string') {
    const text = update.message.text.trim();
    const actor = telegramActor(update.message.from?.id);
    if (update.message.reply_to_message?.text && /\[NORDSHOP_(?:AMOUNT|REASON)\|/.test(update.message.reply_to_message.text)) {
      await handleDeliveryReply(update.message, actor);
      if (actor && update.message.chat?.type === 'private') await restoreKeyboard(update.message.chat.id, actor); // la saisie guidée masque le clavier
      return json(200, { ok: true });
    }
    // Aide à l'installation : /start ou /id donne l'identifiant Telegram de la personne.
    if (!allowedChat && /^\/(start|id)\b/i.test(text) && update.message.from?.id) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Ton identifiant Telegram : ${update.message.from.id}\nCopie-le dans la variable TELEGRAM_CHAT_ID du site.` })
        .catch(error => console.error('[LIVRAISON] sendMessage :', error.message));
    } else if (!actor && /^\/(start|id)(@\w+)?\s*$/i.test(text) && update.message.from?.id && update.message.chat?.id) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Ton identifiant Telegram : ${update.message.from.id}\nDonne-le au responsable de la boutique : il t'ajoutera comme livreur.` })
        .catch(error => console.error('[LIVRAISON] sendMessage :', error.message));
    }
    const threadId = update.message.is_topic_message ? update.message.message_thread_id : undefined;
    const isPrivate = update.message.chat?.type === 'private';
    // Conversation privée : /start (ou /menu) active les boutons permanents du bas de l'écran.
    if (actor && isPrivate && /^\/(start|menu)(@\w+)?\s*$/i.test(text)) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: '✅ Tes boutons sont affichés en bas de l’écran. Appuie dessus au lieu d’écrire des commandes.', reply_markup: persistentKeyboard(actor) })
        .catch(error => console.error('[LIVRAISON] clavier :', error.message));
    }
    if (actor && update.message.chat?.id) {
      if (/^\/paiements?(@\w+)?\s*$/i.test(text) && can(actor, 'paiements')) await commercial().sendPaymentBoard(update.message.chat.id, actor, threadId);
      if (/^\/encaissements?(@\w+)?\s*$/i.test(text) && can(actor, 'encaissement')) await commercial().sendEncashmentBoard(update.message.chat.id, actor, threadId);
      if (/^\/regroupements?(@\w+)?\s*$/i.test(text) && can(actor, 'regroupement')) await commercial().sendRegroupementBoard(update.message.chat.id, actor, threadId);
      if (/^\/stock(@\w+)?\s*$/i.test(text) && can(actor, 'stock_bas')) await commercial().sendLowStockBoard(update.message.chat.id, actor, threadId);
      if (/^\/bilan(@\w+)?\s*$/i.test(text) && can(actor, 'bilan')) await commercial().sendCompleteReport(update.message.chat.id, actor, threadId);
      if (/^\/preparation(@\w+)?\s*$/i.test(text) && can(actor, 'preparation')) await sendPreparationBoard(update.message.chat.id, actor, threadId);
      if (/^\/livraison(?:s)?(@\w+)?\s*$/i.test(text) && can(actor, 'livraisons')) await sendDeliveryBoard(update.message.chat.id, actor, threadId);
    }
    if (actor?.role === 'owner' && update.message.chat?.id && /^\/groupe(@\w+)?\s*$/i.test(text)) { // donne le numéro du groupe au propriétaire
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Numéro de ce groupe : ${update.message.chat.id}\nCopie-le dans la variable TELEGRAM_LIVRAISON_GROUP_ID du site.`, ...(threadId ? { message_thread_id: threadId } : {}) })
        .catch(error => console.error('[LIVRAISON] /groupe :', error.message));
    }
    // Recherche produit : le texte envoyé juste après le bouton est la recherche.
    const pendingProductOwner = commercial().pendingProductSearch.get(String(update.message.chat?.id));
    if (pendingProductOwner && actor && pendingProductOwner === String(update.message.from?.id) && !text.startsWith('/')) {
      commercial().pendingProductSearch.delete(String(update.message.chat.id));
      try { await commercial().sendProductSearchResults(update.message.chat.id, text, threadId); }
      catch (error) { await telegram('sendMessage', { chat_id: update.message.chat.id, text: `⚠️ Recherche produit impossible : ${String(error.message || '').slice(0, 180)}` }).catch(() => {}); }
      return json(200, { ok: true });
    }
    // Boutons permanents du bas de l'écran (conversation privée) : même résultat que les commandes /…
    const kbAction = isPrivate && actor && update.message.chat?.id && !text.startsWith('/') ? keyboardAction(text) : '';
    if (kbAction) {
      const chat = update.message.chat.id;
      try {
        if (kbAction === 'menu') {
          const menu = renderMenu(actor);
          await telegram('sendMessage', { chat_id: chat, text: menu.text, reply_markup: menu.markup });
        } else if (kbAction === 'actualiser') {
          airtableCache.clearAll(); // « Actualiser » = données fraîches d'Airtable
          const menu = renderMenu(actor);
          await telegram('sendMessage', { chat_id: chat, text: '🔄 Menu actualisé.\n' + menu.text, reply_markup: menu.markup });
        } else if (kbAction === 'remise') {
          if (can(actor, 'livraisons') || seesAll(actor)) await sendHandoverBoard(chat, actor, threadId);
          else await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'fiches') {
          if (can(actor, 'livraisons') || can(actor, 'preparation')) await sendSlipBoard(chat, actor, threadId);
          else await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'carte') {
          if (can(actor, 'livraisons') || can(actor, 'preparation')) await sendDeliveryMap(chat, actor, threadId);
          else await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'tournee') {
          if (can(actor, 'livraisons')) await tournee.ouvrir(chat, actor, update.message.from.id, threadId);
          else await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'repartir') {
          if (seesAll(actor)) await tournee.repartition(chat, actor, threadId);
          else await telegram('sendMessage', { chat_id: chat, text: 'Réservé au responsable.' });
        } else if (!can(actor, kbAction)) {
          await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'paiements') await commercial().sendPaymentBoard(chat, actor, threadId);
        else if (kbAction === 'encaissement') await commercial().sendEncashmentBoard(chat, actor, threadId);
        else if (kbAction === 'regroupement') await commercial().sendRegroupementBoard(chat, actor, threadId);
        else if (kbAction === 'stock_bas') await commercial().sendLowStockBoard(chat, actor, threadId);
        else if (kbAction === 'recherche_produit') { commercial().pendingProductSearch.set(String(chat), String(update.message.from.id)); await telegram('sendMessage', { chat_id: chat, text: '🔎 Envoie le nom du produit, son SKU ou sa référence.' }); }
        else if (kbAction === 'bilan') await commercial().sendCompleteReport(chat, actor, threadId);
        else if (kbAction === 'preparation') await sendPreparationBoard(chat, actor, threadId);
        else if (kbAction === 'livraisons') await sendDeliveryBoard(chat, actor, threadId);
      } catch (error) {
        console.error('[LIVRAISON] bouton permanent :', error.message);
        await telegram('sendMessage', { chat_id: chat, text: '⚠️ Action impossible pour le moment. Réessaie dans un instant.' }).catch(() => {});
      }
      return json(200, { ok: true });
    }
    if (actor && isPrivate && update.message.chat?.id && text && !text.startsWith('/') && !keyboardAction(text)) { // texte libre : on rappelle les boutons du bas
      await restoreKeyboard(update.message.chat.id, actor);
    }
    if (actor && update.message.chat?.id && (/^\/menu(@\w+)?\s*$/i.test(text) || (isPrivate && text === KB_MENU))) {
      const menu = renderMenu(actor);
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: menu.text, reply_markup: menu.markup, ...(threadId ? { message_thread_id: threadId } : {}) })
        .catch(error => console.error('[LIVRAISON] /menu :', error.message));
    }
    return json(200, { ok: true });
  }

  const callback = update.callback_query;
  if (!callback) return json(200, { ok: true });
  const actor = telegramActor(callback.from?.id);
  if (!actor) {
    await ack({ callback_query_id: callback.id, text: 'Action non autorisée.', show_alert: true });
    return json(200, { ok: true });
  }
  const data = String(callback.data || '');
  const collectionSave = /^e:(rec[A-Za-z0-9]{14}):([0-9a-f-]{36})$/i.exec(data);
  if (collectionSave) {
    await handleCollectionSaveCallback(callback, ack, collectionSave[1], collectionSave[2], actor);
    return json(200, { ok: true });
  }
  const handed = /^h:(rec[A-Za-z0-9]{14})$/.exec(data);
  if (handed) {
    await handleHandedCallback(callback, ack, handed[1], actor);
    return json(200, { ok: true });
  }
  const board = /^(?:([sgkf]):(rec[A-Za-z0-9]{14})|L:([ug])|(t):([^:]{1,30}))$/.exec(data); // tableau /livraisons
  if (board) {
    await handleBoardCallback(callback, ack, board[1] || board[4] || (board[3] === 'g' ? 'G' : 'u'), board[2] || board[5], actor);
    return json(200, { ok: true });
  }
  // Reprise du bot commercial : décision de regroupement (x/y), boutons de preuve de paiement (v/r/a/o).
  const regroupDecision = /^([xy]):(rec[A-Za-z0-9]{14})$/.exec(data);
  if (regroupDecision) {
    await commercial().handleRegroupDecision(callback, ack, regroupDecision[1], regroupDecision[2], actor);
    return json(200, { ok: true });
  }
  const paymentButton = /^([vrao]):(rec[A-Za-z0-9]{14})$/.exec(data);
  if (paymentButton) {
    await commercial().handlePaymentCallback(callback, ack, paymentButton[1], paymentButton[2], actor);
    return json(200, { ok: true });
  }
  if (/^T:[dlvanork](?::|$)/.test(data)) { await tournee.clic(callback, ack, data, actor); return json(200, { ok: true }); }
  if (/^R:(?:g|~\d+)$/.test(data)) { await tournee.clicRepartir(callback, ack, data, actor); return json(200, { ok: true }); }
  const menuClick = /^m:(paiements|encaissement|regroupement|stock_bas|recherche_produit|bilan|preparation|livraisons|remise|fiches|carte|tournee|repartir|actualiser)$/.exec(data);
  if (menuClick) { // bouton du /menu : ouvre la partie demandée si elle est attribuée à la personne
    const part = menuClick[1];
    const chatId = callback.message?.chat?.id;
    const threadId = callback.message?.is_topic_message ? callback.message.message_thread_id : undefined;
    const permission = part === 'actualiser' ? '' : part === 'fiches' || part === 'carte' || part === 'repartir' ? '' : part === 'tournee' ? 'livraisons' : part === 'remise' ? 'livraisons' : part === 'recherche_produit' ? 'recherche' : part;
    if (permission && !can(actor, permission)) {
      await ack({ callback_query_id: callback.id, text: 'Cette partie ne t’est pas attribuée.', show_alert: true });
    } else {
      await ack({ callback_query_id: callback.id });
      if (part === 'paiements') await commercial().sendPaymentBoard(chatId, actor, threadId);
      else if (part === 'encaissement') await commercial().sendEncashmentBoard(chatId, actor, threadId);
      else if (part === 'regroupement') await commercial().sendRegroupementBoard(chatId, actor, threadId);
      else if (part === 'stock_bas') await commercial().sendLowStockBoard(chatId, actor, threadId);
      else if (part === 'recherche_produit') { commercial().pendingProductSearch.set(String(chatId), String(callback.from.id)); await telegram('sendMessage', { chat_id: chatId, text: '🔎 Envoie le nom du produit, son SKU ou sa référence.' }); }
      else if (part === 'bilan') await commercial().sendCompleteReport(chatId, actor, threadId);
      else if (part === 'preparation') await sendPreparationBoard(chatId, actor, threadId);
      else if (part === 'livraisons') await sendDeliveryBoard(chatId, actor, threadId);
      else if (part === 'remise') await sendHandoverBoard(chatId, actor, threadId);
      else if (part === 'fiches') { if (can(actor, 'livraisons') || can(actor, 'preparation')) await sendSlipBoard(chatId, actor, threadId); else await telegram('sendMessage', { chat_id: chatId, text: 'Cette partie ne t’est pas attribuée.' }); }
      else if (part === 'carte') { if (can(actor, 'livraisons') || can(actor, 'preparation')) await sendDeliveryMap(chatId, actor, threadId); else await telegram('sendMessage', { chat_id: chatId, text: 'Cette partie ne t’est pas attribuée.' }); }
      else if (part === 'tournee') await tournee.ouvrir(chatId, actor, callback.from.id, threadId);
      else if (part === 'repartir') { if (seesAll(actor)) await tournee.repartition(chatId, actor, threadId); else await telegram('sendMessage', { chat_id: chatId, text: 'Réservé au responsable.' }); }
      else if (part === 'actualiser') { airtableCache.clearAll(); const menu = renderMenu(actor); await telegram('sendMessage', { chat_id: chatId, text: '🔄 Menu actualisé.\n' + menu.text, reply_markup: menu.markup }); }
    }
    return json(200, { ok: true });
  }
  const match = /^([pld]):(rec[A-Za-z0-9]{14})$/.exec(data);
  if (!match) {
    await ack({ callback_query_id: callback.id, text: 'Action inconnue.' });
    return json(200, { ok: true });
  }
  const [, action, orderId] = match; // ici l'identifiant est celui de la commande
  const needed = action === 'p' ? 'preparation' : 'livraisons_toutes';
  if (!can(actor, needed)) {
    await ack({ callback_query_id: callback.id, text: 'Cette action ne fait pas partie de tes attributions.', show_alert: true });
    return json(200, { ok: true });
  }
  if (action === 'p') await handlePrepare(callback, ack, orderId);
  else await handleDeliveryStep(callback, ack, orderId, action);
  return json(200, { ok: true });
}


// Enveloppe de fiabilité : un update n'est marqué comme traité qu'après une réponse réussie.
// Avant cette correction, un incident Airtable/Make pouvait marquer l'update trop tôt ;
// la nouvelle tentative de Telegram était alors ignorée et l'action perdue.
async function handleTelegram(event) {
  let update = null;
  try { update = JSON.parse(event.body || '{}'); } catch { /* le gestionnaire interne renvoie le 400 */ }
  if (hasSeenTelegramUpdate(update)) return json(200, { ok: true, duplicate: true });
  try {
    const result = await processTelegramWebhook(event);
    if (result?.statusCode >= 200 && result?.statusCode < 300) rememberTelegramUpdate(update);
    return result;
  } catch (error) {
    console.error('[LIVRAISON] Erreur non interceptée du webhook :', error?.stack || error?.message || error);
    return json(500, { ok: false, error: 'Traitement Telegram temporairement indisponible.' });
  }
}

// ===== Interface avec le bot commercial ============================================================
// Appelée par le bot commercial dès qu'un paiement est confirmé et que la commande est confirmée : envoie le
// message « 📄 Documents disponibles » + « 📦 Démarrer la préparation » AVEC CE BOT (c'est lui qui reçoit le clic).
// Ne lève jamais d'erreur : un échec ici ne doit rien annuler côté paiement.
const isConfigured = () => Boolean(process.env.TELEGRAM_LIVRAISON_BOT_TOKEN && process.env.TELEGRAM_LIVRAISON_WEBHOOK_SECRET);
async function announceConfirmedOrder(outcome, deps = {}) {
  try {
    if (!isConfigured()) {
      console.warn('[LIVRAISON] Bot Livraison non configuré : le bouton « Démarrer la préparation » n’est pas envoyé.');
      return false;
    }
    if (typeof deps.generateDocumentsOnce === 'function') injectedGenerateDocuments = deps.generateDocumentsOnce;
    await sendPrepareMessage(outcome);
    return true;
  } catch (error) {
    console.error('[LIVRAISON] Annonce de la commande échouée :', outcome?.orderId, error.message);
    return false;
  }
}

exports.handler = async event => {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  if (method === 'OPTIONS') return { statusCode: 204, headers: { Allow: 'POST, OPTIONS' }, body: '' };
  if (method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  return handleTelegram(event);
};
exports.announceConfirmedOrder = announceConfirmedOrder;
exports.isConfigured = isConfigured;
exports._test = { tournee, handlePrepare, sendDeliveryMap, persistentKeyboard, keyboardAction, setOrderAndDeliveryInTransit, finalizeDeliveryCollection, partagerMontant }; // tests/corrections.test.js

// Page /livreur : mêmes fonctions que les boutons Telegram (lib/livreur.js).
exports.livreur = { loadDeliveryBoard, setOrderAndDeliveryInTransit, cloturerExact, airtable, selectName, TABLES, F, DELIVERY_STATUS_FIELD, METHOD_FIELD: DELIVERY_COD_PAYMENT_METHOD_FIELD };
