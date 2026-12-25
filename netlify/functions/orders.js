'use strict';

// Bot COMMERCIAL : confirmation des paiements (preuves), encaissements à vérifier et demandes de regroupement.
// Les livraisons sont gérées par le bot Livraison (bots/NordShop_Livraison/bot-livraison.js).
const ENABLE_EXTRA_SLASH_COMMANDS = true;

const { randomUUID, createHash, createHmac, timingSafeEqual } = require('crypto');
const negociation = require('../../lib/negociation'); // prix négociés : vérification d'un code d'offre à la commande
const offers = require('../../public/js/offres.js');
const AIRTABLE_API = 'https://api.airtable.com/v0';
const BASE_ID = require('../../lib/airtable-base').getBaseId();
const TABLES = {
  clients: 'tbloTw30Mi3qAS83d',
  orders: 'tblXE4ct4uX24SKDi',
  lines: 'tbl7mrLk4IoZ72W2C',
  products: 'tblaEnSAiYuXENghf',
  payments: 'tbljTA1HpCyOa5Yjo',
  deliveries: 'tblNDzf7BEtctjNE4',
  regroupRequests: 'tblBjCoo7ZEETeiNf',
  journal: 'tbl7gZr0R30CzSlsk',
  individualSearches: 'tblL7lstYzl82u4X2',
  groupedKeywords: 'tblTBVYS0qbzmD0sr',
  offers: 'tblr6EWQepfmxbacn'
};
const F = {
  orderFreeDelivery: 'fld1UsOIM4v037PXZ',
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
  reception: 'fldNGNEWYLUPZ7AWc', address: 'fldIasbMvAEakke08', orderNotes: 'fldK2ya2S63ZdlAJa',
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
const ALLOWED = {
  reception: ['Rencontre avec le vendeur', 'Retrait du colis', 'Livraison à domicile'],
  payment: ['Paiement en ligne', 'Paiement à la livraison'],
  source: ['Facebook', 'Instagram', 'TikTok', 'WhatsApp', 'Autre']
};
// Les frais de livraison sont calculés exclusivement par la formule Airtable F.deliveryFee.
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
// Position GPS envoyée par le client (« lat,lng,précision ») : on la valide et on la transforme en lien carte.
function gpsLine(raw) {
  const m = String(raw ?? '').match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*,\s*(\d{1,6}))?\s*$/);
  if (!m) return '';
  const lat = Number(m[1]), lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return '';
  return `GPS : https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}${m[3] ? ` (±${m[3]} m)` : ''}`;
}
const escapeFormula = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const makeReference = () => `CS-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 6).toUpperCase()}`;

// Normalisation partagée pour éviter les doublons liés aux majuscules, accents,
// espaces multiples et ponctuation. Exemple : «  CRÈME  NIVEA! » -> « creme nivea ».
function normalizeSearchTerm(value) {
  return clean(value, 120).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function publicProduct(record) {
  const fields = record.fields || {};
  const name = clean(fields[F.productName], 160);
  const baseSlug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'produit';
  const attachments = Array.isArray(fields[F.productImage]) ? fields[F.productImage] : [];
  const image = attachments.find(item => item && typeof item.url === 'string');
  return {
    id: record.id, name, slug: baseSlug, sku: clean(fields[F.productSku], 80),
    category: clean(fields[F.productCategory], 100),
    description: clean(fields[F.productDescription], 12000),
    price: Number(fields[F.productSalePrice]), stock: Number(fields[F.productNetStock]),
    imageUrl: image ? image.url : null
  };
}

function isPublicProduct(record) {
  const fields = record.fields || {};
  const price = Number(fields[F.productSalePrice]);
  const stock = Number(fields[F.productNetStock]);
  return fields[F.productPublication] === 'Publié' && fields[F.productActive] === true &&
    Boolean(fields[F.productName]) && Number.isFinite(price) && price > 0 &&
    Number.isFinite(stock) && stock > 0;
}

async function findGroupedKeyword(normalized) {
  const query = new URLSearchParams({ maxRecords: '2', returnFieldsByFieldId: 'true',
    filterByFormula: `{Mot-clé normalisé}='${escapeFormula(normalized)}'` });
  const result = await airtable(`${TABLES.groupedKeywords}?${query}`, 'GET');
  return result.records || [];
}

// Sérialisation locale par mot-clé : réduit les courses simultanées sur une même
// instance serveur. Airtable ne proposant pas de contrainte UNIQUE, la vérification
// de la clé normalisée est aussi effectuée avant chaque création.
const keywordLocks = new Map();
async function withKeywordLock(key, task) {
  const previous = keywordLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise(resolve => { release = resolve; });
  const queued = previous.then(() => current);
  keywordLocks.set(key, queued);
  await previous;
  try { return await task(); }
  finally { release(); if (keywordLocks.get(key) === queued) keywordLocks.delete(key); }
}

async function recordSearch(rawTerm, normalized, pagePath, resultCount) {
  return withKeywordLock(normalized, async () => {
    const now = new Date().toISOString();
    const label = `${normalized} — ${now} — ${randomUUID().slice(0, 6)}`;

    // PRIORITÉ : enregistrer la recherche individuelle en premier.
    // Ainsi, une erreur ultérieure sur le regroupement ou le lien ne fait
    // jamais disparaître l'historique détaillé de la recherche.
    let individual;
    try {
      const created = await airtable(TABLES.individualSearches, 'POST', { records: [{ fields: {
        [F.searchLabel]: label,
        [F.searchRaw]: rawTerm,
        [F.searchNormalized]: normalized,
        [F.searchDate]: now,
        [F.searchResultCount]: Number(resultCount) || 0,
        [F.searchPage]: pagePath || '/'
      } }] });
      individual = created.records?.[0];
      if (!individual?.id) throw new Error('Airtable n’a retourné aucun identifiant pour la recherche individuelle.');
    } catch (error) {
      console.error('[RECHERCHE INDIVIDUELLE] Échec de création :', error.message, error.airtable || '');
      throw new Error(`Échec de création dans RECHERCHES INDIVIDUELLES${error.airtable?.message ? ` : ${error.airtable.message}` : '.'}`);
    }

    // Ensuite, créer ou mettre à jour le mot-clé regroupé.
    let group;
    try {
      const groups = await findGroupedKeyword(normalized);
      group = groups[0];
      if (!group) {
        const created = await airtable(TABLES.groupedKeywords, 'POST', { records: [{ fields: {
          [F.keywordNormalized]: normalized,
          [F.keywordExample]: rawTerm,
          [F.keywordFirstDate]: now,
          [F.keywordLastDate]: now,
          [F.keywordStatus]: 'À analyser'
        } }] });
        group = created.records?.[0];
      } else {
        await airtable(`${TABLES.groupedKeywords}/${group.id}`, 'PATCH', {
          fields: { [F.keywordLastDate]: now }
        });
      }
      if (!group?.id) throw new Error('Airtable n’a pas confirmé la fiche du mot-clé regroupé.');
    } catch (error) {
      console.error('[MOT-CLÉ REGROUPÉ] Échec de création/mise à jour :', error.message, error.airtable || '');
      // La recherche individuelle reste enregistrée même si le regroupement échoue.
      throw new Error(`Recherche individuelle enregistrée, mais échec du mot-clé regroupé${error.airtable?.message ? ` : ${error.airtable.message}` : '.'}`);
    }

    // Enfin, relier les deux enregistrements.
    // L'API REST Airtable attend un tableau d'IDs de records (strings),
    // et non le format { id: ... } utilisé par certains SDK.
    try {
      await airtable(`${TABLES.individualSearches}/${individual.id}`, 'PATCH', {
        fields: { [F.searchGroupLink]: [group.id] }
      });
    } catch (linkError) {
      console.error('[LIEN RECHERCHE] Échec du lien direct, tentative inverse :', linkError.message, linkError.airtable || '');
      try {
        await airtable(`${TABLES.groupedKeywords}/${group.id}`, 'PATCH', {
          fields: { [F.keywordSearches]: [individual.id] }
        });
      } catch (inverseError) {
        console.error('[LIEN RECHERCHE] Échec du lien inverse :', inverseError.message, inverseError.airtable || '');
        // La ligne individuelle et le mot-clé existent : ne pas prétendre que
        // l'historique est perdu. Signaler explicitement le problème de liaison.
        throw new Error('Recherche individuelle et mot-clé enregistrés, mais leur liaison Airtable a échoué.');
      }
    }

    return { individualId: individual.id, groupId: group.id };
  });
}

async function syncGroupedKeywordWithProduct(normalized, products) {
  if (products.length !== 1) return;
  const groups = await findGroupedKeyword(normalized);
  if (!groups.length) return;
  const group = groups[0];
  const fields = group.fields || {};
  if (fields[F.keywordStatus] === 'Ignoré') return;
  await airtable(`${TABLES.groupedKeywords}/${group.id}`, 'PATCH', { fields: {
    [F.keywordStatus]: 'Produit disponible', [F.keywordProduct]: [products[0].id]
  } });
}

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

async function getProducts() {
  const records = [];
  let offset;
  do {
    const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
    if (offset) query.set('offset', offset);
    const page = await airtable(`${TABLES.products}?${query}`, 'GET');
    records.push(...(page.records || []));
    offset = page.offset;
  } while (offset && records.length < 1000);
  return records;
}

// Classement des ventes (commandes non annulées). Seul le rang est envoyé à la boutique, jamais les quantités.
async function getBestSellers() {
  try {
    const all = async table => {
      const records = [];
      let offset;
      do {
        const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
        if (offset) query.set('offset', offset);
        const page = await airtable(`${table}?${query}`, 'GET');
        records.push(...(page.records || []));
        offset = page.offset;
      } while (offset && records.length < 2000);
      return records;
    };
    const cancelled = new Set((await all(TABLES.orders)).filter(r => /annul/i.test(selectName(r.fields?.[F.orderStatus]))).map(r => r.id));
    const sold = new Map();
    for (const line of await all(TABLES.lines)) {
      const fields = line.fields || {};
      const order = firstOf(fields[F.lineOrder]);
      const product = firstOf(fields[F.lineProduct]);
      const id = typeof product === 'string' ? product : product?.id;
      if (!id || cancelled.has(typeof order === 'string' ? order : order?.id)) continue;
      sold.set(id, (sold.get(id) || 0) + (Number(fields[F.lineQuantity]) || 0));
    }
    return [...sold].filter(([, quantity]) => quantity > 0).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => id);
  } catch (error) {
    console.error('Meilleures ventes indisponibles:', error.message);
    return [];
  }
}

// ---------------------------------------------------------------------------
// Offres (table OFFRES) : prix promo, lots, livraison offerte. Calcul commun avec le navigateur : public/js/offres.js
// ---------------------------------------------------------------------------
const OF = {
  name: 'fldT9fDzNLtbebAGy', type: 'fldWETDaKaV2ZsuFr', products: 'fld8FNS1a3AHtFj9i', price: 'fld0cFa7vfJg0KA42',
  pct: 'flddjwSlseaGSOPku', qty: 'fld6Rovk6qp4cbrfs', min: 'fld0ueLOc3vHjUMyU', start: 'fld6FGbkshjcUhDOj',
  end: 'fldQ2ynRAYCEgC2xw', active: 'fldDcEuaOy6gPdzx9', limit: 'fldfEbduhZV7OAMmj', sold: 'fldlVzcyvoaYKYdRd', underFloor: 'fldfIlbisS9JVO4UO'
};
const PRODUCT_FLOOR = 'fldFGrcI957USvTWI'; // Prix plancher (FCFA) : reste sur le serveur
const OFFER_TYPES = { 'Prix promo': 'promo', 'Lot': 'lot', 'Livraison offerte': 'delivery', 'Black Friday': 'promo', 'Vente flash': 'promo' };
const OFFER_DEALS = { 'Black Friday': 'bf', 'Vente flash': 'flash' };
// Lien d'aperçu réservé au gérant : seule l'empreinte de la clé est dans le code.
const PREVIEW_HASH = 'be54b91d89fca487d045b1a42ec7052863f3c2f505f67197b18a94aba652b175';
const isPreviewKey = key => Boolean(key) && timingSafeEqual(createHash('sha256').update(String(key)).digest(), Buffer.from(PREVIEW_HASH, 'hex'));
const offerPending = new Map(); // unités à prix limité prises par des commandes en cours d'enregistrement

// Offres cochées « Active ? » et dans leurs dates. La clé des produits est l'identifiant Airtable.
// preview : ajoute les offres Black Friday / Vente flash non cochées, sans tenir compte du plancher ni de la date de début.
async function getOffers(preview = false) {
  const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
  const page = await airtable(`${TABLES.offers}?${query}`, 'GET');
  const list = (page.records || []).map(record => {
    const f = record.fields || {};
    const limit = Number(f[OF.limit]) || 0;
    return {
      id: record.id,
      name: clean(f[OF.name], 120),
      deal: OFFER_DEALS[selectName(f[OF.type])] || '',
      pendingSeen: offerPending.get(record.id) || 0,
      left: limit > 0 ? Math.max(0, limit - (Number(f[OF.sold]) || 0) - (offerPending.get(record.id) || 0)) : null,
      underFloor: f[OF.underFloor] === true,
      type: OFFER_TYPES[selectName(f[OF.type])],
      active: f[OF.active] === true,
      products: (Array.isArray(f[OF.products]) ? f[OF.products] : []).map(p => (typeof p === 'string' ? p : p.id)),
      price: Number(f[OF.price]) || 0,
      pct: Number(f[OF.pct]) || 0,
      qty: Number(f[OF.qty]) || 1,
      min: Number(f[OF.min]) || 0,
      start: f[OF.start] || '',
      end: f[OF.end] || ''
    };
  }).filter(offer => offer.type && (preview && offer.deal
    ? offers.live({ end: offer.end })
    : offer.active && offers.live(offer) && offer.left !== 0));
  if (preview || !list.some(offer => offer.deal)) return list;
  // RÈGLE : une offre Black Friday ou flash ne descend sous le « Prix plancher » que si la case prévue est cochée.
  // Produit sans plancher : l'offre attend aussi cette case.
  const products = new Map((await getProducts()).map(r => [r.id, r.fields || {}]));
  return list.map(offer => (!offer.deal || offer.underFloor ? offer : {
    ...offer,
    products: offer.products.filter(id => {
      const f = products.get(id) || {}, price = Number(f[F.productSalePrice]), floor = Number(f[PRODUCT_FLOOR]);
      return floor > 0 && offers.promo(id, price, [offer]).price >= floor;
    })
  })).filter(offer => !offer.deal || offer.products.length);
}
// Compte les unités vendues d'une offre limitée. Les mises à jour passent une par une et relisent la valeur à jour.
let offerCounter = Promise.resolve();
function countOfferSale(id, quantity) {
  const job = offerCounter.then(async () => {
    const record = await airtableRaw(`${TABLES.offers}/${id}?returnFieldsByFieldId=true`, 'GET');
    await airtable(`${TABLES.offers}/${id}`, 'PATCH', { fields: { [OF.sold]: (Number(record.fields?.[OF.sold]) || 0) + quantity } });
  });
  offerCounter = job.catch(() => {});
  return job;
}
// Pour l'affichage seulement : si la table des offres est illisible, la boutique reste ouverte au prix normal.
async function getOffersSafe() {
  try { return await getOffers(); } catch (error) { console.error('Offres indisponibles:', error.message); return []; }
}
function withPromo(product, list) {
  const best = offers.promo(product.id, product.price, list);
  if (!best.offer) return product;
  const { deal, left } = best.offer;
  const shown = { ...product, price: best.price, oldPrice: product.price, offerEnd: best.offer.end || null };
  if (!deal) return shown;
  // Vente flash : une unité par commande. Offre limitée : pas plus que ce qui reste à ce prix.
  const stock = Math.min(product.stock, left === null ? Infinity : left, deal === 'flash' ? 1 : Infinity);
  return { ...shown, deal, stock, stockAfter: product.stock, ...(left === null ? {} : { dealLeft: Math.min(left, product.stock) }) };
}
// Lots et livraison offerte envoyés au navigateur, avec les noms des produits (tous doivent être en vente pour un lot).
function publicOffers(list, products) {
  const names = new Map(products.map(p => [p.id, p.name]));
  return list.filter(o => o.type !== 'promo')
    .filter(o => !o.products.length || o.products.every(id => names.has(id)))
    .map(o => ({ id: o.id, name: o.name, type: o.type, products: o.products.map(id => names.get(id)), qty: o.qty, price: o.price, pct: o.pct, min: o.min, end: o.end }));
}

// Classe les offres par marge restante (prix réduit - coût d'achat). Seul le RANG part au navigateur : jamais le coût.
function rankOffersByMargin(products, lotList, records) {
  const costs = new Map(records.map(r => [r.id, Number((r.fields || {})[F.productUnitCost])]));
  const byName = new Map(products.map(p => [p.name, p]));
  const margin = (price, cost) => (cost > 0 ? price - cost : -Infinity);
  const ranked = products.filter(p => p.oldPrice > p.price).map(p => ({ target: p, margin: margin(p.price, costs.get(p.id)) }));
  lotList.filter(o => o.type === 'lot').forEach(o => {
    const items = o.products.map(n => byName.get(n));
    if (items.some(p => !p)) return;
    const value = items.reduce((sum, p) => sum + p.price * o.qty, 0);
    const cost = items.reduce((sum, p) => sum + (costs.get(p.id) > 0 ? costs.get(p.id) * o.qty : NaN), 0);
    ranked.push({ target: o, margin: margin(o.price > 0 ? o.price : Math.round(value * (1 - o.pct / 100)), cost) });
  });
  ranked.sort((a, b) => (a.margin === b.margin ? 0 : b.margin > a.margin ? 1 : -1))
    .forEach((entry, index) => { entry.target.offerRank = index + 1; });
}

// ---------------------------------------------------------------------------
// Preuve de paiement des frais de livraison + validation d'un tap sur Telegram
// ---------------------------------------------------------------------------
// Parcours : le client dépose une capture d'écran -> une fiche PAIEMENTS « À vérifier »
// est créée (liée à la commande, avec la capture) -> le bot Telegram envoie la capture avec
// deux boutons. « Valider » passe le paiement à « Confirmé » : la base fait le reste
// (confirmation automatique de la commande si le stock est suffisant).
const TELEGRAM_API = 'https://api.telegram.org';
const MAX_PROOF_BYTES = 4 * 1024 * 1024; // Airtable accepte 5 Mo ; le site envoie une image réduite.

function proofKey() { return process.env.PROOF_SECRET || process.env.AIRTABLE_TOKEN || ''; }
function makeProofToken(orderId) {
  return createHmac('sha256', proofKey()).update(`proof:${orderId}`).digest('hex');
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
const selectName = value => String((value && typeof value === 'object' ? value.name : value) || '');
const firstOf = value => (Array.isArray(value) ? value[0] : value);

function detectImage(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return { mime: 'image/png', ext: 'png' };
  if (buffer.length > 12 && buffer.subarray(0, 4).toString('latin1') === 'RIFF' && buffer.subarray(8, 12).toString('latin1') === 'WEBP') return { mime: 'image/webp', ext: 'webp' };
  return null;
}

async function airtableUpload(recordId, fieldId, payload) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`https://content.airtable.com/v0/${BASE_ID}/${recordId}/${fieldId}/uploadAttachment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data.error === 'string' ? data.error : (data.error?.message || 'Erreur Airtable non détaillée.');
      throw new Error(`Airtable upload HTTP ${response.status} : ${message}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

// Bot unique : dès que le bot Livraison est configuré, TOUS les messages commerciaux (preuves de paiement,
// paiements à valider, encaissements, regroupements) partent avec son jeton, et ses boutons lui reviennent.
// Sans lui, l'ancien jeton TELEGRAM_BOT_TOKEN reste utilisé (ancien fonctionnement).
const unifiedBotToken = () => (process.env.TELEGRAM_LIVRAISON_BOT_TOKEN && process.env.TELEGRAM_LIVRAISON_WEBHOOK_SECRET ? process.env.TELEGRAM_LIVRAISON_BOT_TOKEN : '');
async function telegram(method, payload, form) {
  payload = require('../../lib/telegram-boutons').habiller(method, payload, form);
  const token = unifiedBotToken() || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('Telegram non configuré.');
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

// Validation des preuves : chaque frais de livraison va dans son compte dédié.
// Les identifiants correspondent aux trois comptes actifs de COMPTES dans Airtable.
const DELIVERY_FEES_ACCOUNTS = {
  momo: {
    id: process.env.ACCOUNT_MOMO_DELIVERY_FEES_ID || 'recatOXMqFCWjJzIE',
    name: 'MoMo — Frais de livraison'
  },
  orange: {
    id: process.env.ACCOUNT_ORANGE_DELIVERY_FEES_ID || 'rec2jdzV0yLEJbnld',
    name: 'Orange Money — Frais de livraison'
  }
};
const PROOF_ACCOUNTS = {
  a: { label: 'MTN MoMo', method: 'MTN MoMo', ...DELIVERY_FEES_ACCOUNTS.momo },
  o: { label: 'Orange Money', method: 'Orange Money', ...DELIVERY_FEES_ACCOUNTS.orange }
};
const proofAccountId = action => PROOF_ACCOUNTS[action]?.id || '';
const proofKeyboard = (paymentId) => ({ inline_keyboard: [
  [{ text: `✅ ${PROOF_ACCOUNTS.a.label}`, callback_data: `a:${paymentId}` }],
  [{ text: `✅ ${PROOF_ACCOUNTS.o.label}`, callback_data: `o:${paymentId}` }],
  [{ text: '❌ Refuser', callback_data: `r:${paymentId}` }]
] });
// Une preuve du site (capture jointe) sans compte lié doit passer par les boutons Momo / Orange Money.
const proofNeedsAccount = fields => Array.isArray(fields?.[F.payProof]) && fields[F.payProof].length > 0 && !firstOf(fields?.[F.payAccount]);

async function notifyProofOnTelegram({ again, paymentId, orderReference, clientName, phone, deliveryFee, bytes, image }) {
  const target = notifyTarget('paiements');
  const chatId = target.chat_id;
  if (!process.env.TELEGRAM_BOT_TOKEN || !chatId) {
    console.warn('[TELEGRAM] Non configuré : preuve enregistrée dans Airtable uniquement.');
    return false;
  }
  const caption = [
    again ? '🔁 NOUVELLE preuve de paiement (la précédente a été refusée)' : 'Preuve de paiement des frais de livraison',
    `Commande : ${orderReference}`,
    clientName ? `Client : ${clientName}` : '',
    phone ? `Téléphone : ${phone}` : '',
    `Montant enregistré : ${formatFcfa(deliveryFee)} (montant calculé par Airtable)`,
    '',
    'Compare l’ID de la transaction avec le SMS reçu de MTN ou d’Orange, puis choisis le compte qui a reçu l’argent (le journal est alimenté automatiquement) ou refuse.'
  ].filter(line => line !== '').join('\n').slice(0, 1000);
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (target.message_thread_id) form.append('message_thread_id', String(target.message_thread_id));
  form.append('caption', caption);
  form.append('reply_markup', JSON.stringify(proofKeyboard(paymentId)));
  form.append('photo', new Blob([bytes], { type: image.mime }), `preuve.${image.ext}`);
  await telegram('sendPhoto', null, form);
  return true;
}

// Capture envoyée par le client : { base64, bytes, image } ou { status, error }.
function readProofImage(raw) {
  const base64 = String(raw || '').replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { status: 400, error: 'Image manquante ou illisible.' };
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > MAX_PROOF_BYTES) return { status: 413, error: 'Image trop lourde. Envoyez une simple capture d’écran.' };
  const image = detectImage(bytes);
  return image ? { base64, bytes, image } : { status: 400, error: 'Format non pris en charge. Envoyez une capture d’écran JPG ou PNG.' };
}

async function handlePaymentProof(event) {
  if (!process.env.AIRTABLE_TOKEN) return json(503, { error: 'Service momentanément indisponible. Contactez la boutique.' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Données invalides.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'Données invalides.' });

  const orderId = clean(body.orderId, 40);
  const token = clean(body.proofToken, 100);
  if (!/^rec[A-Za-z0-9]{14}$/.test(orderId) || !token || !safeEqual(token, makeProofToken(orderId))) {
    return json(403, { error: 'Envoi non autorisé pour cette commande. Contactez la boutique pour envoyer votre preuve.' });
  }
  const proof = readProofImage(body.image);
  if (proof.error) return json(proof.status, { error: proof.error });
  const { base64, bytes, image } = proof;

  let paymentId = null;
  let refusedBefore = false;
  try {
    let order;
    try {
      order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
    } catch (error) {
      if (error.status === 404) return json(404, { error: 'Commande introuvable.' });
      throw error;
    }
    const fields = order.fields || {};
    const orderReference = clean(fields[F.orderReference], 60) || orderId;
    const rawDeliveryFee = fields[F.deliveryFee];
    if (rawDeliveryFee === null || rawDeliveryFee === undefined || rawDeliveryFee === '') {
      return json(409, { error: 'Les frais de livraison ne sont pas encore calculés. Réessayez dans un instant.' });
    }
    const orderState = selectName(fields[F.orderStatus]);
    if (orderState === 'Annulée') return json(409, { error: 'Cette commande est annulée.' });
    const deliveryFee = Number(rawDeliveryFee);
    if (!Number.isFinite(deliveryFee) || deliveryFee <= 0) {
      return json(409, { error: 'Aucun frais de livraison à régler pour cette commande.' });
    }

    // Une seule preuve à la fois : on refuse un doublon tant qu'une preuve est « À vérifier » ou « Confirmé ».
    const existingIds = (Array.isArray(fields[F.orderPayments]) ? fields[F.orderPayments] : []).filter(id => /^rec[A-Za-z0-9]{14}$/.test(id));
    if (existingIds.length) {
      const formula = `OR(${existingIds.map(id => `RECORD_ID()='${id}'`).join(',')})`;
      const query = new URLSearchParams({ returnFieldsByFieldId: 'true', filterByFormula: formula });
      const existing = await airtable(`${TABLES.payments}?${query}`, 'GET');
      const states = (existing.records || []).map(r => selectName(r.fields?.[F.payState]));
      refusedBefore = states.includes('Échoué');
      if (states.some(state => ['À vérifier', 'Confirmé'].includes(state))) return json(409, { error: 'Nous avons déjà reçu une preuve pour cette commande ; elle est en cours de vérification.' });
    }

    const created = await airtable(TABLES.payments, 'POST', { records: [{ fields: {
      [F.payRef]: `PAY-${orderReference}-${randomUUID().slice(0, 4).toUpperCase()}`,
      [F.payDate]: new Date().toISOString().slice(0, 10),
      [F.payAmount]: deliveryFee,
      [F.payState]: 'À vérifier',
      [F.payOrder]: [orderId]
    } }] });
    paymentId = created.records?.[0]?.id;
    if (!paymentId) throw new Error('Fiche de paiement non créée.');

    await airtableUpload(paymentId, F.payProof, {
      contentType: image.mime,
      file: base64,
      filename: `preuve-${orderReference}.${image.ext}`
    });

    // Nouvelle capture après un refus : la commande « Rejetée » redevient « À confirmer », sinon l'équipe ne pourrait pas la valider.
    if (orderState === 'Rejetée') {
      await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'À confirmer' } });
    }

    let notified = false;
    try {
      notified = await notifyProofOnTelegram({
        again: refusedBefore,
        paymentId, orderReference,
        clientName: clean(firstOf(fields[F.orderClientName]), 100),
        phone: clean(firstOf(fields[F.orderClientPhone]), 30),
        deliveryFee, bytes, image
      });
    } catch (error) {
      // La preuve est déjà enregistrée dans Airtable : une panne Telegram ne doit pas bloquer le client.
      console.error('[TELEGRAM] Notification échouée :', error.message);
    }
    return json(201, {
      ok: true,
      notified,
      message: 'Preuve reçue, merci ! Nous la vérifions et nous confirmons votre commande très rapidement.'
    });
  } catch (error) {
    console.error('Preuve de paiement non enregistrée :', error.message);
    if (paymentId) {
      try { await airtable(`${TABLES.payments}/${paymentId}`, 'DELETE'); }
      catch (rollbackError) { console.error('Nettoyage de la fiche de paiement échoué :', paymentId, rollbackError.message); }
    }
    return json(502, { error: 'La preuve n’a pas pu être enregistrée. Réessayez dans un instant.' });
  }
}

// Webhook Telegram : reçoit les taps sur « Valider » / « Refuser ».
// ---------------------------------------------------------------------------
// Notification Make : e-mail « Commande confirmée » après validation Telegram.
// Variables d'environnement serveur : MAKE_ORDER_WEBHOOK_URL, MAKE_WEBHOOK_TOKEN.
// Cette fonction ne lève jamais d'erreur : un échec ici ne doit pas annuler la
// validation du paiement déjà enregistrée dans Airtable.
// ---------------------------------------------------------------------------
const MAKE_FIELDS = {
  createdAt: 'fldoUHwG5tNkyP7Wy',   // COMMANDES : « Créé le (Make) »
  products: 'fld8muWb0gfEeQJ2l',    // COMMANDES : « Produits et quantités (Lookup) »
  total: 'fldQMSCCYI4ThiAtl',       // COMMANDES : « Total à payer (FCFA) »
  sent: 'fldliZrB9ZeFOnpnJ'         // COMMANDES : « Notification Make envoyée ? » (anti-doublon)
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const asTextList = value => (Array.isArray(value) ? value : (value ? [value] : []))
  .map(item => (item && typeof item === 'object' ? (item.value ?? item.name ?? '') : item))
  .map(item => String(item ?? '').trim()).filter(Boolean);

function formatDoualaDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

async function postToMake(url, payload) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-make-apikey': process.env.MAKE_WEBHOOK_TOKEN || ''
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (response.ok) return true;
      // Erreur côté client (URL ou jeton invalide) : inutile de réessayer.
      if (response.status < 500) throw new Error(`Make a refusé la requête (HTTP ${response.status}).`);
      throw new Error(`Make indisponible (HTTP ${response.status}).`);
    } catch (error) {
      if (attempt === 2 || /refusé/.test(error.message)) throw error;
      await sleep(1000);
    } finally {
      clearTimeout(timeout);
    }
  }
  return false;
}

// ANTI-DOUBLON : une seule génération de facture + fiche de livraison à la fois pour une même commande,
// et aucune nouvelle génération pendant 10 minutes si elle vient de réussir (les appels répétés reçoivent le même résultat).
const docsInFlight = new Map();
const docsDone = new Map();
async function generateDocumentsOnce(orderId, options) {
  const done = docsDone.get(orderId);
  if (done && Date.now() - done.at < 600000) return done.result;
  if (docsInFlight.has(orderId)) return docsInFlight.get(orderId);
  const job = (async () => {
    const generate = require('./documents').generateDocuments;
    const result = options === undefined ? await generate(orderId) : await generate(orderId, options);
    if (result && result.ok) {
      docsDone.set(orderId, { at: Date.now(), result });
      if (docsDone.size > 200) for (const [key, value] of docsDone) if (Date.now() - value.at > 600000) docsDone.delete(key);
    }
    return result;
  })().finally(() => docsInFlight.delete(orderId));
  docsInFlight.set(orderId, job);
  return job;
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
      .then(() => require('./documents').syncInvoicePayment(orderId))
      .then(result => { if (result && result.ok === false) console.warn('[DOCUMENTS] Statut de paiement de la facture non mis à jour :', orderId, result.error || ''); })
      .catch(error => console.error('[DOCUMENTS] Statut de paiement de la facture :', orderId, error.message));
  }, 2000));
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
// Un seul traitement à la fois par paiement (double clic sur « Valider »).
const paymentLocks = new Set();

// ===== Fiche LIVRAISONS et journal écrits par le bot (aucune automatisation Airtable) ===================
// Le bot écrit lui-même l'écriture du journal (ensureJournalEntry) et la fiche LIVRAISONS (ensureDeliveryRecord).
// Avant de créer une fiche, il cherche une fiche « En attente » du même client pour proposer un regroupement
// (proposeRegroupement). L'automatisation Airtable « Créer livraison » a été supprimée : ne pas la recréer (doublons).
// Attentes facultatives (ms) : utiles seulement si une automatisation Airtable crée encore des fiches.
const DELIVERY_FALLBACK_WAIT_MS = Number(process.env.DELIVERY_FALLBACK_WAIT_MS) >= 0 ? Number(process.env.DELIVERY_FALLBACK_WAIT_MS) : 0;
const DELIVERY_DEFAULT_COST = 500; // FCFA, coût d'un trajet
const DELIVERY_GUARD_EXTRA_WAIT_MS = Number(process.env.DELIVERY_GUARD_EXTRA_WAIT_MS) >= 0 ? Number(process.env.DELIVERY_GUARD_EXTRA_WAIT_MS) : 0;
const ORDER_GROUP_GUARD_FIELD = 'fldPBHpY0lVcI0epZ'; // COMMANDES : « Proposition de regroupement traitée ? »
const ORDER_PAYMENT_CONTROL_FIELD = 'fldGMQuyzzxdKfjky'; // COMMANDES : formule « Contrôle paiement »
const ORDER_PHONE_LOOKUP_FIELD = 'fldsy09l8dHsLXZIx'; // COMMANDES : « Téléphone client (Lookup) »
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
const deliveryLocks = new Set();

// Garantit qu'une fiche LIVRAISONS est liée à la commande. Renvoie l'identifiant de la fiche ou ''.
async function ensureDeliveryRecord(orderId, knownFields, options = {}) {
  if (!orderId || deliveryLocks.has(orderId)) return '';
  deliveryLocks.add(orderId);
  try {
    let fields = knownFields || {};
    let deadline = Date.now() + (Number.isFinite(options.waitMs) && options.waitMs >= 0 ? options.waitMs : DELIVERY_FALLBACK_WAIT_MS);
    let guardWaitUsed = false;
    for (;;) {
      const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      fields = order.fields || {};
      const existing = firstOf(fields[ORDER_DELIVERIES_FIELD]);
      if (existing) return existing;               // l'automatisation (ou le site) a déjà créé la fiche
      // Une demande de regroupement attend ta décision (bot commercial) : on ne crée PAS de fiche séparée.
      const pendingId = await pendingRegroupementIdFor(fields);
      if (pendingId) { options.pendingRegroupementId = pendingId; return ''; }
      // L'automatisation « Créer livraison » a commencé (garde-fou coché) : on lui laisse un peu plus de temps.
      if (fields[ORDER_GROUP_GUARD_FIELD] === true && !guardWaitUsed) { guardWaitUsed = true; deadline = Math.max(deadline, Date.now() + DELIVERY_GUARD_EXTRA_WAIT_MS); }
      if (Date.now() + 2000 > deadline) break;
      await sleep(2000);
    }
    // Même client, même jour, même téléphone, position proche, fiche pas encore partie : demande de regroupement
    // (décision dans Telegram) au lieu d'une fiche séparée. Jamais après un refus (options.noRegroupement).
    if (!options.noRegroupement) {
      const requestId = await proposeRegroupement(orderId, fields);
      if (requestId) { options.pendingRegroupementId = requestId; return ''; }
    }
    const reference = clean(fields[F.orderReference], 100) || orderId;
    const created = await airtable(TABLES.deliveries, 'POST', { fields: {
      [DELIVERY_FIELDS.ref]: `LIV-${reference}`,
      [DELIVERY_FIELDS.order]: [orderId],
      [DELIVERY_FIELDS.status]: 'En attente',
      [DELIVERY_FIELDS.cost]: DELIVERY_DEFAULT_COST,
      [DELIVERY_FIELDS.collection]: selectName(fields[F.paymentMethod]) === 'Paiement à la livraison' ? 'À collecter' : 'Non concerné',
      ...(fields[F.orderDate] ? { [DELIVERY_FIELDS.groupDate]: fields[F.orderDate] } : {}),
      ...(textOf(fields[ORDER_PHONE_LOOKUP_FIELD]) ? { [DELIVERY_FIELDS.groupPhone]: textOf(fields[ORDER_PHONE_LOOKUP_FIELD]) } : {}),
      ...(fields[F.address] ? { [DELIVERY_FIELDS.groupAddress]: String(fields[F.address]) } : {})
    } });
    // Commande « À expédier » + garde-fou « Proposition de regroupement traitée ? » coché.
    await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.deliveryStatus]: 'À expédier', [ORDER_GROUP_GUARD_FIELD]: true } });
    console.log('[AIRTABLE] Fiche LIVRAISONS créée par le bot :', created.id, reference);
    return created.id;
  } catch (error) {
    console.error('[AIRTABLE] Fiche LIVRAISONS non créée par le bot :', orderId, error.message);
    return '';
  } finally {
    deliveryLocks.delete(orderId);
  }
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

// Trace : inscrit dans JOURNAL FINANCIER › « Notes » qui a validé la ligne, quand et dans quel bot (même format que le bot comptable).
// Ajoute à la fin sans effacer les notes existantes ; ne bloque jamais la validation en cas d'erreur.
async function stampJournalNote(journalId, who) {
  try {
    const rec = await airtable(`${TABLES.journal}/${journalId}?returnFieldsByFieldId=true`, 'GET');
    const old = String(rec.fields?.['fldpFpU0Xd0lPLwDF'] || '').trim();
    const line = `Validé par ${who} le ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC (bot commercial)`;
    if (old.includes(line)) return;
    await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', { fields: { 'fldpFpU0Xd0lPLwDF': [old, line].filter(Boolean).join('\n') } });
  } catch (error) { console.error('[AIRTABLE] Trace de validation (Notes) impossible :', journalId, error.message); }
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

async function notifyMakeOrderConfirmed(paymentId, paymentFields) {
  const url = process.env.MAKE_ORDER_WEBHOOK_URL; // facultatif : sans lui, seuls les PDF sont créés (pas d'e-mail Make)
  // Résultat renvoyé à handleTelegram : sert à envoyer le 2e message « Démarrer la préparation ».
  const outcome = { orderId: '', reference: '', invoiceNumber: '', documentsOk: false, documentsError: '', documentsRetry: true, pendingRegroupementId: '' };
  try {
    const orderId = firstOf(paymentFields?.[F.payOrder]);
    if (!orderId) { console.warn('[MAKE] Paiement sans commande liée :', paymentId); return outcome; }
    outcome.orderId = orderId;

    // L'automatisation Airtable « confirmation automatique » passe la commande en
    // « Confirmée » quelques secondes après la validation du paiement : on attend un peu.
    // Délai d'attente maximal : 60 secondes (modifiable avec MAKE_WAIT_MS, en millisecondes ; Hostinger coupe une requête à 120 s).
    const waitMs = Number(process.env.MAKE_WAIT_MS) > 0 ? Number(process.env.MAKE_WAIT_MS) : 60000;
    const deadline = Date.now() + waitMs;
    let order = null;
    for (let attempt = 0; ; attempt += 1) {
      if (attempt) await sleep(2000);
      order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      if (selectName(order.fields?.[F.orderStatus]) === 'Confirmée') break;
      if (Date.now() + 2000 > deadline) break;
    }
    const fields = order?.fields || {};
    const status = selectName(fields[F.orderStatus]);
    if (status !== 'Confirmée') {
      console.warn(`[MAKE] Commande ${orderId} pas encore « Confirmée » (statut : ${status || 'inconnu'}) : aucun e-mail envoyé.`);
      return outcome;
    }
    outcome.reference = clean(fields[F.orderReference], 100);

    // Facture + fiche de livraison (PDF) : créées dans LIVRAISONS, même si Make n'est pas configuré.
    // Sans danger si elles existent déjà ; un échec ne bloque jamais la suite.
    // Si la fiche LIVRAISONS n'existe pas encore (Make la crée après la notification), on ne tente rien ici :
    // la génération est réessayée en arrière-plan par sendPrepareMessage, sans erreur affichée.
    let documents = {};
    let hasDelivery = Boolean(firstOf(fields[ORDER_DELIVERIES_FIELD]));
    const deliveryOptions = {};
    if (!hasDelivery) hasDelivery = Boolean(await ensureDeliveryRecord(orderId, fields, deliveryOptions)); // filet de sécurité sans automatisation
    if (!hasDelivery && deliveryOptions.pendingRegroupementId) { // demande de regroupement à décider : ni fiche, ni documents, ni bouton de préparation pour l'instant
      outcome.pendingRegroupementId = deliveryOptions.pendingRegroupementId;
      outcome.documentsRetry = false;
    }
    if (hasDelivery) {
      try { documents = await generateDocumentsOnce(orderId); }
      catch (error) { console.error('[DOCUMENTS] Non générés :', orderId, error.message); }
    } else {
      documents = { ok: false, code: 'NO_DELIVERY', silent: true };
    }
    outcome.documentsOk = Boolean(documents.ok);
    outcome.invoiceNumber = documents.ok ? String(documents.invoiceNumber || '') : '';
    if (!documents.ok) {
      outcome.documentsError = documents.error || documents.detail || 'raison inconnue';
      // Réessayer seulement si le problème peut se résoudre tout seul (livraison pas encore créée, panne passagère).
      outcome.documentsRetry = documents.code === 'NO_DELIVERY' || documents.httpStatus === 502 || /pas encore confirmée/.test(documents.error || '');
      if (!documents.silent) console.warn('[DOCUMENTS] Pas OK pour le bot Telegram :', orderId, outcome.documentsError);
    }

    if (!url) { console.warn('[MAKE] MAKE_ORDER_WEBHOOK_URL absent : aucun e-mail envoyé.'); return outcome; }
    if (fields[MAKE_FIELDS.sent] === true) { console.log('[MAKE] E-mail déjà envoyé pour', orderId); return outcome; }

    const payload = {
      // Attendus par le scénario Make : le filtre « Jeton valide » teste `token`, le module Airtable lit `recordId`
      // et le routeur n'envoie l'e-mail « Commande confirmée » que si `action` vaut « confirmed ».
      token: process.env.MAKE_WEBHOOK_TOKEN || '',
      action: 'confirmed',
      recordId: orderId,
      reference: clean(fields[F.orderReference], 100),
      createdAt: formatDoualaDate(fields[MAKE_FIELDS.createdAt]),
      status,
      client: asTextList(fields[F.orderClientName]).join(', '),
      products: asTextList(fields[MAKE_FIELDS.products]).join('<br>'),
      payment: selectName(fields[F.paymentMethod]),
      reception: selectName(fields[F.reception]),
      address: clean(fields[F.address], 500),
      total: String(fields[MAKE_FIELDS.total] ?? 0),
      invoiceNumber: documents.ok ? documents.invoiceNumber || '' : '',
      documentsUrl: documents.ok ? documents.documentsUrl || '' : ''
    };
    await postToMake(url, payload);
    console.log('[MAKE] Notification envoyée pour', payload.reference);
    await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [MAKE_FIELDS.sent]: true } })
      .catch(error => console.error('[MAKE] Case « Notification Make envoyée ? » non cochée :', orderId, error.message));
    // Documents en échec (hors attente normale de la fiche LIVRAISONS) : e-mail d'alerte interne via la branche Make dédiée.
    if (!documents.ok && !documents.silent && !outcome.documentsRetry) {
      await postToMake(url, { token: payload.token, action: 'documents_error', recordId: orderId, errorMessage: clean(outcome.documentsError, 300) })
        .catch(error => console.error('[MAKE] Alerte documents non envoyée :', orderId, error.message));
    }
  } catch (error) {
    console.error('[MAKE] Notification non envoyée :', paymentId, error.message);
  }
  return outcome;
}

// Refus du paiement par le bouton Telegram « ❌ Refuser » : le bot passe lui-même la commande en « Rejetée »
// (seulement si elle n'est pas déjà confirmée, en cours ou close), puis Make envoie l'e-mail interne de refus.
// Ne lève jamais d'erreur : le refus déjà enregistré dans Airtable ne doit pas être annulé.
async function notifyMakeOrderRejected(paymentId, paymentFields) {
  const url = process.env.MAKE_ORDER_WEBHOOK_URL;
  try {
    const orderId = firstOf(paymentFields?.[F.payOrder]);
    if (!orderId) { console.warn('[MAKE] Refus sans commande liée :', paymentId); return; }
    try {
      const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      if (['Nouvelle', 'À confirmer', ''].includes(selectName(order.fields?.[F.orderStatus]))) {
        await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'Rejetée' } });
      }
    } catch (error) {
      console.error('[AIRTABLE] Commande non passée en « Rejetée » :', orderId, error.message);
    }
    if (!url) { console.warn('[MAKE] MAKE_ORDER_WEBHOOK_URL absent : refus non transmis à Make.'); return; }
    await postToMake(url, {
      token: process.env.MAKE_WEBHOOK_TOKEN || '',
      action: 'refuse', // le scénario Make route vers la branche « Rejet »
      recordId: orderId,
      paymentId
    });
    console.log('[MAKE] Refus transmis pour la commande', orderId);
  } catch (error) {
    console.error('[MAKE] Refus non transmis :', paymentId, error.message);
  }
}

const ORDER_DELIVERIES_FIELD = 'fld7u9kJMoZmM4Bmk';   // COMMANDES -> lien vers la fiche LIVRAISONS

function formatFcfa(value) {
  return `${Math.round(Number(value) || 0).toLocaleString('fr-FR')} FCFA`;
}

// ===== Demandes de regroupement ====================================================================
// Le bot crée une demande (table DEMANDES DE REGROUPEMENT, décision « En attente ») quand une commande confirmée peut
// partir avec une fiche LIVRAISONS encore « En attente » : même client, même jour, même téléphone, et positions GPS
// à moins de REGROUP_MAX_DISTANCE_M (ou même texte d'adresse sans GPS). Voir proposeRegroupement.
// Ici, on l'accepte (les commandes partent ensemble sur la fiche proposée) ou on la refuse (chaque commande a sa fiche).
// Tant qu'elle est en attente, le bot ne crée aucune fiche séparée pour ces commandes (voir ensureDeliveryRecord).
// callback_data : x:rec = accepter · y:rec = refuser · m:regroupement = ouvrir le tableau.
const GRP = {
  ref: 'fld44VrafOj9VKfzR',          // référence « GRP-… »
  orders: 'fldlnnMcWhlceDhz6',       // commandes à regrouper
  decision: 'fldjIkuePOm4UlPY7',     // En attente / Acceptée / Refusée
  requestedAt: 'fldpWaGmShLso8soD',  // date de la demande
  decidedAt: 'fldcIsRuI7iRvWE70',    // date de la décision
  phone: 'fld4wFVNfEZWh9efR',
  address: 'fldyCian7kpH7eI2b',
  delivery: 'fldK9Njtkme3Kb2GQ',     // fiche LIVRAISONS proposée
  coherence: 'fldg5Mi2ty0eF0mnG'     // formule : « Cohérent » / « À corriger »
};
const ORDER_REGROUP_REQUESTS_FIELD = 'fldWD9z2YhMa5qqkJ'; // COMMANDES : lien inverse vers DEMANDES DE REGROUPEMENT
const DELIVERY_STATUS_FIELD = 'fldlQJ15d7OqL6M3L';        // LIVRAISONS : En attente / En cours de livraison / Reçu par le client / Retournée
const DELIVERY_COLLECTION_STATUS_FIELD = 'fldasq7RmRMlflTUk'; // LIVRAISONS : statut d'encaissement
const GROUPABLE_ORDER_STATUSES = ['Confirmée', 'En préparation'];
const regroupLocks = new Set();
const grpDecision = record => selectName(record?.fields?.[GRP.decision]);
const isRecordId = id => /^rec[A-Za-z0-9]{14}$/.test(String(id || ''));

// Une demande « En attente » est-elle liée à cette commande ? (champ inverse lu sur la commande)
async function pendingRegroupementIdFor(orderFields) {
  const ids = (Array.isArray(orderFields?.[ORDER_REGROUP_REQUESTS_FIELD]) ? orderFields[ORDER_REGROUP_REQUESTS_FIELD] : []).filter(isRecordId);
  for (const id of ids) {
    try {
      const record = await airtable(`${TABLES.regroupRequests}/${id}?returnFieldsByFieldId=true`, 'GET');
      if (grpDecision(record) === 'En attente') return id;
    } catch (error) { console.error('[REGROUPEMENT] Lecture de la demande impossible :', id, error.message); }
  }
  return '';
}

// Distance maximale (mètres) entre deux positions GPS pour proposer un regroupement.
const REGROUP_MAX_DISTANCE_M = Number(process.env.REGROUP_MAX_DISTANCE_M) > 0 ? Number(process.env.REGROUP_MAX_DISTANCE_M) : 300;
const ORDER_CLIENT_REF_FIELD = 'fldy17TIXDkbamMoJ';      // COMMANDES : « Référence client » (recherche)
const DELIVERY_CLIENT_REF_FIELD = 'fldshTUCow1Xys0Pz';   // LIVRAISONS : « Référence client (Lookup commandes) »
const GRP_ORDER_DATE_FIELD = 'fldfXI22ufnFIsa5y';        // DEMANDES DE REGROUPEMENT : « Date commande »
const phoneKey = value => String(value || '').replace(/\D/g, '').slice(-9);
const addressKey = value => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
// Position GPS contenue dans l'adresse (« …maps?q=10.101378,14.454829 (±20 m)… ») : { lat, lon } ou null.
function gpsOf(value) {
  const match = String(value || '').match(/[?&]q=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
  if (!match) return null;
  const lat = Number(match[1]); const lon = Number(match[2]);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
function distanceMeters(a, b) {
  const rad = deg => deg * Math.PI / 180;
  const dLat = rad(b.lat - a.lat); const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// Deux adresses désignent-elles le même lieu ? GPS des deux côtés : distance ; sans GPS des deux côtés : même texte.
function sameDeliveryPlace(addressA, addressB) {
  const a = gpsOf(addressA); const b = gpsOf(addressB);
  if (a && b) return distanceMeters(a, b) <= REGROUP_MAX_DISTANCE_M;
  if (a || b) return false;
  return Boolean(addressKey(addressA)) && addressKey(addressA) === addressKey(addressB);
}

// Cherche une fiche LIVRAISONS « En attente » compatible avec la commande et crée (ou complète) la demande de
// regroupement. Renvoie l'identifiant de la demande, ou '' s'il n'y a rien à regrouper. Ne lève jamais d'erreur :
// en cas de doute, la commande reçoit simplement sa propre fiche.
async function proposeRegroupement(orderId, fields) {
  try {
    if (!GROUPABLE_ORDER_STATUSES.includes(selectName(fields[F.orderStatus]))) return '';
    const date = String(fields[F.orderDate] || '').slice(0, 10);
    const clientRefs = asTextList(fields[ORDER_CLIENT_REF_FIELD]);
    const phone = phoneKey(textOf(fields[ORDER_PHONE_LOOKUP_FIELD]));
    const address = String(fields[F.address] || '');
    if (!date || clientRefs.length !== 1 || !phone || !address.trim()) return '';
    invalidateAirtableTableCache(); // fiches et demandes : lecture fraîche (une fiche a pu être créée il y a quelques secondes)
    const pending = await listAirtableRecords(TABLES.deliveries, `{Statut}='En attente'`);
    const candidate = pending.find(record => {
      const df = record.fields || {};
      const linked = Array.isArray(df[DELIVERY_FIELDS.order]) ? df[DELIVERY_FIELDS.order] : [];
      if (!linked.length || linked.includes(orderId)) return false;
      const refs = [...new Set(asTextList(df[DELIVERY_CLIENT_REF_FIELD]))];
      return String(df[DELIVERY_FIELDS.groupDate] || '').slice(0, 10) === date
        && refs.length === 1 && refs[0] === clientRefs[0]
        && phoneKey(df[DELIVERY_FIELDS.groupPhone]) === phone
        && sameDeliveryPlace(df[DELIVERY_FIELDS.groupAddress], address);
    });
    if (!candidate) return '';

    // Une demande « En attente » vise déjà cette fiche : on y ajoute la commande plutôt que d'en créer une deuxième.
    const existing = (await loadPendingRegroupements()).find(record => firstOf(record.fields?.[GRP.delivery]) === candidate.id);
    if (existing) {
      const current = (Array.isArray(existing.fields?.[GRP.orders]) ? existing.fields[GRP.orders] : []).filter(isRecordId);
      if (!current.includes(orderId)) {
        await airtable(`${TABLES.regroupRequests}/${existing.id}`, 'PATCH', { fields: { [GRP.orders]: [...current, orderId] } });
      }
      await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [ORDER_GROUP_GUARD_FIELD]: true } })
        .catch(error => console.warn('[REGROUPEMENT] Garde-fou non coché :', orderId, error.message));
      console.log('[REGROUPEMENT] Commande ajoutée à la demande existante :', existing.id, orderId);
      return existing.id;
    }

    const orderIds = [...new Set([...(candidate.fields[DELIVERY_FIELDS.order] || []).filter(isRecordId), orderId])];
    const reference = clean(fields[F.orderReference], 80) || orderId;
    const created = await airtable(TABLES.regroupRequests, 'POST', { fields: {
      [GRP.ref]: `GRP-${reference}`,
      [GRP.orders]: orderIds,
      [GRP.decision]: 'En attente',
      [GRP.requestedAt]: new Date().toISOString(),
      [GRP_ORDER_DATE_FIELD]: date,
      [GRP.phone]: textOf(fields[ORDER_PHONE_LOOKUP_FIELD]),
      [GRP.address]: address,
      [GRP.delivery]: [candidate.id]
    } });
    await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [ORDER_GROUP_GUARD_FIELD]: true } })
      .catch(error => console.warn('[REGROUPEMENT] Garde-fou non coché :', orderId, error.message));
    console.log('[REGROUPEMENT] Demande créée par le bot :', created.id, `GRP-${reference}`, '→ fiche', candidate.id);
    return created.id;
  } catch (error) {
    console.error('[REGROUPEMENT] Proposition impossible, fiche séparée :', orderId, error.message);
    return '';
  }
}

async function loadPendingRegroupements() {
  invalidateAirtableTableCache(TABLES.regroupRequests); // lecture toujours fraîche (demande créée ou décidée à l'instant)
  const records = await listAirtableRecords(TABLES.regroupRequests);
  return records.filter(record => grpDecision(record) === 'En attente')
    .sort((a, b) => String(a.fields?.[GRP.requestedAt] || '').localeCompare(String(b.fields?.[GRP.requestedAt] || '')));
}

// Carte d'une demande : texte + boutons. Relit les commandes et la fiche proposée (données fraîches).
async function buildRegroupementCard(requestId) {
  const request = await airtable(`${TABLES.regroupRequests}/${requestId}?returnFieldsByFieldId=true`, 'GET');
  const f = request.fields || {};
  const ref = clean(f[GRP.ref], 80) || requestId.slice(-6);
  const orderIds = (Array.isArray(f[GRP.orders]) ? f[GRP.orders] : []).filter(isRecordId).slice(0, 20);
  const deliveryId = firstOf(f[GRP.delivery]);
  const lines = ['🧩 DEMANDE DE REGROUPEMENT', ref, ''];
  let client = '';
  const orderLines = [];
  let aEncaisser = 0;
  for (let i = 0; i < orderIds.length; i += 1) {
    if (i) await sleep(220); // Airtable : 5 requêtes/seconde
    const order = await airtable(`${TABLES.orders}/${orderIds[i]}?returnFieldsByFieldId=true`, 'GET');
    const of = order.fields || {};
    if (!client) client = clean(asTextList(of[F.orderClientName])[0], 80);
    aEncaisser += Number(of[TRACK_ORDER_DUE]) || 0;
    orderLines.push(`• ${clean(of[F.orderReference], 60) || order.id.slice(-6)} — ${formatFcfa(Number(of[F.orderTotal]) || 0)} — ${selectName(of[F.orderStatus]) || 'sans statut'}`);
  }
  const phone = clean(f[GRP.phone], 40);
  const address = clean(f[GRP.address], 200);
  if (client || phone) lines.push(`Client : ${[client, phone].filter(Boolean).join(' · ')}`);
  if (address) lines.push(`Adresse : ${address}`);
  let deliveryLine = 'Livraison proposée : aucune (fiche introuvable)';
  if (deliveryId) {
    await sleep(220);
    const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
    deliveryLine = `Livraison proposée : ${clean(delivery.fields?.[DELIVERY_FIELDS.ref], 60) || deliveryId.slice(-6)} (${selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]) || 'sans statut'})`;
  }
  lines.push(deliveryLine, '', `Commandes à regrouper (${orderIds.length}) :`, ...(orderLines.length ? orderLines : ['• aucune commande liée']), `💰 À encaisser en tout : ${formatFcfa(aEncaisser)}`, '');
  const incoherent = textOf(f[GRP.coherence]) === 'À corriger';
  const keyboard = [];
  if (incoherent) {
    lines.push('⚠️ Airtable signale « À corriger » (clients, téléphones ou adresses différents) : le regroupement est bloqué. Tu peux seulement la refuser.');
  } else {
    lines.push('✅ Regrouper : les commandes partent ensemble sur la fiche proposée.', '❌ Garder séparées : chaque commande garde sa propre fiche de livraison.');
    keyboard.push([{ text: `✅ Regrouper ${orderIds.length} commande${orderIds.length > 1 ? 's' : ''}`.slice(0, 60), callback_data: `x:${requestId}` }]);
  }
  keyboard.push([{ text: '❌ Garder séparées', callback_data: `y:${requestId}` }]);
  return { text: lines.join('\n').slice(0, 3900), markup: { inline_keyboard: keyboard }, ref };
}

async function sendRegroupementCard(requestId, chatId, threadId) {
  try {
    const card = await buildRegroupementCard(requestId);
    const target = chatId ? { chat_id: chatId, ...(threadId ? { message_thread_id: threadId } : {}) } : notifyTarget('regroupements');
    if (!target.chat_id || !(unifiedBotToken() || process.env.TELEGRAM_BOT_TOKEN)) { console.warn('[REGROUPEMENT] Telegram non configuré : demande visible dans Airtable uniquement.'); return false; }
    await telegram('sendMessage', { ...target, text: card.text, reply_markup: card.markup });
    return true;
  } catch (error) {
    console.error('[REGROUPEMENT] Carte non envoyée :', requestId, error.message);
    return false;
  }
}

async function sendRegroupementBoard(chatId, actor, threadId) {
  if (!can(actor, 'regroupement')) return;
  try {
    const pending = await loadPendingRegroupements();
    const header = pending.length
      ? `🧩 REGROUPEMENTS À DÉCIDER (${pending.length})\nChaque demande est envoyée ci-dessous avec ses boutons.`
      : '🧩 REGROUPEMENTS À DÉCIDER (0)\nAucune demande de regroupement en attente.';
    await telegram('sendMessage', { chat_id: chatId, text: header, reply_markup: { inline_keyboard: [[{ text: BUTTON_LABELS.actualiserRegroupements, callback_data: 'm:regroupement' }]] }, ...(threadId ? { message_thread_id: threadId } : {}) });
    for (const request of pending.slice(0, 8)) await sendRegroupementCard(request.id, chatId, threadId);
    if (pending.length > 8) await telegram('sendMessage', { chat_id: chatId, text: `… et ${pending.length - 8} autre(s) : décide celles-ci puis « Actualiser ».`, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[TELEGRAM] Tableau regroupements :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Impossible de charger les regroupements : ${clean(error.message, 180)}` }).catch(() => {});
  }
}

// Transmet une commande confirmée au bot Livraison (message « Démarrer la préparation »). Ne lève jamais d'erreur.
async function announceToDeliveryBot(outcome) {
  try {
    const bot = require('../../bots/NordShop_Livraison/bot-livraison.js');
    return await bot.announceConfirmedOrder(outcome, { generateDocumentsOnce });
  } catch (error) {
    console.error('[LIVRAISON] Transmission au bot Livraison impossible :', outcome?.orderId, error.message);
    return false;
  }
}

// Accepte : toutes les commandes éligibles sont rattachées à la fiche proposée (écriture côté commande : retire aussi
// l'ancien lien vers une éventuelle fiche « En attente » séparée). Chaque garde-fou renvoie une raison claire.
async function applyRegroupement(requestId) {
  const request = await airtable(`${TABLES.regroupRequests}/${requestId}?returnFieldsByFieldId=true`, 'GET');
  const f = request.fields || {};
  const ref = clean(f[GRP.ref], 80) || requestId.slice(-6);
  if (grpDecision(request) !== 'En attente') return { ok: false, reason: `déjà traitée (décision : ${grpDecision(request) || 'inconnue'})` };
  if (textOf(f[GRP.coherence]) === 'À corriger') return { ok: false, reason: 'Airtable signale « À corriger » (clients, téléphones ou adresses différents) : corrige la demande dans Airtable.' };
  const deliveryId = firstOf(f[GRP.delivery]);
  const orderIds = [...new Set((Array.isArray(f[GRP.orders]) ? f[GRP.orders] : []).filter(isRecordId))].slice(0, 50);
  if (!isRecordId(deliveryId) || !orderIds.length) return { ok: false, reason: 'demande sans fiche de livraison proposée ou sans commande : vérifie-la dans Airtable.' };
  const delivery = await airtable(`${TABLES.deliveries}/${deliveryId}?returnFieldsByFieldId=true`, 'GET');
  const deliveryStatus = selectName(delivery.fields?.[DELIVERY_STATUS_FIELD]);
  if (deliveryStatus !== 'En attente') return { ok: false, reason: `la fiche proposée est « ${deliveryStatus || 'sans statut'} » : elle est déjà partie. Refuse la demande (chaque commande aura sa fiche).` };
  const deliveryRef = clean(delivery.fields?.[DELIVERY_FIELDS.ref], 60) || deliveryId.slice(-6);

  const moved = [];      // commandes rattachées maintenant
  const already = [];    // déjà sur la fiche proposée
  const excluded = [];   // { ref, reason }
  const emptied = new Set(); // anciennes fiches laissées sans commande
  let anyCod = false;
  for (let i = 0; i < orderIds.length; i += 1) {
    if (i) await sleep(300);
    const order = await airtable(`${TABLES.orders}/${orderIds[i]}?returnFieldsByFieldId=true`, 'GET');
    const of = order.fields || {};
    const orderRef = clean(of[F.orderReference], 60) || order.id.slice(-6);
    const status = selectName(of[F.orderStatus]);
    if (!GROUPABLE_ORDER_STATUSES.includes(status)) { excluded.push({ ref: orderRef, reason: `commande « ${status || 'sans statut'} »` }); continue; }
    if (selectName(of[F.paymentMethod]) === 'Paiement à la livraison') anyCod = true;
    const links = (Array.isArray(of[ORDER_DELIVERIES_FIELD]) ? of[ORDER_DELIVERIES_FIELD] : []).filter(isRecordId);
    if (links.length === 1 && links[0] === deliveryId) { already.push({ id: order.id, ref: orderRef, status }); continue; }
    let blocked = '';
    for (const otherId of links.filter(id => id !== deliveryId)) {
      await sleep(220);
      const other = await airtable(`${TABLES.deliveries}/${otherId}?returnFieldsByFieldId=true`, 'GET');
      const otherStatus = selectName(other.fields?.[DELIVERY_STATUS_FIELD]);
      if (otherStatus !== 'En attente') blocked = `sa fiche ${clean(other.fields?.[DELIVERY_FIELDS.ref], 40) || otherId.slice(-6)} est « ${otherStatus || 'sans statut'} »`;
      else if ((Array.isArray(other.fields?.[DELIVERY_FIELDS.order]) ? other.fields[DELIVERY_FIELDS.order] : []).length <= 1) emptied.add(clean(other.fields?.[DELIVERY_FIELDS.ref], 40) || otherId.slice(-6));
    }
    if (blocked) { excluded.push({ ref: orderRef, reason: blocked }); continue; }
    moved.push({ id: order.id, ref: orderRef, status });
  }
  if (!moved.length && !already.length) return { ok: false, reason: `aucune commande éligible (${excluded.map(e => `${e.ref} : ${e.reason}`).join(' ; ') || 'liste vide'}).` };

  // Rattachement : par lots de 10 commandes (limite Airtable), sans toucher aux commandes exclues.
  for (let i = 0; i < moved.length; i += 10) {
    if (i) await sleep(300);
    await airtable(TABLES.orders, 'PATCH', { records: moved.slice(i, i + 10).map(item => ({ id: item.id, fields: { [ORDER_DELIVERIES_FIELD]: [deliveryId], [F.deliveryStatus]: 'À expédier' } })) });
  }
  // Coût du trajet unique + encaissement à la livraison si l'une des commandes se paie à la livraison.
  const deliveryPatch = { [DELIVERY_FIELDS.cost]: DELIVERY_DEFAULT_COST };
  const collection = selectName(delivery.fields?.[DELIVERY_COLLECTION_STATUS_FIELD]);
  if (anyCod && (!collection || collection === 'Non concerné')) deliveryPatch[DELIVERY_FIELDS.collection] = 'À collecter';
  await airtable(`${TABLES.deliveries}/${deliveryId}`, 'PATCH', { fields: deliveryPatch })
    .catch(error => console.error('[REGROUPEMENT] Fiche proposée non mise à jour :', deliveryId, error.message));
  // La demande est marquée « Acceptée » en dernier : si cette écriture échoue, le rattachement est déjà fait et signalé.
  let requestMarked = true;
  try {
    await airtable(`${TABLES.regroupRequests}/${requestId}`, 'PATCH', { fields: { [GRP.decision]: 'Acceptée', [GRP.decidedAt]: new Date().toISOString() } });
  } catch (error) {
    requestMarked = false;
    console.error('[REGROUPEMENT] Demande non marquée « Acceptée » :', requestId, error.message);
  }
  return { ok: true, ref, deliveryId, deliveryRef, moved, already, excluded, emptied: [...emptied], requestMarked };
}

// Refuse : chaque commande garde (ou reçoit) sa propre fiche, comme si aucun regroupement n'avait été proposé.
async function rejectRegroupement(requestId) {
  const request = await airtable(`${TABLES.regroupRequests}/${requestId}?returnFieldsByFieldId=true`, 'GET');
  const f = request.fields || {};
  const ref = clean(f[GRP.ref], 80) || requestId.slice(-6);
  if (grpDecision(request) !== 'En attente') return { ok: false, reason: `déjà traitée (décision : ${grpDecision(request) || 'inconnue'})` };
  await airtable(`${TABLES.regroupRequests}/${requestId}`, 'PATCH', { fields: { [GRP.decision]: 'Refusée', [GRP.decidedAt]: new Date().toISOString() } });
  const orderIds = [...new Set((Array.isArray(f[GRP.orders]) ? f[GRP.orders] : []).filter(isRecordId))].slice(0, 50);
  const created = [];
  const skipped = [];
  const failed = [];
  for (let i = 0; i < orderIds.length; i += 1) {
    if (i) await sleep(300);
    try {
      const order = await airtable(`${TABLES.orders}/${orderIds[i]}?returnFieldsByFieldId=true`, 'GET');
      const of = order.fields || {};
      const orderRef = clean(of[F.orderReference], 60) || order.id.slice(-6);
      if (!GROUPABLE_ORDER_STATUSES.includes(selectName(of[F.orderStatus]))) { skipped.push(orderRef); continue; }
      if (firstOf(of[ORDER_DELIVERIES_FIELD])) { skipped.push(orderRef); continue; } // elle a déjà sa fiche
      const deliveryId = await ensureDeliveryRecord(order.id, of, { waitMs: 0, noRegroupement: true });
      if (deliveryId) created.push({ id: order.id, ref: orderRef, status: selectName(of[F.orderStatus]) });
      else failed.push(orderRef);
    } catch (error) {
      console.error('[REGROUPEMENT] Fiche séparée non créée :', orderIds[i], error.message);
      failed.push(orderIds[i].slice(-6));
    }
  }
  return { ok: true, ref, created, skipped, failed };
}

// Après décision : régénère les documents (une facture + une fiche par fiche de livraison) puis envoie le bouton
// « Démarrer la préparation » (bot Livraison) pour les commandes encore « Confirmée ».
async function followUpRegroupedOrders(items, { refresh }) {
  const outcomes = [];
  let docsLine = '';
  const done = new Set();
  for (const item of items) {
    const outcome = { orderId: item.id, reference: item.ref, invoiceNumber: '', documentsOk: false, documentsError: '', documentsRetry: true, pendingRegroupementId: '' };
    try {
      if (refresh) {
        if (!done.has('refresh')) { // une seule régénération : les documents sont rattachés à la fiche, pas à la commande
          done.add('refresh');
          const result = await require('./documents').generateDocuments(item.id, { refresh: true, wait: false });
          docsLine = result?.ok ? '📄 Facture et fiche de livraison mises à jour pour le groupe.' : `⚠️ Documents non régénérés (${clean(result?.error || result?.detail || 'raison inconnue', 140)}). Vérifie-les dans Airtable.`;
          outcome.documentsOk = Boolean(result?.ok);
          outcome.invoiceNumber = result?.ok ? String(result.invoiceNumber || '') : '';
          outcome.documentsError = result?.ok ? '' : (result?.error || result?.detail || '');
        } else {
          const result = await require('./documents').generateDocuments(item.id, { wait: false });
          outcome.documentsOk = Boolean(result?.ok);
          outcome.invoiceNumber = result?.ok ? String(result.invoiceNumber || '') : '';
        }
      } else {
        const result = await generateDocumentsOnce(item.id);
        outcome.documentsOk = Boolean(result?.ok);
        outcome.invoiceNumber = result?.ok ? String(result.invoiceNumber || '') : '';
        outcome.documentsError = result?.ok ? '' : (result?.error || result?.detail || '');
      }
    } catch (error) {
      outcome.documentsError = error.message;
      console.error('[REGROUPEMENT] Documents non générés :', item.id, error.message);
    }
    outcomes.push(outcome);
  }
  let announced = 0;
  for (const [index, outcome] of outcomes.entries()) {
    if (items[index].status !== 'Confirmée') continue; // déjà en préparation : le bouton a déjà été envoyé
    if (await announceToDeliveryBot(outcome)) announced += 1;
  }
  return { docsLine, announced };
}

const regroupResultText = (summary, extra = []) => [summary, ...extra].filter(Boolean).join('\n').slice(0, 3900);

async function handleRegroupDecision(callback, ack, action, requestId, actor) {
  if (!can(actor, 'regroupement')) {
    await ack({ callback_query_id: callback.id, text: 'Cette action ne fait pas partie de tes attributions.', show_alert: true });
    return;
  }
  if (regroupLocks.has(requestId)) { await ack({ callback_query_id: callback.id, text: 'Déjà en cours de traitement…' }); return; }
  regroupLocks.add(requestId);
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const baseText = callback.message?.text || '';
  const finish = async note => {
    if (chatId && messageId) {
      await telegram('editMessageText', { chat_id: chatId, message_id: messageId, text: `${baseText}\n\n${note}`.slice(0, 4000), reply_markup: { inline_keyboard: [] } })
        .catch(error => console.error('[TELEGRAM] editMessageText :', error.message));
    }
  };
  try {
    if (action === 'x') {
      const result = await applyRegroupement(requestId);
      if (!result.ok) {
        await ack({ callback_query_id: callback.id, text: `Impossible : ${result.reason}`.slice(0, 190), show_alert: true });
        return;
      }
      await ack({ callback_query_id: callback.id, text: 'Regroupement appliqué.' });
      const follow = await followUpRegroupedOrders([...result.moved, ...result.already], { refresh: true });
      const names = [...result.moved, ...result.already].map(item => item.ref).join(', ');
      await finish(regroupResultText(`✅ Regroupement accepté (${result.ref}).\n🚚 Fiche : ${result.deliveryRef} — ${result.moved.length + result.already.length} commande(s) : ${names}.`, [
        result.excluded.length ? `⚠️ Non regroupée(s) : ${result.excluded.map(e => `${e.ref} (${e.reason})`).join(' ; ')}.` : '',
        result.emptied.length ? `ℹ️ Fiche(s) laissée(s) sans commande : ${result.emptied.join(', ')} — à supprimer dans Airtable si inutile.` : '',
        result.requestMarked ? '' : '⚠️ La demande n’a pas pu être marquée « Acceptée » : fais-le dans Airtable.',
        follow.docsLine,
        follow.announced ? `📦 ${follow.announced} bouton(s) « Démarrer la préparation » envoyé(s) dans le bot Livraison.` : ''
      ]));
    } else {
      const result = await rejectRegroupement(requestId);
      if (!result.ok) {
        await ack({ callback_query_id: callback.id, text: `Impossible : ${result.reason}`.slice(0, 190), show_alert: true });
        return;
      }
      await ack({ callback_query_id: callback.id, text: 'Regroupement refusé.' });
      const follow = await followUpRegroupedOrders(result.created, { refresh: false });
      await finish(regroupResultText(`❌ Regroupement refusé (${result.ref}).\n${result.created.length ? `🚚 Fiche(s) séparée(s) créée(s) pour : ${result.created.map(item => item.ref).join(', ')}.` : 'Aucune nouvelle fiche à créer.'}`, [
        result.skipped.length ? `ℹ️ Déjà gérée(s) ou non concernée(s) : ${result.skipped.join(', ')}.` : '',
        result.failed.length ? `⚠️ Fiche non créée pour : ${result.failed.join(', ')} — vérifie dans Airtable.` : '',
        follow.announced ? `📦 ${follow.announced} bouton(s) « Démarrer la préparation » envoyé(s) dans le bot Livraison.` : ''
      ]));
    }
  } catch (error) {
    console.error('[TELEGRAM] Décision de regroupement échouée :', requestId, error.message);
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : réessaie dans un instant (vérifie la demande avant de recommencer).', show_alert: true });
  } finally {
    regroupLocks.delete(requestId);
  }
}

// COMMANDES : champs calculés par Airtable, déjà utilisés par l'automatisation « confirmation automatique ».
const ORDER_AUTO_CONFIRM_FIELD = 'fldh0pnpsyIu5HYb5'; // 1 = prête à confirmer (stock OK + frais de livraison payés)
const ORDER_STOCK_OK_FIELD = 'fldVQDhrPdElPJLrp';     // 1 = stock suffisant pour toutes les lignes

// Confirme la commande si le stock est disponible. Ne lève jamais d'erreur : un échec ici
// ne doit pas annuler la validation du paiement déjà enregistrée.
async function confirmOrderIfStockAvailable(orderId) {
  if (!orderId) return { state: 'no-order' };
  try {
    let fields = {};
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (attempt) await sleep(1500);
      const order = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      fields = order.fields || {};
      const status = selectName(fields[F.orderStatus]);
      if (['Confirmée', 'En préparation', 'Terminée'].includes(status)) return { state: 'confirmed' };
      if (status === 'Annulée') return { state: 'cancelled' };
      if (Number(fields[ORDER_AUTO_CONFIRM_FIELD]) === 1) {
        await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [F.orderStatus]: 'Confirmée' } });
        // Horodatage « Confirmée le » pour la frise de suivi du client : facultatif, une erreur ici n'annule rien.
        if (!fields[TRACK_FIELDS.confirmedAt]) {
          await airtable(`${TABLES.orders}/${orderId}`, 'PATCH', { fields: { [TRACK_FIELDS.confirmedAt]: new Date().toISOString() } })
            .catch(error => console.warn('[AIRTABLE] « Confirmée le » non renseigné :', orderId, error.message));
        }
        return { state: 'confirmed' };
      }
      if (attempt >= 1 && Number(fields[ORDER_STOCK_OK_FIELD]) !== 1) break;
    }
    return { state: Number(fields[ORDER_STOCK_OK_FIELD]) === 1 ? 'pending' : 'no-stock' };
  } catch (error) {
    console.error('[TELEGRAM] Confirmation de la commande échouée :', orderId, error.message);
    return { state: 'error' };
  }
}

// Équipe (6 personnes maximum) : TELEGRAM_EQUIPE = « 111111111:Awa:paiements+preparation,222222222:Alifa:livraisons »
// Format : identifiant Telegram : prénom (= nom dans la colonne « Livreur » d'Airtable) : parties séparées par « + ».
// Parties : paiements, preparation, livraisons (ses commandes seulement), livraisons_toutes, encaissement, stock_bas, recherche, bilan, tout.
// TELEGRAM_CHAT_ID reste le propriétaire (tout) ; TELEGRAM_LIVREURS continue de fonctionner (= parties « livraisons »).

// ===== Équipe, droits et menu du bot COMMERCIAL ====================================================
// Le bot commercial : confirmer les paiements (preuves des frais de livraison), vérifier les encaissements,
// traiter les demandes de regroupement, et (selon les droits) stock bas, recherche produit et bilan complet. Tout le reste de la livraison est dans le bot Livraison
// (bots/NordShop_Livraison/bot-livraison.js).
// TELEGRAM_CHAT_ID = le propriétaire (tous les droits).
// Équipe (6 personnes maximum) : TELEGRAM_EQUIPE = « 111111111:Awa:paiements+regroupement,222222222:Noura:encaissement »
// Format : identifiant Telegram : prénom : parties séparées par « + ».
// Parties du bot commercial : paiements, encaissement, regroupement, stock_bas, recherche, bilan, tout.
const TEAM_MAX = 6;
// ===== Libellés des boutons : centralisés ici =====
// Les expressions de reconnaissance du clavier (keyboardAction) ignorent les émojis ; si tu changes les MOTS d'un libellé,
// pense à adapter aussi la ligne correspondante de keyboardAction().
const BUTTON_LABELS = {
  menu: '📋 Mon menu',
  paiements: '💳 Paiements à valider',
  encaissement: '💰 Encaissements à vérifier',
  regroupement: '🧩 Regroupements',
  stock_bas: '⚠️ Stock bas',
  recherche: '🔎 Recherche produit',
  bilan: '📊 Bilan complet',
  actualiser: '🔄 Actualiser',
  actualiserPaiements: '🔄 Actualiser les paiements',
  actualiserEncaissements: '🔄 Actualiser les encaissements',
  actualiserRegroupements: '🔄 Actualiser les regroupements',
  actualiserStock: '🔄 Actualiser le stock bas'
};
function teamMembers() {
  const map = new Map();
  for (const part of String(process.env.TELEGRAM_EQUIPE || '').split(',')) {
    const [id, name, rights] = part.split(':').map(value => String(value || '').trim());
    if (!/^\d{5,15}$/.test(id || '') || map.size >= TEAM_MAX) continue;
    const perms = new Set(String(rights || '').toLowerCase().split('+').map(value => value.trim()).filter(Boolean));
    map.set(id, { name: name || '', perms });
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
const can = (actor, part) => Boolean(actor) && (actor.role === 'owner' || actor.perms?.has('tout') || actor.perms?.has(part));

// Où partent les notifications : paiements et regroupements sont réservés au propriétaire (message privé,
// TELEGRAM_CHAT_ID). Repli sur le groupe uniquement si TELEGRAM_CHAT_ID n'est pas renseigné.
function notifyTarget(topic) {
  const ownerOnly = (topic === 'paiements' || topic === 'regroupements') && process.env.TELEGRAM_CHAT_ID;
  const chat_id = ownerOnly ? process.env.TELEGRAM_CHAT_ID : (process.env.TELEGRAM_GROUP_ID || process.env.TELEGRAM_CHAT_ID);
  const target = { chat_id };
  if (process.env.TELEGRAM_GROUP_ID && !ownerOnly) {
    for (const part of String(process.env.TELEGRAM_TOPICS || '').split(',')) {
      const [key, id] = part.split(':').map(value => String(value || '').trim());
      if (key === topic && /^\d+$/.test(id || '')) target.message_thread_id = Number(id);
    }
  }
  return target;
}

// Recherche produit : mémorise qui doit envoyer le prochain texte (nom, SKU ou référence).
const pendingProductSearch = new Map();
function renderMenu(actor) {
  const buttons = [];
  if (can(actor, 'paiements')) buttons.push({ text: BUTTON_LABELS.paiements, callback_data: 'm:paiements' });
  if (can(actor, 'encaissement')) buttons.push({ text: BUTTON_LABELS.encaissement, callback_data: 'm:encaissement' });
  if (can(actor, 'regroupement')) buttons.push({ text: BUTTON_LABELS.regroupement, callback_data: 'm:regroupement' });
  if (can(actor, 'stock_bas')) buttons.push({ text: BUTTON_LABELS.stock_bas, callback_data: 'm:stock_bas' });
  if (can(actor, 'recherche')) buttons.push({ text: BUTTON_LABELS.recherche, callback_data: 'm:recherche_produit' });
  if (can(actor, 'bilan')) buttons.push({ text: BUTTON_LABELS.bilan, callback_data: 'm:bilan' });
  const hasParts = buttons.length > 0;
  buttons.push({ text: BUTTON_LABELS.actualiser, callback_data: 'm:actualiser' });
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  const text = hasParts
    ? `📋 Menu commercial NordShop${actor.name ? ` de ${actor.name}` : ''}\nChoisis l’espace à ouvrir :`
    : '📋 Aucune partie ne t’est attribuée. Demande au responsable de la boutique.';
  return { text, markup: { inline_keyboard: rows } };
}

// Boutons permanents en bas de l'écran (conversation privée seulement) : chacun ne voit que ses parties.
const KB_MENU = BUTTON_LABELS.menu;
const chunkOf = (list, size) => { const out = []; for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size)); return out; };
function persistentKeyboard(actor) {
  const parts = [];
  if (can(actor, 'paiements')) parts.push({ text: BUTTON_LABELS.paiements });
  if (can(actor, 'encaissement')) parts.push({ text: BUTTON_LABELS.encaissement });
  if (can(actor, 'regroupement')) parts.push({ text: BUTTON_LABELS.regroupement });
  if (can(actor, 'stock_bas')) parts.push({ text: BUTTON_LABELS.stock_bas });
  if (can(actor, 'recherche')) parts.push({ text: BUTTON_LABELS.recherche });
  if (can(actor, 'bilan')) parts.push({ text: BUTTON_LABELS.bilan });
  parts.push({ text: BUTTON_LABELS.actualiser });
  return {
    keyboard: [[{ text: KB_MENU }], ...chunkOf(parts, 2)],
    resize_keyboard: true,
    one_time_keyboard: false,
    is_persistent: true
  };
}
function keyboardAction(text) {
  const plain = String(text || '').normalize('NFC').replace(/[\uFE0E\uFE0F\u200B-\u200D]/g, '').replace(/^[^\p{L}]+/u, '').trim().toLowerCase();
  if (/^mon menu$/.test(plain)) return 'menu';
  if (/^paiements?( à valider)?$/.test(plain)) return 'paiements';
  if (/^encaissements à vérifier$/.test(plain)) return 'encaissement';
  if (/^regroupements?$/.test(plain)) return 'regroupement';
  if (/^stock bas$/.test(plain)) return 'stock_bas';
  if (/^recherche produit$/.test(plain)) return 'recherche_produit';
  if (/^bilan complet$/.test(plain)) return 'bilan';
  if (/^actualiser$/.test(plain)) return 'actualiser';
  return '';
}
// Anciens boutons permanents encore affichés chez les utilisateurs (avant /start) : on les oriente au lieu de les ignorer.
function legacyKeyboardNotice(text) {
  const plain = String(text || '').normalize('NFC').replace(/[\uFE0E\uFE0F\u200B-\u200D]/g, '').replace(/^[^\p{L}]+/u, '').trim().toLowerCase();
  if (/^préparation$/.test(plain) || /^(mes|toutes les) livraisons$/.test(plain)) return '🚚 Les livraisons se gèrent maintenant dans le bot Livraison.';
  return '';
}

// Lecture des espaces Telegram : les données sont relues depuis Airtable à chaque ouverture.
function orderStatus(record) { return selectName(record.fields?.[F.orderStatus]); }
function orderAmount(record) { const n = Number(record.fields?.[F.orderTotal]); return Number.isFinite(n) ? n : 0; }
function orderFee(record) { const n = Number(record.fields?.[F.deliveryFee]); return Number.isFinite(n) ? n : 0; }
function dateIsToday(value) { return Boolean(value) && doualaDay(value) === doualaDay(new Date()); }
const DELIVERY_COLLECTED_AMOUNT_FIELD = 'fldfPYJmv84Y44XXD'; // LIVRAISONS : montant encaissé à la livraison (FCFA)
function paymentState(record) { return selectName(record.fields?.[F.payState]); }
// Paiement à la livraison (COD) encore « À vérifier » = encaissement livreur avec écart : traité dans le bot comptable.
function isCodPayment(record) { return selectName(record.fields?.[F.payMethod]) === 'Paiement à la livraison'; }
function paymentAmount(record) { const n = Number(record.fields?.[F.payAmount]); return Number.isFinite(n) ? n : 0; }
function doualaDay(value) { const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value || '').slice(0,10) : new Intl.DateTimeFormat('en-CA', { timeZone:'Africa/Douala', year:'numeric', month:'2-digit', day:'2-digit' }).format(d); }
function displayDate(value) { if (!value) return 'Date non renseignée'; const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value).slice(0,16) : d.toLocaleString('fr-FR', { dateStyle:'short', timeStyle:'short', timeZone:'Africa/Douala' }); }

async function sendLowStockBoard(chatId, actor, threadId) {
  if (!can(actor, 'stock_bas')) return;
  try {
    const raw = Number(process.env.TELEGRAM_LOW_STOCK_THRESHOLD ?? 5);
    const threshold = Number.isFinite(raw) && raw >= 0 ? raw : 5;
    const products = (await listAirtableRecords(TABLES.products)).filter(record => {
      const f = record.fields || {}; const stock = Number(f[F.productNetStock]);
      return f[F.productActive] === true && Boolean(f[F.productName]) && Number.isFinite(stock) && stock <= threshold;
    }).sort((a, b) => Number(a.fields?.[F.productNetStock]) - Number(b.fields?.[F.productNetStock]));
    const lines = [`⚠️ STOCK BAS — seuil : ${threshold}`, `${products.length} produit(s) concerné(s).`, ''];
    for (const record of products.slice(0, 35)) {
      const f = record.fields || {};
      lines.push(`• ${clean(f[F.productName], 100)}`, `  Stock net : ${Number(f[F.productNetStock])}`, `  SKU : ${clean(f[F.productSku], 50) || 'Non renseigné'}`, `  Prix : ${formatFcfa(Number(f[F.productSalePrice]) || 0)}`, '');
    }
    if (!products.length) lines.push('Aucun produit actif sous le seuil configuré.');
    await telegram('sendMessage', { chat_id: chatId, text: lines.join('\n').slice(0, 3900), reply_markup: { inline_keyboard: [[{ text: BUTTON_LABELS.actualiserStock, callback_data: 'm:stock_bas' }]] }, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[TELEGRAM] Stock bas :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Impossible de charger le stock : ${clean(error.message, 180)}` }).catch(() => {});
  }
}

async function sendProductSearchResults(chatId, rawSearch, threadId) {
  const needle = normalizeSearchTerm(rawSearch);
  if (!needle) { await telegram('sendMessage', { chat_id: chatId, text: 'Saisis un nom de produit, un SKU ou une référence.' }); return; }
  const terms = needle.split(' ').filter(Boolean);
  const products = (await listAirtableRecords(TABLES.products)).filter(record => {
    const f = record.fields || {};
    if (f[F.productActive] !== true) return false;
    const haystack = normalizeSearchTerm([f[F.productName], f[F.productSku], f[F.productCategory], f[F.productDescription]].join(' '));
    return terms.every(term => haystack.includes(term));
  }).slice(0, 12);
  const lines = [`🔎 RECHERCHE PRODUIT : « ${clean(rawSearch, 100)} »`, `${products.length} résultat(s).`, ''];
  for (const record of products) {
    const f = record.fields || {};
    lines.push(`📦 ${clean(f[F.productName], 120)}`, `  SKU : ${clean(f[F.productSku], 60) || 'Non renseigné'}`, `  Catégorie : ${clean(f[F.productCategory], 80) || 'Non renseignée'}`, `  Prix de vente : ${formatFcfa(Number(f[F.productSalePrice]) || 0)}`, `  Coût unitaire : ${formatFcfa(Number(f[F.productUnitCost]) || 0)}`, `  Stock net : ${Number.isFinite(Number(f[F.productNetStock])) ? Number(f[F.productNetStock]) : 'Non renseigné'}`, `  Stock physique : ${Number.isFinite(Number(f[F.productStock])) ? Number(f[F.productStock]) : 'Non renseigné'}`, `  Description : ${clean(f[F.productDescription], 500) || 'Non renseignée'}`, '');
  }
  if (!products.length) lines.push('Aucun produit actif correspondant.');
  await telegram('sendMessage', { chat_id: chatId, text: lines.join('\n').slice(0, 3900), ...(threadId ? { message_thread_id: threadId } : {}) });
}

async function sendCompleteReport(chatId, actor, threadId) {
  if (!can(actor, 'bilan')) return;
  try {
    const [orders, payments, deliveries] = await Promise.all([
      listAirtableRecords(TABLES.orders), listAirtableRecords(TABLES.payments), listAirtableRecords(TABLES.deliveries)
    ]);
    const today = orders.filter(r => dateIsToday(r.fields?.[F.orderDate]));
    const count = status => orders.filter(r => orderStatus(r) === status).length;
    const paymentCount = state => payments.filter(r => paymentState(r) === state).length;
    const salesConfirmed = orders.filter(r => ['Confirmée','En préparation','En cours de livraison','Terminée'].includes(orderStatus(r))).reduce((s,r)=>s+orderAmount(r),0);
    const fees = orders.filter(r => ['Confirmée','En préparation','En cours de livraison','Terminée'].includes(orderStatus(r))).reduce((s,r)=>s+orderFee(r),0);
    const collected = deliveries.reduce((s,r)=>s+(Number(r.fields?.[DELIVERY_COLLECTED_AMOUNT_FIELD])||0),0);
    const deliveryCount = state => deliveries.filter(r => selectName(r.fields?.[DELIVERY_STATUS_FIELD]) === state).length;
    const collectionChecks = deliveries.filter(r => /À vérifier/i.test(selectName(r.fields?.[DELIVERY_COLLECTION_STATUS_FIELD]))).length;
    const statusLines = (records, getter) => { const counts = new Map(); for (const r of records) { const key = getter(r) || 'Sans statut'; counts.set(key, (counts.get(key)||0)+1); } return [...counts.entries()].sort((a,b)=>a[0].localeCompare(b[0],'fr')).map(([k,v])=>`• ${k} : ${v}`); };
    const todayTotal = today.reduce((s,r)=>s+orderAmount(r),0);
    const text = [
      '📊 BILAN COMPLET NORDSHOP', `Date : ${new Date().toLocaleDateString('fr-FR', { timeZone:'Africa/Douala' })}`, '',
      '📦 COMMANDES', `• Total enregistré (jusqu’à 1 000 dernières fiches) : ${orders.length}`, `• Aujourd’hui : ${today.length}`, `• Montant des commandes du jour : ${formatFcfa(todayTotal)}`,
      'Répartition par statut de commande :', ...statusLines(orders, orderStatus), '',
      '🚚 LIVRAISONS', ...statusLines(deliveries, r => selectName(r.fields?.[DELIVERY_STATUS_FIELD])), '',
      '💳 PAIEMENTS', ...statusLines(payments, paymentState), `• Montant des preuves confirmées : ${formatFcfa(payments.filter(r=>paymentState(r)==='Confirmé').reduce((s,r)=>s+paymentAmount(r),0))}`, '',
      '💰 VENTES ET LIVRAISONS', `• Valeur des commandes confirmées / en cours / terminées : ${formatFcfa(salesConfirmed)}`, `• Frais de livraison calculés par Airtable : ${formatFcfa(fees)}`, `• Encaissements déclarés par les livreurs : ${formatFcfa(collected)}`, `• Encaissements à vérifier : ${collectionChecks}`
    ].join('\n');
    await telegram('sendMessage', { chat_id:chatId, text, ...(threadId?{message_thread_id:threadId}:{}) });
  } catch (error) {
    console.error('[TELEGRAM] Bilan complet :', error.message);
    await telegram('sendMessage', { chat_id:chatId, text:`⚠️ Impossible de générer le bilan : ${clean(error.message,180)}` }).catch(()=>{});
  }
}

async function sendPaymentBoard(chatId, actor, threadId) {
  if (!can(actor, 'paiements')) return;
  try {
    const [allPayments, allOrders] = await Promise.all([listAirtableRecords(TABLES.payments), listAirtableRecords(TABLES.orders)]);
    const orderById = new Map(allOrders.map(r => [r.id, r]));
    const codHidden = allPayments.filter(r => paymentState(r) === 'À vérifier' && isCodPayment(r)).length;
    const payments = allPayments.filter(r => paymentState(r) === 'À vérifier' && !isCodPayment(r)).slice(0, 20);
    const lines = [`💳 PAIEMENTS À VALIDER (${payments.length})`, ''];
    const keyboard = [];
    for (const p of payments) {
      const f = p.fields || {}; const orderId = firstOf(f[F.payOrder]);
      const order = orderId ? orderById.get(orderId) : null;
      const of = order?.fields || {};
      const ref = clean(of[F.orderReference], 60) || (orderId ? orderId.slice(-6) : p.id.slice(-6));
      const client = clean(firstOf(of[F.orderClientName]), 70) || 'Client';
      lines.push(`• ${ref} — ${client}`, `  Montant : ${formatFcfa(paymentAmount(p))}`, `  Référence : ${clean(f[F.payRef], 60) || 'Non renseignée'}`, `  Date : ${displayDate(f[F.payDate])}`, '');
      if (proofNeedsAccount(f)) {
        const short = (ref.split('-').pop() || ref).slice(0, 12);
        keyboard.push([{ text:`✅ ${PROOF_ACCOUNTS.a.label} · ${short}`.slice(0,60), callback_data:`a:${p.id}` }]);
        keyboard.push([{ text:`✅ ${PROOF_ACCOUNTS.o.label} · ${short}`.slice(0,60), callback_data:`o:${p.id}` }]);
        keyboard.push([{ text:`❌ Refuser · ${short}`.slice(0,60), callback_data:`r:${p.id}` }]);
      } else {
        keyboard.push([{ text:`✅ ${ref}`.slice(0,30), callback_data:`v:${p.id}` }, { text:'❌ Refuser', callback_data:`r:${p.id}` }]);
      }
    }
    if (!payments.length) lines.push('Aucune preuve de paiement en attente.');
    if (codHidden) lines.push(`ℹ️ ${codHidden} encaissement(s) livreur avec écart : à valider dans le bot comptable.`);
    keyboard.push([{ text:BUTTON_LABELS.actualiserPaiements, callback_data:'m:paiements' }]);
    await telegram('sendMessage', { chat_id:chatId, text:lines.join('\n').slice(0,3900), reply_markup:{inline_keyboard:keyboard}, ...(threadId?{message_thread_id:threadId}:{}) });
  } catch (error) {
    console.error('[TELEGRAM] Tableau paiements :', error.message);
    await telegram('sendMessage', { chat_id:chatId, text:`⚠️ Impossible de charger les paiements : ${clean(error.message,180)}` }).catch(()=>{});
  }
}

async function sendEncashmentBoard(chatId, actor, threadId) {
  if (!can(actor, 'encaissement')) return;
  try {
    const [payments, orders] = await Promise.all([listAirtableRecords(TABLES.payments), listAirtableRecords(TABLES.orders)]);
    const orderById = new Map(orders.map(record => [record.id, record]));
    const codHidden = payments.filter(record => paymentState(record) === 'À vérifier' && isCodPayment(record)).length;
    const pending = payments.filter(record => paymentState(record) === 'À vérifier' && !isCodPayment(record)).slice(0, 20);
    const lines = [`💰 ENCAISSEMENTS À VÉRIFIER (${pending.length})`, 'Preuves de paiement reçues avec les commandes :', ''];
    const keyboard = [];
    for (const payment of pending) {
      const fields = payment.fields || {};
      const orderId = firstOf(fields[F.payOrder]);
      const order = orderId ? orderById.get(orderId) : null;
      const of = order?.fields || {};
      const ref = clean(of[F.orderReference], 60) || (orderId ? orderId.slice(-6) : payment.id.slice(-6));
      const client = clean(firstOf(of[F.orderClientName]), 70) || 'Client';
      const proof = Array.isArray(fields[F.payProof]) ? fields[F.payProof] : [];
      lines.push(`• ${ref} — ${client}`, `  Montant : ${formatFcfa(paymentAmount(payment))}`, `  Référence : ${clean(fields[F.payRef], 60) || 'Non renseignée'}`, `  Date : ${displayDate(fields[F.payDate])}`);
      if (proof.length) proof.slice(0, 2).forEach((file, index) => { if (file?.url) lines.push(`  Preuve ${index + 1} : ${file.url}`); });
      else lines.push('  ⚠️ Aucune pièce jointe trouvée sur cette fiche.');
      lines.push('');
      if (proofNeedsAccount(fields)) {
        const short = (ref.split('-').pop() || ref).slice(0, 12);
        keyboard.push([{ text: `✅ ${PROOF_ACCOUNTS.a.label} · ${short}`.slice(0, 60), callback_data: `a:${payment.id}` }]);
        keyboard.push([{ text: `✅ ${PROOF_ACCOUNTS.o.label} · ${short}`.slice(0, 60), callback_data: `o:${payment.id}` }]);
        keyboard.push([{ text: `❌ Refuser · ${short}`.slice(0, 60), callback_data: `r:${payment.id}` }]);
      } else keyboard.push([{ text: `✅ Valider ${ref}`.slice(0, 40), callback_data: `v:${payment.id}` }, { text: '❌ Refuser', callback_data: `r:${payment.id}` }]);
    }
    if (!pending.length) lines.push('Aucune preuve de paiement en attente de vérification.');
    if (codHidden) lines.push(`ℹ️ ${codHidden} encaissement(s) livreur avec écart : à valider dans le bot comptable.`);
    keyboard.push([{ text: BUTTON_LABELS.actualiserEncaissements, callback_data: 'm:encaissement' }]);
    await telegram('sendMessage', { chat_id: chatId, text: lines.join('\n').slice(0, 3900), reply_markup: { inline_keyboard: keyboard }, ...(threadId ? { message_thread_id: threadId } : {}) });
  } catch (error) {
    console.error('[TELEGRAM] Encaissements à vérifier :', error.message);
    await telegram('sendMessage', { chat_id: chatId, text: `⚠️ Impossible de charger les preuves de paiement : ${clean(error.message, 180)}` }).catch(() => {});
  }
}

// L'encaissement COD est créé ici après validation explicite du bouton Telegram.
// Chaque montant positif crée un paiement PAIEMENTS et son écriture JOURNAL FINANCIER liée à la livraison.

// ---- « Argent remis à Ahidjo » : coche LIVRAISONS › « Argent remis à Ahidjo ? » puis transmet au bot comptable ----

async function processTelegramWebhook(event) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!process.env.TELEGRAM_BOT_TOKEN || !secret) return json(503, { error: 'Telegram non configuré.' });
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
  if (!safeEqual(headers['x-telegram-bot-api-secret-token'] || '', secret)) return json(403, { error: 'Accès refusé.' });

  let update;
  try { update = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON invalide.' }); }
  const allowedChat = String(process.env.TELEGRAM_CHAT_ID || '');
  const ack = payload => telegram('answerCallbackQuery', payload).catch(error => console.error('[TELEGRAM] answerCallbackQuery :', error.message));

  // Aide à l'installation : tant que TELEGRAM_CHAT_ID n'est pas renseigné, /start affiche l'identifiant.
  if (update.message && typeof update.message.text === 'string') {
    const text = update.message.text.trim();
    const actor = telegramActor(update.message.from?.id);
    // Anciennes saisies d'encaissement de livraison (ForceReply) : elles se font maintenant dans le bot Livraison.
    if (update.message.reply_to_message?.text && /\[NORDSHOP_(?:AMOUNT|REASON)\|/.test(update.message.reply_to_message.text)) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: '🚚 Les encaissements de livraison se saisissent maintenant dans le bot Livraison : ouvre-le et relance « Saisir montant » depuis son tableau.', reply_to_message_id: update.message.message_id })
        .catch(error => console.error('[TELEGRAM] sendMessage :', error.message));
      return json(200, { ok: true });
    }
    if (!allowedChat && /^\/(start|id)\b/i.test(text) && update.message.from?.id) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Ton identifiant Telegram : ${update.message.from.id}\nCopie-le dans la variable TELEGRAM_CHAT_ID du site.` })
        .catch(error => console.error('[TELEGRAM] sendMessage :', error.message));
    } else if (!actor && /^\/(start|id)(@\w+)?\s*$/i.test(text) && update.message.from?.id && update.message.chat?.id) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Ton identifiant Telegram : ${update.message.from.id}\nDonne-le au responsable de la boutique : il t'ajoutera à l'équipe.` })
        .catch(error => console.error('[TELEGRAM] sendMessage :', error.message));
    }
    const threadId = update.message.is_topic_message ? update.message.message_thread_id : undefined;
    const isPrivate = update.message.chat?.type === 'private';
    // Conversation privée : /start (ou /menu) active les boutons permanents du bas de l'écran.
    if (actor && isPrivate && /^\/(start|menu)(@\w+)?\s*$/i.test(text)) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: '✅ Tes boutons sont affichés en bas de l’écran. Appuie dessus au lieu d’écrire des commandes.', reply_markup: persistentKeyboard(actor) })
        .catch(error => console.error('[TELEGRAM] clavier :', error.message));
    }
    if (ENABLE_EXTRA_SLASH_COMMANDS && actor && update.message.chat?.id) {
      if (/^\/paiement(@\w+)?\s*$/i.test(text) && can(actor, 'paiements')) await sendPaymentBoard(update.message.chat.id, actor, threadId);
      if (/^\/regroupements?(@\w+)?\s*$/i.test(text) && can(actor, 'regroupement')) await sendRegroupementBoard(update.message.chat.id, actor, threadId);
      if (/^\/bilan(@\w+)?\s*$/i.test(text) && can(actor, 'bilan')) await sendCompleteReport(update.message.chat.id, actor, threadId);
      if (/^\/stock(@\w+)?\s*$/i.test(text) && can(actor, 'stock_bas')) await sendLowStockBoard(update.message.chat.id, actor, threadId);
    }
    const pendingProductOwner = pendingProductSearch.get(String(update.message.chat?.id));
    if (pendingProductOwner && actor && pendingProductOwner === String(update.message.from?.id) && !text.startsWith('/')) {
      pendingProductSearch.delete(String(update.message.chat.id));
      try { await sendProductSearchResults(update.message.chat.id, text, threadId); }
      catch (error) { await telegram('sendMessage', { chat_id: update.message.chat.id, text: `⚠️ Recherche produit impossible : ${clean(error.message, 180)}` }).catch(() => {}); }
      return json(200, { ok: true });
    }
    if (actor?.role === 'owner' && update.message.chat?.id && /^\/groupe(@\w+)?\s*$/i.test(text)) { // donne le numéro du groupe au propriétaire
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: `Numéro de ce groupe : ${update.message.chat.id}\nCopie-le dans la variable TELEGRAM_GROUP_ID du site.`, ...(threadId ? { message_thread_id: threadId } : {}) })
        .catch(error => console.error('[TELEGRAM] /groupe :', error.message));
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
          const menu = renderMenu(actor);
          await telegram('sendMessage', { chat_id: chat, text: '🔄 Menu actualisé.\n' + menu.text, reply_markup: menu.markup });
        } else if (!can(actor, kbAction)) {
          await telegram('sendMessage', { chat_id: chat, text: 'Cette partie ne t’est pas attribuée.' });
        } else if (kbAction === 'paiements') await sendPaymentBoard(chat, actor, threadId);
        else if (kbAction === 'encaissement') await sendEncashmentBoard(chat, actor, threadId);
        else if (kbAction === 'regroupement') await sendRegroupementBoard(chat, actor, threadId);
        else if (kbAction === 'stock_bas') await sendLowStockBoard(chat, actor, threadId);
        else if (kbAction === 'recherche_produit') { pendingProductSearch.set(String(chat), String(update.message.from.id)); await telegram('sendMessage', { chat_id: chat, text: '🔎 Envoie le nom du produit, son SKU ou sa référence.' }); }
        else if (kbAction === 'bilan') await sendCompleteReport(chat, actor, threadId);
      } catch (error) {
        console.error('[TELEGRAM] bouton permanent :', error.message);
        await telegram('sendMessage', { chat_id: chat, text: '⚠️ Action impossible pour le moment. Réessaie dans un instant.' }).catch(() => {});
      }
      return json(200, { ok: true });
    }
    // Anciens boutons du bas (Préparation, Livraisons, Stock bas…) : on explique et on remet le clavier à jour.
    const legacy = isPrivate && actor && update.message.chat?.id && !text.startsWith('/') ? legacyKeyboardNotice(text) : '';
    if (legacy) {
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: legacy, reply_markup: persistentKeyboard(actor) })
        .catch(error => console.error('[TELEGRAM] ancien bouton :', error.message));
      return json(200, { ok: true });
    }
    if (actor && update.message.chat?.id && (/^\/menu(@\w+)?\s*$/i.test(text) || (isPrivate && text === KB_MENU))) {
      const menu = renderMenu(actor);
      await telegram('sendMessage', { chat_id: update.message.chat.id, text: menu.text, reply_markup: menu.markup, ...(threadId ? { message_thread_id: threadId } : {}) })
        .catch(error => console.error('[TELEGRAM] /menu :', error.message));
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
  // Boutons d'anciens messages (préparation, livraison, encaissement de livraison, remise) : désormais dans le bot Livraison.
  if (/^(?:[pldeh]:rec[A-Za-z0-9]{14}(?::[0-9a-f-]{36})?|[sgk]:rec[A-Za-z0-9]{14}|L:[ug]|t:[^:]{1,30}|m:(?:preparation|livraisons|remise))$/.test(data)) {
    await ack({ callback_query_id: callback.id, text: 'Les livraisons se gèrent maintenant dans le bot Livraison : ouvre-le pour continuer.', show_alert: true });
    return json(200, { ok: true });
  }
  const regroupDecision = /^([xy]):(rec[A-Za-z0-9]{14})$/.exec(data);
  if (regroupDecision) {
    await handleRegroupDecision(callback, ack, regroupDecision[1], regroupDecision[2], actor);
    return json(200, { ok: true });
  }
  const menuClick = /^m:(paiements|encaissement|regroupement|stock_bas|recherche_produit|bilan|actualiser)$/.exec(data);
  if (menuClick) { // bouton du /menu : ouvre la partie demandée si elle est attribuée à la personne
    const part = menuClick[1];
    const chatId = callback.message?.chat?.id;
    const threadId = callback.message?.is_topic_message ? callback.message.message_thread_id : undefined;
    const permission = part === 'actualiser' ? '' : part === 'recherche_produit' ? 'recherche' : part;
    if (permission && !can(actor, permission)) {
      await ack({ callback_query_id: callback.id, text: 'Cette partie ne t’est pas attribuée.', show_alert: true });
    } else {
      await ack({ callback_query_id: callback.id });
      if (part === 'paiements') await sendPaymentBoard(chatId, actor, threadId);
      else if (part === 'encaissement') await sendEncashmentBoard(chatId, actor, threadId);
      else if (part === 'regroupement') await sendRegroupementBoard(chatId, actor, threadId);
      else if (part === 'stock_bas') await sendLowStockBoard(chatId, actor, threadId);
      else if (part === 'recherche_produit') { pendingProductSearch.set(String(chatId), String(callback.from.id)); await telegram('sendMessage', { chat_id: chatId, text: '🔎 Envoie le nom du produit, son SKU ou sa référence.' }); }
      else if (part === 'bilan') await sendCompleteReport(chatId, actor, threadId);
      else if (part === 'actualiser') { const menu = renderMenu(actor); await telegram('sendMessage', { chat_id: chatId, text: '🔄 Menu actualisé.\n' + menu.text, reply_markup: menu.markup }); }
    }
    return json(200, { ok: true });
  }
  const match = /^([vrao]):(rec[A-Za-z0-9]{14})$/.exec(String(callback.data || ''));
  if (!match) {
    await ack({ callback_query_id: callback.id, text: 'Action inconnue.' });
    return json(200, { ok: true });
  }
  return handlePaymentCallback(callback, ack, match[1], match[2], actor);
}

// Boutons « Momo / Orange Money / Refuser » d'une preuve de paiement (appelé par le bot unique).
async function handlePaymentCallback(callback, ack, action, paymentId, actor) {
  const actionAllowed = can(actor, 'paiements') || can(actor, 'encaissement');
  if (!actionAllowed) {
    await ack({ callback_query_id: callback.id, text: 'Cette action ne fait pas partie de tes attributions.', show_alert: true });
    return json(200, { ok: true });
  }
  if (paymentLocks.has(paymentId)) {
    await ack({ callback_query_id: callback.id, text: 'Déjà en cours de traitement…' });
    return json(200, { ok: true });
  }
  paymentLocks.add(paymentId);
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const caption = callback.message?.caption || '';
  const finish = async text => {
    if (chatId && messageId && callback.message?.photo) {
      await telegram('editMessageCaption', { chat_id: chatId, message_id: messageId, caption: `${caption}\n\n${text}`.slice(0, 1000), reply_markup: { inline_keyboard: [] } })
        .catch(error => console.error('[TELEGRAM] editMessageCaption :', error.message));
    } else if (chatId) { // appui depuis le tableau « Paiements à valider » (message texte)
      await telegram('sendMessage', { chat_id: chatId, text: text.slice(0, 3900) })
        .catch(error => console.error('[TELEGRAM] sendMessage :', error.message));
    }
  };

  try {
    const record = await airtable(`${TABLES.payments}/${paymentId}?returnFieldsByFieldId=true`, 'GET');
    const state = selectName(record.fields?.[F.payState]);
    if (state !== 'À vérifier') {
      await ack({ callback_query_id: callback.id, text: `Déjà traité (statut : ${state || 'inconnu'}).` });
      await finish(`Déjà traité : ${state || 'statut inconnu'}.`);
      return json(200, { ok: true });
    }
    // Encaissement livreur avec écart : validé dans le bot comptable (surplus/manque commenté), jamais ici.
    if (isCodPayment(record)) {
      await ack({ callback_query_id: callback.id, text: 'Écart d’encaissement livreur : à valider dans le bot comptable.', show_alert: true });
      await finish('ℹ️ Cet encaissement livreur avec écart se valide dans le bot comptable (rubrique « À valider »).');
      return json(200, { ok: true });
    }
    // Ancien bouton « Valider » (messages déjà envoyés) : on demande d'abord quel compte a reçu l'argent.
    if (action === 'v' && !firstOf(record.fields?.[F.payAccount])) {
      await ack({ callback_query_id: callback.id, text: 'Choisis le compte : Momo ou Orange Money.' });
      if (chatId && messageId && callback.message?.photo) {
        await telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: messageId, reply_markup: proofKeyboard(paymentId) })
          .catch(error => console.error('[TELEGRAM] editMessageReplyMarkup :', error.message));
      } else if (chatId) {
        await telegram('sendMessage', { chat_id: chatId, text: 'Choisis le compte qui a reçu l’argent :', reply_markup: proofKeyboard(paymentId) })
          .catch(error => console.error('[TELEGRAM] sendMessage :', error.message));
      }
      return json(200, { ok: true });
    }
    const confirm = action !== 'r';
    const account = PROOF_ACCOUNTS[action] || null; // « a » = MoMo, « o » = Orange Money
    if (!confirm) {
      await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', { fields: { [F.payState]: 'Échoué' } });
      await ack({ callback_query_id: callback.id, text: 'Paiement refusé.' });
      await finish('❌ Paiement refusé. La commande passe en « Rejetée » (e-mail envoyé par Make).');
      await notifyMakeOrderRejected(paymentId, record.fields);
      return json(200, { ok: true });
    }

    const accountId = account ? proofAccountId(action) : firstOf(record.fields?.[F.payAccount]);
    if (!accountId) {
      await ack({ callback_query_id: callback.id, text: 'Aucun compte associé : sélectionne MoMo ou Orange Money.', show_alert: true });
      return json(200, { ok: true });
    }

    // Étape 1 : le paiement reste « À vérifier » pendant la création du journal.
    // Il ne devient confirmé (et ne modifie donc aucun solde) qu'après l'écriture comptable.
    const pendingPatch = { [F.payState]: 'À vérifier' };
    if (account) {
      pendingPatch[F.payMethod] = account.method;
      pendingPatch[F.payAccount] = [accountId];
    }
    await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', { fields: pendingPatch });

    let journalId = '';
    try {
      const ensuredJournal = await ensureJournalEntry(paymentId);
      journalId = typeof ensuredJournal === 'string' ? ensuredJournal : '';
      if (!journalId) throw new Error('L’écriture du JOURNAL FINANCIER n’a pas été confirmée.');
      await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', { fields: { [F.payState]: 'Confirmé' } });
      await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', { fields: { [FB_JOURNAL_FIELDS.status]: 'Confirmé' } });
      await stampJournalNote(journalId, `${actor.name || 'Propriétaire'} (${callback.from?.id})`);
    } catch (journalError) {
      await airtable(`${TABLES.payments}/${paymentId}`, 'PATCH', {
        fields: { [F.payState]: 'À vérifier', [F.payJournalDone]: false }
      }).catch(rollbackError => console.error('[AIRTABLE] Paiement laissé en attente :', rollbackError.message));
      if (journalId) {
        await airtable(`${TABLES.journal}/${journalId}`, 'PATCH', { fields: { [FB_JOURNAL_FIELDS.status]: 'À vérifier' } })
          .catch(rollbackError => console.error('[AIRTABLE] Journal laissé en attente :', rollbackError.message));
      }
      await ack({ callback_query_id: callback.id, text: 'Journal non créé : paiement laissé « À vérifier ».', show_alert: true });
      await finish(`⚠️ Paiement non comptabilisé : ${clean(journalError.message, 220)}\nLe paiement reste « À vérifier » et aucun solde confirmé n’est modifié.`);
      return json(200, { ok: true });
    }

    await ack({ callback_query_id: callback.id, text: account ? `Paiement confirmé : ${account.label}. Journal créé.` : 'Paiement confirmé. Journal créé.' });
    // Paiement validé : la commande est confirmée ici même si le stock est disponible.
    const result = await confirmOrderIfStockAvailable(firstOf(record.fields?.[F.payOrder]));
    const accountNote = account ? `\n📒 ${account.label} → journal créé sur « ${account.name} ».` : '\n📒 Écriture du journal financier créée sur le compte associé.';
    const messages = {
      confirmed: `✅ Paiement confirmé.${accountNote}\n✅ Commande confirmée : le stock est disponible.`,
      'no-stock': '✅ Paiement confirmé.\n⚠️ Commande NON confirmée : stock insuffisant. Contacte le client.',
      pending: '✅ Paiement confirmé.\n⚠️ Commande non confirmée automatiquement (paiement pas encore pris en compte). Vérifie la commande dans Airtable.',
      cancelled: '✅ Paiement confirmé.\n⚠️ La commande est annulée : rien n’a été confirmé.',
      'no-order': '✅ Paiement confirmé.\n⚠️ Aucune commande liée à ce paiement : vérifie dans Airtable.',
      error: '✅ Paiement confirmé.\n⚠️ La commande n’a pas pu être confirmée (erreur Airtable). Vérifie dans Airtable.'
    };
    await finish(messages[result.state] || messages.error);
    syncOrderPaymentStatus(firstOf(record.fields?.[F.payOrder])); // « Statut paiement » (remplace l'automatisation de synchro)
    // Facture « PAYÉE » si tout est réglé. Commande confirmée : seulement après notifyMakeOrderConfirmed,
    // qui crée la fiche LIVRAISONS dont la facture a besoin (sinon « Aucune livraison liée à cette commande »).
    if (result.state !== 'confirmed') syncInvoicePayment(firstOf(record.fields?.[F.payOrder]));
    if (result.state === 'confirmed') {
      const outcome = await notifyMakeOrderConfirmed(paymentId, record.fields);
      if (!outcome.pendingRegroupementId) syncInvoicePayment(firstOf(record.fields?.[F.payOrder])); // regroupement à décider : pas encore de fiche
      // Demande de regroupement à décider : carte « Regrouper / Garder séparées » ici ; sinon le bouton de préparation part dans le bot Livraison.
      if (outcome.pendingRegroupementId) await sendRegroupementCard(outcome.pendingRegroupementId);
      else await announceToDeliveryBot(outcome);
    }
  } catch (error) {
    console.error('[TELEGRAM] Validation échouée :', paymentId, error.message);
    await ack({ callback_query_id: callback.id, text: 'Erreur Airtable : rien n’a été modifié. Réessaie dans un instant.', show_alert: true });
  } finally {
    paymentLocks.delete(paymentId);
  }
  return json(200, { ok: true });
}

// Ancien webhook du bot commercial : une fois le bot Livraison configuré, tout passe par lui.
// On répond poliment (avec l'ancien jeton) à ceux qui écrivent encore à l'ancien bot.
async function movedToUnifiedBot(event) {
  try {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([key, value]) => [key.toLowerCase(), value]));
    if (!token || !secret || !safeEqual(headers['x-telegram-bot-api-secret-token'] || '', secret)) return json(200, { ok: true, moved: true });
    const update = JSON.parse(event.body || '{}');
    const notice = 'ℹ️ Ce bot a fusionné avec le bot Livraison. Ouvre le bot Livraison : paiements, encaissements, regroupements, préparation et livraisons y sont tous réunis.';
    const call = (method, payload) => fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {});
    if (update.callback_query?.id) await call('answerCallbackQuery', { callback_query_id: update.callback_query.id, text: notice, show_alert: true });
    else if (update.message?.chat?.id && telegramActor(update.message.from?.id)) await call('sendMessage', { chat_id: update.message.chat.id, text: notice });
  } catch (error) {
    console.error('[TELEGRAM] Ancien bot commercial :', error.message);
  }
  return json(200, { ok: true, moved: true });
}

// Enveloppe de fiabilité : un update n'est marqué comme traité qu'après une réponse réussie.
// Avant cette correction, un incident Airtable/Make pouvait marquer l'update trop tôt ;
// la nouvelle tentative de Telegram était alors ignorée et l'action perdue.
async function handleTelegram(event) {
  if (unifiedBotToken()) return movedToUnifiedBot(event);
  let update = null;
  try { update = JSON.parse(event.body || '{}'); } catch { /* le gestionnaire interne renvoie le 400 */ }
  if (hasSeenTelegramUpdate(update)) return json(200, { ok: true, duplicate: true });
  try {
    const result = await processTelegramWebhook(event);
    if (result?.statusCode >= 200 && result?.statusCode < 300) rememberTelegramUpdate(update);
    return result;
  } catch (error) {
    console.error('[TELEGRAM] Erreur non interceptée du webhook :', error?.stack || error?.message || error);
    return json(500, { ok: false, error: 'Traitement Telegram temporairement indisponible.' });
  }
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

function lastFour(value) { return String(value || '').replace(/\D/g, '').slice(-4); }
// Champs COMMANDES qui pilotent la frise de suivi du site (aucune saisie : tout est calculé / horodaté par Airtable).
const TRACK_FIELDS = {
  stage: 'fldHeU94iafc2jJKR',        // « Étape de suivi » (formule)
  confirmedAt: 'fld0m0pyT2tsU5wK5',  // « Confirmée le »
  preparingAt: 'fldHNvuoTwcKi8ARP',  // « En préparation le »
  deliveringAt: 'fldUV3kBxrdSGZ2Tg', // « En livraison le »
  deliveredAt: 'fldyadszRydOECApz'   // « Livrée le »
};
// LIVRAISONS lues par le suivi : « Statut paiement frais », « N° facture », « Fiche de livraison (PDF) », « Commande liée ».
const TRACK_DELIVERY = { feeState: 'fldhgT90bzVRK7r33', invoiceNo: 'fldLVh2CbQtLBjxis', slip: 'fldTrxGcEYEVGuDXz', orders: 'fldk7z0Un6qxv8b3D' };
const TRACK_ORDER_DUE = 'flddQqHedAOSLxe1R'; // COMMANDES « Reste à encaisser (FCFA) »
// Toutes les fiches en un seul appel : Airtable n'accepte que 5 demandes par seconde.
async function readDeliveries(ids) {
  const found = new Map();
  try {
    for (let i = 0; i < ids.length; i += 50) {
      for (const record of await listAirtableRecords(TABLES.deliveries, `OR(${ids.slice(i, i + 50).map(id => `RECORD_ID()='${escapeFormula(id)}'`).join(',')})`)) found.set(record.id, record);
    }
  } catch (error) { console.warn('[SUIVI COMMANDES] Fiches de livraison indisponibles :', error.message); }
  return found;
}
const STAGE_RANK = ['en attente de confirmation', 'paiement confirmé', 'en préparation', 'en cours de livraison', 'livrée'];
function stageRankOf(o) {
  const k = STAGE_RANK.indexOf(String(o?.stage || '').trim().toLowerCase());
  return k < 0 ? 0 : k;
}
function statusForOrder(fields) {
  const paid = asTextList(fields[F.paymentStatus])[0] || '';
  return {
    orderStatus: asTextList(fields[F.orderStatus])[0] || '',
    paymentStatus: paid,
    deliveryStatus: asTextList(fields[F.deliveryStatus]).join(', ').slice(0, 80),
    // Valeur par défaut : commande entièrement payée. Elle est remplacée plus bas par le statut réel
    // des frais de livraison (fiche LIVRAISONS) quand cette fiche existe.
    feeState: paid === 'Payé' ? 'Confirmé' : '',
    stage: clean(asTextList(fields[TRACK_FIELDS.stage])[0], 60),
    confirmedAt: fields[TRACK_FIELDS.confirmedAt] || null,
    preparingAt: fields[TRACK_FIELDS.preparingAt] || null,
    deliveringAt: fields[TRACK_FIELDS.deliveringAt] || null,
    deliveredAt: fields[TRACK_FIELDS.deliveredAt] || null,
    receipt: ''
  };
}

// Suivi sans référence : le numéro ET le nom donnés à la commande doivent correspondre.
// Le nom et le numéro de quelqu'un peuvent être connus d'autres personnes : ni produits, ni adresse, ni facture,
// ni référence complète (elle ouvrirait le suivi détaillé) dans la réponse.
async function trackByPhone(phoneDigits, name) {
  const words = value => normalizeSearchTerm(value).split(/[^a-z0-9]+/).filter(word => word.length > 1);
  const typed = words(name);
  if (phoneDigits.length < 9 || phoneDigits.length > 15 || !typed.length) {
    return json(400, { ok: false, error: 'Saisissez votre nom et votre numéro de téléphone complet.' });
  }
  const clientIds = new Set((await listAirtableRecords(TABLES.clients)).filter(record => {
    const known = words(clean(record.fields?.[F.clientName], 100));
    return String(record.fields?.[F.clientPhone] || '').replace(/\D/g, '').slice(-9) === phoneDigits.slice(-9)
      && typed.every(word => known.includes(word));
  }).map(record => record.id));
  const found = !clientIds.size ? [] : (await listAirtableRecords(TABLES.orders))
    .filter(record => (record.fields?.[F.linkedClient] || []).some(id => clientIds.has(id)))
    .sort((a, b) => String(b.fields?.[F.orderDate] || '').localeCompare(String(a.fields?.[F.orderDate] || '')))
    .slice(0, 5);
  if (!found.length) return json(404, { ok: false, error: 'Aucune commande trouvée avec ce nom et ce numéro.' });
  const deliveryOf = order => (order.fields?.[ORDER_DELIVERIES_FIELD] || [])[0];
  const deliveries = await readDeliveries([...new Set(found.map(deliveryOf).filter(Boolean))]);
  const states = found.map(order => {
    const status = statusForOrder(order.fields || {});
    const known = asTextList(deliveries.get(deliveryOf(order))?.fields?.[TRACK_DELIVERY.feeState])[0];
    return { ...status, feeState: known || status.feeState, deliveryFee: Number(order.fields?.[F.deliveryFee]) || 0 };
  });
  await addProofState(found, states);
  const orders = found.map((order, i) => {
    const fields = order.fields || {};
    const { proofRetry, deliveryFee, ...status } = states[i];   // seul l'état est repris : le droit d'envoyer une capture demande la référence
    const total = Number(fields['fldQMSCCYI4ThiAtl']);
    return { reference: clean(fields[F.orderReference], 60).replace(/[^-]+$/, '••••'), date: fields[F.orderDate] || order.createdTime || null, ...status, total: Number.isFinite(total) ? total : null };
  });
  return json(200, { ok: true, limited: true, orders });
}

// Commandes pas encore confirmées : où en est la preuve de paiement ? Si elle a été refusée, ou n'est jamais arrivée,
// le client reçoit le droit d'en envoyer une (jeton valable pour cette commande seulement).
async function addProofState(orders, results) {
  const waiting = orders.map((order, i) => ({ order, result: results[i], status: selectName(order.fields?.[F.orderStatus]), ids: (order.fields?.[F.orderPayments] || []).filter(id => /^rec[A-Za-z0-9]{14}$/.test(id)) }))
    .filter(x => x.result.deliveryFee > 0 && ['', 'Nouvelle', 'À confirmer', 'Rejetée'].includes(x.status));
  if (!waiting.length) return;
  try {
    const ids = [...new Set(waiting.flatMap(x => x.ids))].slice(0, 60);
    const payments = ids.length ? await listAirtableRecords(TABLES.payments, `OR(${ids.map(id => `RECORD_ID()='${id}'`).join(',')})`) : [];
    const stateOf = new Map(payments.map(record => [record.id, selectName(record.fields?.[F.payState])]));
    for (const { order, result, status, ids: own } of waiting) {
      const states = own.map(id => stateOf.get(id) || '');
      if (states.includes('Confirmé')) { result.feeState = 'Confirmé'; continue; }
      if (states.includes('À vérifier')) { result.feeState = 'À vérifier'; continue; }
      const refused = states.includes('Échoué');
      if (status === 'Rejetée' && !refused) continue;      // rejetée pour une autre raison que le paiement
      if (refused) result.feeState = 'Échoué';
      if (own.length && !refused) continue;                // état inconnu : on n'ouvre rien
      result.proofRetry = { orderId: order.id, proofToken: makeProofToken(order.id), refused, amount: result.deliveryFee };
    }
  } catch (error) { console.error('[SUIVI COMMANDES] État de la preuve ignoré :', error.message); }
}

async function handleTrack(body) {
  let reference = clean(body?.reference, 60);
  const rawPhone = clean(body?.phone, 30);
  const phoneDigits = rawPhone.replace(/\D/g, '');
  const phone = lastFour(rawPhone);
  try {
    // Sans référence : numéro complet + nom. Réponse volontairement réduite (étape, date, montant) : voir trackByPhone.
    if (!reference && phoneDigits.length > 4) return await trackByPhone(phoneDigits, clean(body?.name, 100));
    if (!/^[A-Za-z0-9-]{6,60}$/.test(reference) || phone.length !== 4) {
      return json(400, { ok: false, error: 'Saisissez la référence et les 4 derniers chiffres du téléphone.' });
    }
    const matching = await listAirtableRecords(TABLES.orders,
      `{Référence commande}='${escapeFormula(reference)}'`);
    if (matching.length !== 1) return json(404, { ok: false, error: 'Commande introuvable ou informations incorrectes.' });
    const anchor = matching[0];
    const anchorFields = anchor.fields || {};
    const clientIds = Array.isArray(anchorFields[F.linkedClient]) ? anchorFields[F.linkedClient] : [];
    if (!clientIds.length) return json(404, { ok: false, error: 'Commande introuvable ou informations incorrectes.' });
    const client = await airtable(`${TABLES.clients}/${clientIds[0]}?returnFieldsByFieldId=true`, 'GET');
    const clientPhone = client.fields?.[F.clientPhone] || anchorFields[F.orderClientPhone];
    const candidates = Array.isArray(clientPhone) ? clientPhone : [clientPhone];
    if (!candidates.some(value => lastFour(value) === phone)) {
      return json(404, { ok: false, error: 'Commande introuvable ou informations incorrectes.' });
    }

    const clientId = clientIds[0];
    // Le lien Airtable expose les vrais record IDs dans le JSON ; on filtre côté serveur
    // plutôt qu'avec ARRAYJOIN, qui ne renvoie que les libellés des clients.
    const orders = (await listAirtableRecords(TABLES.orders))
      .filter(record => (record.fields?.[F.linkedClient] || []).includes(clientId));
    orders.sort((a,b) => String(b.fields?.[F.orderDate] || '').localeCompare(String(a.fields?.[F.orderDate] || '')));
    const allLines = await listAirtableRecords(TABLES.lines);
    const productRecords = await listAirtableRecords(TABLES.products);
    const productMap = new Map(productRecords.map(record => [record.id, record.fields || {}]));
    const resultOrders = orders.map(order => {
      const fields = order.fields || {};
      const lines = allLines.filter(line => (line.fields?.[F.lineOrder] || []).includes(order.id));
      const items = lines.map(line => {
        const lf = line.fields || {};
        const productId = (lf[F.lineProduct] || [])[0];
        const product = productMap.get(productId) || {};
        const nameLookup = lf['fldgDJJo63nvCTTrR'];
        const name = Array.isArray(nameLookup) ? nameLookup[0] : (product[F.productName] || 'Produit');
        const quantity = Number(lf[F.lineQuantity]) || 0;
        const unitPrice = Number(lf[F.lineSalePrice]) || 0;
        const image = Array.isArray(product[F.productImage]) ? product[F.productImage].find(x => x?.url) : null;
        const discount = Number(lf[F.lineDiscount]) || 0;      // remise de ligne (ex. prix négocié pour tout le panier)
        return { name: clean(name, 160), quantity, unitPrice, discount, subtotal: Math.max(0, quantity * unitPrice - discount), imageUrl: image?.url || null };
      });
      const total = Number(fields['fldQMSCCYI4ThiAtl']);
      return {
        reference: clean(fields[F.orderReference], 60),
        date: fields[F.orderDate] || order.createdTime || null,
        ...statusForOrder(fields),
        deliveryFee: Number(fields[F.deliveryFee]) || 0,
        total: Number.isFinite(total) ? total : items.reduce((sum,item)=>sum+item.subtotal,0) + (Number(fields[F.deliveryFee]) || 0),
        items
      };
    });
    await addProofState(orders, resultOrders);
    // Livraisons regroupées + liens de documents (facture, fiche), liés à la fiche LIVRAISONS.
    try {
      const sign = require('./documents').documentSignature;
      const rank = ['commande reçue', 'frais de livraison', 'vérification bot', 'confirmée', 'en préparation', 'en cours de livraison', 'terminée', 'livrée'];
      const byDelivery = new Map();
      orders.forEach((order, i) => {
        const did = (order.fields?.[ORDER_DELIVERIES_FIELD] || [])[0];
        if (!did) return;
        if (!byDelivery.has(did)) byDelivery.set(did, []);
        byDelivery.get(did).push(i);
      });
      const deliveries = await readDeliveries([...byDelivery.keys()]);
      await Promise.all([...byDelivery.entries()].map(async ([did, idxs]) => {
        const rec = deliveries.get(did); // null : documents indisponibles, le suivi reste affiché
        const feeState = asTextList(rec?.fields?.[TRACK_DELIVERY.feeState])[0] || '';
        const invoiceNo = String(rec?.fields?.[TRACK_DELIVERY.invoiceNo] || '').trim();
        const fiche = (rec?.fields?.[TRACK_DELIVERY.slip] || []).length > 0;
        const anchorId = orders[idxs[0]].id;
        const link = type => `/api/documents?type=${type}&order=${anchorId}&sig=${sign(type, anchorId)}`;
        const documents = {};
        if (invoiceNo) documents.invoice = { url: link('facture'), number: invoiceNo };
        if (fiche) documents.deliverySheet = { url: link('fiche') };
        // Statut de la facture : solde réel de toutes les commandes de la livraison, déjà lues plus haut. Si l'une manque
        // (livraison partagée avec un autre client), on relit la livraison complète.
        let invoicePaymentStatus = '';
        const known = new Set(idxs.map(i => orders[i].id));
        const due = idxs.map(i => orders[i].fields?.[TRACK_ORDER_DUE]);
        if ((rec?.fields?.[TRACK_DELIVERY.orders] || []).every(id => known.has(id)) && due.every(value => Number.isFinite(value))) {
          invoicePaymentStatus = due.reduce((sum, value) => sum + Math.max(0, value), 0) <= 0 ? 'Payé' : 'À régler';
        } else {
          try {
            const paymentInfo = await require('./documents').getInvoicePaymentStatus(anchorId);
            invoicePaymentStatus = paymentInfo.invoicePaymentStatus || '';
          } catch (paymentError) {
            console.warn('[SUIVI COMMANDES] Statut facture indisponible :', paymentError.message);
          }
        }
        idxs.forEach(i => {
          resultOrders[i].documents = documents;
          resultOrders[i].invoicePaymentStatus = invoicePaymentStatus;
          if (feeState) resultOrders[i].feeState = feeState;
        });
        if (idxs.length > 1) {
          const group = idxs.map(i => resultOrders[i]);
          const stage = o => (o.stage ? stageRankOf(o) : (() => { const k = rank.indexOf(String(o.orderStatus || '').toLowerCase()); return k < 0 ? 0 : k; })());
          const least = group.reduce((a, b) => (stage(b) < stage(a) ? b : a));
          const merged = new Map();
          group.forEach(o => o.items.forEach(it => {
            const key = it.name;
            const cur = merged.get(key);
            if (cur) cur.quantity += it.quantity; else merged.set(key, { ...it });
          }));
          const deliveryGroup = {
            references: group.map(o => o.reference),
            items: [...merged.values()],
            total: group.reduce((s, o) => s + (Number(o.total) || 0), 0),
            status: { orderStatus: least.orderStatus, paymentStatus: least.paymentStatus, deliveryStatus: least.deliveryStatus, feeState: least.feeState, stage: least.stage, confirmedAt: least.confirmedAt, preparingAt: least.preparingAt, deliveringAt: least.deliveringAt, deliveredAt: least.deliveredAt, receipt: least.receipt, invoicePaymentStatus },
            documents
          };
          idxs.forEach(i => { resultOrders[i].deliveryGroup = deliveryGroup; });
        }
      }));
    } catch (groupError) {
      console.error('[SUIVI COMMANDES] Regroupement/documents ignorés :', groupError.message);
    }
    const current = resultOrders.find(order => order.reference.toUpperCase() === reference.toUpperCase());
    if (!current) return json(404, { ok: false, error: 'Commande introuvable ou informations incorrectes.' });
    return json(200, { ok: true, ...current, orders: resultOrders });
  } catch (error) {
    console.error('[SUIVI COMMANDES] Erreur Airtable :', error.message);
    return json(502, { ok: false, error: 'Le suivi est momentanément indisponible. Réessayez dans un instant.' });
  }
}

// Fonctions commerciales réutilisées par le bot Livraison (bot unique).
exports.getOffers = getOffers; // lib/negociation.js : un article en offre ne se négocie pas
exports.commercial = {
  labels: BUTTON_LABELS,
  keyboardAction,
  sendPaymentBoard,
  sendEncashmentBoard,
  sendRegroupementBoard,
  sendLowStockBoard,
  sendProductSearchResults,
  sendCompleteReport,
  pendingProductSearch,
  handleRegroupDecision,
  handlePaymentCallback
};

exports.handler = async event => {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  const isProducts = (event.path || '').endsWith('/api/products') || event.queryStringParameters?.resource === 'products';
  const isCatalogue = (event.path || '').endsWith('/api/catalogue') || (event.path || '').endsWith('/api/apercu-offres') || event.queryStringParameters?.resource === 'catalogue';
  const isSearch = (event.path || '').endsWith('/api/search') || event.queryStringParameters?.resource === 'search';
  const isProof = (event.path || '').endsWith('/api/payment-proof') || event.queryStringParameters?.resource === 'payment-proof';
  const isTelegram = (event.path || '').endsWith('/api/telegram') || event.queryStringParameters?.resource === 'telegram';
  const isTrack = (event.path || '').endsWith('/api/track') || event.queryStringParameters?.resource === 'track';

  if (method === 'OPTIONS') return { statusCode: 204, headers: { Allow: 'GET, POST, OPTIONS' }, body: '' };

  if (isSearch && method === 'POST') {
    let body;
    try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'Requête de recherche invalide.' }); }
    const rawTerm = clean(body?.query, 120);
    const normalized = normalizeSearchTerm(rawTerm);
    console.info('[RECHERCHE] Requête reçue ; normalisation :', normalized);
    if (normalized.length < 2) return json(400, { error: 'Saisissez au moins deux caractères.' });
    try {
      const records = await getProducts();
      const available = records.filter(isPublicProduct);
      const terms = normalized.split(' ').filter(Boolean);
      const allMatches = available.map(publicProduct).filter(product => {
        const haystack = normalizeSearchTerm(`${product.name} ${product.category} ${product.description}`);
        return haystack.includes(normalized) || terms.every(term => haystack.includes(term));
      });
      const list = await getOffersSafe();
      const matches = allMatches.slice(0, 30).map(p => withPromo(p, list));
      // Chaque recherche explicitement validée est historisée, qu'elle donne
      // des résultats ou non. Le mot-clé normalisé est regroupé dans sa table
      // dédiée et la recherche individuelle conserve le nombre de résultats.
      const tracking = await recordSearch(rawTerm, normalized, clean(body?.page, 160) || '/', allMatches.length);
      if (matches.length) await syncGroupedKeywordWithProduct(normalized, matches);
      return json(200, {
        products: matches,
        count: allMatches.length,
        tracked: true,
        trackingVersion: 'individual-first-2026-11-10',
        message: 'Recherche enregistrée.'
      });
    } catch (error) {
      console.error('Recherche catalogue indisponible:', error.message);
      return json(502, { error: 'La recherche est momentanément indisponible.' });
    }
  }

  if (isProducts && method === 'GET') {
    try {
      const records = await getProducts();
      const products = records.map(record => {
        const fields = record.fields || {};
        return {
          id: record.id,
          name: fields[F.productName],
          sku: clean(fields[F.productSku], 80),
          price: Number(fields[F.productSalePrice]),
          stock: Number(fields[F.productNetStock]),
          active: fields[F.productActive] === true,
          published: fields[F.productPublication] === 'Publié'
        };
      }).filter(product => (
        product.active &&
        product.published &&
        product.name &&
        Number.isFinite(product.price) &&
        product.price > 0 &&
        Number.isFinite(product.stock) &&
        product.stock > 0
      ));
      const list = await getOffersSafe();
      return json(200, { products: products.map(p => withPromo(p, list)), offers: publicOffers(list, products) });
    } catch (error) {
      console.error('Catalogue indisponible:', error.message);
      return json(502, { error: 'Catalogue temporairement indisponible.' });
    }
  }

  if (isCatalogue && method === 'GET') {
    const preview = (event.path || '').endsWith('/api/apercu-offres');
    if (preview && !isPreviewKey(event.queryStringParameters?.cle)) return json(404, { error: 'Page introuvable.' });
    try {
      const records = await getProducts();
      const slugCounts = new Map();
      const published = records.map(record => {
        const fields = record.fields || {};
        const name = clean(fields[F.productName], 160);
        const baseSlug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
          .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'produit';
        const count = (slugCounts.get(baseSlug) || 0) + 1;
        slugCounts.set(baseSlug, count);
        const attachments = Array.isArray(fields[F.productImage]) ? fields[F.productImage] : [];
        const image = attachments.find(item => item && typeof item.url === 'string');
        return {
          id: record.id,
          name,
          slug: count === 1 ? baseSlug : `${baseSlug}-${record.id.slice(-5).toLowerCase()}`,
          sku: clean(fields[F.productSku], 80),
          category: clean(fields[F.productCategory], 100),
          description: clean(fields[F.productDescription], 12000),
          price: Number(fields[F.productSalePrice]),
          stock: Number(fields[F.productNetStock]),
          imageUrl: image ? image.url : null,
          added: Date.parse(record.createdTime) || 0
        };
      }).filter(product => {
        const record = records.find(item => item.id === product.id);
        const fields = record?.fields || {};
        return fields[F.productPublication] === 'Publié' && fields[F.productActive] === true &&
          product.name && Number.isFinite(product.price) && product.price > 0 &&
          Number.isFinite(product.stock) && product.stock > 0;
      });
      const list = preview ? await getOffers(true) : await getOffersSafe();
      const best = await getBestSellers();
      const recent = Date.now() - 30 * 864e5;
      const shown = published.map(p => ({ ...withPromo(p, list), isNew: p.added > recent, bestRank: best.indexOf(p.id) + 1 }));
      const lots = publicOffers(list, published);
      rankOffersByMargin(shown, lots, records);
      return json(200, { products: shown, offers: lots });
    } catch (error) {
      console.error('Catalogue public indisponible:', error.message);
      return json(502, { error: 'Catalogue temporairement indisponible.' });
    }
  }

  if (isTrack && method === 'POST') {
    let body;
    try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'Requête de suivi invalide.' }); }
    return handleTrack(body);
  }
  if (isProof) return method === 'POST' ? handlePaymentProof(event) : json(405, { error: 'Méthode non autorisée.' });
  if (isTelegram) return method === 'POST' ? handleTelegram(event) : json(405, { error: 'Méthode non autorisée.' });

  if (method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  if (!process.env.AIRTABLE_TOKEN) return json(503, { error: 'Service momentanément indisponible. Contactez la boutique.' });

  let body;
  try { body = JSON.parse(event.body || '{}'); }
  catch { return json(400, { error: 'Données invalides.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { error: 'Format de commande invalide.' });
  if (clean(body.website, 200)) return json(200, { ok: true, orderReference: 'reçu' });

  const name = clean(body.name, 100);
  const phone = clean(body.phone, 30);
  const city = clean(body.city, 120);
  const gps = gpsLine(body.gps);
  const address = gps ? `${gps}\n${clean(body.address, 380) || 'Position GPS partagée'}` : clean(body.address, 500);
  const reception = clean(body.reception, 80);
  const payment = clean(body.payment, 80);
  const source = ALLOWED.source.includes(body.source) ? body.source : 'Autre';
  const items = Array.isArray(body.items) ? body.items : [];
  if (!name || !phone || !city || !address || !items.length || items.length > 20) {
    return json(400, { error: 'Renseignez les coordonnées et ajoutez au moins un produit (maximum 20 références).' });
  }
  if (!ALLOWED.reception.includes(reception) || !ALLOWED.payment.includes(payment)) {
    return json(400, { error: 'Mode de réception ou de paiement invalide.' });
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8 || digits.length > 15) return json(400, { error: 'Numéro de téléphone invalide.' });

  // Chaque article est identifié par son SKU (stable). Le nom ne sert que de repli
  // pour un ancien panier ou si le catalogue n'a pas pu être chargé par le navigateur.
  const merged = new Map();
  for (const item of items) {
    const productName = clean(item?.name, 160);
    const sku = clean(item?.sku, 80);
    const quantity = Number(item?.quantity);
    if ((!sku && !productName) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
      return json(400, { error: 'Produit ou quantité invalide.' });
    }
    const key = sku ? `sku:${sku}` : `name:${productName}`;
    const previous = merged.get(key);
    merged.set(key, { sku, name: productName, quantity: (previous?.quantity || 0) + quantity, offer: clean(item?.offer, 40) || previous?.offer || '' });
  }
  if ([...merged.values()].some(entry => entry.quantity > 99)) return json(400, { error: 'Quantité maximale dépassée.' });
  // Prix négocié : soit UN code pour tout le panier (basketOffer), soit des codes par article (offer) — jamais les deux.
  const basketOffer = clean(body.basketOffer, 40);
  if (basketOffer && [...merged.values()].some(entry => entry.offer)) {
    return json(422, { error: 'Un prix négocié pour tout le panier ne se combine pas avec des prix négociés par article. Retire l’un des deux du panier.' });
  }
  const fcfa = value => `${new Intl.NumberFormat('fr-FR').format(Math.round(value)).replace(/[\u202f\u00a0]/g, ' ')} FCFA`;
  const negoNotes = [];   // trace écrite dans COMMANDES « Notes » : ce qui a été négocié, avec la référence de la négociation

  const orderReference = makeReference();
  let orderId = null;
  const createdLineIds = [];
  const taken = new Map(); // offre limitée -> unités de cette commande
  let reserved = false;
  try {
    // Vérifier tous les produits et leurs stocks AVANT de créer un client ou une commande.
    const resolved = [];
    const offerThreads = [];
    const negotiations = []; // codes par article vérifiés ; retenus seulement s'ils sont moins chers que les offres
    // Lecture stricte : mieux vaut refuser la commande que facturer au-dessus de l'offre affichée.
    const activeOffers = await getOffers();
    for (const { sku, name: requestedName, quantity, offer } of merged.values()) {
      let result = { records: [] };
      if (sku) {
        const skuQuery = new URLSearchParams({ maxRecords: '2', returnFieldsByFieldId: 'true', filterByFormula: `{SKU / Référence}='${escapeFormula(sku)}'` });
        result = await airtable(`${TABLES.products}?${skuQuery}`, 'GET');
        if (result.records?.length > 1) {
          return json(422, { error: "Un article de votre panier ne peut pas être commandé en ligne. La commande n'a pas été créée : contactez la boutique." });
        }
      }
      // Repli sur le nom uniquement si aucun produit n'a été trouvé par SKU.
      if (!result.records?.length && requestedName) {
        const nameQuery = new URLSearchParams({ maxRecords: '2', returnFieldsByFieldId: 'true', filterByFormula: `{Nom du produit}='${escapeFormula(requestedName)}'` });
        result = await airtable(`${TABLES.products}?${nameQuery}`, 'GET');
      }
      const productName = requestedName || sku;
      if (result.records?.length !== 1) {
        return json(422, { error: `Produit introuvable ou ambigu dans le catalogue : ${productName}. La commande n'a pas été créée.` });
      }
      const record = result.records[0];
      const fields = record.fields || {};
      const price = Number(fields[F.productSalePrice]);
      // Le stock net tient compte des réservations déjà prises sur d'autres commandes.
      // Le stock disponible brut ne suffit pas pour accepter une nouvelle commande.
      const stock = Number(fields[F.productNetStock]);
      const cost = Number(fields[F.productUnitCost] || 0);
      if (fields[F.productActive] !== true || fields[F.productPublication] !== 'Publié') {
        return json(422, { error: `Le produit ${productName} n'est plus disponible à la commande.` });
      }
      if (!Number.isFinite(price) || price <= 0) return json(422, { error: `${productName} ne peut pas être commandé en ligne pour le moment. Contactez la boutique.` });
      if (!Number.isFinite(stock) || stock < 0) return json(422, { error: `${productName} ne peut pas être commandé en ligne pour le moment. Contactez la boutique.` });
      if (!Number.isFinite(cost) || cost < 0) return json(422, { error: `${productName} ne peut pas être commandé en ligne pour le moment. Contactez la boutique.` });
      const lineName = clean(fields[F.productName], 160) || productName;
      if (offer) {
        // Prix négocié : le serveur ne croit jamais le prix envoyé par le navigateur. Le code d'offre est vérifié
        // dans Airtable (statut Acceptée, non expiré, non utilisé, même produit, au-dessus du prix plancher).
        // Le prix négocié s'applique à UNE unité ; les unités en plus sont vendues au prix normal ou en offre.
        const checked = await negociation.verifyOffer(offer, record.id);
        if (checked.error) return json(422, { error: `${checked.error} La commande n'a pas été créée : retire ce code du panier ou négocie à nouveau.` });
        negotiations.push({ index: resolved.length, checked });
      }
      resolved.push({ id: record.id, name: lineName, quantity, price, cost, stock });
    }

    // Deux références/SKU différents peuvent pointer vers le même produit Airtable.
    // Additionner les quantités par record produit avant de valider le stock net.
    const totalsByProduct = new Map();
    for (const item of resolved) {
      const current = totalsByProduct.get(item.id);
      if (current) current.quantity += item.quantity;
      else totalsByProduct.set(item.id, { ...item });
    }
    for (const item of totalsByProduct.values()) {
      if (item.quantity > item.stock) {
        return json(409, {
          error: `Stock net insuffisant pour ${item.name} : ${item.stock} disponible(s) après réservations, ${item.quantity} demandé(s). La commande n'a pas été créée.`
        });
      }
    }

    // Offres (prix promo, lots, livraison offerte) et prix négociés par article : pas de cumul, le moins cher l'emporte.
    const negotiatedByLine = new Map(negotiations.map(n => [n.index, n.checked]));
    let pricing = offers.compute(resolved.map((item, index) => ({
      key: item.id, qty: item.quantity, price: item.price, negotiated: negotiatedByLine.get(index)?.price
    })), activeOffers);

    // Prix négocié pour tout le panier : le code n'est valable que pour le contenu exact négocié. Il n'est utilisé que
    // s'il est plus avantageux que les offres en cours ; sa remise est alors répartie sur les lignes.
    let basketCheck = null;
    if (basketOffer) {
      const checked = await negociation.verifyBasketOffer(basketOffer, resolved);
      if (checked.error) return json(422, { error: `${checked.error} La commande n'a pas été créée : retire ce prix du panier ou négocie à nouveau.` });
      if (checked.accepted < pricing.subtotal) {
        basketCheck = checked;
        offerThreads.push(checked.threadId);
        negoNotes.push(`Négociation panier entier ${checked.ref} : total ${fcfa(checked.normal)} négocié à ${fcfa(checked.accepted)} (remise ${fcfa(checked.discount)} répartie sur les lignes).`);
      }
    }
    if (!basketCheck) {
      for (const { index, checked } of negotiations) {
        if (!pricing.lines[index].negotiated) continue;
        offerThreads.push(checked.threadId);
        negoNotes.push(`Négociation par article ${checked.ref} : ${checked.productName || resolved[index].name}, 1 unité à ${fcfa(checked.price)} au lieu de ${fcfa(checked.normal)}.`);
      }
      for (const lot of pricing.lots) negoNotes.push(`Offre « ${lot.name} » appliquée ${lot.times} fois : remise ${fcfa(lot.saving)}.`);
      const promoNames = [...new Set(resolved.map(item => offers.promo(item.id, item.price, activeOffers).offer?.name).filter(Boolean))];
      if (promoNames.length) negoNotes.push(`Prix promo : ${promoNames.join(', ')}.`);
    }
    // Le panier « tout négocié » garde la livraison offerte si son montant atteint le seuil.
    const freeDelivery = basketCheck
      ? offers.delivery(resolved.map(item => item.id), basketCheck.accepted, activeOffers).free
      : pricing.freeDelivery;
    const itemsTotal = basketCheck ? basketCheck.accepted : pricing.subtotal;

    // Le client ne doit jamais payer plus que le montant qu'il a vu.
    const expected = Number(body.expectedSubtotal);
    if (Number.isFinite(expected) && expected > 0 && itemsTotal > expected) {
      return json(409, { error: "Les prix ou les offres ont changé depuis l'affichage de votre panier. Rechargez la page, vérifiez le total puis recommencez.", offersChanged: true });
    }

    // RÈGLE : pas de commande sans capture du paiement des frais de livraison (sauf livraison offerte).
    if (!freeDelivery) {
      if (!body.proof) return json(422, { error: 'Ajoutez la capture de votre paiement pour envoyer la commande. Si vous ne voyez pas où l’ajouter, rechargez la page.', proofRequired: true });
      const proof = readProofImage(body.proof);
      if (proof.error) return json(proof.status, { error: proof.error, proofRequired: true });
    }

    // Vente flash : une unité par commande. Offres limitées : réservées tout de suite, comptées après l'enregistrement.
    if (!basketCheck || basketCheck.withOffer) {
      for (const item of totalsByProduct.values()) {
        const used = offers.promo(item.id, item.price, activeOffers).offer;
        if (!used || !used.deal) continue;
        if (used.deal === 'flash' && item.quantity > 1) {
          return json(409, { error: `Vente flash : une seule unité de « ${item.name} » par commande. Réduisez la quantité dans votre panier.` });
        }
        if (used.left === null) continue;
        const wanted = item.quantity + (taken.get(used.id) || 0);
        if (wanted > used.left - Math.max(0, (offerPending.get(used.id) || 0) - used.pendingSeen)) {
          return json(409, { error: `« ${item.name} » : il ne reste plus assez d'articles à ce prix. Rechargez la page pour voir le prix actuel.`, offersChanged: true });
        }
        taken.set(used.id, wanted);
      }
      for (const [id, quantity] of taken) offerPending.set(id, (offerPending.get(id) || 0) + quantity);
      reserved = true;
    }

    // Rechercher le client par téléphone ; ne créer une fiche que si elle n'existe pas.
    const clientFormula = `{Téléphone}='${escapeFormula(phone)}'`;
    const clientQuery = new URLSearchParams({ maxRecords: '1', filterByFormula: clientFormula });
    const existingClient = await airtable(`${TABLES.clients}?${clientQuery}`, 'GET');
    let clientId = existingClient.records?.[0]?.id;
    if (!clientId) {
      const client = await airtable(TABLES.clients, 'POST', { records: [{ fields: {
        [F.clientName]: name,
        [F.clientPhone]: phone,
        [F.clientWhatsApp]: phone,
        [F.clientCity]: city,
        [F.clientChannel]: 'Site web'
      } }] });
      clientId = client.records?.[0]?.id;
    }
    if (!clientId) throw new Error('Client non créé.');

    const order = await airtable(TABLES.orders, 'POST', { records: [{ fields: {
      [F.orderReference]: orderReference,
      [F.orderDate]: new Date().toISOString().slice(0, 10),
      [F.salesChannel]: 'Site web',
      [F.orderStatus]: 'À confirmer',
      [F.paymentStatus]: 'Non payé',
      [F.deliveryStatus]: 'Non planifiée',
      // « Frais livraison (FCFA) » est une formule Airtable : le site ne l'écrit plus.
      [F.linkedClient]: [clientId],
      [F.reception]: reception,
      [F.address]: address,
      [F.paymentMethod]: payment,
      [F.adSource]: source,
      ...(freeDelivery ? { [F.orderFreeDelivery]: true } : {}),
      ...(negoNotes.length ? { [F.orderNotes]: negoNotes.join('\n') } : {})
    } }] });
    orderId = order.records?.[0]?.id;
    if (!orderId) throw new Error('Commande non créée.');
    for (const threadId of offerThreads) {
      try { await negociation.markOfferUsed(threadId, orderId, clientId); }
      catch (error) { console.error('Offre négociée non marquée comme utilisée', orderReference, error.message); }
    }

    // Toutes les remises vont dans « Remise ligne (FCFA) » (Total ligne = quantité × prix − remise). Panier négocié : si un même
    // produit occupe plusieurs lignes, sa remise est prise ligne après ligne sans jamais dépasser le total de la ligne.
    const discountLeft = new Map(basketCheck ? basketCheck.perProduct : []);
    const lineRecords = resolved.map((item, index) => {
      let take;
      if (basketCheck) {
        const left = discountLeft.get(item.id) || 0;
        take = Math.min(left, item.quantity * item.price);
        if (left) discountLeft.set(item.id, left - take);
      } else {
        take = item.quantity * item.price - pricing.lines[index].total;
      }
      return { fields: {
        [F.lineReference]: `LIG-${orderReference}-${String(index + 1).padStart(2, '0')}`,
        [F.lineQuantity]: item.quantity,
        [F.lineSalePrice]: item.price,
        [F.lineUnitCost]: item.cost,
        [F.lineDiscount]: take,
        [F.lineOrder]: [orderId],
        [F.lineProduct]: [item.id]
      } };
    });

    // Airtable accepte au maximum 10 enregistrements par requête de création.
    for (let index = 0; index < lineRecords.length; index += 10) {
      const batch = await airtable(TABLES.lines, 'POST', { records: lineRecords.slice(index, index + 10) });
      createdLineIds.push(...(batch.records || []).map(record => record.id));
    }

    for (const [id, quantity] of taken) {
      try { await countOfferSale(id, quantity); }
      catch (error) { console.error('Vente à prix limité non comptée', orderReference, error.message); }
    }

    // Relire les champs calculés : le site ne fixe et n'écrit aucun frais de livraison.
    let savedOrder;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      savedOrder = await airtable(`${TABLES.orders}/${orderId}?returnFieldsByFieldId=true`, 'GET');
      const rawFee = savedOrder.fields?.[F.deliveryFee];
      if (rawFee !== null && rawFee !== undefined && rawFee !== '') break;
      if (attempt < 3) await sleep(700);
    }
    const savedFields = savedOrder?.fields || {};
    const feeRaw = savedFields[F.deliveryFee];
    const totalRaw = savedFields[F.orderTotal];
    const calculatedFee = feeRaw === null || feeRaw === undefined || feeRaw === '' ? null : Number(feeRaw);
    const calculatedTotal = totalRaw === null || totalRaw === undefined || totalRaw === '' ? null : Number(totalRaw);
    // La capture reçue avec la commande est enregistrée et transmise à l'équipe. En cas d'échec, la commande reste
    // valable et le site propose au client de renvoyer sa capture.
    let proofReceived = false;
    if (!freeDelivery) {
      const saved = await handlePaymentProof({ body: JSON.stringify({ orderId, proofToken: makeProofToken(orderId), image: body.proof }) });
      proofReceived = saved.statusCode === 201;
    }
    return json(201, {
      ok: true,
      proofReceived,
      orderReference,
      orderId,
      proofToken: makeProofToken(orderId),
      deliveryFee: Number.isFinite(calculatedFee) ? calculatedFee : null,
      total: Number.isFinite(calculatedTotal) ? calculatedTotal : null,
      itemCount: resolved.length,
      deliveryCreated: false,
      message: 'Nous vous livrerons bientôt.'
    });
  } catch (error) {
    console.error('Commande non finalisée', orderReference, error.message);
    // Compensation best-effort : supprimer les lignes déjà créées, puis la commande incomplète.
    // Si la suppression échoue, fournir la référence pour une vérification manuelle.
    if (orderId) {
      try {
        for (let index = 0; index < createdLineIds.length; index += 10) {
          const ids = createdLineIds.slice(index, index + 10);
          const query = new URLSearchParams();
          ids.forEach(id => query.append('records[]', id));
          await airtable(`${TABLES.lines}?${query}`, 'DELETE');
        }
        await airtable(`${TABLES.orders}/${orderId}`, 'DELETE');
        return json(502, { error: 'La commande n’a pas été enregistrée. Réessayez dans un instant.' });
      } catch (rollbackError) {
        console.error('Nettoyage incomplet', orderReference, rollbackError.message);
        return json(502, { error: `La commande ${orderReference} n’a pas pu être confirmée. Ne la renvoyez pas : contactez la boutique.` });
      }
    }
    return json(502, { error: 'La commande n’a pas été enregistrée. Vérifiez la connexion avant de réessayer.' });
  } finally {
    if (reserved) for (const [id, quantity] of taken) offerPending.set(id, Math.max(0, (offerPending.get(id) || 0) - quantity));
  }
};
