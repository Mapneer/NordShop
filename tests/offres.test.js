'use strict';
// Black Friday et ventes flash : plancher, quantité limitée, une unité par commande. Airtable simulé.
const { test } = require('node:test');
const assert = require('node:assert');
Object.assign(process.env, { AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'appTEST0000000009', AIRTABLE_CACHE: 'off' });
const src = require('fs').readFileSync(require.resolve('../netlify/functions/orders.js'), 'utf8');
const id = name => new RegExp(`\\b${name}:\\s*'(fld\\w+)'`).exec(src)[1];
const FLOOR = /PRODUCT_FLOOR = '(\w+)'/.exec(src)[1];
const p = (n, price, floor) => ({ id: 'recPROD0000000' + n, createdTime: '2026-01-01T00:00:00Z', fields: {
  [id('productName')]: 'Produit ' + n, [id('productSku')]: 'SKU-' + n, [id('productSalePrice')]: price, [FLOOR]: floor, [id('productUnitCost')]: 500,
  [id('productNetStock')]: 20, [id('productActive')]: true, [id('productPublication')]: 'Publié' } });
const PRODUCTS = [p('001', 1000, 850), p('002', 3000, 2550), p('003', 3000, 1000)];
const later = new Date(Date.now() + 36e5).toISOString();
const offer = (n, type, prod, price, extra = {}) => ({ id: 'recOFFR0000000' + n, fields: {
  fldT9fDzNLtbebAGy: 'Offre ' + n, fldWETDaKaV2ZsuFr: type, fld8FNS1a3AHtFj9i: [prod], fld0cFa7vfJg0KA42: price, fldQ2ynRAYCEgC2xw: later, fldDcEuaOy6gPdzx9: true, ...extra } });
const FLASH = offer('001', 'Vente flash', PRODUCTS[0].id, 50, { fldfEbduhZV7OAMmj: 2, fldfIlbisS9JVO4UO: true });
const OFFERS = [FLASH, offer('002', 'Black Friday', PRODUCTS[1].id, 1500), offer('003', 'Black Friday', PRODUCTS[2].id, 1500)];
let created = 0;
global.fetch = async (url, options = {}) => {
  const ok = data => ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) });
  if (!String(url).startsWith('https://api.airtable.com/')) return ok({ ok: true, result: {} });
  const u = new URL(url), [table, rec] = u.pathname.split('/').slice(3), body = options.body ? JSON.parse(options.body) : null;
  if (options.method === 'PATCH') { if (rec === FLASH.id) Object.assign(FLASH.fields, body.fields); return ok({ id: rec, fields: {} }); }
  if (options.method === 'POST') return ok({ records: (body.records || [body]).map(r => ({ id: 'recNEW' + String(++created).padStart(11, '0'), fields: r.fields })) });
  if (table === 'tblr6EWQepfmxbacn') return ok(rec ? JSON.parse(JSON.stringify(FLASH)) : { records: JSON.parse(JSON.stringify(OFFERS)) });
  if (table === 'tblaEnSAiYuXENghf') { const q = /SKU-\d+/.exec(u.searchParams.get('filterByFormula') || ''); return ok({ records: q ? PRODUCTS.filter(r => r.fields[id('productSku')] === q[0]) : PRODUCTS }); }
  return ok(rec ? { id: rec, fields: { [id('deliveryFee')]: 500, [id('orderTotal')]: 550 } } : { records: [] });
};
const { handler } = require('../netlify/functions/orders');
const catalogue = async (path = '/api/catalogue', q = {}) => { const r = await handler({ httpMethod: 'GET', path, headers: {}, queryStringParameters: q }); return { status: r.statusCode, body: JSON.parse(r.body), raw: r.body }; };
const CAPTURE = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4]).toString('base64');
const order = async (quantity, expectedSubtotal, proof = CAPTURE) => {
  const r = await handler({ httpMethod: 'POST', path: '/api/orders', headers: { 'idempotency-key': require('crypto').randomUUID() }, body: JSON.stringify({
    name: 'Test', phone: '690000000', city: 'Garoua', address: 'Test', reception: 'Livraison à domicile', payment: 'Paiement à la livraison', items: [{ name: 'Produit 001', sku: 'SKU-001', quantity }], expectedSubtotal, proof, requestKey: require('crypto').randomUUID(), idempotencyKey: require('crypto').randomUUID() }) });
  return { status: r.statusCode, body: JSON.parse(r.body) };
};

test('Offres : le plancher protège, sauf case cochée ; rien de confidentiel ne part au navigateur', async () => {
  const { body, raw } = await catalogue();
  const by = Object.fromEntries(body.products.map(x => [x.name, x]));
  assert.deepEqual([by['Produit 001'].price, by['Produit 001'].deal, by['Produit 001'].stock, by['Produit 001'].dealLeft], [50, 'flash', 1, 2]);
  assert.equal(by['Produit 002'].price, 3000);          // 1 500 < plancher 2 550
  assert.equal(by['Produit 003'].price, 1500);
  assert.ok(!/floor|plancher|cost|2550|pending/i.test(raw));
});
test('Offres : aperçu refusé sans la bonne clé', async () => {
  assert.equal((await catalogue('/api/apercu-offres')).status, 404);
  assert.equal((await catalogue('/api/apercu-offres', { cle: 'x' })).status, 404);
});
test('Commande refusée sans capture du paiement, ou avec un fichier qui n’est pas une image', async () => {
  const before = created;
  const none = await order(1, 50, '');
  assert.deepEqual([none.status, none.body.proofRequired], [422, true]);
  assert.equal((await order(1, 50, Buffer.from('bonjour').toString('base64'))).status, 400);
  assert.equal(created, before);   // rien n'a été créé dans Airtable
});
test('Vente flash : 1 par commande, puis retour au prix normal quand tout est vendu', async () => {
  const two = await order(2, 100);
  assert.equal(two.status, 409); assert.match(two.body.error, /une seule unité/);
  const first = await order(1, 50);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.proofReceived, true);
  const both = await Promise.all([order(1, 50), order(1, 50)]);   // un seul article reste
  assert.deepEqual(both.map(r => r.status).sort(), [201, 409]);
  assert.equal(FLASH.fields.fldlVzcyvoaYKYdRd, 2);
  assert.equal((await catalogue()).body.products[0].price, 1000);
  assert.equal((await order(1, 50)).status, 409);
});
