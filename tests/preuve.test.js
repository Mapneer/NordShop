'use strict';
// Suivi : preuve refusée -> le client en renvoie une, la commande repart et l'équipe est prévenue. Airtable simulé.
const { test } = require('node:test');
const assert = require('node:assert');
for (const key of Object.keys(process.env)) if (/^(TELEGRAM|MAKE|AIRTABLE)/.test(key)) delete process.env[key];
Object.assign(process.env, { AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'appTEST0000000011', AIRTABLE_CACHE_OFF: '1' });
const src = require('fs').readFileSync(require.resolve('../netlify/functions/orders.js'), 'utf8');
const id = name => new RegExp(`\\b${name}:\\s*'(fld\\w+)'`).exec(src)[1];
const ORD = 'recORDER000000011', CLI = 'recCLIENT00000011', PAY = 'recPAYMENT0000011';
let db;
const reset = (status, pay) => { db = {
  tblXE4ct4uX24SKDi: { [ORD]: { [id('orderReference')]: 'CS-TEST-1', [id('orderStatus')]: status, [id('linkedClient')]: [CLI], [id('deliveryFee')]: 500, [id('orderPayments')]: pay ? [PAY] : [] } },
  tbloTw30Mi3qAS83d: { [CLI]: { [id('clientPhone')]: '690001234' } },
  tbljTA1HpCyOa5Yjo: pay ? { [PAY]: { [id('payState')]: pay } } : {} }; };
global.fetch = async (url, o = {}) => {
  const ok = data => ({ ok: true, status: 200, json: async () => structuredClone(data) });
  if (String(url).includes('uploadAttachment')) return ok({});
  const [t, r] = new URL(url).pathname.split('/').slice(3), rows = db[t] || (db[t] = {}), b = o.body ? JSON.parse(o.body) : null;
  if (o.method === 'PATCH') { Object.assign(rows[r], b.fields); return ok({ id: r, fields: rows[r] }); }
  if (o.method === 'POST') { const n = 'recNEWPAY00000011'; rows[n] = b.records[0].fields; db.tblXE4ct4uX24SKDi[ORD][id('orderPayments')].push(n); return ok({ records: [{ id: n, fields: rows[n] }] }); }
  const f = new URL(url).searchParams.get('filterByFormula') || '', equal = /^\{[^}]+\}='([^']*)'$/.exec(f), ids = [...f.matchAll(/RECORD_ID\(\)='(\w+)'/g)].map(m => m[1]);
  return ok(r ? { id: r, fields: rows[r] } : { records: Object.entries(rows).filter(([k, v]) => (!equal || Object.values(v).includes(equal[1])) && (!ids.length || ids.includes(k))).map(([k, fields]) => ({ id: k, fields })) });
};
const { handler } = require('../netlify/functions/orders');
const post = async (path, body) => { const r = await handler({ httpMethod: 'POST', path, headers: {}, body: JSON.stringify(body) }); return { status: r.statusCode, ...JSON.parse(r.body) }; };
const track = () => post('/api/track', { reference: 'CS-TEST-1', phone: '1234' });
const image = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 1, 2]).toString('base64');

test('preuve refusée : nouvel envoi possible, la commande redevient « À confirmer »', async () => {
  reset('Rejetée', 'Échoué');
  const { proofRetry } = await track();
  assert.equal(proofRetry.refused, true);
  assert.equal((await post('/api/payment-proof', { orderId: ORD, proofToken: 'faux', image })).status, 403);
  assert.equal((await post('/api/payment-proof', { ...proofRetry, image })).status, 201);
  assert.equal(db.tblXE4ct4uX24SKDi[ORD][id('orderStatus')], 'À confirmer');
  const after = await track();
  assert.equal(after.proofRetry, undefined); assert.equal(after.feeState, 'À vérifier');
  assert.equal((await post('/api/payment-proof', { ...proofRetry, image })).status, 409);   // pas de doublon
});
test('recherche par nom et numéro : état de la preuve visible, mais aucun droit d’envoi', async () => {
  reset('À confirmer', 'À vérifier');
  db.tbloTw30Mi3qAS83d[CLI][id('clientName')] = 'Awa Test';
  const r = await post('/api/track', { name: 'Awa', phone: '690001234' });
  assert.equal(r.orders[0].feeState, 'À vérifier'); assert.ok(!JSON.stringify(r).includes('proof'));
  reset('À confirmer', 'Échoué'); db.tbloTw30Mi3qAS83d[CLI][id('clientName')] = 'Awa Test';
  assert.ok(!JSON.stringify(await post('/api/track', { name: 'Awa', phone: '690001234' })).includes('proof'));
});
test('preuve : rien à envoyer si elle est en vérification, si la commande est annulée ou rejetée pour une autre raison', async () => {
  for (const [status, pay] of [['À confirmer', 'À vérifier'], ['Annulée', 'Échoué'], ['Rejetée', ''], ['Confirmée', 'Confirmé']]) { reset(status, pay); assert.equal((await track()).proofRetry, undefined, status); }
  reset('À confirmer', ''); assert.equal((await track()).proofRetry.refused, false);        // capture jamais arrivée
});

test('suivi : 8 livraisons lues en un seul appel, état de chaque facture juste', async () => {
  reset('Confirmée', 'Confirmé');
  const orders = db.tblXE4ct4uX24SKDi, first = orders[ORD]; db.tblNDzf7BEtctjNE4 = {};
  for (let n = 1; n <= 8; n += 1) {
    const o = n === 1 ? ORD : `recORDER0000001${String(n).padStart(2, '0')}`, d = `recDELIV0000001${String(n).padStart(2, '0')}`;
    orders[o] = { ...first, [id('orderReference')]: `CS-TEST-${n}`, fld7u9kJMoZmM4Bmk: [d], flddQqHedAOSLxe1R: n % 2 ? 0 : 1500 };
    db.tblNDzf7BEtctjNE4[d] = { fldLVh2CbQtLBjxis: `FAC-${n}`, fldk7z0Un6qxv8b3D: [o], fldhgT90bzVRK7r33: 'Confirmé' };
  }
  const real = global.fetch; let calls = 0; global.fetch = (...a) => { calls += 1; return real(...a); };
  const r = await track(); global.fetch = real; assert.equal(r.status, 200, r.error);
  assert.deepEqual(r.orders.map(o => o.invoicePaymentStatus), ['Payé', 'À régler', 'Payé', 'À régler', 'Payé', 'À régler', 'Payé', 'À régler']);
  assert.equal(r.orders[2].documents.invoice.number, 'FAC-3');
  console.log('appels Airtable :', calls);
  assert.ok(calls <= 7, `${calls} appels`);
});
