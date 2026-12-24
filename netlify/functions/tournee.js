'use strict';
// Page équipe « Ma tournée » (/tournee) : livraisons à faire, en lecture seule. Départs et encaissements restent dans le bot Livraison.
// Mot de passe : TOURNEE_PASSWORD (facultatif, réservé aux livreurs) ou celui de l'équipe (NEGO_ADMIN_PASSWORD).
// Une session « tournée » n'ouvre pas la page des négociations ; une session des négociations ouvre la tournée.
const { createHmac, createHash, timingSafeEqual } = require('node:crypto');
const nego = require('../../lib/negociation');
const { arretsTournee } = require('../../lib/carte-livraisons');

const DUREE_MS = 16 * 3600 * 1000; // une journée de travail
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const egal = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const cle = () => `tournee|${process.env.TOURNEE_PASSWORD || ''}|${process.env.NEGO_ADMIN_PASSWORD || ''}|${process.env.AIRTABLE_TOKEN || ''}`;
const signer = corps => createHmac('sha256', cle()).update(corps).digest('base64url');
const configuree = () => Boolean(process.env.TOURNEE_PASSWORD || process.env.NEGO_ADMIN_PASSWORD);
const bonMotDePasse = mdp => Boolean(mdp) && ((process.env.TOURNEE_PASSWORD && egal(mdp, process.env.TOURNEE_PASSWORD)) || nego.checkPassword(mdp));

function creerSession(who) {
  const corps = Buffer.from(JSON.stringify({ w: who, e: Date.now() + DUREE_MS })).toString('base64url');
  return `${corps}.${signer(corps)}`;
}
function lireSession(jeton) {
  const [corps, signature] = String(jeton || '').split('.');
  if (corps && signature && egal(signature, signer(corps))) {
    try { const d = JSON.parse(Buffer.from(corps, 'base64url').toString('utf8')); if (d.e > Date.now()) return { who: String(d.w), equipe: false }; } catch { /* jeton illisible */ }
  }
  const s = nego.readSession(jeton);
  return s ? { who: s.who, equipe: true } : null;
}

const compteurs = new Map();
function limite(k, max, ms) {
  const now = Date.now(); const c = compteurs.get(k);
  if (!c || now - c.t > ms) { if (compteurs.size > 2000) compteurs.clear(); compteurs.set(k, { t: now, n: 1 }); return false; }
  c.n += 1; return c.n > max;
}

exports.handler = async event => {
  if (event.httpMethod !== 'POST') return json(405, { ok: false, error: 'Méthode non autorisée.' });
  if (!configuree()) return json(503, { ok: false, error: 'Page équipe non configurée.' });
  let body;
  try { body = JSON.parse(event.body || '{}') || {}; } catch { return json(400, { ok: false, error: 'Requête invalide.' }); }
  const h = event.headers || {};
  const ip = String(h['x-forwarded-for'] || '').split(',')[0].trim() || 'inconnue';

  if (body.action === 'login') {
    if (limite(`login:${ip}`, 8, 15 * 60000) || limite('login:tous', 60, 15 * 60000)) return json(429, { ok: false, error: 'Trop de tentatives. Attends quelques minutes.' });
    const who = String(body.who || '').trim().slice(0, 60);
    if (!who) return json(400, { ok: false, error: 'Indique ton prénom.' });
    if (!bonMotDePasse(body.password)) return json(401, { ok: false, error: 'Mot de passe incorrect.' });
    compteurs.delete(`login:${ip}`); // seuls les échecs comptent : les livreurs partagent souvent la même adresse réseau
    return json(200, { ok: true, who, token: creerSession(who) });
  }
  const session = lireSession(String(h.authorization || '').replace(/^Bearer\s+/i, ''));
  if (!session) return json(401, { ok: false, code: 'auth', error: 'Session expirée : reconnecte-toi.' });
  if (body.action === 'chemin') {
    if (limite(`chemin:${session.who}`, 90, 3600000)) return json(429, { ok: false, error: 'Trop de calculs de chemin. Attends un instant.' });
    try { return json(200, { ok: true, ...(await require('../../lib/itineraire').calculer(body.de, body.vers, body.mode)) }); }
    catch (error) {
      console.error('[TOURNEE] Chemin :', error.message);
      return json(error.code ? 422 : 502, { ok: false, error: error.code ? error.message : 'Calcul du chemin indisponible pour le moment.' });
    }
  }
  if (body.action !== 'liste') return json(400, { ok: false, error: 'Action inconnue.' });
  if (limite(`liste:${session.who}`, 120, 3600000)) return json(429, { ok: false, error: 'Trop de demandes. Attends un instant.' });
  try {
    const { tournee } = require('../../bots/NordShop_Livraison/bot-livraison.js');
    if (body.fresh === true) tournee.clearCache();
    const [items, bot] = await Promise.all([tournee.loadDeliveryStops({ role: 'owner', name: '' }), tournee.getBotUrl()]);
    return json(200, { ok: true, who: session.who, equipe: session.equipe, bot, at: Date.now(), arrets: arretsTournee(items) });
  } catch (error) {
    console.error('[TOURNEE]', error.message);
    return json(502, { ok: false, error: 'Livraisons indisponibles pour le moment. Réessaie dans un instant.' });
  }
};
