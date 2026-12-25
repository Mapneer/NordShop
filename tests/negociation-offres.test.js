'use strict';
// Un article en offre ne se négocie pas (article seul, panier entier, contre-offre, commande). Airtable simulé.
const { test } = require('node:test');
const assert = require('node:assert');
for (const key of Object.keys(process.env)) if (/^(TELEGRAM|MAKE)/.test(key)) delete process.env[key];
Object.assign(process.env, { AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'appTEST0000000010', AIRTABLE_CACHE_OFF: '1', NEGO_START_HOUR: '0', NEGO_DEBUG: '0' });
const P = n => 'recPROD0000000' + n;
const src = require('fs').readFileSync(require.resolve('../netlify/functions/orders.js'), 'utf8');
const id = name => new RegExp(`\\b${name}:\\s*'(fld\\w+)'`).exec(src)[1];
const FLOOR = /PRODUCT_FLOOR = '(\w+)'/.exec(src)[1];
const LIST = [['001', 1000, 500], ['002', 2000, 1000], ['003', 3000, 1500], ['004', 4000, 2000], ['005', 5000, 2500]];
// Les deux modules lisent PRODUITS par nom de champ (négociation) ou par identifiant (commandes) : on fournit les deux.
const PRODUCTS = LIST.map(([n, price, floor]) => ({ id: P(n), fields: {
  'Nom du produit': 'Produit ' + n, 'Prix de vente (FCFA)': price, 'SKU / Référence': 'SKU-' + n, 'Prix plancher (FCFA)': floor,
  [id('productSalePrice')]: price, [FLOOR]: floor } }));
const later = new Date(Date.now() + 36e5).toISOString();
const offer = (n, type, products, extra) => ({ id: 'recOFFR0000000' + n, fields: { fldT9fDzNLtbebAGy: 'O' + n, fldWETDaKaV2ZsuFr: type, fld8FNS1a3AHtFj9i: products, fldQ2ynRAYCEgC2xw: later, fldDcEuaOy6gPdzx9: true, ...extra } });
let OFFERS = [];
const ALL = [
  offer('001', 'Vente flash', [P('001')], { fld0cFa7vfJg0KA42: 50, fldfIlbisS9JVO4UO: true }),
  offer('002', 'Black Friday', [P('002')], { fld0cFa7vfJg0KA42: 1200 }),
  offer('003', 'Prix promo', [P('003')], { fld0cFa7vfJg0KA42: 2500 }),
  offer('004', 'Livraison offerte', [], { fld0ueLOc3vHjUMyU: 9000 })
];
let threads = [], writes = 0;
global.fetch = async (url, options = {}) => {
  const ok = data => ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) });
  const u = new URL(url), [table, rec] = decodeURIComponent(u.pathname).split('/').slice(3), body = options.body ? JSON.parse(options.body) : null;
  if (options.method && options.method !== 'GET') { writes += 1; return ok({ records: body.records.map((r, i) => ({ id: 'recNEW0000000000' + i, fields: r.fields })) }); }
  if (table === 'tblr6EWQepfmxbacn') return ok({ records: OFFERS });
  if (/PRODUITS|tblaEnSAiYuXENghf/.test(table)) return ok(rec ? PRODUCTS.find(p => p.id === rec) : { records: PRODUCTS });
  if (/COMMANDE/.test(table)) return ok({ records: [] });
  return ok(rec ? threads.find(t => t.id === rec) : { records: (u.searchParams.get('filterByFormula') || '').includes('NG') ? threads : [] });
};
const nego = require('../lib/negociation');
let browser = 0;
const ask = extra => nego.postClientMessage({ thread: 'nav' + String(++browser).padStart(8, '0'), text: 'Je propose 900 FCFA', ...extra });

test('Article en offre (flash, Black Friday, prix réduit) : négociation refusée, rien n’est enregistré', async () => {
  OFFERS = ALL;
  for (const n of ['001', '002', '003']) {
    assert.equal(await nego.isNegotiable(P(n)), false);
    assert.equal(await nego.refusalReason([P(n)]), 'offer');
    await assert.rejects(ask({ productId: P(n) }), { status: 422, code: 'on-offer' });
  }
  assert.equal(writes, 0);
  assert.equal(await nego.isNegotiable(P('004')), true);   // la livraison offerte pour tous ne bloque rien
  assert.equal((await ask({ productId: P('004') })).ok, true);
});
test('Lot : ses articles ne se négocient pas ; tout redevient négociable à la fin de l’offre', async () => {
  OFFERS = [offer('005', 'Lot', [P('004'), P('005')], { fld0cFa7vfJg0KA42: 7000 })];
  assert.equal(await nego.isNegotiable(P('004')), false);
  assert.equal(await nego.isNegotiable(P('001')), true);
  OFFERS = [];
  assert.equal(await nego.isNegotiable(P('004')), true);
});
test('Panier entier : l’article en offre garde son prix, seuls les autres baissent', async () => {
  OFFERS = ALL;
  assert.equal(await nego.isBasketNegotiable([P('001'), P('002')]), false);
  await assert.rejects(ask({ basket: [{ productId: P('001'), qty: 1 }, { productId: P('002'), qty: 1 }] }), { code: 'on-offer' });
  assert.equal((await ask({ basket: [{ productId: P('002'), qty: 2 }, { productId: P('004'), qty: 1 }] })).kind, 'basket');
  // 2 × 1200 (offre) + 4000 = 6400 ; accepté 5400 : 1000 de remise sur le seul Produit 004.
  const cle = nego.basketIdOf([{ id: P('002'), qty: 2 }, { id: P('004'), qty: 1 }]);
  const src2 = require('fs').readFileSync(require.resolve('../lib/negociation.js'), 'utf8');
  const N = Function('return ' + /const N = (\{[\s\S]*?\});/.exec(src2)[1])();
  const fil = price => [{ id: 'recNEGO0000000001', fields: { [N.thread]: 'nav_' + cle, [N.status]: 'Acceptée', [N.until]: later, [N.accepted]: price, [N.code]: 'NGABCDEF',
    [N.cartData]: JSON.stringify({ v: 1, lines: [{ p: P('002'), q: 2 }, { p: P('004'), q: 1 }] }) } }];
  const lines = [{ id: P('002'), quantity: 2 }, { id: P('004'), quantity: 1 }];
  threads = fil(5400);
  const r = await nego.verifyBasketOffer('NGABCDEF', lines);
  assert.equal(r.error, undefined);
  assert.deepEqual([r.accepted, r.withOffer, r.perProduct.get(P('002')), r.perProduct.get(P('004'))], [5400, true, 1600, 1000]);
  assert.equal(8000 - 1600 - 1000, r.accepted);            // lignes au prix normal − remises = prix accepté
  threads = fil(4200);                                      // accepté avant l'offre (plancher normal 4000) : toujours honoré
  const avant = await nego.verifyBasketOffer('NGABCDEF', lines);
  assert.deepEqual([avant.accepted, avant.withOffer], [4200, false]);
  assert.equal([...avant.perProduct.values()].reduce((a, b) => a + b, 0), 3800);
});
test('Équipe : ni contre-offre ni acceptation sur un article en offre', async () => {
  OFFERS = ALL;
  const src2 = require('fs').readFileSync(require.resolve('../lib/negociation.js'), 'utf8');
  const N = Function('return ' + /const N = (\{[\s\S]*?\});/.exec(src2)[1])();
  threads = [{ id: 'recNEGO0000000001', fields: { [N.thread]: 'nav_' + P('002'), [N.product]: [P('002')], [N.status]: 'Ouverte' } }];
  for (const action of ['counter', 'accept']) await assert.rejects(nego.teamAction({ action, id: 'recNEGO0000000001', text: 'ok', price: 1100, who: 'Test' }), { code: 'on-offer' });
});
