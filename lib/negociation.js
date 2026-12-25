'use strict';

// =====================================================================================================
// NordShop — négociation de prix : logique partagée (fonction netlify/functions/negociation.js + orders.js).
//
//  Données (Airtable, base AIRTABLE_BASE_ID) :
//    • NÉGOCIATIONS            : une ligne par discussion (un navigateur = un « fil »).
//    • MESSAGES DE NÉGOCIATION : un message par ligne (Auteur = Client ou Vendeur).
//    • PRODUITS                : champ « Prix plancher (FCFA) » (jamais montré au client).
//
//  Deux types de négociation (colonne « Type de négociation » de NÉGOCIATIONS, calculée d'après « Fil (identifiant) ») :
//    • « Par article »   : un fil = un navigateur + un produit (clé « <navigateur>_<recProduit> »).
//    • « Panier entier » : un fil = un navigateur + un contenu de panier précis (clé « <navigateur>_G<code> »). Le contenu est
//      enregistré (Détail du panier, Panier négocié (données)), ainsi que le plancher du panier. L'offre acceptée porte sur CE
//      contenu exact : à la commande, le serveur vérifie qu'il est identique et applique la remise ligne par ligne.
//
//  Règles :
//    • TOUTE négociation « Par article » est liée à un produit : le site envoie l'identifiant (productId) ou le SKU du produit ;
//      sans produit reconnu, le message est refusé (422). Un fil = un navigateur + un produit (clé « <navigateur>_<produit> »).
//    • Le client écrit sur le site → message enregistré + alerte Telegram (avec lien vers /negociations).
//    • L'équipe répond depuis la page /negociations (mot de passe NEGO_ADMIN_PASSWORD).
//    • Prix sous le plancher : l'alerte part quand même et on peut répondre, mais ACCEPTER est refusé.
//    • Un prix accepté devient une offre à usage unique (« Code offre », valable NEGO_OFFER_HOURS heures)
//      que la commande vérifie côté serveur (verifyOffer / markOfferUsed, appelés par orders.js).
//
//  Les tables et champs sont désignés par leur NOM exact (voir N, M, P ci-dessous) : ils fonctionnent
//  dans n'importe quelle copie de la base. Pour une autre base, ne changer que AIRTABLE_BASE_ID.
// =====================================================================================================

const { randomBytes, createHmac, timingSafeEqual } = require('crypto');
const offers = require('../public/js/offres.js');

const AIRTABLE_API = process.env.NEGO_AIRTABLE_API || 'https://api.airtable.com/v0';
const TELEGRAM_API = process.env.NEGO_TELEGRAM_API || 'https://api.telegram.org';

const TABLE = {
  nego: process.env.NEGO_TABLE || 'NÉGOCIATIONS',
  msg: process.env.NEGO_MESSAGES_TABLE || 'MESSAGES DE NÉGOCIATION',
  products: 'tblaEnSAiYuXENghf',      // PRODUITS (identique à orders.js)
  associates: 'tblr97ExqtOZHCu2U'     // ASSOCIÉS
};
// ASSOCIÉS : champs lus par identifiant (nom du champ principal non fiable).
const ASSOC = { name: 'flduaRlx8fRseWyji', status: 'fldiPQwL0V10H7lEl' };

// NÉGOCIATIONS
const N = {
  ref: 'Référence négociation', thread: 'Fil (identifiant)', name: 'Prénom du client',
  product: 'Produit concerné', productText: 'Produit consulté (texte)',
  shown: 'Prix affiché (FCFA)', proposed: 'Prix proposé (FCFA)', accepted: 'Prix accepté (FCFA)',
  status: 'Statut', owner: 'Pris en charge par', client: 'Client lié', order: 'Commande liée',
  code: 'Code offre', until: "Offre valable jusqu'au", notes: 'Notes internes',
  cartDetail: 'Détail du panier', cartData: 'Panier négocié (données)', cartFloor: 'Plancher du panier (FCFA)'
};
// MESSAGES DE NÉGOCIATION
const M = {
  ref: 'Référence message', nego: 'Négociation liée', author: 'Auteur', text: 'Message', at: 'Envoyé le',
  siteId: 'Identifiant message (site)', by: 'Rédigé par', tgId: 'ID message Telegram', notified: 'Notifié Telegram ?',
  type: 'Type de message', price: 'Prix du message (FCFA)', code: 'Code offre du message',
  until: "Validité de l'offre (message)", offerProduct: "Produit de l'offre", offerSku: "SKU de l'offre",
  threadLookup: 'Fil (Lookup)'
};
// PRODUITS (noms exacts)
const P = { name: 'Nom du produit', price: 'Prix de vente (FCFA)', sku: 'SKU / Référence', floor: 'Prix plancher (FCFA)' };

const STATUS = { open: 'Ouverte', counter: 'Contre-offre', accepted: 'Acceptée', refused: 'Refusée', expired: 'Expirée' };

const MAX_TEXT = 600;
const offerHours = () => Math.max(1, Number(process.env.NEGO_OFFER_HOURS || 12));

// ───────────────────────────── Utilitaires ─────────────────────────────
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);
const escapeFormula = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const baseId = () => require('./airtable-base').getBaseId(); // base unique partagée avec le site et les bots (lib/airtable-base.js)
const enc = encodeURIComponent;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// Journal de diagnostic (préfixe [NEGO]) : actif par défaut, désactivable avec NEGO_DEBUG=0 une fois les tests terminés.
const dbg = (...args) => { if (process.env.NEGO_DEBUG !== '0') console.log('[NEGO]', ...args); };

function normalize(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function doualaStamp() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = type => (parts.find(part => part.type === type) || {}).value || '';
  return { day: `${get('year')}${get('month')}${get('day')}`, time: `${get('hour')}${get('minute')}${get('second')}` };
}
const hex = bytes => randomBytes(bytes).toString('hex').toUpperCase();
const makeThreadRef = () => `NEG-${doualaStamp().day}-${hex(2)}`;
const makeMessageRef = threadRef => `${threadRef}-${doualaStamp().time}${hex(1)}`;
const OFFER_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function makeOfferCode() {
  const bytes = randomBytes(6);
  let code = 'NG';
  for (const byte of bytes) code += OFFER_ALPHABET[byte % OFFER_ALPHABET.length];
  return code;
}
const isThreadId = value => /^[A-Za-z0-9_-]{8,60}$/.test(String(value || ''));
const isRecordId = value => /^rec[A-Za-z0-9]{14}$/.test(String(value || ''));

// Prix cité dans un message libre : « je propose 4 000 FCFA », « 4000F », « 4k », « 4.000 ».
// Les nombres < 100 sont ignorés (quantités, « 10 pouces »…) sauf s'ils sont suivis de « k ».
function extractPrice(text, below) {
  const source = String(text || '').replace(/[\u00a0\u202f]/g, ' ');
  const re = /(\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?)\s*(k\b|mille\b)?\s*(fcfa|f\s*cfa|xaf|cfa|francs?|f\b)?/gi;
  const found = [];
  let match;
  while ((match = re.exec(source))) {
    const raw = match[1];
    let value = /^\d{1,3}(?:[ .,]\d{3})+$/.test(raw) ? Number(raw.replace(/[ .,]/g, '')) : Number(raw.replace(',', '.'));
    if (match[2]) value *= 1000;
    value = Math.round(value);
    if (Number.isFinite(value) && value >= 100 && value <= 50000000) found.push({ value, currency: Boolean(match[3]) });
  }
  // Avec une borne (prix affiché ou total du panier) : on ne garde que ce qui est en dessous, et on prend le DERNIER prix cité
  // (« le total est 12 500 FCFA, je propose 10 000 FCFA » → 10 000). Sans borne : comportement d'origine.
  if (Number(below) > 0) {
    const under = found.filter(item => item.value < Number(below));
    const lastWithCurrency = [...under].reverse().find(item => item.currency);
    return (lastWithCurrency || under[under.length - 1] || {}).value || null;
  }
  const withCurrency = found.find(item => item.currency);
  return (withCurrency || found[0] || {}).value || null;
}

// ───────────────────────────── Airtable (sans cache : les réponses doivent être fraîches) ─────────────────────────────
// Cache mémoire des lectures de discussions : vidé à chaque écriture faite par le serveur, sinon valable 10 min.
// (Une modification faite à la main dans Airtable apparaît avec ↻ côté équipe, ou au plus tard après 10 min.)
const reads = new Map();
const clearReads = () => reads.clear();
function cached(key, load, ttl = 10 * 60 * 1000) {
  const hit = reads.get(key);
  if (hit && Date.now() - hit.time < ttl) return hit.value;
  const value = load();
  reads.set(key, { time: Date.now(), value });
  value.catch(() => reads.delete(key));
  if (reads.size > 500) reads.delete(reads.keys().next().value);
  return value;
}

async function at(path, method = 'GET', body) {
  if (method !== 'GET') clearReads();
  const token = process.env.AIRTABLE_TOKEN;
  if (!token) { const error = new Error('Airtable non configuré.'); error.status = 503; throw error; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${AIRTABLE_API}/${baseId()}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data.error === 'string' ? data.error : (data.error?.message || data.error?.type || 'Erreur Airtable.');
      const error = new Error(`Airtable HTTP ${response.status} : ${message}`);
      if (response.status === 429 || /limit|quota/i.test(message)) console.error(`[NEGO] QUOTA/LIMITE Airtable (base …${baseId().slice(-4)}) : ${message}`);
      error.status = response.status;
      throw error;
    }
    return data;
  } finally {
    if (method !== 'GET') clearReads();
    clearTimeout(timer);
  }
}
const listQuery = params => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((item, index) => (key === 'fields' ? query.append('fields[]', item) : query.append(`${key}[${index}]`, item)));
    else if (value !== undefined && value !== null) query.set(key, String(value));
  }
  return query.toString();
};
async function listAll(table, params, limit = 200) {
  const out = [];
  let offset;
  do {
    const page = await at(`${enc(table)}?${listQuery({ pageSize: 100, ...params, ...(offset ? { offset } : {}) })}`);
    out.push(...(page.records || []));
    offset = page.offset;
  } while (offset && out.length < limit);
  return out;
}

// ───────────────────────────── Produits et associés (petits caches mémoire) ─────────────────────────────
let productsCache = { at: 0, list: [] };
async function loadProducts(force = false) {
  if (!force && Date.now() - productsCache.at < 5 * 60 * 1000 && productsCache.list.length) return productsCache.list;
  const records = await listAll(TABLE.products, { fields: [P.name, P.price, P.sku, P.floor] }, 500);
  productsCache = { at: Date.now(), list: records.map(toProduct).filter(product => product.name) };
  return productsCache.list;
}
// Un enregistrement PRODUITS tel que le serveur le manipule (plancher = null : prix fixe, non négociable).
function toProduct(record) {
  const raw = record.fields?.[P.floor];
  return {
    id: record.id,
    name: clean(record.fields?.[P.name], 160),
    sku: clean(record.fields?.[P.sku], 80),
    price: Number(record.fields?.[P.price]) || 0,
    floor: raw === undefined || raw === null || raw === '' || !Number.isFinite(Number(raw)) ? null : Number(raw)
  };
}
// RÈGLE : un article concerné par une offre en cours n'est pas négociable. Il est vendu au prix de l'offre, comme un prix fixe
// (plancher retiré, `offer` = true, `base` = prix normal). Offres illisibles : erreur, jamais une négociation par défaut.
const OFFER_REFUSAL = 'Cet article est en offre : son prix n’est pas négociable.';
async function withOffers(products) {
  const list = await require('../netlify/functions/orders').getOffers();
  return products.map(product => (offers.onOffer(product.id, product.price, list)
    ? { ...product, base: product.price, price: offers.promo(product.id, product.price, list).price, floor: null, offer: true }
    : product));
}
const offerError = () => { const e = new Error(OFFER_REFUSAL); e.status = 422; e.code = 'on-offer'; return e; };
// Pourquoi ce produit (ou ce panier) ne se négocie pas : 'offer' si une offre est en cours, sinon ''.
async function refusalReason(ids) {
  const products = await withOffers((await loadProducts()).filter(product => ids.includes(product.id)));
  return products.some(product => product.offer) ? 'offer' : '';
}
// RÈGLE : un produit n'est négociable que si « Prix plancher (FCFA) » est renseigné dans PRODUITS.
// Le site ne publie JAMAIS la liste des produits négociables : il demande seulement, produit par produit, s'il l'est.
async function isNegotiable(productId) {
  if (!isRecordId(productId)) return false;
  const [found] = await withOffers((await loadProducts()).filter(p => p.id === productId));
  return Boolean(found && found.floor !== null);
}
// Un panier est négociable si au moins UN de ses articles l'est (plancher défini et inférieur au prix). Réponse oui/non seulement.
async function isBasketNegotiable(ids) {
  const wanted = [...new Set(ids)];
  if (!wanted.length || wanted.length > 20 || !wanted.every(isRecordId)) return false;
  const products = await withOffers(await loadProducts());
  return products.some(product => wanted.includes(product.id) && product.floor !== null && product.floor < product.price);
}
// Produit relu à neuf (prix et plancher) : utilisé avant toute acceptation.
async function freshProduct(productId) {
  return toProduct(await at(`${TABLE.products}/${productId}`));
}
// Plusieurs produits relus à neuf en UNE seule requête (panier entier : jusqu'à 20 articles).
async function freshProducts(ids) {
  const unique = [...new Set(ids)].filter(isRecordId);
  if (!unique.length) return new Map();
  const formula = unique.length === 1 ? `RECORD_ID()='${unique[0]}'` : `OR(${unique.map(id => `RECORD_ID()='${id}'`).join(',')})`;
  const records = await listAll(TABLE.products, { filterByFormula: formula, fields: [P.name, P.price, P.sku, P.floor] }, 50);
  return new Map(records.map(record => [record.id, toProduct(record)]));
}
function matchProduct(products, text) {
  const wanted = normalize(text);
  if (!wanted) return null;
  const exact = products.find(product => normalize(product.name) === wanted);
  if (exact) return exact;
  const loose = products.filter(product => {
    const name = normalize(product.name);
    return name && (wanted.includes(name) || name.includes(wanted));
  });
  loose.sort((a, b) => b.name.length - a.name.length);
  return loose[0] || null;
}

// Suggestion de produit d'après le texte libre du client (jamais liée automatiquement : l'équipe confirme à l'acceptation).
// Un mot du nom compte seulement s'il est propre à UN produit (ex. « Mixa »), jamais un mot commun (« crème »).
function suggestProduct(products, text) {
  const words = new Set(normalize(text).split(' ').filter(Boolean));
  const tokensOf = product => [...new Set(normalize(product.name).split(' ').filter(word => word.length >= 4))];
  const usage = new Map();
  products.forEach(product => tokensOf(product).forEach(word => usage.set(word, (usage.get(word) || 0) + 1)));
  const scored = products
    .map(product => ({ product, hits: tokensOf(product).filter(word => usage.get(word) === 1 && words.has(word)).length }))
    .filter(item => item.hits > 0)
    .sort((a, b) => b.hits - a.hits);
  return scored.length && (scored.length === 1 || scored[0].hits > scored[1].hits) ? scored[0].product.id : '';
}

// ───────────────────────────── Panier entier ─────────────────────────────
// Un panier négocié est identifié par « G » + une empreinte de son contenu (produits + quantités). Le même contenu donne toujours
// le même identifiant ; un contenu différent ouvre une nouvelle discussion. L'empreinte est calculée à l'identique côté site
// (public/js/negociation.js, fonction basketId) : ne modifier l'une qu'avec l'autre.
const BASKET_RE = /^G[0-9a-z]{6,16}$/;
const isBasketId = value => BASKET_RE.test(String(value || ''));
const isKeyId = value => isRecordId(value) || isBasketId(value);            // clé d'une discussion côté client : un produit OU un panier
const isBasketKey = key => /_G[0-9a-z]{6,16}$/.test(String(key || ''));      // même règle que la colonne « Type de négociation » d'Airtable
function fnv(text, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function basketIdOf(entries) {
  const canon = entries.map(entry => `${entry.id}:${entry.qty}`).sort().join('|');
  const pad = n => n.toString(36).padStart(7, '0');
  return `G${pad(fnv(canon, 2166136261))}${pad(fnv(canon, 3323198485))}`;
}
function basketError(message, code) { const e = new Error(message); e.status = 422; if (code) e.code = code; return e; }

// byId : Map id -> produit (toProduct) ; entries : [{ id, qty }]. Retourne null si un produit manque.
// Plancher du panier = somme des (plancher × quantité) des articles négociables + prix normal des articles à prix fixe.
function buildBasket(byId, entries) {
  const lines = [];
  for (const { id, qty } of entries) {
    const product = byId.get(id);
    if (!product) return null;
    const minUnit = product.floor !== null ? Math.min(product.floor, product.price) : product.price;
    lines.push({
      offer: product.offer === true, offerSaving: product.offer ? (product.base - product.price) * qty : 0,
      id, name: product.name, sku: product.sku, qty, price: product.price, floor: product.floor, minUnit,
      sub: product.price * qty, minSub: minUnit * qty, negotiable: product.floor !== null && product.floor < product.price
    });
  }
  const normal = lines.reduce((sum, line) => sum + line.sub, 0);
  const floor = lines.reduce((sum, line) => sum + line.minSub, 0);
  return { id: basketIdOf(entries), lines, normal, floor, negotiable: floor < normal };
}
// Contenu enregistré dans « Panier négocié (données) » : { v:1, lines:[{ p: recProduit, q: quantité }] }.
function parseCart(raw) {
  try {
    const data = JSON.parse(String(raw || '{}'));
    return (Array.isArray(data.lines) ? data.lines : [])
      .map(line => ({ id: String(line?.p || ''), qty: Math.round(Number(line?.q)) }))
      .filter(entry => isRecordId(entry.id) && entry.qty >= 1 && entry.qty <= 99);
  } catch { return []; }
}
const cartJson = basket => JSON.stringify({ v: 1, lines: basket.lines.map(line => ({ p: line.id, q: line.qty })) });
const basketLabel = basket => `Panier entier (${basket.lines.length} article${basket.lines.length > 1 ? 's' : ''})`;
// Texte lisible pour l'équipe (colonne « Détail du panier ») : article × quantité, prix unitaire, sous-total, total.
const basketDetail = basket => `${basket.lines.map(line => `• ${line.name} ×${line.qty} — ${money(line.price)} l'unité = ${money(line.sub)}${line.negotiable ? '' : line.offer ? ' (en offre, non négociable)' : ' (prix fixe)'}`).join('\n')}\nTotal normal : ${money(basket.normal)}`;

// Panier envoyé par le site : [{ productId?, sku?, name?, qty }] -> panier calculé avec les prix et planchers du catalogue.
function resolveBasket(products, rawLines) {
  if (!Array.isArray(rawLines) || !rawLines.length || rawLines.length > 20) throw basketError('Panier invalide : ajoute au moins un article (20 au maximum).');
  const qtyById = new Map();
  for (const raw of rawLines) {
    const matched = resolveProduct(products, { productId: raw?.productId, sku: raw?.sku, product: raw?.name });
    const qty = Number(raw?.qty ?? raw?.quantity);
    if (!matched || !Number.isInteger(qty) || qty < 1 || qty > 99) throw basketError('Panier invalide : un article est inconnu ou sa quantité est incorrecte.');
    qtyById.set(matched.id, (qtyById.get(matched.id) || 0) + qty);
  }
  if ([...qtyById.values()].some(qty => qty > 99)) throw basketError('Quantité maximale dépassée pour un article.');
  return buildBasket(new Map(products.map(product => [product.id, product])), [...qtyById].map(([id, qty]) => ({ id, qty })));
}
// Panier relu à neuf depuis PRODUITS (prix et planchers actuels) : utilisé avant toute acceptation et à la commande.
async function freshBasket(entries) {
  if (!entries.length) return null;
  const products = await withOffers([...(await freshProducts(entries.map(entry => entry.id))).values()]);
  return buildBasket(new Map(products.map(product => [product.id, product])), entries);
}
// Répartit la remise d'un panier entre ses lignes, au prorata de la marge de manœuvre de chaque ligne (prix normal − plancher) :
// un article à prix fixe ne baisse jamais, et aucune ligne ne descend sous son plancher. Entiers exacts : la somme des parts = remise.
function distributeDiscount(lines, discount) {
  const rooms = lines.map(line => Math.max(0, line.sub - line.minSub));
  const totalRoom = rooms.reduce((sum, room) => sum + room, 0);
  const wanted = Math.round(Number(discount));
  if (!(wanted > 0) || wanted > totalRoom) return null;
  const shares = rooms.map(room => Math.floor(wanted * room / totalRoom));
  let left = wanted - shares.reduce((sum, share) => sum + share, 0);
  const order = rooms.map((room, index) => ({ index, frac: (wanted * room) % totalRoom })).filter(item => item.frac > 0).sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (const item of order) { if (left <= 0) break; shares[item.index] += 1; left -= 1; }
  return new Map(lines.map((line, index) => [line.id, shares[index]]).filter(([, share]) => share > 0));
}

let associatesCache = { at: 0, list: [] };
async function loadAssociates() {
  if (Date.now() - associatesCache.at < 10 * 60 * 1000 && associatesCache.list.length) return associatesCache.list;
  const records = await listAll(TABLE.associates, { returnFieldsByFieldId: 'true', 'fields': [ASSOC.name, ASSOC.status] }, 100);
  associatesCache = {
    at: Date.now(),
    list: records.map(record => ({
      id: record.id,
      name: clean(record.fields?.[ASSOC.name], 80),
      status: typeof record.fields?.[ASSOC.status] === 'object' ? record.fields?.[ASSOC.status]?.name : record.fields?.[ASSOC.status]
    })).filter(associate => associate.name)
  };
  return associatesCache.list;
}
async function findAssociate(name) {
  const wanted = normalize(name);
  if (!wanted) return null;
  try {
    const list = await loadAssociates();
    return list.find(associate => normalize(associate.name) === wanted)
      || list.find(associate => normalize(associate.name).startsWith(wanted))
      || null;
  } catch (error) {
    console.warn('[NEGO] ASSOCIÉS illisible :', error.message);
    return null;
  }
}

// ───────────────────────────── Session équipe ─────────────────────────────
const adminEnabled = () => Boolean(process.env.NEGO_ADMIN_PASSWORD);
const secret = () => process.env.NEGO_SESSION_SECRET || `${process.env.NEGO_ADMIN_PASSWORD || ''}|${process.env.AIRTABLE_TOKEN || ''}`;
const sign = body => createHmac('sha256', secret()).update(body).digest('base64url');
function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}
function checkPassword(password) {
  return adminEnabled() && safeEqual(createHmac('sha256', 'nego').update(String(password || '')).digest('hex'), createHmac('sha256', 'nego').update(process.env.NEGO_ADMIN_PASSWORD).digest('hex'));
}
function issueSession(who) {
  const body = Buffer.from(JSON.stringify({ w: clean(who, 60), e: Date.now() + 7 * 24 * 3600 * 1000 })).toString('base64url');
  return `${body}.${sign(body)}`;
}
function readSession(token) {
  const [body, signature] = String(token || '').split('.');
  if (!body || !signature || !adminEnabled() || !safeEqual(signature, sign(body))) return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return data.e > Date.now() ? { who: clean(data.w, 60) } : null;
  } catch { return null; }
}

// ───────────────────────────── Telegram (alerte uniquement) ─────────────────────────────
const unifiedBotToken = () => (process.env.TELEGRAM_LIVRAISON_BOT_TOKEN && process.env.TELEGRAM_LIVRAISON_WEBHOOK_SECRET ? process.env.TELEGRAM_LIVRAISON_BOT_TOKEN : '');
function alertTarget() {
  const target = { chat_id: process.env.TELEGRAM_GROUP_ID || process.env.TELEGRAM_CHAT_ID };
  if (process.env.TELEGRAM_GROUP_ID) {
    for (const part of String(process.env.TELEGRAM_TOPICS || '').split(',')) {
      const [key, id] = part.split(':').map(value => String(value || '').trim());
      if (key === 'negociations' && /^\d+$/.test(id || '')) target.message_thread_id = Number(id);
    }
  }
  return target;
}
const htmlEscape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const money = value => `${new Intl.NumberFormat('fr-FR').format(Number(value) || 0).replace(/\u202f|\u00a0/g, ' ')} FCFA`;
const siteUrl = () => String(process.env.SITE_URL || process.env.URL || '').replace(/\/+$/, '');

// Groupe injoignable (bot absent du groupe, mauvais numéro, bot bloqué) : l'alerte est renvoyée au propriétaire.
const groupUnreachable = error => error.status === 403 || /chat not found|bot is not a member/i.test(error.message);
let groupFailureLogged = false; // un seul message dans le journal, pas un par alerte
async function telegramSend(payload) {
  const target = alertTarget();
  try {
    return await telegramSendTo(target, payload);
  } catch (error) {
    const owner = process.env.TELEGRAM_CHAT_ID;
    if (!owner || String(owner) === String(target.chat_id) || !groupUnreachable(error)) throw error;
    if (!groupFailureLogged) {
      groupFailureLogged = true;
      console.warn('[NEGO] Groupe Telegram injoignable, alertes envoyées en privé au propriétaire :', error.message);
    }
    return telegramSendTo({ chat_id: owner }, payload); // sans message_thread_id : ce sujet n'existe que dans le groupe
  }
}
async function telegramSendTo(target, payload) {
  const token = unifiedBotToken() || process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !target.chat_id) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${TELEGRAM_API}/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...target, parse_mode: 'HTML', disable_web_page_preview: true, ...payload }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) throw Object.assign(new Error(`Telegram sendMessage : ${data.description || `HTTP ${response.status}`}`), { status: response.status });
    return data.result;
  } finally { clearTimeout(timer); }
}

const lastAlert = new Map(); // fil -> horodatage (anti-rafale, valable tant que l'instance reste chaude)
async function sendAlert({ recordId, firstName, productName, shownPrice, proposed, belowFloor, text, isNew, auto, basket }) {
  const last = lastAlert.get(recordId) || 0;
  if (Date.now() - last < 45 * 1000) return null;      // pas plus d'une alerte toutes les 45 s par client
  lastAlert.set(recordId, Date.now());
  if (lastAlert.size > 300) lastAlert.delete(lastAlert.keys().next().value);
  const url = siteUrl() ? `${siteUrl()}/negociations#${recordId}` : '';
  const lines = [
    `💬 <b>${isNew ? 'Nouvelle négociation' : 'Nouveau message'}</b> — ${htmlEscape(firstName || 'Client')}`,
    basket ? `🧺 Type : <b>Panier entier</b> — ${basket.lines.length} article${basket.lines.length > 1 ? 's' : ''}` : '🏷️ Type : <b>Par article</b>',
    basket ? `${basket.lines.map(line => `• ${htmlEscape(line.name)} ×${line.qty}`).join('\n')}\nTotal normal : ${money(basket.normal)}` : '',
    !basket && productName ? `Produit : ${htmlEscape(productName)}${shownPrice ? ` (${money(shownPrice)})` : ''}` : '',
    proposed ? `Propose : <b>${money(proposed)}</b>${belowFloor ? '  ⚠️ <b>sous le prix plancher</b>' : ''}` : '',
    auto ? `✅ <b>Contre-offre acceptée par le client</b> — ${money(auto.price)}${basket ? ' pour tout le panier' : ''} : offre créée automatiquement (valable ${offerHours()} h)` : '',
    `« ${htmlEscape(clean(text, 280))} »`
  ].filter(Boolean);
  const payload = { text: lines.join('\n') };
  if (url.startsWith('https://')) payload.reply_markup = { inline_keyboard: [[{ text: '↩️ Ouvrir et répondre', url }]] };
  else if (url) payload.text += `\n\nRépondre : ${htmlEscape(url)}`;
  return telegramSend(payload);
}

// ───────────────────────────── Côté client ─────────────────────────────
const rateByThread = new Map(); // fil -> [horodatages]
function tooFast(thread) {
  const now = Date.now();
  const recent = (rateByThread.get(thread) || []).filter(time => now - time < 10 * 60 * 1000);
  if (recent.length >= 25) { rateByThread.set(thread, recent); return true; }
  recent.push(now); rateByThread.set(thread, recent);
  if (rateByThread.size > 500) rateByThread.delete(rateByThread.keys().next().value);
  return false;
}

async function findThread(thread) {
  const result = await at(`${enc(TABLE.nego)}?${listQuery({ maxRecords: 1, filterByFormula: `{${N.thread}}='${escapeFormula(thread)}'` })}`);
  return result.records?.[0] || null;
}

// Acceptation automatique d'une contre-offre (le client a cliqué « D'accord »). Retourne { offer, reply } ou null si une règle l'interdit.
// `kid` = produit (« Par article ») ou panier (« Panier entier »).
async function acceptCounterOffer(record, kid) {
  const f = record.fields || {};
  if ((f[N.order] || []).length) return null;
  const key = f[N.thread];
  if (!key) return null;
  const rows = await listAll(TABLE.msg, {
    filterByFormula: `AND(FIND('${escapeFormula(key)}',ARRAYJOIN({${M.threadLookup}})),{${M.author}}='Vendeur')`,
    fields: [M.type, M.price, M.at]
  }, 100);
  const events = rows
    .map(row => ({ type: selectName((row.fields || {})[M.type]), price: Number((row.fields || {})[M.price]) || 0, ts: Date.parse((row.fields || {})[M.at] || row.createdTime) || 0 }))
    .filter(item => ['Contre-offre', 'Acceptation', 'Refus'].includes(item.type))
    .sort((a, b) => a.ts - b.ts);
  const last = events[events.length - 1];
  if (!last || last.type !== 'Contre-offre' || !(last.price > 0)) return null;     // seule la DERNIÈRE décision de l'équipe peut être acceptée
  const target = await acceptanceTarget(f, kid);
  if (!target || target.floor === null) return null;
  if (last.price < target.floor) return null;                                       // RÈGLE : jamais sous le prix plancher (ni sous celui du panier)
  if (target.price && (target.basket ? last.price >= target.price : last.price > target.price)) return null;   // un panier doit baisser : égal au total normal = pas de remise
  const code = makeOfferCode();
  const until = new Date(Date.now() + offerHours() * 3600 * 1000).toISOString();
  const text = target.basket
    ? `Prix global accepté : ${money(last.price)} pour tout le panier. Offre valable ${offerHours()} h à partir de maintenant. Appuyez sur « Ajouter au panier ».`
    : `Prix accepté : ${money(last.price)} pour ${target.name}. Offre valable ${offerHours()} h à partir de maintenant. Appuyez sur « Ajouter au panier ».`;
  const { message } = await addVendorMessage(record, { text, type: 'Acceptation', price: last.price, who: '', offer: { code, until, product: target.name, sku: target.sku } });
  await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: record.id, fields: {
    [N.status]: STATUS.accepted, [N.accepted]: last.price, [N.code]: code, [N.until]: until, ...target.patch
  } }] });
  try { await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: record.id, fields: { 'Acceptation automatique ?': true } }] }); } catch (error) { /* champ facultatif */ }
  const reply = message ? toClientMessage(message, kid) : null;
  return { offer: { code, price: last.price, until: Date.parse(until), product: target.name, sku: target.sku, productId: kid, ...(target.basket ? { basket: true } : {}) }, reply };
}
// Ce que l'acceptation vise, relu à neuf : un produit (prix affiché + plancher) ou un panier (total normal + plancher du panier).
// Retourne { basket, name, sku, price, floor, patch } ; patch = champs NÉGOCIATIONS à mettre à jour avec l'acceptation.
async function acceptanceTarget(fields, kid) {
  if (isBasketKey(fields[N.thread]) || isBasketId(kid)) {
    const basket = await freshBasket(parseCart(fields[N.cartData]));
    if (!basket) return null;
    return { basket: true, name: 'Panier entier', sku: '', price: basket.normal, floor: basket.floor, patch: { [N.shown]: basket.normal, [N.cartFloor]: basket.floor }, fresh: basket };
  }
  const [product] = await withOffers([await freshProduct(kid)]);
  return { basket: false, name: product.name, sku: product.sku, price: product.price, floor: product.floor, patch: { [N.product]: [product.id], ...(product.price ? { [N.shown]: product.price } : {}) } };
}

// POST côté client : enregistre le message du client, met à jour la discussion, prévient l'équipe.
function productError() {
  const e = new Error('Choisissez d’abord un produit : ouvrez sa fiche pour négocier son prix.');
  e.status = 422; e.code = 'product-required'; return e;
}
// Produit désigné par le site : identifiant, sinon SKU exact, sinon (anciennes pages en cache) nom EXACT. Jamais deviné d'après le texte.
function resolveProduct(products, { productId, sku, product }) {
  if (isRecordId(productId)) { const byId = products.find(item => item.id === productId); if (byId) return byId; }
  const wantedSku = normalize(sku);
  if (wantedSku) { const bySku = products.find(item => normalize(item.sku) === wantedSku); if (bySku) return bySku; }
  const wantedName = normalize(product);
  if (wantedName) { const byName = products.filter(item => normalize(item.name) === wantedName); if (byName.length === 1) return byName[0]; }
  return null;
}
const threadKey = (thread, productId) => `${thread}_${productId}`;

// RÈGLE : une seule négociation par jour et par navigateur, à partir de 12 h (heure de Douala). La discussion ouverte ce jour-là
// reste utilisable jusqu'à minuit ; accepter une contre-offre reste possible à toute heure.
const START_HOUR = Number(process.env.NEGO_START_HOUR || 12);
const dayChoice = new Map(); // navigateur -> { day, key }
function ruleError(message, code) { const e = new Error(message); e.status = 422; e.code = code; return e; }
async function checkDailyRule(thread, key) {
  const { day, time } = doualaStamp();
  if (Number(time.slice(0, 2)) < START_HOUR) throw ruleError(`La négociation ouvre à partir de ${START_HOUR} h. Préparez votre panier et revenez.`, 'too-early');
  const refused = () => ruleError(`Vous avez déjà négocié aujourd’hui. Revenez demain à partir de ${START_HOUR} h.`, 'daily-limit');
  const known = dayChoice.get(thread);
  if (known && known.day === day) { if (known.key !== key) throw refused(); return; }
  // Après un redémarrage du serveur : on relit les messages du jour de ce navigateur.
  const since = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T00:00:00+01:00`;
  const rows = await listAll(TABLE.msg, {
    filterByFormula: `AND(FIND('${escapeFormula(thread)}_',ARRAYJOIN({${M.threadLookup}}))=1,{${M.author}}='Client',IS_AFTER({${M.at}},'${since}'))`,
    fields: [M.threadLookup]
  }, 100);
  if (rows.length && !rows.some(row => [].concat(row.fields?.[M.threadLookup] || []).includes(key))) throw refused();
}

async function postClientMessage({ thread, name, product, productId, sku, text, price, id, acceptCounter, basket: rawBasket, basketId }) {
  if (!isThreadId(thread)) { const e = new Error('Discussion invalide.'); e.status = 400; throw e; }
  const body = clean(text, MAX_TEXT);
  if (!body) { const e = new Error('Message vide.'); e.status = 400; throw e; }
  if (tooFast(thread)) { const e = new Error('Trop de messages en peu de temps. Réessayez dans quelques minutes.'); e.status = 429; throw e; }
  const firstName = clean(name, 40);
  const siteId = clean(id, 60) || `c${Date.now()}${hex(2)}`;

  let products = [];
  try { products = await loadProducts(); } catch (error) { console.warn('[NEGO] PRODUITS illisible :', error.message); }
  products = await withOffers(products);

  // Deux types : « Panier entier » (le site envoie les lignes du panier) ou « Par article » (le site envoie le produit).
  const wholeBasket = Array.isArray(rawBasket) && rawBasket.length > 0;
  let matched = null, basket = null, kid, shownPrice, floorPrice;
  if (wholeBasket) {
    basket = resolveBasket(products, rawBasket);
    if (!basket.negotiable && basket.lines.some(line => line.offer)) { const e = offerError(); e.message = 'Les articles en offre ne se négocient pas, et les autres ont un prix fixe.'; throw e; }
    if (!basket.negotiable) { const e = new Error('Aucun article de ce panier n’est négociable : les prix sont fixes.'); e.status = 422; e.code = 'not-negotiable'; throw e; }
    if (basketId && basketId !== basket.id) { const e = new Error('Votre panier a changé : rouvrez la négociation depuis le panier.'); e.status = 409; e.code = 'basket-changed'; throw e; }
    kid = basket.id; shownPrice = basket.normal; floorPrice = basket.floor;
  } else {
    matched = resolveProduct(products, { productId, sku, product });
    if (!matched) throw productError();                       // RÈGLE : pas de négociation sans produit
    if (matched.offer) throw offerError();                    // RÈGLE : un article en offre ne se négocie pas
    if (matched.floor === null) { const e = new Error('Le prix de cet article est fixe : il n’est pas négociable.'); e.status = 422; e.code = 'not-negotiable'; throw e; }   // RÈGLE : tous les prix ne sont pas négociables
    kid = matched.id; shownPrice = matched.price; floorPrice = matched.floor;
  }
  // Prix proposé : celui du message ; une proposition égale ou supérieure au prix affiché (ou au total du panier) n'est pas une négociation.
  const proposed = extractPrice(body, shownPrice || undefined);
  const key = threadKey(thread, kid);
  dbg(`message client fil=${key} ${basket ? `panier=${basket.lines.length} article(s) total=${basket.normal}` : `produit=${matched.name}`} prix cité=${proposed || '-'}`);

  let record = await findThread(key);
  const acceptingCounter = acceptCounter === true && record && selectName(record.fields?.[N.status]) === STATUS.counter;
  if (!acceptingCounter) await checkDailyRule(thread, key);
  let isNew = false;
  let priorStatus = '';
  if (!record && matched) {
    // Ancien fil (clé = navigateur seul) : réutilisé s'il concerne le même produit ou aucun produit, sinon on en ouvre un nouveau.
    const legacy = await findThread(thread);
    const legacyProducts = legacy ? ((legacy.fields || {})[N.product] || []) : [];
    if (legacy && (!legacyProducts.length || legacyProducts[0] === matched.id)) {
      const patch = { [N.thread]: key, [N.product]: [matched.id], [N.productText]: matched.name, ...(matched.price ? { [N.shown]: matched.price } : {}) };
      await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: legacy.id, fields: patch }] });
      record = { ...legacy, fields: { ...(legacy.fields || {}), ...patch } };
    }
  }
  // Champs propres au type : article = produit lié ; panier = contenu, total normal, plancher, tous les produits liés.
  const typeFields = basket
    ? { [N.productText]: basketLabel(basket), [N.product]: basket.lines.map(line => line.id), [N.shown]: basket.normal, [N.cartDetail]: basketDetail(basket), [N.cartData]: cartJson(basket), [N.cartFloor]: basket.floor }
    : { [N.productText]: matched.name, [N.product]: [matched.id], ...(matched.price ? { [N.shown]: matched.price } : {}) };
  if (!record) {
    isNew = true;
    const fields = {
      [N.ref]: makeThreadRef(), [N.thread]: key, [N.status]: STATUS.open,
      ...(firstName ? { [N.name]: firstName } : {}),
      ...typeFields,
      ...(proposed ? { [N.proposed]: proposed } : {})
    };
    const created = await at(enc(TABLE.nego), 'POST', { typecast: true, records: [{ fields }] });
    record = created.records?.[0];
    if (!record) throw new Error('Discussion non créée.');
  } else {
    const f = record.fields || {};
    const patch = {};
    if (firstName && firstName !== f[N.name]) patch[N.name] = firstName;
    if (proposed && proposed !== f[N.proposed]) patch[N.proposed] = proposed;
    if (basket) {
      // Même contenu, mais les prix ont pu changer depuis : le total normal et le plancher du panier suivent le catalogue.
      if (Number(f[N.shown]) !== basket.normal) patch[N.shown] = basket.normal;
      if (Number(f[N.cartFloor]) !== basket.floor) patch[N.cartFloor] = basket.floor;
      if (!f[N.cartData]) { patch[N.cartData] = typeFields[N.cartData]; patch[N.cartDetail] = typeFields[N.cartDetail]; patch[N.productText] = typeFields[N.productText]; }
      if (!(f[N.product] || []).length) patch[N.product] = typeFields[N.product];
    } else if (!(f[N.product] || []).length) {
      Object.assign(patch, typeFields);
    }
    const status = typeof f[N.status] === 'object' ? f[N.status]?.name : f[N.status];
    priorStatus = status || '';
    // « D'accord » sur une contre-offre : le statut est décidé plus bas (Acceptée si les règles le permettent, sinon Ouverte).
    const deferStatus = acceptCounter === true && status === STATUS.counter;
    if (!deferStatus && [STATUS.counter, STATUS.refused, STATUS.expired].includes(status)) patch[N.status] = STATUS.open;
    if (Object.keys(patch).length) {
      await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: record.id, fields: patch }] });
      record = { ...record, fields: { ...f, ...patch } };
    }
  }

  const f = record.fields || {};
  const threadRef = f[N.ref] || makeThreadRef();
  const upsert = await at(enc(TABLE.msg), 'PATCH', {
    typecast: true,
    performUpsert: { fieldsToMergeOn: [M.siteId] },
    records: [{ fields: {
      [M.ref]: makeMessageRef(threadRef), [M.nego]: [record.id], [M.author]: 'Client', [M.type]: 'Texte',
      [M.text]: body, [M.at]: new Date().toISOString(), [M.siteId]: siteId,
      ...(proposed ? { [M.price]: proposed } : {})
    } }]
  });
  const message = upsert.records?.[0];
  if (!acceptingCounter) {
    dayChoice.set(thread, { day: doualaStamp().day, key });
    if (dayChoice.size > 5000) dayChoice.delete(dayChoice.keys().next().value);
  }
  const created = Array.isArray(upsert.createdRecords) ? upsert.createdRecords.includes(message?.id) : true;

  // « D'accord » du client sur la dernière contre-offre de l'équipe : l'offre (code, validité) est créée tout de suite,
  // le client voit donc « Ajouter au panier » sans attendre. Mêmes garde-fous que l'acceptation manuelle (plancher, prix affiché).
  let auto = null;
  if (acceptCounter === true && created && message && priorStatus === STATUS.counter) {
    try { auto = await acceptCounterOffer(record, kid); } catch (error) { console.warn('[NEGO] Acceptation automatique impossible :', error.message); }
  }
  if (acceptCounter === true && priorStatus === STATUS.counter && !auto) {
    try { await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: record.id, fields: { [N.status]: STATUS.open } }] }); } catch (error) { console.warn('[NEGO]', error.message); }
  }

  // Alerte Telegram : une seule fois par message (un renvoi après coupure réseau ne prévient pas deux fois).
  let alerted = false;
  if (created && message) {
    try {
      const sent = await sendAlert({
        recordId: record.id, firstName: firstName || f[N.name], productName: matched ? matched.name : '', shownPrice: shownPrice || f[N.shown],
        proposed, belowFloor: Boolean(proposed && floorPrice !== null && proposed < floorPrice), text: body, isNew, basket,
        auto: auto ? { price: auto.offer.price } : null
      });
      if (sent) {
        alerted = true;
        await at(enc(TABLE.msg), 'PATCH', { typecast: true, records: [{ id: message.id, fields: { [M.notified]: true, [M.tgId]: String(sent.message_id || '') } }] });
      }
    } catch (error) {
      console.warn('[NEGO] Alerte Telegram non envoyée :', error.message);
    }
  }
  return { ok: true, id: siteId, thread, productId: kid, kind: basket ? 'basket' : 'article', duplicate: !created, alerted, ...(auto ? { offer: auto.offer, reply: auto.reply } : {}) };
}

// Message d'une discussion tel que le voit le client (les deux auteurs ; le prix plancher n'apparaît jamais).
const CLIENT_MSG_FIELDS = [M.text, M.at, M.siteId, M.type, M.price, M.code, M.until, M.offerProduct, M.offerSku, M.author];
function toClientMessage(record, productId) {
  const f = record.fields || {};
  const type = selectName(f[M.type]);
  const vendor = selectName(f[M.author]) === 'Vendeur';
  const out = {
    id: f[M.siteId] || record.id, from: vendor ? 'vendeur' : 'client', text: clean(f[M.text], 2000),
    ts: Date.parse(f[M.at] || record.createdTime) || Date.now(), type: type || 'Texte'
  };
  if (vendor && type === 'Acceptation' && f[M.code]) {
    out.offer = { code: f[M.code], price: Number(f[M.price]) || 0, until: Date.parse(f[M.until]) || 0, product: f[M.offerProduct] || '', sku: f[M.offerSku] || '', productId: productId || '' };
  } else if (vendor && type === 'Contre-offre' && f[M.price]) {
    out.counter = { price: Number(f[M.price]) || 0 };
  }
  return out;
}

// GET côté client : réponses de l'équipe pour UN produit (un seul appel Airtable, sondage léger).
const clientPoll = (thread, productId) => cached(`poll:${thread}:${productId}`, () => clientPollFresh(thread, productId));
async function clientPollFresh(thread, productId) {
  if (!isThreadId(thread) || !isKeyId(productId)) return { ok: true, messages: [] };
  const key = threadKey(thread, productId);
  const records = await listAll(TABLE.msg, {
    // fil du produit ; l'ancien fil (navigateur seul) reste lisible tant qu'il n'a pas été rattaché à un produit
    filterByFormula: `AND(OR(FIND('${escapeFormula(key)}',ARRAYJOIN({${M.threadLookup}})),ARRAYJOIN({${M.threadLookup}})='${escapeFormula(thread)}'),{${M.author}}='Vendeur')`,
    fields: CLIENT_MSG_FIELDS
  }, 100);
  const messages = records.map(record => toClientMessage(record, productId)).sort((a, b) => a.ts - b.ts);
  dbg(`poll fil=${key} réponses équipe=${messages.length}`);
  return { ok: true, messages };
}

// GET ?sync=1 : SOURCE DE VÉRITÉ côté client. Renvoie, pour ce navigateur, toutes ses discussions (une par produit) avec TOUS les
// messages (client ET équipe) et l'état (statut, code d'offre en cours, commande passée). Deux appels Airtable, déclenchés au
// chargement de la page / à l'ouverture de « Mes négociations » (jamais en boucle). Le client fusionne avec son stockage local.
const clientSync = (thread) => cached(`sync:${thread}`, () => clientSyncFresh(thread));
async function clientSyncFresh(thread) {
  if (!isThreadId(thread)) return { ok: true, threads: [] };
  const t = escapeFormula(thread);
  const [threadRecords, messageRecords, products] = await Promise.all([
    listAll(TABLE.nego, {
      filterByFormula: `OR({${N.thread}}='${t}',FIND('${t}_',{${N.thread}})=1)`,
      fields: [N.thread, N.product, N.productText, N.status, N.accepted, N.code, N.until, N.order, N.shown, N.cartData]
    }, 100),
    listAll(TABLE.msg, {
      filterByFormula: `OR(ARRAYJOIN({${M.threadLookup}})='${t}',FIND('${t}_',ARRAYJOIN({${M.threadLookup}}))=1)`,
      fields: [M.nego, ...CLIENT_MSG_FIELDS]
    }, 300),
    loadProducts().catch(() => [])
  ]);
  const productById = new Map(products.map(product => [product.id, product]));
  const byLink = new Map();
  for (const record of messageRecords) {
    const link = (record.fields?.[M.nego] || [])[0];
    if (!link) continue;
    if (!byLink.has(link)) byLink.set(link, []);
    byLink.get(link).push(record);
  }
  const now = Date.now();
  let skipped = 0, nClient = 0, nVendor = 0;
  const threads = [];
  for (const record of threadRecords) {
    const f = record.fields || {};
    const key = String(f[N.thread] || '');
    const suffix = key.startsWith(`${thread}_`) ? key.slice(thread.length + 1) : '';
    const wholeBasket = isBasketId(suffix);
    const productId = wholeBasket ? suffix : ((f[N.product] || [])[0] || (isRecordId(suffix) ? suffix : ''));
    if (!productId) { skipped += 1; continue; }              // ancien fil sans produit : l'équipe doit d'abord le rattacher
    const product = wholeBasket ? null : productById.get(productId);
    const messages = (byLink.get(record.id) || []).map(item => toClientMessage(item, productId)).sort((a, b) => a.ts - b.ts);
    nClient += messages.filter(item => item.from === 'client').length;
    nVendor += messages.filter(item => item.from === 'vendeur').length;
    const status = selectName(f[N.status]) || STATUS.open;
    const until = Date.parse(f[N.until]) || 0;
    const ordered = (f[N.order] || []).length > 0;
    // Panier entier : le client récupère le contenu négocié (jamais les planchers) pour vérifier que son panier est identique.
    const basketInfo = wholeBasket ? {
      basket: true, normal: Number(f[N.shown]) || 0,
      lines: parseCart(f[N.cartData]).map(entry => { const item = productById.get(entry.id); return { p: entry.id, q: entry.qty, name: item ? item.name : '', sku: item ? item.sku : '' }; })
    } : {};
    threads.push({
      productId, name: product ? product.name : (f[N.productText] || ''), status: status === STATUS.accepted && until && until < now && !ordered ? STATUS.expired : status,
      ordered, code: ordered ? '' : (f[N.code] || ''), until: until || 0, accepted: Number(f[N.accepted]) || 0,
      lastAt: messages.length ? messages[messages.length - 1].ts : 0, messages, ...basketInfo
    });
  }
  dbg(`sync fil=${thread} discussions=${threads.length} (sans produit ignorées=${skipped}) messages client=${nClient} équipe=${nVendor}`);
  return { ok: true, threads };
}

// ───────────────────────────── Côté équipe ─────────────────────────────
const selectName = value => (value && typeof value === 'object' ? value.name : value) || '';

const listThreads = () => cached('list', () => listThreadsFresh());
async function listThreadsFresh() {
  const [threads, recent, products, associates] = await Promise.all([
    listAll(TABLE.nego, {
      fields: [N.ref, N.thread, N.name, N.product, N.productText, N.shown, N.proposed, N.accepted, N.status, N.owner, N.code, N.until, N.order, N.cartData, N.cartFloor]
    }, 1000),
    listAll(TABLE.msg, {
      filterByFormula: "IS_AFTER({Envoyé le}, DATEADD(NOW(), -30, 'days'))",
      'sort[0][field]': M.at, 'sort[0][direction]': 'desc',          // les plus récents d'abord (le tri doit être envoyé sous cette forme précise)
      fields: [M.nego, M.author, M.text, M.at, M.type]
    }, 300).catch(error => { console.error('[NEGO] Derniers messages illisibles (liste équipe sans aperçu) :', error.message); return []; }),
    loadProducts().catch(() => []),
    loadAssociates().catch(() => [])
  ]);
  const productById = new Map(products.map(product => [product.id, product]));
  const associateById = new Map(associates.map(associate => [associate.id, associate]));
  const lastByThread = new Map();
  const countByThread = new Map();
  for (const record of recent) {
    const link = (record.fields?.[M.nego] || [])[0];
    if (!link) continue;
    countByThread.set(link, (countByThread.get(link) || 0) + 1);
    const at = Date.parse(record.fields?.[M.at] || record.createdTime) || 0;
    const previous = lastByThread.get(link);
    if (!previous || at > previous.at) lastByThread.set(link, { at, author: selectName(record.fields?.[M.author]), text: clean(record.fields?.[M.text], 160), type: selectName(record.fields?.[M.type]) });
  }
  const now = Date.now();
  const expired = [];
  const items = threads.map(record => {
    const f = record.fields || {};
    const wholeBasket = isBasketKey(f[N.thread]);
    const product = wholeBasket ? null : productById.get((f[N.product] || [])[0]);
    let status = selectName(f[N.status]) || STATUS.open;
    const until = Date.parse(f[N.until]) || 0;
    if (status === STATUS.accepted && until && until < now && !(f[N.order] || []).length) { status = STATUS.expired; expired.push(record.id); }
    const last = lastByThread.get(record.id) || null;
    const proposed = Number(f[N.proposed]) || null;
    const floor = wholeBasket ? (Number(f[N.cartFloor]) || null) : (product ? product.floor : null);
    const entries = wholeBasket ? parseCart(f[N.cartData]) : [];
    return {
      id: record.id, ref: f[N.ref] || '', name: f[N.name] || 'Client', status,
      kind: wholeBasket ? 'basket' : (product ? 'article' : 'legacy'),
      articles: wholeBasket ? entries.length : 1, units: wholeBasket ? entries.reduce((sum, entry) => sum + entry.qty, 0) : 1,
      product: wholeBasket ? (f[N.productText] || 'Panier entier') : (product ? product.name : (f[N.productText] || '')), productId: product ? product.id : '', needsProduct: !wholeBasket && !product,
      shown: Number(f[N.shown]) || (product ? product.price : 0) || null, proposed, accepted: Number(f[N.accepted]) || null,
      floor, belowFloor: Boolean(proposed && floor !== null && proposed < floor),
      owner: (f[N.owner] || []).map(id => associateById.get(id)?.name).filter(Boolean).join(', '),
      count: countByThread.get(record.id) || 0, last, lastAt: last ? last.at : Date.parse(record.createdTime) || 0,
      createdAt: Date.parse(record.createdTime) || 0, code: f[N.code] || '', until: until || null, ordered: (f[N.order] || []).length > 0
    };
  }).sort((a, b) => b.lastAt - a.lastAt);
  // Les offres non utilisées passent officiellement à « Expirée » dans Airtable (un seul appel, 10 fiches max).
  if (expired.length) {
    at(enc(TABLE.nego), 'PATCH', { typecast: true, records: expired.slice(0, 10).map(id => ({ id, fields: { [N.status]: STATUS.expired } })) })
      .catch(error => console.warn('[NEGO] Expiration non enregistrée :', error.message));
  }
  return items;
}

// ───────────────────────────── Suppression d'une discussion ─────────────────────────────
// Supprime d'abord les messages (sinon le lien vers la discussion, donc le fil, disparaîtrait), puis la discussion.
// Airtable : 10 enregistrements maximum par suppression groupée.
async function deleteRecords(table, ids) {
  for (let i = 0; i < ids.length; i += 10) {
    await at(`${enc(table)}?${ids.slice(i, i + 10).map(id => `records[]=${id}`).join('&')}`, 'DELETE');
  }
}
async function purgeThread(record) {
  const key = String((record.fields || {})[N.thread] || '');
  const messages = key ? await listAll(TABLE.msg, { filterByFormula: `ARRAYJOIN({${M.threadLookup}})='${escapeFormula(key)}'`, fields: [M.ref] }, 1000) : [];
  const ids = messages.map(item => item.id).filter(isRecordId);
  await deleteRecords(TABLE.msg, ids);
  await at(`${enc(TABLE.nego)}/${record.id}`, 'DELETE');
  dbg(`suppression fil=${key || record.id} messages supprimés=${ids.length}`);
  return { messages: ids.length };
}
// Équipe : supprime n'importe quelle discussion (le serveur et, au prochain rafraîchissement, le téléphone du client l'oublient).
async function deleteThreadAsTeam(recordId, who) {
  if (!isRecordId(recordId)) { const e = new Error('Discussion introuvable.'); e.status = 404; throw e; }
  let record;
  try { record = await at(`${enc(TABLE.nego)}/${recordId}`); }
  catch (error) { if (error.status === 404) { const e = new Error('Discussion introuvable : elle a peut-être déjà été supprimée.'); e.status = 404; throw e; } throw error; }
  const f = record.fields || {};
  const result = await purgeThread(record);
  dbg(`suppression par l'équipe (${who || '?'}) : ${f[N.ref] || recordId}`);
  return { ok: true, deleted: true, messages: result.messages, ordered: (f[N.order] || []).length > 0 };
}
// Client : supprime SA discussion (le secret = identifiant du navigateur + produit). Refusée si une commande est liée (historique conservé).
async function deleteThreadAsClient(thread, productId) {
  if (!isThreadId(thread) || !isKeyId(productId)) { const e = new Error('Discussion invalide.'); e.status = 400; throw e; }
  let record = await findThread(threadKey(thread, productId));
  if (!record && isRecordId(productId)) {                     // ancien fil (clé = navigateur seul) rattaché à ce produit
    const legacy = await findThread(thread);
    if (legacy && ((legacy.fields || {})[N.product] || [])[0] === productId) record = legacy;
  }
  if (!record) return { ok: true, deleted: false, absent: true };       // déjà supprimée côté serveur : le client nettoie chez lui
  if (((record.fields || {})[N.order] || []).length) {
    const e = new Error('Une commande a été passée avec ce prix négocié : cette discussion est conservée.'); e.status = 409; e.code = 'ordered'; throw e;
  }
  const result = await purgeThread(record);
  return { ok: true, deleted: true, messages: result.messages };
}

const getThread = (recordId) => cached(`thread:${recordId}`, () => getThreadFresh(recordId));
async function getThreadFresh(recordId) {
  if (!isRecordId(recordId)) { const e = new Error('Discussion introuvable.'); e.status = 404; throw e; }
  const record = await at(`${enc(TABLE.nego)}/${recordId}`);
  const f = record.fields || {};
  const threadId = f[N.thread] || '';
  const [messages, products, associates] = await Promise.all([
    threadId ? listAll(TABLE.msg, {
      filterByFormula: `ARRAYJOIN({${M.threadLookup}})='${escapeFormula(threadId)}'`,   // égalité exacte : un ancien fil ne mélange pas les fils par produit
      'sort[0][field]': M.at, 'sort[0][direction]': 'desc'                               // les plus récents d'abord : jamais tronqué du mauvais côté
    }, 200) : [],
    loadProducts().catch(() => []),
    loadAssociates().catch(() => [])
  ]);
  const productById = new Map(products.map(product => [product.id, product]));
  const associateById = new Map(associates.map(associate => [associate.id, associate]));
  const wholeBasket = isBasketKey(threadId);
  const product = wholeBasket ? null : productById.get((f[N.product] || [])[0]);
  // Panier entier : contenu relu à neuf (prix et planchers actuels) ; l'équipe voit ligne par ligne ce que le client négocie.
  let basket = null;
  if (wholeBasket) {
    const entries = parseCart(f[N.cartData]);
    const fresh = await freshBasket(entries).catch(error => { console.warn('[NEGO] Panier illisible :', error.message); return null; });
    if (fresh) {
      basket = {
        normal: fresh.normal, floor: fresh.floor, count: fresh.lines.length, units: fresh.lines.reduce((sum, line) => sum + line.qty, 0),
        lines: fresh.lines.map(line => ({ name: line.name, sku: line.sku, qty: line.qty, unit: line.price, sub: line.sub, floor: line.negotiable ? line.floor : null, fixed: !line.negotiable, offer: line.offer }))
      };
    }
  }
  const floor = wholeBasket ? (basket ? basket.floor : (Number(f[N.cartFloor]) || null)) : (product ? product.floor : null);
  const proposed = Number(f[N.proposed]) || null;
  const nVendor = messages.filter(item => selectName(item.fields?.[M.author]) === 'Vendeur').length;
  dbg(`getThread fiche=${recordId} fil=${threadId || '(vide)'} ${wholeBasket ? 'panier entier' : `produit=${product ? product.name : 'AUCUN'}`} messages client=${messages.length - nVendor} équipe=${nVendor}`);
  return {
    thread: {
      id: record.id, ref: f[N.ref] || '', name: f[N.name] || 'Client', status: selectName(f[N.status]) || STATUS.open,
      kind: wholeBasket ? 'basket' : (product ? 'article' : 'legacy'), basket,
      product: wholeBasket ? (f[N.productText] || 'Panier entier') : (product ? product.name : (f[N.productText] || '')), productId: product ? product.id : '', needsProduct: !wholeBasket && !product,
      shown: (wholeBasket ? (basket ? basket.normal : 0) : 0) || Number(f[N.shown]) || (product ? product.price : 0) || null, proposed, accepted: Number(f[N.accepted]) || null,
      floor, belowFloor: Boolean(proposed && floor !== null && proposed < floor),
      owner: (f[N.owner] || []).map(id => associateById.get(id)?.name).filter(Boolean).join(', '),
      code: f[N.code] || '', until: Date.parse(f[N.until]) || null, ordered: (f[N.order] || []).length > 0, notes: f[N.notes] || ''
    },
    messages: messages.map(item => {
      const m = item.fields || {};
      return {
        id: item.id, from: selectName(m[M.author]) === 'Vendeur' ? 'vendeur' : 'client', text: clean(m[M.text], 2000),
        ts: Date.parse(m[M.at] || item.createdTime) || 0, type: selectName(m[M.type]) || 'Texte', price: Number(m[M.price]) || null,
        by: (m[M.by] || []).map(id => associateById.get(id)?.name).filter(Boolean).join(', ')
      };
    }).sort((a, b) => a.ts - b.ts),
    products: wholeBasket || product ? [] : products.map(item => ({ id: item.id, name: item.name, price: item.price, floor: item.floor })),
    suggestion: wholeBasket || product ? '' : suggestProduct(products, [f[N.productText], ...messages.filter(item => selectName(item.fields?.[M.author]) !== 'Vendeur').map(item => item.fields?.[M.text])].filter(Boolean).join(' '))
  };
}

async function addVendorMessage(record, { text, type, price, offer, who }) {
  const f = record.fields || {};
  const associate = who ? await findAssociate(who) : null;
  const fields = {
    [M.ref]: makeMessageRef(f[N.ref] || makeThreadRef()), [M.nego]: [record.id], [M.author]: 'Vendeur', [M.type]: type,
    [M.text]: clean(text, 2000), [M.at]: new Date().toISOString(), [M.siteId]: `v-${hex(5).toLowerCase()}`,
    ...(associate ? { [M.by]: [associate.id] } : {}),
    ...(price ? { [M.price]: price } : {}),
    ...(offer ? { [M.code]: offer.code, [M.until]: offer.until, [M.offerProduct]: offer.product, [M.offerSku]: offer.sku } : {})
  };
  const created = await at(enc(TABLE.msg), 'POST', { typecast: true, records: [{ fields }] });
  return { associate, message: created.records?.[0] };
}

async function teamAction({ action, id, text, price, productId, who }) {
  if (!isRecordId(id)) { const e = new Error('Discussion introuvable.'); e.status = 404; throw e; }
  const record = await at(`${enc(TABLE.nego)}/${id}`);
  const f = record.fields || {};
  const body = clean(text, 2000);
  const patch = {};
  const status = selectName(f[N.status]);
  const claim = async associate => { if (associate && !(f[N.owner] || []).length) patch[N.owner] = [associate.id]; };

  if (action === 'claim') {
    const associate = await findAssociate(who);
    if (!associate) { const e = new Error('Ton prénom ne figure pas dans ASSOCIÉS : impossible de prendre en charge.'); e.status = 422; throw e; }
    await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id, fields: { [N.owner]: [associate.id] } }] });
    return { ok: true };
  }
  if (action === 'link') {                       // rattache un ancien fil sans produit à un produit du catalogue
    if ((f[N.product] || []).length) { const e = new Error('Cette discussion a déjà un produit.'); e.status = 409; throw e; }
    if (!isRecordId(productId)) { const e = new Error('Choisis le produit concerné.'); e.status = 422; throw e; }
    const product = await freshProduct(productId);
    await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id, fields: { [N.product]: [product.id], [N.productText]: product.name, ...(product.price ? { [N.shown]: product.price } : {}) } }] });
    return { ok: true, productId: product.id };
  }
  if (!body && action !== 'accept') { const e = new Error('Écris un message.'); e.status = 400; throw e; }

  if (action === 'reply') {
    const { associate } = await addVendorMessage(record, { text: body, type: 'Texte', who });
    await claim(associate);
  } else if (action === 'refuse') {
    const { associate } = await addVendorMessage(record, { text: body, type: 'Refus', who });
    patch[N.status] = STATUS.refused; await claim(associate);
  } else if (action === 'counter') {
    if (!(f[N.product] || []).length && !isBasketKey(f[N.thread])) { const e = new Error('Rattache d’abord le produit concerné à cette discussion.'); e.status = 422; throw e; }
    const value = Math.round(Number(price));
    if (!Number.isFinite(value) || value < 1) { const e = new Error('Indique le prix de ta contre-offre.'); e.status = 400; throw e; }
    if (!isBasketKey(f[N.thread]) && (await withOffers([await freshProduct(f[N.product][0])]))[0].offer) throw offerError();
    const { associate } = await addVendorMessage(record, { text: body, type: 'Contre-offre', price: value, who });
    patch[N.status] = STATUS.counter; await claim(associate);
  } else if (action === 'accept') {
    const value = Math.round(Number(price));
    if (!Number.isFinite(value) || value < 1) { const e = new Error('Indique le prix à accepter.'); e.status = 400; throw e; }
    if ((f[N.order] || []).length) { const e = new Error('Une commande a déjà été passée avec cette négociation.'); e.status = 409; throw e; }
    if (isBasketKey(f[N.thread])) {
      // Panier entier : le prix accepté est le TOTAL du panier. Plancher et total normal relus à neuf dans PRODUITS.
      const target = await acceptanceTarget(f, '');
      if (!target) { const e = new Error('Le contenu de ce panier est illisible : impossible d’accepter.'); e.status = 422; throw e; }
      if (value < target.floor) {
        const e = new Error(`Prix sous le plancher du panier (${money(target.floor)}) : impossible de l’accepter. Fais une contre-offre.`); e.status = 409; e.code = 'below-floor'; throw e;
      }
      if (value >= target.price) { const e = new Error(`Le prix accepté doit être inférieur au total normal du panier (${money(target.price)}).`); e.status = 422; throw e; }
      const code = makeOfferCode();
      const until = new Date(Date.now() + offerHours() * 3600 * 1000).toISOString();
      const delayNote = `Offre valable ${offerHours()} h à partir de maintenant.`;
      const message = body ? (body.includes(`${offerHours()} h`) ? body : `${body} ${delayNote}`) : `Prix global accepté : ${money(value)} pour tout le panier. ${delayNote} Appuyez sur « Commander à ce prix ».`;
      const { associate } = await addVendorMessage(record, { text: message, type: 'Acceptation', price: value, who, offer: { code, until, product: target.name, sku: '' } });
      Object.assign(patch, { [N.status]: STATUS.accepted, [N.accepted]: value, [N.code]: code, [N.until]: until, ...target.patch });
      await claim(associate);
    } else {
    const linked = (f[N.product] || [])[0] || (isRecordId(productId) ? productId : '');
    if (!linked) { const e = new Error('Choisis d’abord le produit concerné.'); e.status = 422; throw e; }
    const [product] = await withOffers([await freshProduct(linked)]);
    if (product.offer) throw offerError();
    // RÈGLE : jamais accepter un prix sous le plancher (même si la page est contournée).
    if (product.floor !== null && value < product.floor) {
      const e = new Error('Prix sous le prix plancher : impossible de l’accepter. Fais une contre-offre.'); e.status = 409; e.code = 'below-floor'; throw e;
    }
    if (product.price && value > product.price) { const e = new Error('Le prix accepté dépasse le prix affiché du produit.'); e.status = 422; throw e; }
    const code = makeOfferCode();
    const until = new Date(Date.now() + offerHours() * 3600 * 1000).toISOString();
    const delayNote = `Offre valable ${offerHours()} h à partir de maintenant.`;   // le client est toujours prévenu du délai
    const message = body ? (body.includes(`${offerHours()} h`) ? body : `${body} ${delayNote}`) : `Prix accepté : ${money(value)} pour ${product.name}. ${delayNote} Appuyez sur « Commander à ce prix ».`;
    const { associate } = await addVendorMessage(record, { text: message, type: 'Acceptation', price: value, who, offer: { code, until, product: product.name, sku: product.sku } });
    Object.assign(patch, { [N.status]: STATUS.accepted, [N.accepted]: value, [N.code]: code, [N.until]: until, [N.product]: [product.id], [N.shown]: product.price || undefined });
    if (!f[N.productText]) patch[N.productText] = product.name;
    await claim(associate);
    }
  } else {
    const e = new Error('Action inconnue.'); e.status = 400; throw e;
  }
  for (const key of Object.keys(patch)) if (patch[key] === undefined) delete patch[key];
  if (Object.keys(patch).length) await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id, fields: patch }] });
  return { ok: true, status: patch[N.status] || status, ...(patch[N.code] ? { code: patch[N.code], until: patch[N.until] } : {}) };
}

// ───────────────────────────── Commande au prix négocié (appelé par orders.js) ─────────────────────────────
// Retourne { price, threadId } si le code est valable pour CE produit, sinon { error }.
// Un prix accepté AVANT le début d'une offre reste dû jusqu'à son échéance ; orders.js retient le moins cher des deux.
async function verifyOffer(code, productId) {
  const wanted = clean(code, 40).toUpperCase();
  if (!/^NG[A-Z0-9]{6}$/.test(wanted)) return { error: 'Code de prix négocié invalide.' };
  const result = await at(`${enc(TABLE.nego)}?${listQuery({ maxRecords: 2, filterByFormula: `{${N.code}}='${escapeFormula(wanted)}'` })}`);
  const record = result.records?.[0];
  if (!record) return { error: 'Code de prix négocié introuvable.' };
  const f = record.fields || {};
  if (selectName(f[N.status]) !== STATUS.accepted) return { error: 'Ce prix négocié n’est plus valable.' };
  if (!(Date.parse(f[N.until]) > Date.now())) return { error: 'Ce prix négocié a expiré.' };
  if ((f[N.order] || []).length) return { error: 'Ce prix négocié a déjà été utilisé.' };
  if (isBasketKey(f[N.thread])) return { error: 'Ce prix négocié concerne tout le panier, pas un seul article.' };
  if (!(f[N.product] || []).includes(productId)) return { error: 'Ce prix négocié ne concerne pas ce produit.' };
  const price = Number(f[N.accepted]);
  if (!Number.isFinite(price) || price < 1) return { error: 'Prix négocié invalide.' };
  const product = await freshProduct(productId);
  if (product.floor !== null && price < product.floor) return { error: 'Ce prix négocié n’est plus valable.' };
  return { price: Math.min(price, product.price || price), threadId: record.id, ref: f[N.ref] || '', normal: product.price || price, productName: product.name };
}

// Commande au prix négocié d'un PANIER ENTIER (appelé par orders.js). `lines` = lignes déjà résolues { id, quantity } (un enregistrement produit
// par ligne). Le code n'est valable que pour le contenu EXACT négocié (mêmes produits, mêmes quantités). Retourne la remise de chaque
// produit (Map id -> FCFA, à écrire dans « Remise ligne (FCFA) ») ou { error }.
async function verifyBasketOffer(code, lines) {
  const wanted = clean(code, 40).toUpperCase();
  if (!/^NG[A-Z0-9]{6}$/.test(wanted)) return { error: 'Code de prix négocié invalide.' };
  const result = await at(`${enc(TABLE.nego)}?${listQuery({ maxRecords: 2, filterByFormula: `{${N.code}}='${escapeFormula(wanted)}'` })}`);
  const record = result.records?.[0];
  if (!record) return { error: 'Code de prix négocié introuvable.' };
  const f = record.fields || {};
  if (!isBasketKey(f[N.thread])) return { error: 'Ce code concerne un seul article, pas tout le panier.' };
  if (selectName(f[N.status]) !== STATUS.accepted) return { error: 'Ce prix négocié n’est plus valable.' };
  if (!(Date.parse(f[N.until]) > Date.now())) return { error: 'Ce prix négocié a expiré.' };
  if ((f[N.order] || []).length) return { error: 'Ce prix négocié a déjà été utilisé.' };
  const ordered = new Map();
  for (const line of lines) ordered.set(line.id, (ordered.get(line.id) || 0) + line.quantity);
  const negotiated = parseCart(f[N.cartData]);
  const same = negotiated.length > 0 && negotiated.length === ordered.size && negotiated.every(entry => ordered.get(entry.id) === entry.qty);
  if (!same) return { error: 'Votre panier n’est plus identique à celui qui a été négocié (articles ou quantités modifiés).' };
  const accepted = Number(f[N.accepted]);
  let fresh = await freshBasket(negotiated);
  if (!fresh) return { error: 'Le contenu de ce panier n’est plus disponible.' };
  // Prix global accepté avant le début d'une offre : il est contrôlé sur les prix normaux, sans l'offre.
  let withOffer = fresh.lines.some(line => line.offer);
  if (withOffer && (accepted < fresh.floor || accepted >= fresh.normal)) {
    fresh = buildBasket(await freshProducts(negotiated.map(entry => entry.id)), negotiated);
    withOffer = false;
    if (!fresh) return { error: 'Le contenu de ce panier n’est plus disponible.' };
  }
  if (!Number.isFinite(accepted) || accepted < 1 || accepted < fresh.floor) return { error: 'Ce prix négocié n’est plus valable.' };
  const discount = fresh.normal - accepted;
  if (discount <= 0) return { error: 'Les prix ont changé : ce prix négocié ne s’applique plus. Négocie à nouveau.' };
  const perProduct = distributeDiscount(fresh.lines, discount);
  if (!perProduct) return { error: 'Ce prix négocié n’est plus valable.' };
  // Les articles en offre gardent leur réduction : elle s'ajoute à la remise négociée sur les autres articles.
  for (const line of fresh.lines) if (line.offerSaving) perProduct.set(line.id, (perProduct.get(line.id) || 0) + line.offerSaving);
  return { threadId: record.id, ref: f[N.ref] || '', accepted, normal: fresh.normal, discount, perProduct, withOffer };
}
async function markOfferUsed(threadId, orderId, clientId) {
  const fields = { [N.order]: [orderId], ...(clientId ? { [N.client]: [clientId] } : {}) };
  await at(enc(TABLE.nego), 'PATCH', { typecast: true, records: [{ id: threadId, fields }] });
}

module.exports = {
  extractPrice, normalize, matchProduct, isThreadId, isRecordId,
  adminEnabled, checkPassword, issueSession, readSession, telegramSend,
  postClientMessage, clientPoll, clientSync, listThreads, getThread, clearReads, teamAction, deleteThreadAsTeam, deleteThreadAsClient, loadProducts, isNegotiable, loadAssociates,
  verifyOffer, verifyBasketOffer, markOfferUsed, STATUS,
  isBasketNegotiable, refusalReason, isBasketId, isKeyId, basketIdOf, distributeDiscount, buildBasket, resolveBasket
};
