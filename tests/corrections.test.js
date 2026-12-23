'use strict';
// Tests sans réseau : fetch est remplacé, rien n'est envoyé à Telegram, Make ou Airtable.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert');

for (const key of Object.keys(process.env)) if (/^(TELEGRAM|MAKE|AIRTABLE|ACCOUNT|COMPTA|SITE_URL)/.test(key)) delete process.env[key];
Object.assign(process.env, {
  AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'appTEST0000000001',
  TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_WEBHOOK_SECRET: 'secret-test',
  TELEGRAM_CHAT_ID: '111', TELEGRAM_GROUP_ID: '-222', TELEGRAM_TOPICS: 'negociations:9'
});

const ORDER = 'recORDER000000001', DELIVERY = 'recDELIVERY000001', PAYMENT = 'recPAYMENT0000001';
const STATUT_LIVRAISON = 'fldWpTJTkpsUwU2OI', FICHE = 'fld7u9kJMoZmM4Bmk', STATUT_COMMANDE = 'fldcLnBwBFdhhVpOA', STATUT_FICHE = 'fldlQJ15d7OqL6M3L';
let records, telegramCalls, telegramReply, failDeliveryStatus;
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

global.fetch = async (url, options = {}) => {
  const body = options.body ? JSON.parse(options.body) : null;
  if (String(url).includes('api.telegram.org')) {
    telegramCalls.push({ method: String(url).split('/').pop(), body });
    return telegramReply(body);
  }
  if (!String(url).startsWith('https://api.airtable.com/')) throw new Error(`Appel réseau inattendu : ${url}`);
  const id = (/\/(rec\w+)(?:\?|$)/.exec(url) || [])[1];
  if (options.method === 'POST') {
    const created = { id: `recNEW${String(Object.keys(records).length).padStart(11, '0')}`, fields: body.fields };
    records[created.id] = created;
    const order = (body.fields.fldk7z0Un6qxv8b3D || [])[0]; // LIVRAISONS -> commande : lien inverse
    if (order) {
      await new Promise(resolve => setTimeout(resolve, 2500)); // plus long que le délai de 2 s de syncInvoicePayment, comme en production
      records[order].fields[FICHE] = [created.id];
    }
    return reply(200, created);
  }
  if (!id) return reply(200, { records: [] });
  if (options.method === 'PATCH') {
    if (failDeliveryStatus && STATUT_LIVRAISON in body.fields) return reply(422, { error: { message: 'refus simulé' } });
    Object.assign(records[id].fields, body.fields);
  }
  return reply(200, structuredClone(records[id]));
};

const documents = require('../netlify/functions/documents');
const bot = require('../bots/NordShop_Livraison/bot-livraison');
const nego = require('../lib/negociation');
const orders = require('../netlify/functions/orders');

beforeEach(() => {
  telegramCalls = []; failDeliveryStatus = false;
  telegramReply = () => reply(200, { ok: true, result: { message_id: 1 } });
  records = {
    [ORDER]: { id: ORDER, fields: { [STATUT_COMMANDE]: 'En préparation', [STATUT_LIVRAISON]: 'À expédier', [FICHE]: [DELIVERY], flddQqHedAOSLxe1R: 0 } },
    [DELIVERY]: { id: DELIVERY, fields: { [STATUT_FICHE]: 'En attente' } }
  };
});

test('négociation : groupe joignable, une seule alerte dans le bon sujet', async () => {
  await nego.telegramSend({ text: 'x' });
  assert.deepStrictEqual(telegramCalls.map(c => [c.body.chat_id, c.body.message_thread_id]), [['-222', 9]]);
});

test('négociation : groupe injoignable, renvoi au propriétaire et un seul message de journal', async t => {
  const warn = t.mock.method(console, 'warn', () => {});
  const errors = [[400, 'Bad Request: chat not found'], [400, 'Bad Request: bot is not a member of the chat'], [403, 'Forbidden: bot was kicked']];
  for (const [status, description] of errors) {
    telegramCalls = [];
    telegramReply = body => (body.chat_id === '-222' ? reply(status, { ok: false, description }) : reply(200, { ok: true, result: {} }));
    await nego.telegramSend({ text: 'x' });
    assert.deepStrictEqual(telegramCalls.map(c => c.body.chat_id), ['-222', '111']);
    assert.ok(!('message_thread_id' in telegramCalls[1].body));
  }
  assert.strictEqual(warn.mock.callCount(), 1);
});

test('négociation : une autre erreur n’est pas renvoyée au propriétaire', async () => {
  telegramReply = () => reply(429, { ok: false, description: 'Too Many Requests' });
  await assert.rejects(nego.telegramSend({ text: 'x' }), /Too Many/);
  assert.strictEqual(telegramCalls.length, 1);
});

test('livraison : départ → « En transit »', async () => {
  await bot._test.setOrderAndDeliveryInTransit(structuredClone(records[ORDER]), records[DELIVERY], DELIVERY);
  assert.strictEqual(records[ORDER].fields[STATUT_LIVRAISON], 'En transit');
  assert.strictEqual(records[DELIVERY].fields[STATUT_FICHE], 'En cours de livraison');
});

test('livraison : une erreur sur « Statut livraison » ne bloque pas le départ', async t => {
  t.mock.method(console, 'warn', () => {}); t.mock.method(console, 'error', () => {});
  failDeliveryStatus = true;
  await bot._test.setOrderAndDeliveryInTransit(structuredClone(records[ORDER]), records[DELIVERY], DELIVERY);
  assert.strictEqual(records[ORDER].fields[STATUT_COMMANDE], 'En cours de livraison');
});

test('livraison : clôture → « Livrée »', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const token = '00000000-0000-4000-8000-000000000000';
  records[ORDER].fields[STATUT_COMMANDE] = 'En cours de livraison';
  Object.assign(records[DELIVERY].fields, { [STATUT_FICHE]: 'En cours de livraison', fldQMIZqKSan7sobE: `[NORDSHOP_PENDING_COLLECTION|${token}|0|0|]` });
  const result = await bot._test.finalizeDeliveryCollection(ORDER, token, { role: 'owner', name: '' });
  assert.strictEqual(result.ok, true, result.reason);
  assert.strictEqual(records[ORDER].fields[STATUT_LIVRAISON], 'Livrée');
  assert.strictEqual(records[ORDER].fields[STATUT_COMMANDE], 'Terminée');
});

test('paiement validé : la facture est synchronisée après la création de la fiche de livraison', async t => {
  t.mock.method(console, 'log', () => {}); t.mock.method(console, 'warn', () => {});
  delete records[ORDER].fields[FICHE];
  records[ORDER].fields[STATUT_COMMANDE] = 'Confirmée';
  records[PAYMENT] = { id: PAYMENT, fields: { fldOUP003TZilflxg: 'À vérifier', fldwI4Ybxk52r5gnY: [ORDER], fldjRsErAWzDFLSuo: 500 } };
  t.mock.method(documents, 'generateDocuments', async () => ({ ok: true, invoiceNumber: 'FAC-TEST' }));
  let synced;
  const done = new Promise(resolve => { synced = resolve; });
  const sync = t.mock.method(documents, 'syncInvoicePayment', async id => { synced([id, records[ORDER].fields[FICHE]]); return { ok: true }; });
  await orders.handler({
    httpMethod: 'POST', path: '/api/telegram', headers: { 'x-telegram-bot-api-secret-token': 'secret-test' },
    body: JSON.stringify({ update_id: 1, callback_query: { id: '1', data: `a:${PAYMENT}`, from: { id: 111 }, message: { message_id: 1, text: '', chat: { id: 111, type: 'private' } } } })
  });
  const [id, fiche] = await done;
  assert.strictEqual(id, ORDER);
  assert.ok(fiche && fiche.length, 'la fiche LIVRAISONS doit exister avant la synchro');
  assert.strictEqual(sync.mock.callCount(), 1);
});
