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

test('carte du jour : regroupe, échappe, isole les commandes sans GPS', () => {
  const { carteLivraisons } = require('../lib/carte-livraisons');
  const base = { client: 'A & <B>', phone: '+237600000000', orderStatus: 'En préparation', articles: ['Crème × 1'], reception: '' };
  const c = carteLivraisons([
    { ...base, ref: 'C1', amountDue: 5500, address: 'GPS : https://www.google.com/maps?q=9.312010,13.362343 (±25 m)\nSOUARI' },
    { ...base, ref: 'C2', amountDue: 3000, phone: '600000000', address: 'GPS : https://www.google.com/maps?q=9.312157,13.362241 (±20 m)\nSOUARI' },
    { ...base, ref: 'C3', amountDue: null, address: 'GPS : https://www.google.com/maps?q=9.314067,13.409359\nTasha', orderStatus: 'En cours de livraison' },
    { ...base, ref: 'C4', amountDue: 0, address: 'Près du marché' }
  ]);
  assert.strictEqual(c.points, 2);
  assert.deepStrictEqual(c.sansGps.map(o => o.ref), ['C4']);
  assert.match(c.kml, /2\. A &amp; &lt;B&gt; - 8 500 FCFA/);
  assert.match(c.kml, /<coordinates>13\.362241,9\.312157<\/coordinates>/);
  assert.match(c.kml, /1\. A &amp; &lt;B&gt; - montant à vérifier/);
  assert.deepStrictEqual(c.fiches.map(f => f.couleur), ['red', 'orange']);
  assert.match(c.fiches[1].texte, /COLIS 2 SUR 2[\s\S]*Reste à encaisser : <b>3 000 FCFA/);
  assert.match(c.fiches[1].texte, /tel:\+237600000000/);
  assert.ok(!c.fiches[1].texte.includes('<B>'));
});

test('carte du jour : un livreur ne reçoit que ses livraisons', async t => {
  const { sendDeliveryMap, keyboardAction, persistentKeyboard } = bot._test;
  const { [ORDER]: o } = records;
  const cmd = (id, livreur, ref) => ({ id, fields: { ...o.fields, fldBr8SDbD4CXJit6: ref, fld6Bp9v43cYNxI95: livreur, fldIasbMvAEakke08: 'GPS : https://www.google.com/maps?q=9.31,13.36 (±20 m)\nX', fldsy09l8dHsLXZIx: [ref === 'REF-A' ? '611111111' : '622222222'] } });
  process.env.TELEGRAM_LIVRAISON_BOT_TOKEN = 'test';
  const envois = [];
  t.mock.method(global, 'fetch', async (url, options = {}) => {
    if (String(url).includes('api.telegram.org')) { envois.push([String(url).split('/').pop(), options.body]); return reply(200, { ok: true, result: {} }); }
    return reply(200, { records: String(url).includes('tblXE4ct4uX24SKDi') ? [cmd('recA', 'Alifa', 'REF-A'), cmd('recB', 'Abacar', 'REF-B')] : [{ id: DELIVERY, fields: { [STATUT_FICHE]: 'En attente' } }] });
  });
  const livreur = name => ({ role: 'livreur', name, perms: new Set(['livraisons']) });
  await sendDeliveryMap(1, livreur('Alifa'));
  const kml = await envois[0][1].get('document').text();
  assert.strictEqual(envois[0][0], 'sendDocument');
  assert.ok(kml.includes('REF-A') && !kml.includes('REF-B') && !kml.includes('622222222'));
  await sendDeliveryMap(1, { role: 'owner', name: '' });
  assert.match(await envois[1][1].get('document').text(), /REF-A[\s\S]*REF-B/);
  await sendDeliveryMap(1, livreur('Ahidjo'));
  assert.match(envois[2][1], /ne t’est attribuée/);
  assert.strictEqual(keyboardAction('🗺️ Carte du jour'), 'carte');
  assert.match(JSON.stringify(persistentKeyboard(livreur('Alifa'))), /Carte du jour/);
});

test('page /tournee : mot de passe obligatoire, session séparée des négociations', async t => {
  const { handler } = require('../netlify/functions/tournee');
  const post = (body, token) => handler({ httpMethod: 'POST', headers: { authorization: token ? `Bearer ${token}` : '' }, body: JSON.stringify(body) }).then(r => ({ ...JSON.parse(r.body), code: r.statusCode }));
  assert.strictEqual((await post({ action: 'liste' })).code, 503);
  process.env.NEGO_ADMIN_PASSWORD = 'equipe-test'; process.env.TOURNEE_PASSWORD = 'livreur-test';
  t.after(() => { delete process.env.NEGO_ADMIN_PASSWORD; delete process.env.TOURNEE_PASSWORD; });
  assert.strictEqual((await post({ action: 'liste' })).code, 401);
  assert.strictEqual((await post({ action: 'liste' }, 'abc.def')).code, 401);
  assert.strictEqual((await post({ action: 'login', who: 'Alifa', password: 'faux' })).code, 401);
  assert.strictEqual((await post({ action: 'login', who: 'Alifa' })).code, 401);
  const { token } = await post({ action: 'login', who: 'Alifa', password: 'livreur-test' });
  assert.strictEqual(nego.readSession(token), null); // le mot de passe livreur n'ouvre pas les négociations (prix planchers)
  const liste = await post({ action: 'liste' }, token);
  assert.strictEqual(liste.code, 200); assert.ok(Array.isArray(liste.arrets)); assert.strictEqual(liste.equipe, false);
  assert.strictEqual((await post({ action: 'liste' }, nego.issueSession('Salim'))).equipe, true);
});

test('page /tournee : ordre de proche en proche, sans GPS à la fin', () => {
  const { arretsTournee } = require('../lib/carte-livraisons');
  const o = (ref, lat, etat = 'En préparation') => ({ ref, client: ref, phone: ref.replace(/\D/g, '').padStart(9, '6'), amountDue: 1000, orderStatus: etat, address: lat ? `GPS : https://www.google.com/maps?q=${lat},13.36 (±20 m)` : 'Marché' });
  const l = arretsTournee([o('A1', ''), o('B2', '9.300001'), o('C3', '9.400001'), o('D4', '9.310001'), o('E5', '9.390001', 'En cours de livraison')]);
  assert.deepStrictEqual(l.map(a => a.client), ['E5', 'C3', 'D4', 'B2', 'A1']);
});

test('itinéraire : consignes en français, distances cumulées', () => {
  const { mettreEnForme } = require('../lib/itineraire');
  const e = (type, modifier, name, distance, exit) => ({ distance, name, maneuver: { type, modifier, exit } });
  const r = mettreEnForme({ code: 'Ok', routes: [{ distance: 600, duration: 90, geometry: { coordinates: [[13.4, 9.3], [13.41, 9.31]] }, legs: [{ steps: [
    e('depart', undefined, '', 100), e('end of road', 'right', 'Boulevard Lamido Hayatou', 200), e('new name', 'straight', 'X', 50), e('roundabout', 'right', '', 50, 2), e('exit roundabout', 'right', '', 200), e('arrive', undefined, '', 0)] }] }] });
  assert.deepStrictEqual(r.etapes.map(x => [x.texte, x.d]), [['Pars sur la route', 0], ['Au bout, tourne à droite sur Boulevard Lamido Hayatou', 100], ['Au rond-point, prends la 2e sortie', 350], ['Tu es arrivé', 600]]);
  assert.deepStrictEqual(r.ligne[0], [9.3, 13.4]);
  assert.throws(() => mettreEnForme({ code: 'NoRoute' }), /Aucun chemin/);
});
