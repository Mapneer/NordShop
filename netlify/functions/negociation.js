'use strict';

// NordShop — négociation de prix.
//   Client  : POST /api/negociation { action:'delete', thread, productId } supprime SA discussion (refusée si une commande est liée)
//   Client  : POST /api/negociation  { thread, sku?, productId?, product?, text, name?, id }  -> { ok, id, productId, offer?, reply? }
//             (anciens clients : `product` = nom exact du produit ; nouveaux : `productId` ou `sku`)
//   Panier entier : même POST avec `basket: [{ productId?, sku?, name?, qty }]` (+ `basketId`) à la place du produit -> { …, productId: 'G…', kind: 'basket' }
//   GET ?negotiable=recA  ou  ?negotiable=recA,recB,…  : le produit (ou, pour une liste, au moins un des produits du panier) est-il négociable ? (oui/non)
//   GET ?thread=ID&productId=recXXXX : réponses de l'équipe pour CE produit (sondage léger).
//   GET ?sync=1&thread=ID            : toutes les discussions de ce navigateur, messages client + équipe, état (statut, offre, commande).
//   Équipe  : POST /api/negociation-admin  { action, … }  (page /negociations, mot de passe NEGO_ADMIN_PASSWORD)
//             actions : login, me, threads, thread, reply, counter, accept, refuse, claim, delete,
//             link (rattacher un ancien fil « Ancien fil » à un produit)
// La logique est dans lib/negociation.js. Variables : voir docs/NEGOCIATION.md.

const nego = require('../../lib/negociation');

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(body)
});

// Limiteurs en mémoire (valables tant que l'instance reste chaude ; la limite par fil est aussi dans lib/negociation.js).
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter(time => now - time < windowMs);
  if (recent.length >= max) { hits.set(key, recent); return true; }
  recent.push(now); hits.set(key, recent);
  if (hits.size > 1000) hits.delete(hits.keys().next().value);
  return false;
}
const clientIp = event => String(event.headers?.['x-nf-client-connection-ip'] || event.headers?.['x-forwarded-for'] || event.headers?.['client-ip'] || 'local').split(',')[0].trim();
const header = (event, name) => {
  const headers = event.headers || {};
  const key = Object.keys(headers).find(item => item.toLowerCase() === name);
  return key ? String(headers[key]) : '';
};

function fail(error, fallback) {
  const message = String(error?.message || '');
  if (message.startsWith('Airtable')) {
    console.error('[NEGO]', message);
    return json(error.status === 503 ? 503 : 502, { ok: false, error: fallback || 'Service momentanément indisponible. Réessayez dans un instant.' });
  }
  const status = [400, 404, 409, 422, 429].includes(error?.status) ? error.status : 500;
  if (status === 500) console.error('[NEGO]', error);
  return json(status, { ok: false, error: status === 500 ? 'Erreur interne.' : message, ...(error?.code ? { code: error.code } : {}) });
}

async function handleClient(event, method) {
  if (method === 'GET') {
    if (event.queryStringParameters?.negotiable) {      // ce produit (ou ce panier) accepte-t-il la négociation ? (jamais de liste complète)
      if (limited(`chk:${clientIp(event)}`, 60, 10 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de demandes. Réessayez dans quelques minutes.' });
      const wanted = String(event.queryStringParameters.negotiable);
      try {
        const negotiable = wanted.includes(',') ? await nego.isBasketNegotiable(wanted.split(',')) : await nego.isNegotiable(wanted);
        const reason = negotiable ? '' : await nego.refusalReason(wanted.split(','));
        return json(200, { ok: true, negotiable, ...(reason ? { reason } : {}) });
      } catch (error) { return fail(error); }
    }
    const thread = String(event.queryStringParameters?.thread || '');
    if (event.queryStringParameters?.sync) {            // historique complet (client + équipe) de ce navigateur : au chargement / à l'ouverture de « Mes négociations »
      if (limited(`sync:${clientIp(event)}`, 60, 10 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de demandes. Réessayez dans quelques minutes.' });
      try { return json(200, await nego.clientSync(thread)); } catch (error) { return fail(error); }
    }
    if (!nego.isThreadId(thread)) return json(200, { ok: true, messages: [] });
    try { return json(200, await nego.clientPoll(thread, String(event.queryStringParameters?.productId || ''))); } catch (error) { return fail(error); }
  }
  if (method !== 'POST') return json(405, { ok: false, error: 'Méthode non autorisée.' });
  if (limited(`ip:${clientIp(event)}`, 80, 10 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de messages en peu de temps. Réessayez dans quelques minutes.' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'Message invalide.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json(400, { ok: false, error: 'Message invalide.' });
  if (body.website) return json(200, { ok: true, id: 'ignored' });       // piège anti-robot (champ caché)
  if (body.action === 'delete') {                                           // le client supprime SA discussion
    if (limited(`del:${clientIp(event)}`, 30, 10 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de demandes. Réessayez dans quelques minutes.' });
    try { return json(200, await nego.deleteThreadAsClient(String(body.thread || ''), String(body.productId || ''))); }
    catch (error) { return fail(error, 'Suppression impossible pour le moment. Réessayez dans un instant.'); }
  }
  try {
    return json(200, await nego.postClientMessage({
      thread: body.thread, name: body.name, product: body.product, sku: body.sku, productId: body.productId,
      basket: body.basket, basketId: typeof body.basketId === 'string' ? body.basketId : '',
      text: body.text, id: body.id, acceptCounter: body.acceptCounter === true
    }));
  } catch (error) {
    return fail(error, 'Votre message n’a pas pu être envoyé. Réessayez dans un instant.');
  }
}

async function handleAdmin(event, method) {
  if (method !== 'POST') return json(405, { ok: false, error: 'Méthode non autorisée.' });
  if (!nego.adminEnabled()) return json(503, { ok: false, error: 'Page équipe non configurée : ajoute NEGO_ADMIN_PASSWORD dans les variables du serveur.' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { ok: false, error: 'Requête invalide.' }); }
  const action = String(body?.action || '');

  if (action === 'login') {
    if (limited(`login:${clientIp(event)}`, 8, 15 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de tentatives. Attendez quelques minutes.' });
    const who = String(body.who || '').trim().slice(0, 60);
    if (!who) return json(400, { ok: false, error: 'Indiquez votre prénom.' });
    if (!nego.checkPassword(body.password)) return json(401, { ok: false, error: 'Mot de passe incorrect.' });
    return json(200, { ok: true, who, token: nego.issueSession(who) });
  }

  const session = nego.readSession(header(event, 'authorization').replace(/^Bearer\s+/i, ''));
  if (!session) return json(401, { ok: false, error: 'Session expirée : reconnectez-vous.', code: 'auth' });
  if (limited(`team:${session.who}`, 600, 60 * 60 * 1000)) return json(429, { ok: false, error: 'Trop de requêtes. Attendez un instant.' });

  try {
    if (body.fresh === true) nego.clearReads();
    if (action === 'me') return json(200, { ok: true, who: session.who });
    if (action === 'threads') return json(200, { ok: true, who: session.who, threads: await nego.listThreads() });
    if (action === 'thread') return json(200, { ok: true, ...(await nego.getThread(String(body.id || ''))) });
    if (action === 'delete') return json(200, await nego.deleteThreadAsTeam(String(body.id || ''), session.who));
    if (['reply', 'counter', 'accept', 'refuse', 'claim', 'link'].includes(action)) {
      return json(200, await nego.teamAction({ action, id: String(body.id || ''), text: body.text, price: body.price, productId: body.productId, who: session.who }));
    }
    return json(400, { ok: false, error: 'Action inconnue.' });
  } catch (error) {
    if (error?.status === 429 && String(error.message).startsWith('Airtable')) {
      console.error('[NEGO]', error.message);
      return json(429, { ok: false, error: 'Limite de requêtes Airtable atteinte : vérifie le quota de l’espace de travail.', code: 'airtable-quota' });
    }
    return fail(error);
  }
}

exports.handler = async event => {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  if (method === 'OPTIONS') return { statusCode: 204, headers: { Allow: 'GET, POST, OPTIONS' }, body: '' };
  const path = String(event.path || '');
  const isAdmin = path.endsWith('/negociation-admin') || event.queryStringParameters?.resource === 'admin';
  return isAdmin ? handleAdmin(event, method) : handleClient(event, method);
};
