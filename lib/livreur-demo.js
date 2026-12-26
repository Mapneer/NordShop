'use strict';
// Site d'essai de la page /livreur : livraisons inventées, gardées en mémoire. Rien n'est lu ni écrit dans Airtable ou Telegram.
// Actif seulement si LIVREUR_DEMO=1 ET sans AIRTABLE_TOKEN : la vraie boutique ne peut donc jamais l'afficher.
const actif = () => process.env.LIVREUR_DEMO === '1' && !process.env.AIRTABLE_TOKEN;
const F = { orderStatus: 'statut' }; const DELIVERY_STATUS_FIELD = 'statut'; const METHOD_FIELD = 'moyen';
const TABLES = { orders: 'commandes', deliveries: 'fiches' };
const CLIENTS = [ // client, latitude, longitude, repère, [[article, montant à encaisser], …] ; plusieurs lignes = commandes regroupées
  ['Client Essai A', 9.3012, 13.3921, 'Près du marché', [['Crème × 1', 5500]]],
  ['Client Essai B', 9.3121, 13.3624, 'Portail bleu', [['Parfum 50 ml × 1', 5500], ['Masque × 1', 1500]]],
  ['Client Essai C', 9.3140, 13.4087, 'Face à l’école', [['Jauge de contour × 1', 0]]],
  ['Client Essai D', 9.3290, 13.3870, 'Derrière la pharmacie', [['Parfum 50 ml × 2', 14000]]],
  ['Client Essai E', null, null, 'Carrefour (sans position)', [['Masque × 2', 2000]]]
];
let items = []; let finiDepuis = 0;
function remplir() {
  let n = 0; finiDepuis = 0;
  items = CLIENTS.flatMap(([client, lat, lng, repere, commandes], i) => commandes.map(([article, amountDue]) => ({
    orderId: `demo-c${n += 1}`, deliveryId: `demo-f${i + 1}`, ref: `ESSAI-${n}`, client, phone: `60000000${i + 1}`, livreur: 'Test', reception: '',
    address: lat === null ? repere : `GPS : https://www.google.com/maps?q=${lat},${lng} (±20 m)\n${repere}`, gps: '', articles: [article], amountDue,
    orderStatus: 'En préparation', delivStatus: 'En attente'
  })));
}
remplir();
const bot = {
  F, TABLES, DELIVERY_STATUS_FIELD, METHOD_FIELD, selectName: v => v || '',
  async loadDeliveryBoard() {
    if (items.every(i => i.delivStatus === 'Reçu par le client')) { // tout est livré : la liste revient après une minute
      finiDepuis = finiDepuis || Date.now();
      if (Date.now() - finiDepuis > 60000) remplir();
    }
    return { items: structuredClone(items) };
  },
  async airtable(chemin, methode) {
    const [table, id] = chemin.split('?')[0].split('/');
    const item = items.find(i => (table === TABLES.orders ? i.orderId : i.deliveryId) === id);
    if (!item) throw new Error('introuvable');
    return methode === 'GET' ? { id, fields: { statut: table === TABLES.orders ? item.orderStatus : item.delivStatus } } : { id };
  },
  async setOrderAndDeliveryInTransit(order, _delivery, deliveryId) {
    for (const i of items) { if (i.orderId === order.id) i.orderStatus = 'En cours de livraison'; if (i.deliveryId === deliveryId) i.delivStatus = 'En cours de livraison'; }
  },
  async cloturerExact(_chat, orderId, montant) {
    const item = items.find(i => i.orderId === orderId);
    if (!item || item.amountDue !== montant) return { ok: false, reason: 'montant différent' };
    item.orderStatus = 'Terminée';
    const fiche = items.filter(i => i.deliveryId === item.deliveryId);
    if (fiche.every(i => i.orderStatus === 'Terminée')) fiche.forEach(i => { i.delivStatus = 'Reçu par le client'; });
    return { ok: true };
  }
};
const BANDEAU = '<p style="margin:0;padding:7px 16px;background:#1e1b18;color:#fff;font-size:13px">Essai : livraisons inventées. Nom : <b>Test</b>, code : <b>1234</b></p>';
// À appeler avant les routes : seule la page livreur est servie, jamais une copie de la boutique.
function installer(app) {
  process.env.LIVREUR_PINS = process.env.LIVREUR_PINS || 'Test:1234';
  process.env.LIVREUR_SECRET = process.env.LIVREUR_SECRET || require('crypto').randomBytes(32).toString('hex');
  app.use((req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (req.path === '/robots.txt') return res.type('text/plain').send('User-agent: *\nDisallow: /\n');
    if (req.path === '/livreur') return res.setHeader('Cache-Control', 'no-cache').type('html').send(require('./pages').lire('livreur.html').replace('<body>', `<body>${BANDEAU}`));
    if (req.path === '/api/health' || req.path.startsWith('/api/livreur/') || /^\/(favicon\.svg|fonts\/poppins-\d+\.woff|css\/(livreur|police)\.css|js\/livreur(-style)?\.js|geo\/hors-cameroun\.json)$/.test(req.path)) return next();
    return res.redirect(302, '/livreur');
  });
}
module.exports = { actif, installer, bot };
