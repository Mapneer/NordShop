'use strict';
// API de la page /livreur. Variables : LIVREUR_PINS="Alifa:4821", LIVREUR_SECRET (long, aléatoire), ORS_API_KEY (facultatif, voir lib/itineraire.js).
const { createHmac } = require('crypto');
const { grouper, ordonner } = require('./tournee');
const { itineraire } = require('./itineraire');
const METHODES = ['Espèces', 'MTN MoMo', 'Orange Money'];
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const sign = v => createHmac('sha256', process.env.LIVREUR_SECRET || '').update(v).digest('base64url');
const pins = () => String(process.env.LIVREUR_PINS || '').split(',').map(x => x.split(':').map(s => s.trim())).filter(x => x[0] && x[1]);

module.exports = (app, limit, bot = () => require('../bots/NordShop_Livraison/bot-livraison.js').livreur) => {
  const route = (fn, auth = true) => async (req, res) => {
    try {
      if (!process.env.LIVREUR_SECRET) return res.status(503).json({ error: 'Page livreur non configurée.' });
      if (auth) {
        const [data, mac] = String(req.headers.authorization || '').replace('Bearer ', '').split('.');
        const s = data && mac === sign(data) && JSON.parse(Buffer.from(data, 'base64url'));
        if (!s || s.exp < Date.now() || !pins().some(p => same(p[0], s.name))) return res.status(401).json({ error: 'Reconnectez-vous.' });
        req.livreur = s.name;
      }
      await fn(req, res);
    } catch (error) { console.error('[LIVREUR]', error.message); res.status(502).json({ error: 'Service indisponible. Actualisez avant de recommencer.' }); }
  };
  const arrets = async (name, depart) => {
    const items = (await bot().loadDeliveryBoard()).items.filter(i => same(i.livreur, name) && !/retrait/i.test(i.reception) && ['En attente', 'En cours de livraison'].includes(i.delivStatus));
    // Un arrêt déjà en route reste le premier, même si le livreur passe près d'un autre client.
    const l = grouper(items); const enRoute = l.filter(a => a.commandes.every(c => c.orderStatus === 'En cours de livraison' && c.delivStatus === 'En cours de livraison'));
    enRoute.forEach(a => { a.enRoute = true; });
    const debut = ordonner(enRoute, depart); const dernier = debut.filter(a => a.lat !== null).at(-1);
    return [...debut, ...ordonner(l.filter(a => !a.enRoute), dernier || depart)];
  };
  const partir = async (b, a) => {
    for (const c of a.commandes) {
      if (c.orderStatus === 'En cours de livraison' && c.delivStatus === 'En cours de livraison') continue;
      const order = await b.airtable(`${b.TABLES.orders}/${c.orderId}?returnFieldsByFieldId=true`, 'GET');
      const delivery = await b.airtable(`${b.TABLES.deliveries}/${c.deliveryId}?returnFieldsByFieldId=true`, 'GET');
      if (!['En préparation', 'En cours de livraison'].includes(b.selectName(order.fields?.[b.F.orderStatus])) || !['En attente', 'En cours de livraison'].includes(b.selectName(delivery.fields?.[b.DELIVERY_STATUS_FIELD]))) throw new Error(`état modifié pour ${c.ref}`);
      await b.setOrderAndDeliveryInTransit(order, delivery, c.deliveryId);
    }
  };

  app.post('/api/livreur/login', limit, route((req, res) => {
    const found = pins().find(p => same(p[0], req.body?.name || '') && sign(p[1]) === sign(String(req.body?.pin || '')));
    if (!found) return res.status(401).json({ error: 'Nom ou code incorrect.' });
    const data = Buffer.from(JSON.stringify({ name: found[0], exp: Date.now() + 14 * 3600e3 })).toString('base64url');
    res.json({ token: `${data}.${sign(data)}` });
  }, false));

  app.get('/api/livreur/stops', route(async (req, res) => {
    const lat = parseFloat(req.query.lat); const lng = parseFloat(req.query.lng);
    const l = await arrets(req.livreur, Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null);
    res.json({ stops: l.map(a => ({ id: a.id, client: a.client, tel: a.tel, lat: a.lat, lng: a.lng, repere: a.repere, du: a.du, enRoute: Boolean(a.enRoute), articles: a.commandes.flatMap(c => c.articles || []) })) });
  }));

  // Trajet par les rues, étape par étape. legs: null = indisponible, la page relie alors les points en pointillés.
  app.post('/api/livreur/route', route(async (req, res) => {
    const points = (Array.isArray(req.body?.points) ? req.body.points : []).slice(0, 50)
      .filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90);
    res.json({ legs: points.length < 2 ? null : await itineraire(points) });
  }));

  const enCours = new Set();
  app.post('/api/livreur/action', route(async (req, res) => {
    const { id, action, amount, method } = req.body || {};
    if (enCours.has(id)) return res.status(409).json({ error: 'Déjà en cours.' });
    enCours.add(id);
    try {
      const b = bot(); const a = (await arrets(req.livreur)).find(x => x.commandes.some(c => c.orderId === id));
      if (!a) return res.status(409).json({ error: 'Arrêt déjà terminé ou retiré. Actualisez.' });
      if (action === 'go') { await partir(b, a); return res.json({ ok: true }); }
      if (action !== 'done' || !METHODES.includes(method)) return res.status(400).json({ error: 'Demande invalide.' });
      if (a.du === null || amount !== a.du) return res.status(409).json({ error: 'Montant différent : déclarez l’écart avec le bot Telegram.' });
      await partir(b, a);
      for (const c of a.commandes) {
        if (c.amountDue > 0) await b.airtable(`${b.TABLES.deliveries}/${c.deliveryId}`, 'PATCH', { fields: { [b.METHOD_FIELD]: method } });
        const r = await b.cloturerExact(0, c.orderId, c.amountDue, { role: 'staff', name: req.livreur, perms: new Set(['livraisons']) });
        if (!r.ok) return res.status(409).json({ error: `${c.ref} : ${r.reason}` });
      }
      res.json({ ok: true });
    } finally { enCours.delete(id); }
  }));
};
