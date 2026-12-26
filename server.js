'use strict';

require('dotenv').config();
const express = require('express');
const path = require('path');
const ordersFunction = require('./netlify/functions/orders');
const seo = require('./lib/seo');
const pages = require('./lib/pages');
// Une page est toujours revérifiée auprès du serveur : une nouvelle publication se voit dès l'actualisation.
const envoyer = (res, html) => { res.setHeader('Cache-Control', 'no-cache'); res.type('html').send(html); };

const app = express();
const PORT = Number(process.env.PORT || 3000);
// Render exige d'écouter sur 0.0.0.0 ; en local on reste sur 127.0.0.1.
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 20;
const requests = new Map();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader('Cache-Control', req.path.startsWith('/api/') ? 'no-store' : pages.cache(req.path, req.query.v));
  next();
});
// Les captures de preuve de paiement (images réduites) ont besoin d'une limite plus large que le reste.
const jsonSmall = express.json({ limit: '50kb', strict: true });
const jsonProof = express.json({ limit: '6mb', strict: true });
app.use((req, res, next) => (req.path === '/api/payment-proof' || (req.path === '/api/orders' && req.method === 'POST') ? next() : jsonSmall(req, res, next)));

function rateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const current = requests.get(key);
  if (!current || now - current.start >= WINDOW_MS) {
    requests.set(key, { start: now, count: 1 });
    return next();
  }
  current.count += 1;
  if (current.count > MAX_REQUESTS) {
    res.setHeader('Retry-After', String(Math.ceil((WINDOW_MS - (now - current.start)) / 1000)));
    return res.status(429).json({ error: 'Trop de tentatives. Attendez quelques minutes avant de réessayer.' });
  }
  next();
}

// Site d'essai de la page livreur (LIVREUR_DEMO=1, sans Airtable) : voir lib/livreur-demo.js.
const livreurDemo = require('./lib/livreur-demo');
if (livreurDemo.actif()) livreurDemo.installer(app);

async function runFunction(req, res, next) {
  try {
    const result = await ordersFunction.handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.body || '');
  } catch (error) {
    next(error);
  }
}

async function runDocuments(req, res, next) {
  try {
    const result = await require('./netlify/functions/documents').handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.isBase64Encoded ? Buffer.from(result.body || '', 'base64') : (result.body || ''));
  } catch (error) {
    next(error);
  }
}

// Bot comptable (deuxième bot Telegram) : même principe que /api/telegram, fonction netlify/functions/compta.js.
async function runCompta(req, res, next) {
  try {
    const result = await require('./netlify/functions/compta').handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.body || '');
  } catch (error) {
    next(error);
  }
}

// Bot livraison (quatrième bot Telegram) : même principe, fonction netlify/functions/livraison.js.
async function runLivraison(req, res, next) {
  try {
    const result = await require('./netlify/functions/livraison').handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.body || '');
  } catch (error) {
    next(error);
  }
}

// Bot admin (troisième bot Telegram) : même principe, fonction netlify/functions/admin.js.
async function runAdmin(req, res, next) {
  try {
    const result = await require('./netlify/functions/admin').handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.body || '');
  } catch (error) {
    next(error);
  }
}

// Négociation de prix : routes client (/api/negociation) et équipe (/api/negociation-admin), même principe que Netlify.
async function runNegociation(req, res, next) {
  try {
    const result = await require('./netlify/functions/negociation').handler({
      httpMethod: req.method,
      path: req.path,
      headers: req.headers,
      queryStringParameters: req.query,
      body: req.body === undefined ? undefined : JSON.stringify(req.body)
    });
    res.status(result.statusCode || 200);
    for (const [key, value] of Object.entries(result.headers || {})) res.setHeader(key, value);
    res.send(result.body || '');
  } catch (error) {
    next(error);
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.get('/api/products', runFunction);
app.get('/api/catalogue', runFunction);
app.get('/api/apercu-offres', runFunction); // offres préparées, visibles seulement avec la clé d'aperçu
app.get('/api/negociation', runNegociation);
app.post('/api/negociation', runNegociation);
app.post('/api/negociation-admin', runNegociation);
app.get('/negociations', (_req, res) => { res.setHeader('X-Robots-Tag', 'noindex'); envoyer(res, pages.lire('negociations.html')); });
app.get('/mon-espace', (_req, res) => { res.setHeader('X-Robots-Tag', 'noindex'); envoyer(res, pages.lire('mon-espace.html')); });
app.get('/suivi', (_req, res) => envoyer(res, pages.lire('suivi.html')));
// Référencement (lib/seo.js) : le serveur écrit titre, description et données produit avant d'envoyer la page.
async function loadProducts() {
  const result = await ordersFunction.handler({ httpMethod: 'GET', path: '/api/catalogue', headers: {} });
  if (result.statusCode !== 200) throw new Error('catalogue indisponible');
  return JSON.parse(result.body).products || [];
}
const home = (_req, res) => envoyer(res, seo.render('index.html', { ...seo.HOME, data: seo.STORE }));
app.get(['/', '/index.html'], home);
app.get('/blog', (_req, res) => envoyer(res, seo.render('blog.html', seo.BLOG)));
app.get('/offres', (_req, res) => envoyer(res, seo.render('offres.html', seo.OFFRES)));
app.get('/livraison-retours', (_req, res) => envoyer(res, seo.render('livraison-retours.html', seo.REGLES)));
app.get('/robots.txt', (_req, res) => res.type('text/plain').send(seo.robots()));
app.get('/sitemap.xml', async (_req, res) => {
  try { res.type('application/xml').send(seo.sitemap(await loadProducts())); }
  catch (error) { console.error('Sitemap indisponible:', error.message); res.status(503).send('Indisponible.'); }
});
app.get('/produit/:slug', async (req, res) => {
  const plain = () => envoyer(res, pages.lire('produit/dynamique.html'));
  try {
    const product = (await loadProducts()).find(p => p.slug === req.params.slug);
    if (!product) return plain();
    envoyer(res, seo.render('produit/dynamique.html', seo.productMeta(product)));
  } catch (error) { console.error('Fiche sans référencement:', error.message); plain(); }
});
// Adresse stable des photos : les liens Airtable expirent, Google et WhatsApp en ont besoin plus longtemps.
app.get('/image-produit/:slug', async (req, res) => {
  try {
    const product = (await loadProducts()).find(p => p.slug === req.params.slug);
    if (!product || !product.imageUrl) return res.status(404).send('Page introuvable.');
    res.redirect(302, product.imageUrl);
  } catch (error) { console.error('Photo indisponible:', error.message); res.status(503).send('Indisponible.'); }
});
app.post('/api/orders', rateLimit, jsonProof, runFunction); // la capture du paiement part avec la commande
app.post('/api/search', rateLimit, runFunction);
app.post('/api/track', rateLimit, runFunction);
app.post('/api/payment-proof', jsonProof, rateLimit, runFunction);
app.post('/api/telegram', runFunction);
app.post('/api/telegram-compta', runCompta);
app.post('/api/telegram-admin', runAdmin);
app.post('/api/telegram-livraison', runLivraison);
app.all('/api/orders', runFunction);
require('./lib/livreur')(app, rateLimit, livreurDemo.actif() ? () => livreurDemo.bot : undefined);
app.get('/livreur', (_req, res) => { res.setHeader('X-Robots-Tag', 'noindex'); envoyer(res, pages.lire('livreur.html')); });
// Facture + fiche de livraison en PDF : POST (appelé par Make) et GET (liens signés de l'e-mail).
app.post('/api/documents', runDocuments);
app.get('/api/documents', rateLimit, runDocuments);

// Ne pas exposer les sources serveur ni les fichiers de dépendances via le site statique.
app.get(['/server.js', '/package.json', '/package-lock.json', '/README.md', '/netlify/functions/orders.js', '/netlify/functions/documents.js', '/netlify/functions/documents-logo.js', '/netlify/functions/documents-polices.js', '/netlify/functions/compta.js', '/netlify/functions/admin.js', '/netlify/functions/livraison.js'], (_req, res) => res.status(404).send('Page introuvable.'));
app.get(/\.html$/, (req, res, next) => { const file = req.path.slice(1); return pages.existe(file) ? envoyer(res, pages.lire(file)) : next(); });
// Image de lancement : la voir demandée prouve qu'un téléphone a bien installé la nouvelle version de l'application.
app.get('/icon-lancement-1024.png', (req, _res, next) => { console.log('[APPLI] Image de lancement demandée par :', String(req.headers['user-agent'] || '').slice(0, 160)); next(); });
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', dotfiles: 'ignore' }));
app.use((req, res) => envoyer(res.status(404), pages.lire('404.html')));
app.use((error, _req, res, _next) => {
  if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse.' });
  if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'JSON invalide.' });
  console.error('Erreur serveur:', error.message);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

app.listen(PORT, HOST, () => {
  console.log(`NordShop : http://localhost:${PORT}`);
  console.log(`État du serveur : http://localhost:${PORT}/api/health`);
  if (!process.env.AIRTABLE_TOKEN) console.log('Mode catalogue/commande désactivé : configure AIRTABLE_TOKEN dans .env.');
});
