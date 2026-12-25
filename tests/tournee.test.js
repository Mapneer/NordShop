'use strict';
// Tournée des livreurs, de bout en bout, avec un faux Airtable et un faux Telegram (aucun appel réseau).
const { test, beforeEach } = require('node:test');
const assert = require('node:assert');
for (const key of Object.keys(process.env)) if (/^(TELEGRAM|MAKE|AIRTABLE|ACCOUNT|COMPTA|SITE_URL)/.test(key)) delete process.env[key];
Object.assign(process.env, {
  AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'appTEST0000000001', AIRTABLE_CACHE_OFF: '1',
  TELEGRAM_LIVRAISON_BOT_TOKEN: 'test', TELEGRAM_LIVRAISON_WEBHOOK_SECRET: 's', TELEGRAM_CHAT_ID: '11111', TELEGRAM_LIVREURS: 'Alifa:22222,Abacar:33333'
});
const T = { orders: 'tblXE4ct4uX24SKDi', deliveries: 'tblNDzf7BEtctjNE4', payments: 'tbljTA1HpCyOa5Yjo', journal: 'tbl7gZr0R30CzSlsk' };
const O = { ref: 'fldBr8SDbD4CXJit6', statut: 'fldcLnBwBFdhhVpOA', fiche: 'fld7u9kJMoZmM4Bmk', du: 'flddQqHedAOSLxe1R', client: 'fldWU8b9s4GF0YuUy', tel: 'fldsy09l8dHsLXZIx', adresse: 'fldIasbMvAEakke08', livreur: 'fld6Bp9v43cYNxI95' };
const D = { statut: 'fldlQJ15d7OqL6M3L', commandes: 'fldk7z0Un6qxv8b3D', encaisse: 'fldfPYJmv84Y44XXD', journaux: 'fldGFJm3PKafl5g0b', comptabilise: 'fldZ1Ns8MgIxcwj4U' };
let db; let envois; let numero;
const id = (p, n) => `rec${p}${String(n).padStart(14 - p.length, '0')}`;
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
global.fetch = async (url, options = {}) => {
  url = String(url); const form = options.body instanceof FormData; const body = form ? Object.fromEntries(options.body) : options.body ? JSON.parse(options.body) : null;
  if (url.includes('api.telegram.org')) { const m = url.split('/').pop(); envois.push({ m, ...body }); return reply(200, { ok: true, result: { message_id: envois.length } }); }
  if (!url.startsWith('https://api.airtable.com/')) throw new Error(`Appel inattendu : ${url}`);
  const u = new URL(url); const [table, rec] = u.pathname.split('/').slice(3); const t = db[table] || (db[table] = {});
  if (options.method === 'PATCH') {
    for (const r of body.records || [{ id: rec, fields: body.fields }]) Object.assign(t[r.id].fields, r.fields);
    return reply(200, rec ? t[rec] : { records: body.records });
  }
  if (options.method === 'POST') { const n = { id: id('NEW', numero += 1), fields: body.fields }; t[n.id] = n; return reply(200, n); }
  if (options.method === 'DELETE') { delete t[rec]; return reply(200, { deleted: true }); }
  if (rec) return t[rec] ? reply(200, structuredClone(t[rec])) : reply(404, { error: { message: 'absent' } });
  const f = u.searchParams.get('filterByFormula') || ''; let l = Object.values(t);
  const ids = [...f.matchAll(/RECORD_ID\(\)='(\w+)'/g)].map(m => m[1]); if (ids.length) l = l.filter(r => ids.includes(r.id));
  const egal = /^\{[^}]+\}='([^']*)'$/.exec(f); if (egal) l = l.filter(r => Object.values(r.fields).includes(egal[1]));
  if (f.includes('Statut commande')) l = l.filter(r => ['En préparation', 'En cours de livraison'].includes(r.fields[O.statut]));
  return reply(200, { records: structuredClone(l) });
};
const bot = require('../bots/NordShop_Livraison/bot-livraison');
const { grouper, ordonner, repartir, distance } = require('../lib/tournee');

function commande(n, { lat, lng, du = 1000, tel, livreur, fiche } = {}) {
  const o = id('ORD', n); const d = fiche || id('LIV', n);
  db[T.orders][o] = { id: o, fields: { [O.ref]: `CS-${n}`, [O.statut]: 'En préparation', [O.fiche]: [d], [O.du]: du, [O.client]: [`Client ${n}`], [O.tel]: [tel || `6${String(n).padStart(8, '0')}`], [O.adresse]: lat ? `GPS : https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)} (±20 m)\nRue ${n}` : `Marché ${n}`, ...(livreur ? { [O.livreur]: livreur } : {}) } };
  if (!db[T.deliveries][d]) db[T.deliveries][d] = { id: d, fields: { [D.statut]: 'En attente', [D.commandes]: [] } };
  db[T.deliveries][d].fields[D.commandes].push(o);
  const ligne = id('LIG', n);
  (db.tbl7mrLk4IoZ72W2C || (db.tbl7mrLk4IoZ72W2C = {}))[ligne] = { id: ligne, fields: { fldmPMYGjimg36A5o: [o], fldgDJJo63nvCTTrR: [`Article ${n}`], fldoodiXrbtzrpTyA: 1, fldzxF9qLZZnqMz96: du } };
  db[T.orders][o].fields.fldBp34YTM6cISrJC = [ligne];
  return o;
}
let maj = 0;
const envoyer = update => bot.handler({ httpMethod: 'POST', headers: { 'x-telegram-bot-api-secret-token': 's' }, body: JSON.stringify({ update_id: maj += 1, ...update }) });
const ecrire = (qui, text) => envoyer({ message: { message_id: 1, text, from: { id: qui }, chat: { id: qui, type: 'private' } } });
const appuyer = (qui, data, message) => envoyer({ callback_query: { id: 'q', data, from: { id: qui }, message: { message_id: 5, chat: { id: qui }, ...message } } });
const messages = () => envois.filter(e => e.m === 'sendMessage');
const bouton = (debut, l = messages()) => l.at(-1).reply_markup.inline_keyboard.flat().find(b => b.text.startsWith(debut));
beforeEach(() => { db = { [T.orders]: {}, [T.deliveries]: {}, [T.payments]: {}, [T.journal]: {} }; envois = []; numero = 0; bot._test.tournee._tournees.clear(); });

test('tournée : départ, confirmation, clôture et client suivant automatique', async () => {
  const a = commande(1, { lat: 9.31, lng: 13.36, du: 14000, livreur: 'Alifa' }); const b = commande(2, { lat: 9.33, lng: 13.40, du: 0, livreur: 'Alifa' });
  const c = commande(3, { lat: 9.31, lng: 13.361, du: 500, livreur: 'Abacar' });
  await ecrire(22222, '🧭 Ma tournée');
  assert.match(messages().at(-1).text, /2 clients/); assert.ok(!messages().at(-1).text.includes('Client 3'));
  await appuyer(22222, bouton('▶️').callback_data);
  const premier = messages().at(-1).text.includes('Client 1') ? [a, b, 14000] : [b, a, 0];
  assert.strictEqual(db[T.orders][premier[0]].fields[O.statut], 'En cours de livraison');
  assert.strictEqual(db[T.orders][premier[1]].fields[O.statut], 'En préparation');
  // la fiche PDF de ce client, et d'elle seule, arrive avec le montant à récupérer
  for (let i = 0; i < 60 && !envois.some(e => e.m === 'sendDocument'); i += 1) await new Promise(r => setTimeout(r, 50));
  const pdf = envois.filter(e => e.m === 'sendDocument');
  assert.strictEqual(pdf.length, 1); assert.match(pdf[0].document.name, /\.pdf$/);
  assert.match(pdf[0].caption, premier[2] ? /À encaisser : <b>14.000 FCFA/ : /Déjà payé/);
  assert.match(bouton('🧭 Y aller').url, /google\.com\/maps\/dir/);
  await appuyer(22222, bouton('✅').callback_data);
  assert.strictEqual(db[T.orders][premier[0]].fields[O.statut], 'En cours de livraison'); // un seul appui n'enregistre rien
  const oui = envois.filter(e => e.m === 'editMessageReplyMarkup').at(-1).reply_markup.inline_keyboard[0][0].callback_data;
  await appuyer(22222, oui);
  assert.strictEqual(db[T.orders][premier[0]].fields[O.statut], 'Terminée');
  assert.match(messages().at(-1).text, /CLIENT SUIVANT · encore 1/);
  await appuyer(22222, oui); // double appui : rien de plus
  await appuyer(22222, bouton('✅').callback_data);
  await appuyer(22222, envois.filter(e => e.m === 'editMessageReplyMarkup').at(-1).reply_markup.inline_keyboard[0][0].callback_data);
  assert.match(messages().at(-1).text, /Tournée terminée : 2 clients.*14.000 FCFA/s);
  assert.strictEqual(Object.values(db[T.payments]).length, 1);
  assert.strictEqual(db[T.orders][c].fields[O.statut], 'En préparation');
});

test('tournée : fiche regroupée, toutes les commandes sont closes et les montants additionnés', async () => {
  const f = id('LIV', 50); const p = { lat: 9.31, lng: 13.36, tel: '699999999', livreur: 'Alifa', fiche: f };
  const l = [commande(1, { ...p, du: 5500 }), commande(2, { ...p, du: 3000 }), commande(3, { ...p, du: 5500 })];
  await ecrire(22222, '🧭 Ma tournée'); await appuyer(22222, 'T:d');
  assert.match(messages().at(-1).text, /À ENCAISSER : 14.000 FCFA/);
  await appuyer(22222, `T:o:${l[0]}:13000`); // montant périmé : refusé
  assert.strictEqual(Object.values(db[T.payments]).length, 0);
  await appuyer(22222, `T:o:${l[0]}:14000`);
  assert.deepStrictEqual(l.map(o => db[T.orders][o].fields[O.statut]), ['Terminée', 'Terminée', 'Terminée']);
  const fiche = db[T.deliveries][f].fields;
  assert.strictEqual(fiche[D.statut], 'Reçu par le client'); assert.strictEqual(fiche[D.encaisse], 14000);
  assert.strictEqual(fiche[D.journaux].length, 3); assert.strictEqual(fiche[D.comptabilise], true);
  assert.strictEqual(Object.values(db[T.payments]).reduce((s, r) => s + r.fields.fldjRsErAWzDFLSuo, 0), 14000);
});

test('tournée : plus tard, et livraison d’un autre livreur refusée', async () => {
  commande(1, { lat: 9.31, lng: 13.36, livreur: 'Alifa' }); commande(2, { lat: 9.32, lng: 13.37, livreur: 'Alifa' });
  const autre = commande(3, { lat: 9.32, lng: 13.37, livreur: 'Abacar' });
  await appuyer(22222, 'T:d'); const un = messages().at(-1).text;
  await appuyer(22222, bouton('⏭').callback_data); const deux = messages().at(-1).text;
  assert.notStrictEqual(un.match(/Client \d/)[0], deux.match(/Client \d/)[0]);
  await appuyer(22222, bouton('⏭').callback_data);
  assert.strictEqual(messages().at(-1).text.match(/Client \d/)[0], un.match(/Client \d/)[0]);
  await appuyer(22222, `T:o:${autre}:1000`);
  assert.strictEqual(db[T.orders][autre].fields[O.statut], 'En préparation');
});

test('répartir : 60 clients, moitié chacun, livreurs prévenus ; réservé au responsable', async () => {
  for (let i = 1; i <= 60; i += 1) commande(i, { lat: 9.28 + (i * 7 % 60) / 1000, lng: 13.35 + (i * 13 % 60) / 1000 });
  await ecrire(22222, '👥 Répartir'); assert.match(messages().at(-1).text, /Réservé/);
  await ecrire(11111, '👥 Répartir');
  const m = messages().at(-1); assert.match(m.text, /60 clients sans livreur/);
  await appuyer(11111, 'R:g', { reply_markup: m.reply_markup });
  const parts = ['Alifa', 'Abacar'].map(n => Object.values(db[T.orders]).filter(o => o.fields[O.livreur] === n).length);
  assert.deepStrictEqual(parts, [30, 30]);
  assert.deepStrictEqual(messages().slice(-2).map(e => String(e.chat_id)).sort(), ['22222', '33333']);
  // Nouvelle commande en préparation : elle va d'elle-même à un livreur en activité.
  const n = commande(99, { lat: 9.30, lng: 13.36 }); db[T.orders][n].fields[O.statut] = 'Confirmée';
  await appuyer(11111, `p:${n}`);
  assert.ok(['Alifa', 'Abacar'].includes(db[T.orders][n].fields[O.livreur]));
});

test('ordre : plus court que l’ordre d’arrivée, zones séparées', () => {
  db = { [T.orders]: {}, [T.deliveries]: {} };
  const items = Array.from({ length: 70 }, (_, i) => ({ orderId: `o${i}`, client: `c${i}`, phone: `6${String(i).padStart(8, '0')}`, amountDue: 1000, address: `GPS : https://x?q=${(9.28 + (i * 37 % 70) / 1000).toFixed(6)},${(13.35 + (i * 29 % 70) / 1000).toFixed(6)} (±9 m)` }));
  const a = grouper(items); const long = l => l.slice(1).reduce((s, x, i) => s + distance(l[i], x), 0);
  const debut = Date.now(); const o = ordonner(a, null);
  assert.strictEqual(new Set(o.map(x => x.id)).size, 70); assert.ok(long(o) < long(a) / 3); assert.ok(Date.now() - debut < 500);
  assert.deepStrictEqual([...repartir(a, ['A', 'B', 'C']).values()].map(l => l.length).sort(), [23, 23, 24]);
});

test('carte KML de la tournée : mêmes numéros que la liste, seulement ses clients', async () => {
  commande(1, { lat: 9.31, lng: 13.36, livreur: 'Alifa' }); commande(2, { lat: 9.34, lng: 13.42, livreur: 'Alifa' }); commande(3, { lat: 9.32, lng: 13.37, livreur: 'Alifa' });
  commande(4, { livreur: 'Alifa' }); commande(5, { lat: 9.32, lng: 13.37, livreur: 'Abacar' });
  await ecrire(22222, '🧭 Ma tournée');
  const liste = [...messages().at(-1).text.matchAll(/^(\d+)\. (Client \d)/gm)].map(m => `${m[1]}. ${m[2]}`);
  await appuyer(22222, bouton('🗺️').callback_data);
  const envoi = envois.find(e => e.m === 'sendDocument'); const kml = await envoi.document.text();
  assert.deepStrictEqual([...kml.matchAll(/<name>(\d+\. Client \d)/g)].map(m => m[1]), liste.slice(0, 3));
  assert.ok(!kml.includes('Client 5')); assert.match(envoi.caption, /Ma tournée : 3 points/);
  assert.match(messages().at(-1).text, /Sans position GPS \(1\)[\s\S]*Client 4/);
  await ecrire(11111, '🗺️ Carte du jour'); assert.match(envois.filter(e => e.m === 'sendDocument').at(-1).caption, /Carte du jour : 4 points/);
});

test('« En cours de livraison » : le livreur reçoit la fiche PDF, une seule fois', async () => {
  const o = commande(7, { du: 3500, livreur: 'Alifa' });
  const pdfs = () => envois.filter(e => e.m === 'sendDocument');
  const attendre = async () => { for (let i = 0; i < 60 && !pdfs().length; i += 1) await new Promise(r => setTimeout(r, 50)); };
  await appuyer(22222, `g:${o}`, { reply_markup: { inline_keyboard: [] } });
  await attendre();
  assert.strictEqual(db[T.orders][o].fields[O.statut], 'En cours de livraison');
  assert.strictEqual(pdfs().length, 1);
  assert.strictEqual(String(pdfs()[0].chat_id), '22222');
  assert.match(pdfs()[0].caption, /À encaisser : <b>3.500 FCFA/);
  assert.strictEqual(Buffer.from(await pdfs()[0].document.arrayBuffer()).subarray(0, 4).toString(), '%PDF');
  await appuyer(22222, `g:${o}`, { reply_markup: { inline_keyboard: [] } });   // déjà partie : pas de doublon
  await new Promise(r => setTimeout(r, 300));
  assert.strictEqual(pdfs().length, 1);
});

const regroupee = (dus, livreur = 'Alifa') => { const f = id('LIV', 60); return { f, l: dus.map((du, i) => commande(i + 1, { lat: 9.31, lng: 13.36, tel: '699999999', livreur, fiche: f, du })) }; };
const repondre = (qui, text, message) => envoyer({ message: { message_id: 9, text, from: { id: qui }, chat: { id: qui, type: 'private' }, reply_to_message: { text: message.text } } });
const demande = () => messages().filter(e => /NORDSHOP_AMOUNT/.test(e.text)).at(-1);
const enregistrer = () => messages().filter(e => /prêt à être enregistré/.test(e.text)).at(-1).reply_markup.inline_keyboard[0][0].callback_data;
const paiements = () => Object.values(db[T.payments]).map(r => [r.fields.fldjRsErAWzDFLSuo, r.fields.fldOUP003TZilflxg]);

test('Livraisons : une fiche regroupée = une ligne, un départ et une saisie pour la somme', async () => {
  const { f, l } = regroupee([5500, 1500]);
  await ecrire(22222, '/livraisons');
  const tableau = messages().at(-1);
  assert.match(tableau.text, /CS-1 \+ 2 — Client 1 — à encaisser : 7.000 FCFA \(5.500 \+ 1.500\)/);
  assert.strictEqual(tableau.reply_markup.inline_keyboard.flat().filter(b => b.text === '🚚 Partir').length, 1);
  await appuyer(22222, `g:${l[0]}`, { reply_markup: { inline_keyboard: [] } });
  assert.deepStrictEqual(l.map(o => db[T.orders][o].fields[O.statut]), ['En cours de livraison', 'En cours de livraison']);
  await appuyer(22222, `k:${l[0]}`, { reply_markup: { inline_keyboard: [] } });
  assert.match(demande().text, /Commandes regroupées \(2\) : CS-1 \+ 2\nMontant attendu : <b>7.000 FCFA \(5.500 \+ 1.500\)/);
  await repondre(22222, '7000', demande());
  const cle = enregistrer();
  await appuyer(22222, cle); await appuyer(22222, cle);   // double appui : une seule écriture
  assert.deepStrictEqual(l.map(o => db[T.orders][o].fields[O.statut]), ['Terminée', 'Terminée']);
  assert.deepStrictEqual(paiements(), [[5500, 'Confirmé'], [1500, 'Confirmé']]);
  const fiche = db[T.deliveries][f].fields;
  assert.deepStrictEqual([fiche[D.statut], fiche[D.encaisse], fiche[D.comptabilise]], ['Reçu par le client', 7000, true]);
  assert.match(messages().at(-1).text + messages().at(-2).text, /Montant confirmé : <b>7.000 FCFA/);
});
test('Fiche regroupée : un manque reste sur un seul paiement et la note donne le total', async () => {
  const { f, l } = regroupee([5500, 3000, 5500]);
  await appuyer(22222, `g:${l[1]}`, { reply_markup: { inline_keyboard: [] } });   // n'importe laquelle fait partir la fiche
  await appuyer(22222, `k:${l[0]}`, { reply_markup: { inline_keyboard: [] } });
  await repondre(22222, '13000', demande()); await appuyer(22222, enregistrer());
  assert.deepStrictEqual(paiements(), [[5500, 'Confirmé'], [3000, 'Confirmé'], [4500, 'À vérifier']]);
  const fiche = db[T.deliveries][f].fields;
  assert.strictEqual(fiche[D.encaisse], 13000); assert.strictEqual(fiche[D.statut], 'Reçu par le client');
  assert.match([...fiche.fldQMIZqKSan7sobE.matchAll(/attendu : [^;]+; encaissé : [^;]+/g)].at(-1)[0], /14.000 FCFA ; encaissé : 13.000 FCFA/);
  assert.ok(!/PENDING/.test(fiche.fldQMIZqKSan7sobE));
});
test('Fiche regroupée : une ancienne saisie pour une seule commande est refusée', async () => {
  const { f, l } = regroupee([5500, 1500]);
  for (const o of l) db[T.orders][o].fields[O.statut] = 'En cours de livraison';
  const token = '00000000-0000-4000-8000-000000000000';
  Object.assign(db[T.deliveries][f].fields, { [D.statut]: 'En cours de livraison', fldQMIZqKSan7sobE: `[NORDSHOP_PENDING_COLLECTION|${token}|1500|1500|]` });
  await appuyer(22222, `e:${l[1]}:${token}`);
  assert.strictEqual(paiements().length, 0);
  assert.deepStrictEqual(l.map(o => db[T.orders][o].fields[O.statut]), ['En cours de livraison', 'En cours de livraison']);
});
test('Ma tournée, « Autre montant » : une seule saisie pour la fiche regroupée', async () => {
  const { l } = regroupee([5500, 1500]);
  await ecrire(22222, '🧭 Ma tournée'); await appuyer(22222, 'T:d'); await appuyer(22222, `T:a:${l[0]}`);
  assert.strictEqual(messages().filter(e => /NORDSHOP_AMOUNT/.test(e.text)).length, 1);
  assert.match(demande().text, /Montant attendu : <b>7.000 FCFA/);
});
test('Partage du montant reçu : exact, manque, surplus, rien', () => {
  const p = bot._test.partagerMontant;
  assert.deepStrictEqual([p([5500, 1500], 7000), p([5500, 1500], 6000), p([5500, 1500], 8000), p([5500, 1500], 0)], [[5500, 1500], [5500, 500], [5500, 2500], [0, 0]]);
});
