'use strict';

// =====================================================================================================
// NordShop — BOT COMPTABLE D'AÏDJO (deuxième bot Telegram, complémentaire au premier)
// Emplacement : bots/NordShop_Compta/bot-comptable.js
//
// Point d'entrée : le SITE WEB, comme le premier bot.
//   Telegram  →  https://<ton-site>/api/telegram-compta  →  netlify/functions/compta.js  →  ce fichier
//   • Netlify : redirection /api/telegram-compta dans netlify.toml  (fonction netlify/functions/compta.js)
//   • Render / local : route POST /api/telegram-compta dans server.js (même fonction, même comportement)
// Il partage avec le site la même base Airtable (AIRTABLE_TOKEN, AIRTABLE_BASE_ID) et le même propriétaire
// (TELEGRAM_CHAT_ID). Il ne touche pas au premier bot : la validation des preuves de paiement des frais de
// livraison reste exclusivement dans le premier bot. Ici, ces paiements sont seulement consultés et contrôlés.
// Aucune automatisation Airtable ou Make n'est nécessaire.
//
// Variables d'environnement (Render / Netlify / .env) :
//   AIRTABLE_TOKEN, AIRTABLE_BASE_ID (facultatif, même base que le site)
//   TELEGRAM_COMPTA_BOT_TOKEN       jeton du DEUXIÈME bot (BotFather)
//   TELEGRAM_COMPTA_WEBHOOK_SECRET  secret du webhook de ce bot (lettres, chiffres, _ et - uniquement)
//   TELEGRAM_CHAT_ID                le propriétaire (tous les droits, comme dans le premier bot)
//   COMPTA_EQUIPE                   « 111111111:Ahidjo:valideur,222222222:Awa:lecture »
//        valideur = consulte + enregistre + valide ; lecture = consulte seulement
// Guide d'installation : docs/BOT_COMPTA.md
// =====================================================================================================

const { timingSafeEqual } = require('crypto');

const AIRTABLE_API = 'https://api.airtable.com/v0';
const TELEGRAM_API = 'https://api.telegram.org';
const BASE_ID = require('../../lib/airtable-base').getBaseId();

// ---- Identifiants Airtable réels (repris tels quels de la base et du premier bot) -----------------
const T = {
  orders: 'tblXE4ct4uX24SKDi', payments: 'tbljTA1HpCyOa5Yjo', deliveries: 'tblNDzf7BEtctjNE4',
  journal: 'tbl7gZr0R30CzSlsk', accounts: 'tblSEE7ZvZqG7GB6M', expenses: 'tblFYtIkBq63Mo9ni',
  supplierPay: 'tblEYIS0m6x942Fwc', recon: 'tbl43vplfOWp0OqJh'
};
const ORD = {
  ref: 'fldBr8SDbD4CXJit6', status: 'fldcLnBwBFdhhVpOA', payStatus: 'fldNZoo1f3n2OybdA', total: 'fldQMSCCYI4ThiAtl',
  paid: 'fldlj481IcpY0R7F7', due: 'flddQqHedAOSLxe1R', payments: 'fldC05CO9vYMwioHM'
};
const PAY = {
  ref: 'fldqnziY9VelcVmuD', date: 'fldlRudOyTlOfNULF', amount: 'fldjRsErAWzDFLSuo', method: 'fldciWsfhpWJebgiA',
  state: 'fldOUP003TZilflxg', txn: 'fldcWvl0FOJMlu4u0', order: 'fldwI4Ybxk52r5gnY', journal: 'fld15Uvts0xoyYF53',
  account: 'fld2wa03rcDh5tzi2', journalDone: 'fldaNpj9cdSv2JS7p'
};
const DEL = {
  ref: 'fldjFFixaEDwTbek4', order: 'fldk7z0Un6qxv8b3D', status: 'fldlQJ15d7OqL6M3L', collection: 'fldasq7RmRMlflTUk',
  collected: 'fldfPYJmv84Y44XXD', handed: 'flddOtKfVXXYxSKg4', method: 'fld5yefwbbxWZp8Nc', finalAccount: 'fld2qzhG3jKcLNmul',
  journal: 'fldGFJm3PKafl5g0b', codAccounted: 'fldZ1Ns8MgIxcwj4U', transferDone: 'fld8tehLwUhrZdb3L',
  invoiceNo: 'fldLVh2CbQtLBjxis', notes: 'fldQMIZqKSan7sobE'
};
const J = {
  ref: 'fldWQnHYQhn6qbz3L', date: 'fldJok515gxH5KxWk', nature: 'fldFXojjXiVCCefPe', dir: 'fldrDTWNoGsU1XSGF',
  amount: 'fldNE7hdWqTw8Sec8', status: 'fldt2lbWup5vBu9ZP', payment: 'fldpVt1EVbw4rxnGZ', expense: 'fldqo3ta9SqFa897w',
  purchase: 'fldgOhrfTFdKzSArL', order: 'fldC3SJsQG11ScmzS', txn: 'fldHy1SH5XwXBG6FW', notes: 'fldpFpU0Xd0lPLwDF',
  supplierPay: 'fld0G9vI8gJL8TJIP', delivery: 'fldOFGRV7G7xNwGbo', account: 'fldx2k0LnfdbdGv6U'
};
const ACC = {
  name: 'fld0CcnwW6luOyp9P', type: 'fldAMvwGyZTWcyUzj', initial: 'fldGVoP3yYIToM5mG', theoretical: 'fldKCUWoinibLseBH',
  journalBal: 'fldXhAJT2xjsRq1nX', active: 'fld1Fh4GWK6zhs8RG'
};
const EXP = {
  ref: 'fldTf5D9W4Ma0BabL', date: 'fldQ2zbqpFWrVD1aR', desc: 'fld5WgTmZCOKuLqiv', amount: 'fldmr83l6NTdfjfUB',
  status: 'fldaqndTj3BToiAPj', account: 'fldlQPRR74dcNRoQy', journalDone: 'fldDfhYkptBvsgLoy', journal: 'fldWngfGbkIyJnune',
  txn: 'fldlmDIhjHQbKO1gU', payDate: 'fldR9HXOr58Mq5Vs8'
};
const SUP = {
  ref: 'fld4dRx5aOcz1GN3P', date: 'fldNYvNAW52cSlp90', amount: 'fldqyO0KzVt7PuoU9', status: 'fldzwn9PTZ3EZ5Q9W',
  account: 'fldLiGdwqZlN6xRUR', txn: 'fldcKcM1gbJjvZkB4', journalDone: 'fldyr1XGUYQee0HBa', journal: 'fldNBC54SFNt5Nzwa',
  purchase: 'fldjd67qqZaXeTUCc'
};
const REC = {
  ref: 'fld1YSdQKvj6r7fDW', date: 'fldcgZdviMGkxS3UG', statement: 'fldtrIwKS4DRlTaZ4', counted: 'fld8qkXnaoG7BntSV',
  status: 'fldwHMNTnmIwd8U0P', gap: 'fld7OZuAH1wIt6DCl', account: 'fldbrYuNNXMzzcF22'
};
const COD_TRANSIT_ACCOUNT_NAME = 'Encaissements en transit — Livreurs'; // même nom que dans le premier bot
const METHOD_TO_ACCOUNT_TYPE = { 'Espèces': 'Caisse espèces', 'MTN MoMo': 'MTN MoMo', 'Orange Money': 'Orange Money' };
const ORIGIN_NATURES = ['Vente client', 'Remboursement client', 'Dépense', 'Paiement fournisseur'];

// ---- Utilitaires -------------------------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ids = v => (Array.isArray(v) ? v.map(x => (x && typeof x === 'object' ? x.id : x)).filter(Boolean) : []);
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const sel = v => (v && typeof v === 'object' && !Array.isArray(v) ? String(v.name || '') : String(v ?? ''));
const text = v => (Array.isArray(v) ? v.map(sel).join(' ') : sel(v)).trim();
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = n => `${new Intl.NumberFormat('fr-FR').format(Math.round(num(n))).replace(/[\u202f\u00a0]/g, ' ')} FCFA`;
const today = () => new Date().toISOString().slice(0, 10);
const short = id => String(id || '').slice(-6);
const safeEqual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const escapeFormula = v => String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

// ---- Couche réseau (remplaçable dans les tests) -------------------------------------------------
// Cache mémoire partagé des lectures Airtable (lib/airtable-cache.js) : listes 60 s, appels identiques regroupés,
// copie récente servie si Airtable est indisponible, tout vidé après chaque écriture réussie.
const airtableCache = require('../../lib/airtable-cache');
const io = {
  airtable(path, method = 'GET', body) {
    return airtableCache.run(BASE_ID, path, method, () => io.airtableRaw(path, method, body));
  },
  async airtableRaw(path, method = 'GET', body) {
    if (!process.env.AIRTABLE_TOKEN) throw new Error('Airtable non configuré.');
    for (let attempt = 0; ; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(`${AIRTABLE_API}/${BASE_ID}/${path}`, {
          method, signal: controller.signal,
          headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) return data;
        const retryable = attempt < 3 && (res.status === 429 || (method === 'GET' && res.status >= 500));
        if (retryable) { await sleep(800 * (attempt + 1)); continue; }
        const err = new Error(`Airtable HTTP ${res.status} : ${typeof data.error === 'string' ? data.error : (data.error?.message || 'erreur')}`);
        err.status = res.status; throw err;
      } finally { clearTimeout(timer); }
    }
  },
  async telegram(method, payload) {
    const token = process.env.TELEGRAM_COMPTA_BOT_TOKEN;
    if (!token) throw new Error('Bot comptable non configuré.');
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`Telegram ${method} : ${data.description || res.status}`);
    return data.result;
  },
  async telegramFile(method, fields, file) {
    const token = process.env.TELEGRAM_COMPTA_BOT_TOKEN;
    if (!token) throw new Error('Bot comptable non configuré.');
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, String(v)));
    form.append(file.field, new Blob([file.content], { type: file.type }), file.name);
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`Telegram ${method} : ${data.description || res.status}`);
    return data.result;
  }
};

async function listAll(table, { fields = [], formula } = {}) {
  const out = []; let offset = '';
  do {
    const qs = new URLSearchParams({ returnFieldsByFieldId: 'true', pageSize: '100' });
    fields.forEach(f => qs.append('fields[]', f));
    if (formula) qs.set('filterByFormula', formula);
    if (offset) qs.set('offset', offset);
    const data = await io.airtable(`${table}?${qs}`);
    out.push(...(data.records || [])); offset = data.offset || '';
  } while (offset);
  return out;
}
const getRecord = (table, id) => io.airtable(`${table}/${id}?returnFieldsByFieldId=true`);
const patch = (table, id, fields) => io.airtable(`${table}/${id}`, 'PATCH', { fields });
const create = async (table, fields) => {
  const r = await io.airtable(table, 'POST', { fields });
  if (!r?.id) throw new Error('Airtable n’a pas confirmé la création.');
  return r;
};
async function findJournalByRef(ref) { return listAll(T.journal, { fields: [J.ref, J.status, J.amount, J.nature, J.dir], formula: `{Référence mouvement}='${escapeFormula(ref)}'` }); }

// ---- Rôles ---------------------------------------------------------------------------------------
function actorOf(userId) {
  const id = String(userId || '');
  if (!id) return null;
  if (id === String(process.env.TELEGRAM_CHAT_ID || '')) return { id, name: 'Propriétaire', role: 'valideur' };
  for (const part of String(process.env.COMPTA_EQUIPE || '').split(',')) {
    const [pid, name, role] = part.split(':').map(s => (s || '').trim());
    if (pid && pid === id) return { id, name: name || 'Équipe', role: role === 'valideur' ? 'valideur' : 'lecture' };
  }
  return null;
}
const canValidate = actor => actor?.role === 'valideur';

// ---- Instantané des données + moteur d'anomalies (fonction 6) ------------------------------------
async function loadSnapshot() {
  const snap = {};
  snap.payments = await listAll(T.payments, { fields: Object.values(PAY) });
  snap.orders = await listAll(T.orders, { fields: Object.values(ORD) });
  snap.deliveries = await listAll(T.deliveries, { fields: Object.values(DEL) });
  snap.journal = await listAll(T.journal, { fields: Object.values(J) });
  snap.accounts = await listAll(T.accounts, { fields: Object.values(ACC) });
  snap.expenses = await listAll(T.expenses, { fields: Object.values(EXP) });
  snap.supplierPay = await listAll(T.supplierPay, { fields: Object.values(SUP) });
  snap.recon = await listAll(T.recon, { fields: Object.values(REC) });
  return snap;
}
const jf = e => e.fields || {};
const live = e => sel(jf(e)[J.status]) !== 'Annulé';
const signed = e => (sel(jf(e)[J.status]) === 'Confirmé' ? (sel(jf(e)[J.dir]) === 'Entrée' ? 1 : -1) * num(jf(e)[J.amount]) : 0);
const isTransfer = e => ['Transfert entrant', 'Transfert sortant'].includes(sel(jf(e)[J.nature]));
const payLinked = e => ids(jf(e)[J.payment]).length > 0;

// ---- Écart d'encaissement livreur (paiement à la livraison) : validé ICI, avec commentaire surplus (gain) / manque (perte) ----
const COD_METHOD = 'Paiement à la livraison';
const digitsToNum = x => Number(String(x || '').replace(/\D/g, '')) || 0;
// Relit, dans la note de la LIVRAISON, la dernière déclaration « attendu : X FCFA ; encaissé : Y FCFA » écrite par le premier bot.
function parseCodGap(notes) {
  const t = String(notes || '');
  const all = [...t.matchAll(/attendu\s*:\s*([\d\s\u00a0\u202f.,]+?)\s*FCFA\s*;\s*encaissé\s*:\s*([\d\s\u00a0\u202f.,]+?)\s*FCFA/g)];
  const m = all[all.length - 1]; if (!m) return null;
  const why = [...t.matchAll(/Justification du livreur\s*:\s*([^\n]*)/g)].pop();
  return { expected: digitsToNum(m[1]), actual: digitsToNum(m[2]), reason: why ? why[1].trim() : '' };
}
function gapInfo(delivery, entryAmount) {
  const parsed = parseCodGap(delivery?.fields?.[DEL.notes]);
  const actual = parsed ? parsed.actual : num(entryAmount);
  const expected = parsed ? parsed.expected : null;
  const diff = expected === null ? null : actual - expected;
  return { expected, actual, diff, reason: parsed?.reason || '', kind: diff === null ? 'inconnu' : diff > 0 ? 'surplus' : diff < 0 ? 'manque' : 'aucun' };
}
const gapLabel = g => g.kind === 'surplus' ? `SURPLUS (gain) de ${fmt(g.diff)}`
  : g.kind === 'manque' ? `MANQUE (perte) de ${fmt(-g.diff)}`
  : g.kind === 'aucun' ? 'Aucun écart' : 'Écart non chiffré (montant attendu introuvable)';
const gapNote = g => `Écart d’encaissement livreur validé : ${gapLabel(g)}${g.expected === null ? '' : ` — attendu ${fmt(g.expected)}, encaissé ${fmt(g.actual)}`}.${g.reason ? ` Justification du livreur : ${g.reason}` : ''}${g.comment ? ` Commentaire du valideur : ${g.comment}` : ''}`;
// Écriture liée à un paiement COD encore « À vérifier » : renvoie l'écart, sinon null.
function codGapOf(e, snap) {
  const pid = ids(jf(e)[J.payment])[0]; if (!pid) return null;
  const pay = snap.payments.find(x => x.id === pid);
  if (!pay || sel(pay.fields[PAY.method]) !== COD_METHOD || sel(pay.fields[PAY.state]) !== 'À vérifier') return null;
  const oid = ids(pay.fields[PAY.order])[0];
  const did = ids(jf(e)[J.delivery])[0];
  const delivery = snap.deliveries.find(d => d.id === did) || snap.deliveries.find(d => oid && ids(d.fields[DEL.order]).includes(oid));
  return gapInfo(delivery, jf(e)[J.amount]);
}

function transitAccountId(snap) { return snap.accounts.find(a => text(a.fields[ACC.name]) === COD_TRANSIT_ACCOUNT_NAME)?.id || ''; }

function resolveFinalAccount(snap, delivery) {
  const transit = transitAccountId(snap);
  // Un compte lié qui est le compte de transit lui-même n'est pas un compte final : on l'ignore.
  const linked = ids(delivery.fields[DEL.finalAccount]).filter(id => id !== transit);
  if (linked.length === 1) return { id: linked[0] };
  // Encaissement à la livraison sans moyen déclaré : espèces par défaut.
  const method = sel(delivery.fields[DEL.method]) || 'Espèces';
  const wantedType = METHOD_TO_ACCOUNT_TYPE[method];
  if (!wantedType) return { error: 'Moyen d’encaissement absent : impossible de choisir le compte final.' };
  const cands = snap.accounts.filter(a => a.id !== transit && sel(a.fields[ACC.type]) === wantedType && a.fields[ACC.active] !== false);
  if (cands.length === 1) return { id: cands[0].id };
  return { error: cands.length ? `Plusieurs comptes de type « ${wantedType} » : renseigne « Compte lié » sur la fiche livraison.` : `Aucun compte final de type « ${wantedType} » : crée-le ou renseigne « Compte lié » sur la fiche livraison.` };
}

function detectAnomalies(snap) {
  const out = [];
  const add = (code, severity, title, detail, action) => out.push({ code, severity, title, detail, action });
  const journalLive = snap.journal.filter(live);
  const orderRef = id => text(snap.orders.find(o => o.id === id)?.fields[ORD.ref]) || short(id);

  // Paiements confirmés sans écriture / écritures en double pour un même paiement
  for (const p of snap.payments) {
    const f = p.fields; const state = sel(f[PAY.state]);
    const entries = journalLive.filter(e => ids(jf(e)[J.payment]).includes(p.id));
    if (state === 'Confirmé' && !entries.length) {
      const cod = sel(f[PAY.method]) === 'Paiement à la livraison';
      const hasAcc = ids(f[PAY.account]).length > 0;
      add('PAY_NO_JOURNAL', 3, `Paiement confirmé sans écriture : ${text(f[PAY.ref])}`,
        `${fmt(f[PAY.amount])} · commande ${ids(f[PAY.order]).map(orderRef).join(', ') || '—'}${cod ? ' · encaissement à la livraison (à régulariser via la clôture de livraison)' : (hasAcc ? '' : ' · aucun compte lié')}`,
        !cod && hasAcc ? { label: '📝 Créer l’écriture', cb: `f:p:${p.id}` } : undefined);
    }
    if (entries.length > 1) add('JOURNAL_DUP_PAY', 3, `Écritures en double pour ${text(f[PAY.ref])}`, `${entries.length} écritures : ${entries.map(e => text(jf(e)[J.ref])).join(', ')}`);
    if (state === 'Confirmé' && num(f[PAY.amount]) > 0 && entries.length === 1 && Math.abs(num(jf(entries[0])[J.amount]) - num(f[PAY.amount])) > 0)
      add('PAY_AMOUNT_GAP', 3, `Montant différent paiement/écriture : ${text(f[PAY.ref])}`, `Paiement ${fmt(f[PAY.amount])} · écriture ${fmt(jf(entries[0])[J.amount])}`);
  }
  // Écritures sans origine
  for (const e of journalLive) {
    const f = jf(e); const nature = sel(f[J.nature]);
    const hasOrigin = [J.payment, J.expense, J.purchase, J.supplierPay, J.order, J.delivery].some(k => ids(f[k]).length);
    if (ORIGIN_NATURES.includes(nature) && !hasOrigin) add('JOURNAL_NO_ORIGIN', 2, `Écriture sans origine : ${text(f[J.ref])}`, `${nature} · ${fmt(f[J.amount])}`);
  }
  // Références en double
  const byRef = new Map();
  for (const e of journalLive) { const r = text(jf(e)[J.ref]); if (r) byRef.set(r, [...(byRef.get(r) || []), e]); }
  for (const [r, list] of byRef) if (list.length > 1) add('JOURNAL_DUP_REF', 3, `Référence en double : ${r}`, `${list.length} écritures avec la même référence`);
  // Factures / commandes : statut vs encaissements confirmés
  for (const o of snap.orders) {
    const f = o.fields; const st = sel(f[ORD.status]);
    if (['Annulée', 'Rejetée'].includes(st)) continue;
    const total = num(f[ORD.total]); const paid = num(f[ORD.paid]); const ps = sel(f[ORD.payStatus]); const ref = text(f[ORD.ref]) || short(o.id);
    if (ps === 'Payé' && total > 0 && paid < total) add('INV_PAID_NOT_COVERED', 3, `Marquée PAYÉE mais non couverte : ${ref}`, `Dû ${fmt(total)} · encaissé confirmé ${fmt(paid)} · manque ${fmt(total - paid)}`);
    else if (ps === 'Non payé' && paid > 0) add('INV_STATUS', 2, `Statut « Non payé » mais encaissement : ${ref}`, `Encaissé confirmé ${fmt(paid)} sur ${fmt(total)}`);
    else if (ps === 'Partiellement payé' && (paid <= 0 || (total > 0 && paid >= total))) add('INV_STATUS', 2, `Statut « Partiellement payé » incohérent : ${ref}`, `Encaissé confirmé ${fmt(paid)} sur ${fmt(total)}`);
    if (st === 'Terminée' && num(f[ORD.due]) > 0) add('INV_DONE_DUE', 3, `Commande terminée avec reste à encaisser : ${ref}`, `Reste ${fmt(f[ORD.due])}`);
  }
  // Livraisons : encaissement COD, comptabilisation, remise, transfert
  for (const d of snap.deliveries) {
    const f = d.fields; const collected = num(f[DEL.collected]); if (collected <= 0) continue;
    const ref = text(f[DEL.ref]) || short(d.id);
    const entries = journalLive.filter(e => ids(jf(e)[J.delivery]).includes(d.id));
    const sales = entries.filter(e => sel(jf(e)[J.nature]) === 'Vente client' && sel(jf(e)[J.dir]) === 'Entrée');
    const salesSum = sales.reduce((s, e) => s + num(jf(e)[J.amount]), 0);
    if (!f[DEL.codAccounted] && !sales.length) add('COD_NOT_ACCOUNTED', 3, `Encaissement non comptabilisé : ${ref}`, `${fmt(collected)} encaissés à la livraison, aucune écriture`);
    else if (Math.abs(salesSum - collected) > 0 && sales.length) add('COD_AMOUNT_GAP', 3, `Encaissé ≠ écriture : ${ref}`, `Encaissé ${fmt(collected)} · écritures ${fmt(salesSum)}`);
    const outs = entries.filter(e => sel(jf(e)[J.nature]) === 'Transfert sortant');
    const ins = entries.filter(e => sel(jf(e)[J.nature]) === 'Transfert entrant');
    const outSum = outs.reduce((s, e) => s + num(jf(e)[J.amount]), 0); const inSum = ins.reduce((s, e) => s + num(jf(e)[J.amount]), 0);
    if (f[DEL.handed] && f[DEL.codAccounted] && !f[DEL.transferDone] && !outs.length && !ins.length)
      add('REMISE_PENDING', 2, `Remise déclarée, transfert non enregistré : ${ref}`, `Attendu ${fmt(collected)} · compte transit → compte final`, { label: '💸 Enregistrer la remise', cb: `r:${d.id}` });
    if (outs.length !== ins.length || outSum !== inSum) add('TRANSFER_MISMATCH', 3, `Transfert déséquilibré : ${ref}`, `Sorties ${fmt(outSum)} (${outs.length}) · entrées ${fmt(inSum)} (${ins.length})`);
    else if (f[DEL.transferDone] && inSum < collected) add('REMISE_INCOMPLETE', 3, `Remise incomplète : ${ref}`, `Attendu ${fmt(collected)} · transféré ${fmt(inSum)} · manque ${fmt(collected - inSum)}`);
  }
  // Transferts hors livraison : sorties/entrées globales
  const orphan = journalLive.filter(e => isTransfer(e) && !ids(jf(e)[J.delivery]).length);
  const oOut = orphan.filter(e => sel(jf(e)[J.nature]) === 'Transfert sortant').reduce((s, e) => s + num(jf(e)[J.amount]), 0);
  const oIn = orphan.filter(e => sel(jf(e)[J.nature]) === 'Transfert entrant').reduce((s, e) => s + num(jf(e)[J.amount]), 0);
  if (oOut !== oIn) add('TRANSFER_MISMATCH', 3, 'Transferts manuels déséquilibrés', `Sorties ${fmt(oOut)} · entrées ${fmt(oIn)}`);
  // Écritures non validées
  for (const e of journalLive.filter(x => sel(jf(x)[J.status]) === 'À vérifier')) {
    const linked = payLinked(e); const gap = linked ? codGapOf(e, snap) : null;
    add('JOURNAL_PENDING', 1, `Écriture non validée : ${text(jf(e)[J.ref])}`, `${sel(jf(e)[J.nature])} · ${sel(jf(e)[J.dir])} ${fmt(jf(e)[J.amount])}${gap ? ` · écart d’encaissement livreur : ${gapLabel(gap)}` : (linked ? ' · liée à un paiement : à valider dans le premier bot' : '')}`,
      linked && !gap ? undefined : { label: '✅ VALIDER', cb: `v:${e.id}` });
  }
  // Comptes : solde du journal recalculé et soldes négatifs
  for (const a of snap.accounts) {
    const sum = journalLive.filter(e => ids(jf(e)[J.account]).includes(a.id)).reduce((s, e) => s + signed(e), 0);
    const name = text(a.fields[ACC.name]);
    if (Math.abs(sum - num(a.fields[ACC.journalBal])) > 0) add('ACCOUNT_BALANCE', 3, `Solde incohérent : ${name}`, `Recalculé ${fmt(sum)} · Airtable ${fmt(a.fields[ACC.journalBal])}`);
    if (num(a.fields[ACC.theoretical]) < 0) add('ACCOUNT_NEGATIVE', 3, `Solde négatif : ${name}`, fmt(a.fields[ACC.theoretical]));
  }
  for (const r of snap.recon) {
    const gap = num(r.fields[REC.gap]);
    if (sel(r.fields[REC.status]) === 'Écart à expliquer' || gap !== 0) add('RECON_GAP', 2, `Rapprochement avec écart : ${text(r.fields[REC.ref])}`, `Écart ${fmt(gap)} · statut ${sel(r.fields[REC.status]) || '—'}`);
  }
  // Dépenses / règlements fournisseurs sans écriture
  for (const x of snap.expenses) {
    if (sel(x.fields[EXP.status]) !== 'Payée') continue;
    if (!journalLive.some(e => ids(jf(e)[J.expense]).includes(x.id)))
      add('EXP_NO_JOURNAL', 2, `Dépense payée sans écriture : ${text(x.fields[EXP.ref])}`, `${fmt(x.fields[EXP.amount])} · ${text(x.fields[EXP.desc]) || '—'}${ids(x.fields[EXP.account]).length ? '' : ' · aucun compte lié'}`,
        ids(x.fields[EXP.account]).length ? { label: '📝 Créer l’écriture', cb: `f:e:${x.id}` } : undefined);
  }
  for (const x of snap.supplierPay) {
    if (sel(x.fields[SUP.status]) !== 'Confirmé') continue;
    if (!journalLive.some(e => ids(jf(e)[J.supplierPay]).includes(x.id)))
      add('SUP_NO_JOURNAL', 2, `Règlement fournisseur sans écriture : ${text(x.fields[SUP.ref])}`, `${fmt(x.fields[SUP.amount])}${ids(x.fields[SUP.account]).length ? '' : ' · aucun compte lié'}`,
        ids(x.fields[SUP.account]).length ? { label: '📝 Créer l’écriture', cb: `f:s:${x.id}` } : undefined);
  }
  return out.sort((a, b) => b.severity - a.severity);
}

// ---- Opérations qui écrivent (toutes avec verrou + contrôle anti-doublon + trace) -------------------
const locks = new Set();
async function withLock(key, fn) {
  if (locks.has(key)) return { busy: true };
  locks.add(key);
  try { return await fn(); } finally { locks.delete(key); }
}
const stamp = actor => `Validé par ${actor.name} (${actor.id}) le ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC`;
const appendNote = (old, line) => [String(old || '').trim(), line].filter(Boolean).join('\n');

// Écart d'encaissement livreur (paiement à la livraison) : on enregistre l'écriture au montant réellement encaissé,
// on confirme le paiement, et on laisse un commentaire surplus (gain) ou manque (perte). Les autres paiements
// clients restent validés dans le premier bot.
async function validateCodGap(rec, actor, comment = '') {
  const pid = ids(rec.fields[J.payment])[0];
  const pay = pid ? await getRecord(T.payments, pid) : null;
  if (!pay || sel(pay.fields[PAY.method]) !== COD_METHOD) return { blocked: 'payment' };
  const pstate = sel(pay.fields[PAY.state]); const jstate = sel(rec.fields[J.status]);
  if (jstate === 'Annulé' || pstate === 'Échoué' || pstate === 'Annulé') return { blocked: `statut ${jstate || '—'} / paiement ${pstate || '—'}` };
  if (pstate === 'Confirmé' && jstate === 'Confirmé') return { already: true };
  const oid = ids(pay.fields[PAY.order])[0];
  const did = ids(rec.fields[J.delivery])[0];
  let delivery = did ? await getRecord(T.deliveries, did) : null;
  if (!delivery && oid) delivery = (await listAll(T.deliveries, { fields: [DEL.order, DEL.notes] })).find(d => ids(d.fields[DEL.order]).includes(oid)) || null;
  const g = gapInfo(delivery, rec.fields[J.amount]);
  if (comment) g.comment = comment;
  const note = gapNote(g);
  if (pstate !== 'Confirmé') await patch(T.payments, pid, { [PAY.state]: 'Confirmé' });
  await patch(T.journal, rec.id, { [J.status]: 'Confirmé', [J.notes]: appendNote(appendNote(rec.fields[J.notes], note), stamp(actor)) });
  if (delivery) await patch(T.deliveries, delivery.id, { [DEL.notes]: appendNote(delivery.fields[DEL.notes], `[${today()}] ${note}`) });
  return { validated: [text(rec.fields[J.ref])], gap: g };
}

// Écart d'encaissement livreur (surplus ou manque) qui attend encore la validation : renvoie { ref, gap }, sinon null.
async function codGapNeedingComment(journalId) {
  const rec = await getRecord(T.journal, journalId);
  const pid = ids(rec.fields[J.payment])[0]; if (!pid) return null;
  const pay = await getRecord(T.payments, pid);
  if (sel(pay.fields[PAY.method]) !== COD_METHOD || sel(pay.fields[PAY.state]) === 'Confirmé') return null;
  if (['Annulé'].includes(sel(rec.fields[J.status]))) return null;
  const oid = ids(pay.fields[PAY.order])[0];
  const did = ids(rec.fields[J.delivery])[0];
  let delivery = did ? await getRecord(T.deliveries, did) : null;
  if (!delivery && oid) delivery = (await listAll(T.deliveries, { fields: [DEL.order, DEL.notes] })).find(d => ids(d.fields[DEL.order]).includes(oid)) || null;
  const g = gapInfo(delivery, rec.fields[J.amount]);
  return g.kind === 'surplus' || g.kind === 'manque' ? { ref: text(rec.fields[J.ref]), gap: g } : null;
}
const cleanComment = t => String(t || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);

// Valide une écriture « À vérifier » qui n'est PAS liée à un paiement client (ces dernières relèvent du
// premier bot, sauf l'écart d'encaissement livreur, voir validateCodGap). Pour un transfert, l'écriture jumelle (TRF-OUT / TRF-IN) est validée avec elle.
async function validateJournalEntry(journalId, actor, comment = '') {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`v:${journalId}`, async () => {
    const rec = await getRecord(T.journal, journalId);
    if (payLinked(rec)) return validateCodGap(rec, actor, comment);
    const targets = [rec];
    const ref = text(rec.fields[J.ref]);
    const sibling = ref.startsWith('TRF-OUT-') ? `TRF-IN-${ref.slice(8)}` : (ref.startsWith('TRF-IN-') ? `TRF-OUT-${ref.slice(7)}` : '');
    if (sibling) for (const s of await findJournalByRef(sibling)) targets.push(await getRecord(T.journal, s.id));
    const done = []; let already = 0;
    for (const t of targets) {
      const st = sel(t.fields[J.status]);
      if (st === 'Confirmé') { already += 1; continue; }
      if (st !== 'À vérifier') return { blocked: `statut ${st || 'inconnu'}` };
      await patch(T.journal, t.id, { [J.status]: 'Confirmé', [J.notes]: appendNote(t.fields[J.notes], stamp(actor)) });
      done.push(text(t.fields[J.ref]));
    }
    return done.length ? { validated: done } : { already: true };
  });
}

// Crée (si absente) l'écriture d'un paiement client confirmé non COD. Même référence « PAY-<id> » que le
// premier bot : aucune des deux voies ne peut donc créer un doublon.
async function ensurePaymentEntry(paymentId, actor) {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`f:p:${paymentId}`, async () => {
    const p = await getRecord(T.payments, paymentId); const f = p.fields;
    if (sel(f[PAY.state]) !== 'Confirmé') return { blocked: 'paiement non confirmé' };
    if (sel(f[PAY.method]) === 'Paiement à la livraison') return { blocked: 'encaissement à la livraison : passe par la clôture de livraison' };
    const acc = ids(f[PAY.account])[0]; if (!acc) return { blocked: 'aucun compte lié au paiement' };
    const ref = `PAY-${paymentId}`;
    let entry = (await findJournalByRef(ref))[0];
    const linked = ids(f[PAY.journal]);
    const byLink = linked.length ? linked[0] : '';
    if (!entry && byLink) entry = { id: byLink };
    let created = false;
    if (!entry) {
      entry = await create(T.journal, {
        [J.ref]: ref, [J.date]: f[PAY.date] || today(), [J.nature]: 'Vente client', [J.dir]: 'Entrée', [J.amount]: num(f[PAY.amount]),
        [J.status]: 'Confirmé', [J.payment]: [paymentId], ...(ids(f[PAY.order]).length ? { [J.order]: ids(f[PAY.order]) } : {}),
        ...(text(f[PAY.txn]) ? { [J.txn]: text(f[PAY.txn]).slice(0, 200) } : {}), [J.account]: [acc], [J.notes]: `Écriture créée par le bot comptable. ${stamp(actor)}`
      });
      created = true;
    }
    await patch(T.payments, paymentId, { [PAY.journalDone]: true, [PAY.journal]: [entry.id] });
    return { created, entryId: entry.id };
  });
}

async function ensureSimpleEntry(kind, sourceId, actor) {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`f:${kind}:${sourceId}`, async () => {
    const isExp = kind === 'e'; const table = isExp ? T.expenses : T.supplierPay; const M = isExp ? EXP : SUP;
    const rec = await getRecord(table, sourceId); const f = rec.fields;
    if (isExp ? sel(f[M.status]) !== 'Payée' : sel(f[M.status]) !== 'Confirmé') return { blocked: 'opération non payée / non confirmée' };
    const acc = ids(f[M.account])[0]; if (!acc) return { blocked: 'aucun compte lié' };
    const ref = `${isExp ? 'DEP' : 'FOU'}-${sourceId}`;
    let entry = (await findJournalByRef(ref))[0]; let created = false;
    if (!entry) {
      entry = await create(T.journal, {
        [J.ref]: ref, [J.date]: (isExp ? f[M.payDate] || f[M.date] : f[M.date]) || today(), [J.nature]: isExp ? 'Dépense' : 'Paiement fournisseur', [J.dir]: 'Sortie',
        [J.amount]: Math.abs(num(f[M.amount])), [J.status]: 'Confirmé', [isExp ? J.expense : J.supplierPay]: [sourceId],
        ...(!isExp && ids(f[SUP.purchase]).length ? { [J.purchase]: ids(f[SUP.purchase]) } : {}),
        ...(text(f[M.txn]) ? { [J.txn]: text(f[M.txn]).slice(0, 200) } : {}), [J.account]: [acc], [J.notes]: `Écriture créée par le bot comptable. ${stamp(actor)}`
      });
      created = true;
    }
    await patch(table, sourceId, { [M.journalDone]: true, [M.journal]: [entry.id] });
    return { created, entryId: entry.id };
  });
}

// Remise d'argent : transit → compte final. actualAmount = montant réellement remis (par défaut = attendu).
//  • remis = attendu  → deux écritures Confirmées
//  • remis > attendu  → idem + écriture « Autre » du surplus (enregistré tel quel, sans demande de confirmation)
//  • remis < attendu  → deux écritures « À vérifier » : validation manuelle obligatoire (bouton VALIDER)
async function recordRemise(deliveryId, actor, actualAmount) {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`r:${deliveryId}`, async () => {
    const d = await getRecord(T.deliveries, deliveryId); const f = d.fields;
    const ref = text(f[DEL.ref]) || short(deliveryId);
    const expected = Math.round(num(f[DEL.collected]));
    if (expected <= 0) return { blocked: 'aucun montant encaissé' };
    if (!f[DEL.codAccounted]) return { blocked: 'encaissement non encore comptabilisé' };
    if (!f[DEL.handed]) return { blocked: 'le livreur n’a pas déclaré la remise (« Argent remis à Ahidjo ? »)' };
    const accounts = await listAll(T.accounts, { fields: [ACC.name, ACC.type, ACC.active] });
    const snapLike = { accounts };
    const transit = transitAccountId(snapLike); if (!transit) return { blocked: `compte « ${COD_TRANSIT_ACCOUNT_NAME} » introuvable` };
    const fin = resolveFinalAccount(snapLike, d); if (fin.error) return { blocked: fin.error };
    if (fin.id === transit) return { blocked: 'le compte final ne peut pas être le compte de transit' };
    const actual = actualAmount === undefined ? expected : Math.round(num(actualAmount));
    if (!(actual > 0)) return { blocked: 'montant remis invalide' };
    const refs = { out: `TRF-OUT-${deliveryId}`, in: `TRF-IN-${deliveryId}`, sur: `TRF-SUR-${deliveryId}` };
    const [exOut, exIn, exSur] = await Promise.all([findJournalByRef(refs.out), findJournalByRef(refs.in), findJournalByRef(refs.sur)]);
    if (f[DEL.transferDone] && exOut.length && exIn.length) return { already: true };
    const shortage = actual < expected; const moved = Math.min(actual, expected);
    const status = shortage ? 'À vérifier' : 'Confirmé';
    const base = { [J.date]: today(), [J.status]: status, [J.delivery]: [deliveryId], [J.amount]: moved };
    const note = `Remise ${ref} : attendu ${fmt(expected)}, remis ${fmt(actual)}. Enregistré par ${actor.name} (${actor.id}).`;
    const made = [];
    if (!exOut.length) { await create(T.journal, { ...base, [J.ref]: refs.out, [J.nature]: 'Transfert sortant', [J.dir]: 'Sortie', [J.account]: [transit], [J.notes]: note }); made.push('sortie'); }
    if (!exIn.length) { await create(T.journal, { ...base, [J.ref]: refs.in, [J.nature]: 'Transfert entrant', [J.dir]: 'Entrée', [J.account]: [fin.id], [J.notes]: note }); made.push('entrée'); }
    if (actual > expected && !exSur.length) {
      await create(T.journal, { [J.ref]: refs.sur, [J.date]: today(), [J.nature]: 'Autre', [J.dir]: 'Entrée', [J.amount]: actual - expected, [J.status]: 'Confirmé', [J.delivery]: [deliveryId], [J.account]: [fin.id], [J.notes]: `Surplus de remise ${ref} : ${fmt(actual - expected)}. ${note}` });
      made.push('surplus');
    }
    const gapLine = `Remise (${today()}) : attendu ${fmt(expected)}, remis ${fmt(actual)}${shortage ? ` — MANQUE ${fmt(expected - actual)}, validation manuelle requise` : (actual > expected ? ` — surplus ${fmt(actual - expected)} enregistré` : '')}.`;
    await patch(T.deliveries, deliveryId, { [DEL.transferDone]: true, [DEL.notes]: appendNote(f[DEL.notes], gapLine) });
    return { made, expected, actual, shortage, surplus: Math.max(0, actual - expected), ref };
  });
}

// ---- Telegram : affichage ------------------------------------------------------------------------------
// Menu à 9 boutons. Les rubriques regroupent les anciens boutons (sous-menus) ; les anciens callback_data
// (m:sol, m:his, m:mois, m:act, m:pay, m:fac, m:ano…) restent reconnus pour les anciens messages.
const MENU = {
  inline_keyboard: [
    [{ text: '➕ Saisir', callback_data: 'm:sai' }, { text: '✅ À valider', callback_data: 'm:val' }],
    [{ text: '💰 Comptes', callback_data: 'm:cpt' }, { text: '📊 Bilan', callback_data: 'm:bil' }],
    [{ text: '📒 Journal', callback_data: 'm:jrn' }, { text: '↩️ Annuler une opé…', callback_data: 'm:ann' }],
    [{ text: '💳 Paiements & factures', callback_data: 'm:pf' }],
    [{ text: '💸 Remises & transferts', callback_data: 'm:rem' }],
    [{ text: '👥 Associés', callback_data: 'm:ass' }]
  ]
};
// ===== Boutons permanents (bas de l'écran) + bouton « Menu » de Telegram ===============================
// Le clavier est « is_persistent » : il reste affiché et ne se replie pas. Conversation privée uniquement.
const kbKey = v => String(v || '').replace(/[\uFE0E\uFE0F]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const KB_MENU = '📋 Menu';
const KB_ITEMS = [['➕ Saisir', 'sai'], ['✅ À valider', 'val'], ['💰 Comptes', 'cpt'], ['📊 Bilan', 'bil'], ['📒 Journal', 'jrn'], ['↩️ Annuler une opération', 'ann'],
  ['💳 Paiements & factures', 'pf'], ['💸 Remises & transferts', 'rem'], ['👥 Associés', 'ass']];
function persistentKeyboard() {
  const rows = []; for (let i = 0; i < KB_ITEMS.length; i += 2) rows.push(KB_ITEMS.slice(i, i + 2).map(([text]) => ({ text })));
  return { keyboard: [[{ text: KB_MENU }], ...rows], resize_keyboard: true, one_time_keyboard: false, is_persistent: true, input_field_placeholder: 'Choisis une rubrique' };
}
function keyboardSection(text) { // texte d'un bouton du bas → code de la rubrique (ex. « sai »)
  const key = kbKey(text); if (key === kbKey(KB_MENU)) return 'menu';
  const item = KB_ITEMS.find(([label]) => kbKey(label) === key); return item ? item[1] : '';
}
const sendKeyboard = (chatId, text) => io.telegram('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text, reply_markup: persistentKeyboard() });
let botMenuReady = false;
async function ensureBotMenu() { // une seule fois par démarrage : commandes + bouton « Menu » à côté du champ de saisie
  if (botMenuReady) return; botMenuReady = true;
  try {
    await io.telegram('setMyCommands', { commands: [{ command: 'menu', description: 'Ouvrir le menu' }, { command: 'start', description: 'Afficher les boutons permanents' }] });
    await io.telegram('setChatMenuButton', { menu_button: { type: 'commands' } });
  } catch (error) { botMenuReady = false; console.error('[COMPTA] Menu Telegram :', error.message); }
}
const BACK = [{ text: '⬅️ Menu', callback_data: 'm:menu' }];
const clip = (s, n = 3900) => (s.length > n ? `${s.slice(0, n - 20)}\n… (suite tronquée)` : s);
async function send(chatId, body, keyboard) {
  return io.telegram('sendMessage', { chat_id: chatId, text: clip(body), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: [...(keyboard || []), BACK] } });
}

async function viewPayments(chatId) {
  const snap = await loadSnapshot(); const by = {};
  for (const p of snap.payments) { const s = sel(p.fields[PAY.state]) || '—'; by[s] = by[s] || { n: 0, sum: 0 }; by[s].n += 1; by[s].sum += num(p.fields[PAY.amount]); }
  const lines = ['<b>💳 Paiements</b>', Object.entries(by).map(([s, v]) => `• ${esc(s)} : ${v.n} (${fmt(v.sum)})`).join('\n') || '• aucun paiement'];
  const pending = snap.payments.filter(p => sel(p.fields[PAY.state]) === 'À vérifier');
  if (pending.length) lines.push('\n<b>En attente de traitement</b> (validation dans le premier bot) :', ...pending.slice(0, 8).map(p => `• ${esc(text(p.fields[PAY.ref]))} — ${fmt(p.fields[PAY.amount])} — ${esc(sel(p.fields[PAY.method]))}`));
  const partial = snap.orders.filter(o => !['Annulée', 'Rejetée'].includes(sel(o.fields[ORD.status])) && num(o.fields[ORD.paid]) > 0 && num(o.fields[ORD.due]) > 0);
  if (partial.length) lines.push('\n<b>Paiements incomplets</b> :', ...partial.slice(0, 8).map(o => `• ${esc(text(o.fields[ORD.ref]))} — encaissé ${fmt(o.fields[ORD.paid])} / ${fmt(o.fields[ORD.total])}`));
  const recent = [...snap.payments].sort((a, b) => String(b.fields[PAY.date] || '').localeCompare(String(a.fields[PAY.date] || ''))).slice(0, 6);
  lines.push('\n<b>Historique récent</b> :', ...recent.map(p => `• ${esc(p.fields[PAY.date] || '—')} ${esc(text(p.fields[PAY.ref]))} ${fmt(p.fields[PAY.amount])} (${esc(sel(p.fields[PAY.state]))})`));
  await send(chatId, lines.join('\n'), [[{ text: '🧾 Factures', callback_data: 'm:fac' }]]);
}
async function viewInvoices(chatId) {
  const snap = await loadSnapshot(); const c = { reglee: 0, partielle: 0, impayee: 0 };
  for (const o of snap.orders) {
    if (['Annulée', 'Rejetée'].includes(sel(o.fields[ORD.status]))) continue;
    const total = num(o.fields[ORD.total]); const paid = num(o.fields[ORD.paid]);
    if (total > 0 && paid >= total) c.reglee += 1; else if (paid > 0) c.partielle += 1; else c.impayee += 1;
  }
  const bad = detectAnomalies(snap).filter(a => a.code.startsWith('INV_'));
  const lines = ['<b>🧾 Factures / commandes</b>', `• Réglées : ${c.reglee}\n• Partiellement réglées : ${c.partielle}\n• Impayées : ${c.impayee}`,
    bad.length ? '\n<b>Incohérences de statut</b> :' : '\n✅ Aucun statut incohérent.', ...bad.slice(0, 10).map(a => `🔴 ${esc(a.title)}\n    ${esc(a.detail)}`)];
  await send(chatId, lines.join('\n'), [[{ text: '💳 Paiements', callback_data: 'm:pay' }]]);
}
async function viewAccounts(chatId) {
  const snap = await loadSnapshot(); const anomalies = detectAnomalies(snap).filter(a => a.code.startsWith('ACCOUNT') || a.code === 'RECON_GAP');
  const isTransit = a => text(a.fields[ACC.name]) === COD_TRANSIT_ACCOUNT_NAME;
  const actives = snap.accounts.filter(a => a.fields[ACC.active] !== false);
  const own = actives.filter(a => !isTransit(a)); const transit = actives.find(isTransit);
  const lines = ['<b>💰 Comptes & caisses</b>', ...own.map(a => `• ${esc(text(a.fields[ACC.name]))} (${esc(sel(a.fields[ACC.type]))}) : <b>${fmt(a.fields[ACC.theoretical])}</b>`),
    `\n<b>Total : ${fmt(own.reduce((t, a) => t + num(a.fields[ACC.theoretical]), 0))}</b>`];
  if (transit) lines.push(`En transit chez les livreurs : ${fmt(transit.fields[ACC.theoretical])} (non compté dans le total)`);
  const last = [...snap.recon].sort((a, b) => String(b.fields[REC.date] || '').localeCompare(String(a.fields[REC.date] || ''))).slice(0, 3);
  if (last.length) lines.push('\n<b>Derniers rapprochements</b> :', ...last.map(r => `• ${esc(r.fields[REC.date] || '—')} ${esc(text(r.fields[REC.ref]))} — écart ${fmt(r.fields[REC.gap])} (${esc(sel(r.fields[REC.status]) || '—')})`));
  lines.push(anomalies.length ? '\n<b>Écarts</b> :' : '\n✅ Soldes cohérents avec le journal.', ...anomalies.map(a => `🔴 ${esc(a.title)}\n    ${esc(a.detail)}`));
  await send(chatId, lines.join('\n'));
}
async function viewRemises(chatId, actor) {
  const snap = await loadSnapshot(); const kb = []; const lines = ['<b>💸 Remises & transferts</b>'];
  const rows = snap.deliveries.filter(d => num(d.fields[DEL.collected]) > 0 && d.fields[DEL.codAccounted]);
  if (!rows.length) lines.push('Aucun encaissement à la livraison comptabilisé.');
  for (const d of rows.slice(0, 12)) {
    const f = d.fields; const ref = text(f[DEL.ref]) || short(d.id); const jl = snap.journal.filter(e => live(e) && ids(jf(e)[J.delivery]).includes(d.id));
    const moved = jl.filter(e => sel(jf(e)[J.nature]) === 'Transfert entrant').reduce((s, e) => s + num(jf(e)[J.amount]), 0);
    const state = f[DEL.transferDone] ? (moved >= num(f[DEL.collected]) ? '✅ transféré' : `⚠️ transféré ${fmt(moved)}`) : (f[DEL.handed] ? '🟠 remise déclarée, à enregistrer' : '⏳ chez le livreur');
    lines.push(`• ${esc(ref)} — attendu ${fmt(f[DEL.collected])} — ${state}`);
    if (!f[DEL.transferDone] && f[DEL.handed] && canValidate(actor)) kb.push([{ text: `💸 ${ref}`.slice(0, 40), callback_data: `r:${d.id}` }, { text: '✏️ Autre montant', callback_data: `d:${d.id}` }]);
  }
  const transit = snap.accounts.find(a => a.id === transitAccountId(snap));
  if (transit) lines.push(`\nSolde en transit : <b>${fmt(transit.fields[ACC.theoretical])}</b>`);
  await send(chatId, lines.join('\n'), kb);
}
// Filtres de la rubrique « Anomalies » (sous-menu de « À valider »), selon les tables Airtable concernées.
const ANO_FILTERS = {
  fac: { label: 'factures', prefixes: ['INV_'] },
  cpt: { label: 'comptes', prefixes: ['ACCOUNT_', 'RECON_'] },
  liv: { label: 'livraisons', prefixes: ['COD_', 'REMISE_', 'TRANSFER_'] },
  jrn: { label: 'journal', prefixes: ['JOURNAL_', 'PAY_', 'EXP_', 'SUP_'] }
};
const anoKb = () => [
  [{ text: '🧾 Factures', callback_data: 'm:ano:fac' }, { text: '🏦 Comptes', callback_data: 'm:ano:cpt' }],
  [{ text: '🚚 Livraisons', callback_data: 'm:ano:liv' }, { text: '📒 Journal', callback_data: 'm:ano:jrn' }],
  [{ text: '🚨 Toutes', callback_data: 'm:ano' }, { text: '✅ À valider', callback_data: 'm:val' }]
];
async function viewAnomalies(chatId, actor, filter) {
  const flt = ANO_FILTERS[filter];
  let list = detectAnomalies(await loadSnapshot()); const kb = [];
  if (flt) list = list.filter(a => flt.prefixes.some(p => a.code.startsWith(p)));
  const label = flt ? ` (${flt.label})` : '';
  if (!list.length) return send(chatId, `✅ <b>Aucune anomalie détectée${label}.</b>`, anoKb());
  const lines = [`<b>🚨 Anomalies${label} (${list.length})</b>`];
  for (const a of list.slice(0, 12)) {
    lines.push(`${a.severity >= 3 ? '🔴' : a.severity === 2 ? '🟠' : '🟡'} <b>${esc(a.title)}</b>\n    ${esc(a.detail)}`);
    if (a.action && canValidate(actor) && kb.length < 8) kb.push([{ text: a.action.label, callback_data: a.action.cb }]);
  }
  if (list.length > 12) lines.push(`… et ${list.length - 12} autre(s).`);
  await send(chatId, lines.join('\n'), [...kb, ...anoKb()]);
}
async function viewPending(chatId, actor) {
  const snap = await loadSnapshot();
  const pend = snap.journal.filter(e => sel(jf(e)[J.status]) === 'À vérifier');
  if (!pend.length) return send(chatId, '✅ Aucune opération en attente de validation.', [[{ text: '🚨 Voir les anomalies', callback_data: 'm:ano' }]]);
  for (const e of pend.slice(0, 8)) {
    const f = jf(e); const linked = payLinked(e); const gap = linked ? codGapOf(e, snap) : null;
    const card = `<b>Fiche à valider</b>\n${esc(text(f[J.ref]))}\n${esc(sel(f[J.nature]))} · ${esc(sel(f[J.dir]))} · <b>${fmt(f[J.amount])}</b>\nDate : ${esc(f[J.date] || '—')}\nCompte : ${esc(ids(f[J.account]).map(id => text(snap.accounts.find(a => a.id === id)?.fields[ACC.name])).join(', ') || '—')}\n${text(f[J.notes]) ? `Note : ${esc(text(f[J.notes]).slice(0, 300))}\n` : ''}${gap ? `\n💰 <b>Encaissement livreur avec écart</b>${gap.expected === null ? '' : `\nAttendu : ${fmt(gap.expected)} · Encaissé : ${fmt(gap.actual)}`}\n<b>${esc(gapLabel(gap))}</b>${gap.reason ? `\nJustification : ${esc(gap.reason.slice(0, 300))}` : ''}` : (linked ? '\nℹ️ Liée à un paiement client : à valider dans le premier bot.' : '')}`;
    await send(chatId, card, (linked && !gap) || !canValidate(actor) ? [] : [[{ text: gap ? `✅ VALIDER · ${gap.kind === 'surplus' ? 'surplus (gain)' : gap.kind === 'manque' ? 'manque (perte)' : 'écart'}` : '✅ VALIDER', callback_data: `v:${e.id}` }]]);
  }
  await send(chatId, pend.length > 8 ? `… ${pend.length - 8} autre(s) en attente.` : 'Fin de la liste.', [[{ text: '🚨 Voir les anomalies', callback_data: 'm:ano' }]]);
}


// =====================================================================================================
// NOUVEAUX BOUTONS DU MENU (Solde, Bilan, Historique, Ce mois, Associés, Activité, Export, Achat, Vente,
// Dépense, Sortie de caisse, Annuler une opération).
// Principe : toute saisie passe par la table d'origine (PAIEMENTS, DÉPENSES, PAIEMENTS FOURNISSEURS) créée
// avec « Écriture journal créée ? » déjà cochée, puis le bot écrit lui-même l'écriture du JOURNAL FINANCIER
// (même référence que le reste du bot) : les automatisations Airtable ne peuvent donc pas créer de doublon.
// =====================================================================================================
const T_PARTNERS = 'tblr97ExqtOZHCu2U'; const T_PURCHASES = 'tblOLdm56NuzbrVAM';
const PTN = { name: 'flduaRlx8fRseWyji', role: 'fldWNepzMXJaZxyn7', capital: 'fldEAlOVu3U65Hnln', active: 'fldghULC9dC5BTnvE', status: 'fldiPQwL0V10H7lEl' };
const PUR = { ref: 'flddIJ9dFL9JEsc3n', supplier: 'fldgpbjt47bZ4ClN1', date: 'fldLCBdliHR5NiLzz', currency: 'fldQMobudS30yGcfm', goods: 'fldRJhxYOTaucf7xu', status: 'fldiDu1d1pWRMChWs' };
const EXP_X = { category: 'flddyTIczuvR5vORm', method: 'fldVYf9xJdi4mrWWe' };
const SUP_X = { supplier: 'fldLFc6oL1lftb86p', method: 'fldod84vPCkeSNqZV' };
const ACCOUNT_TYPE_TO_METHOD = { 'Caisse espèces': 'Espèces', 'MTN MoMo': 'MTN MoMo', 'Orange Money': 'Orange Money', 'Banque': 'Virement' };
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
const nowStamp = () => new Date().toISOString().replace('T', ' ').slice(0, 16);
const dateDesc = (a, b) => String(jf(b)[J.date] || '').localeCompare(String(jf(a)[J.date] || '')) || String(b.createdTime || '').localeCompare(String(a.createdTime || ''));
const confirmedFlow = e => sel(jf(e)[J.status]) === 'Confirmé' && !isTransfer(e);
const accountName = (accounts, e) => ids(jf(e)[J.account]).map(id => text(accounts.find(a => a.id === id)?.fields[ACC.name])).filter(Boolean).join(', ') || '—';
const nature = e => sel(jf(e)[J.nature]) || 'Autre';

function flowSummary(entries) {
  const s = { in: {}, out: {}, totalIn: 0, totalOut: 0, n: 0 };
  for (const e of entries.filter(confirmedFlow)) {
    const amount = num(jf(e)[J.amount]); const side = sel(jf(e)[J.dir]) === 'Entrée' ? 'in' : 'out';
    s[side][nature(e)] = (s[side][nature(e)] || 0) + amount; s[side === 'in' ? 'totalIn' : 'totalOut'] += amount; s.n += 1;
  }
  return s;
}
function flowLines(s) {
  const lines = [];
  if (Object.keys(s.in).length) lines.push('<b>Entrées</b>', ...Object.entries(s.in).map(([k, v]) => `• ${esc(k)} : ＋${fmt(v)}`));
  if (Object.keys(s.out).length) lines.push('<b>Sorties</b>', ...Object.entries(s.out).map(([k, v]) => `• ${esc(k)} : －${fmt(v)}`));
  lines.push(`\n<b>Total entrées : ${fmt(s.totalIn)}</b>\n<b>Total sorties : ${fmt(s.totalOut)}</b>\n<b>Résultat net : ${s.totalIn - s.totalOut < 0 ? '－' : '＋'}${fmt(Math.abs(s.totalIn - s.totalOut))}</b>\n<i>Écritures confirmées uniquement ; les transferts entre comptes ne sont pas comptés.</i>`);
  return lines;
}
const readJournal = () => listAll(T.journal, { fields: Object.values(J) });
const readAccounts = () => listAll(T.accounts, { fields: [ACC.name, ACC.type, ACC.theoretical, ACC.active] });

// Sous-menu de période du Bilan : Total · Ce mois · 7 jours (le bouton de la période affichée est masqué).
const periodKb = current => [[{ text: '🧾 Total', callback_data: 'm:bil', k: 'bil' }, { text: '📅 Ce mois', callback_data: 'm:mois', k: 'mois' }, { text: '🕒 7 jours', callback_data: 'm:act', k: 'act' }]
  .filter(x => x.k !== current).map(({ text: t, callback_data }) => ({ text: t, callback_data }))];
async function viewBilan(chatId) {
  const entries = await readJournal();
  await send(chatId, ['<b>🧾 Bilan (depuis le début)</b>', ...flowLines(flowSummary(entries))].join('\n'), periodKb('bil'));
}
async function viewMonth(chatId) {
  const month = today().slice(0, 7); const entries = (await readJournal()).filter(e => String(jf(e)[J.date] || '').startsWith(month));
  const label = new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const pend = entries.filter(e => sel(jf(e)[J.status]) === 'À vérifier').length;
  await send(chatId, [`<b>📅 Ce mois — ${esc(label)}</b>`, ...flowLines(flowSummary(entries)), pend ? `\n🟠 ${pend} écriture(s) du mois à vérifier (rubrique « À valider »).` : ''].join('\n'), periodKb('mois'));
}
async function viewJournal(chatId) {
  const [entries, accounts] = await Promise.all([readJournal(), readAccounts()]);
  const recent = entries.filter(live).sort(dateDesc).slice(0, 15);
  const pend = entries.filter(e => sel(jf(e)[J.status]) === 'À vérifier').length;
  const lines = [`<b>📒 Journal financier</b> — 15 dernières écritures sur ${entries.length}${pend ? ` · 🟠 ${pend} à vérifier` : ''}`, ...recent.map(e => {
    const f = jf(e);
    return `• ${esc(f[J.date] || '—')} ${esc(nature(e))} ${sel(f[J.dir]) === 'Entrée' ? '＋' : '－'}${fmt(f[J.amount])} [${esc(sel(f[J.status]))}]\n    ${esc(accountName(accounts, e))} · ${esc(text(f[J.ref]))}`;
  })];
  const row = [{ text: '📤 Export CSV', callback_data: 'm:exp' }];
  if (pend) row.push({ text: '✅ À valider', callback_data: 'm:val' });
  await send(chatId, lines.join('\n'), [row]);
}
async function viewActivity(chatId) {
  const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const entries = (await readJournal()).filter(e => live(e) && String(jf(e)[J.date] || '') >= since);
  const days = new Map();
  for (const e of entries) { const d = String(jf(e)[J.date]); const x = days.get(d) || { n: 0, in: 0, out: 0 }; x.n += 1; if (confirmedFlow(e)) x[sel(jf(e)[J.dir]) === 'Entrée' ? 'in' : 'out'] += num(jf(e)[J.amount]); days.set(d, x); }
  const lines = ['<b>🕒 Activité des 7 derniers jours</b>', ...[...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([d, x]) => `• ${esc(d)} : ${x.n} écriture(s) · ＋${fmt(x.in)} · －${fmt(x.out)}`)];
  if (!days.size) lines.push('Aucune écriture sur cette période.');
  const pend = entries.filter(e => sel(jf(e)[J.status]) === 'À vérifier').length;
  if (pend) lines.push(`\n🟠 ${pend} écriture(s) à vérifier.`);
  await send(chatId, lines.join('\n'), periodKb('act'));
}
async function viewPartners(chatId) {
  const rows = await listAll(T_PARTNERS, { fields: Object.values(PTN) });
  const active = rows.filter(r => r.fields[PTN.active] !== false && sel(r.fields[PTN.status]) !== 'Retiré');
  const lines = ['<b>👥 Associés</b>', ...active.map(r => `• ${esc(text(r.fields[PTN.name]))}${text(r.fields[PTN.role]) ? ` (${esc(text(r.fields[PTN.role]))})` : ''} — capital ${Math.round(num(r.fields[PTN.capital]) * 10000) / 100} %${sel(r.fields[PTN.status]) && sel(r.fields[PTN.status]) !== 'Actif' ? ` · ${esc(sel(r.fields[PTN.status]))}` : ''}`)];
  if (!active.length) lines.push('Aucun associé actif.');
  else lines.push(`\nTotal du capital réparti : ${Math.round(active.reduce((s, r) => s + num(r.fields[PTN.capital]), 0) * 10000) / 100} %`);
  await send(chatId, lines.join('\n'));
}

// Export CSV du journal financier (envoyé comme document Telegram).
const csvCell = v => { let s = String(v ?? '').replace(/[\r\n]+/g, ' '); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
async function viewExport(chatId) {
  const [entries, accounts] = await Promise.all([readJournal(), readAccounts()]);
  const rows = [...entries].sort(dateDesc);
  const csv = `\uFEFF${['Référence', 'Date', 'Nature', 'Sens', 'Montant (FCFA)', 'Statut', 'Compte', 'Notes'].map(csvCell).join(';')}\n${rows.map(e => { const f = jf(e); return [text(f[J.ref]), f[J.date] || '', nature(e), sel(f[J.dir]), num(f[J.amount]), sel(f[J.status]), accountName(accounts, e), text(f[J.notes])].map(csvCell).join(';'); }).join('\n')}\n`;
  await io.telegramFile('sendDocument', { chat_id: chatId, caption: `📤 Journal financier : ${rows.length} écriture(s) au ${today()}.`, reply_markup: JSON.stringify({ inline_keyboard: [BACK] }) }, { field: 'document', name: `journal-financier-${today()}.csv`, type: 'text/csv', content: csv });
}

// ---- Saisies : Achat / Vente / Dépense / Sortie de caisse ---------------------------------------------
const OPS = {
  achat: { icon: '🛒', title: 'Achat', out: true, ask: 'Achat : envoie le montant payé puis le fournisseur (facultatif).\nExemple : 150000 Guangzhou' },
  vente: { icon: '💵', title: 'Vente encaissée', out: false, ask: 'Vente encaissée : envoie le montant puis le client (facultatif).\nExemple : 25000 Awa' },
  depense: { icon: '🧰', title: 'Dépense', out: true, ask: 'Dépense : envoie le montant puis la description.\nExemple : 5000 Transport colis' },
  sortie: { icon: '🏛️', title: 'Sortie de caisse', out: true, ask: 'Sortie de caisse : envoie le montant puis le motif.\nExemple : 20000 Retrait Ahidjo' }
};
const OP_KEYS = Object.keys(OPS).join('|');
const DENIED_TEXT = '⛔ Action réservée aux personnes habilitées à valider.';
async function viewSaisir(chatId, actor) {
  if (!canValidate(actor)) return send(chatId, DENIED_TEXT);
  return send(chatId, '<b>➕ Saisir</b>\nQue veux-tu enregistrer ?', [
    [{ text: '💵 Vente', callback_data: 'm:ven' }, { text: '🛒 Achat', callback_data: 'm:ach' }],
    [{ text: '🧰 Dépense', callback_data: 'm:dep' }, { text: '🏛️ Sortie de caisse', callback_data: 'm:sor' }]
  ]);
}
async function askOperation(chatId, actor, kind) {
  if (!canValidate(actor)) return send(chatId, DENIED_TEXT);
  return io.telegram('sendMessage', { chat_id: chatId, text: `${OPS[kind].icon} ${OPS[kind].ask}\n\nRéponds à ce message (pour abandonner, touche Menu). [OP|${kind}]`, reply_markup: { force_reply: true, selective: true } });
}
function parseOperation(t) {
  const m = String(t || '').trim().match(/^(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+|\d+)\s*(?:FCFA|F)?(?=\s|$)\s*(.*)$/i);
  if (!m) return null;
  const amount = Number(m[1].replace(/\D/g, ''));
  if (!(amount > 0) || amount > 1e9) return null;
  return { amount, label: m[2].replace(/[\u0000-\u001f|\[\]]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) };
}
async function offerAccounts(chatId, kind, parsed) {
  const accounts = await readAccounts(); const transit = transitAccountId({ accounts });
  const usable = accounts.filter(a => a.id !== transit && a.fields[ACC.active] !== false);
  if (!usable.length) return send(chatId, '⚠️ Aucun compte actif trouvé dans Airtable.');
  const op = OPS[kind];
  const kb = usable.slice(0, 10).map(a => [{ text: `${text(a.fields[ACC.name])} · ${fmt(a.fields[ACC.theoretical])}`.slice(0, 60), callback_data: `o:${a.id}` }]);
  return send(chatId, `${op.icon} <b>${op.title}</b> : <b>${fmt(parsed.amount)}</b>${parsed.label ? `\n${esc(parsed.label)}` : ''}\n${op.out ? 'Payé depuis' : 'Encaissé sur'} quel compte ?\n[OPC|${kind}|${parsed.amount}|${esc(parsed.label)}]`, kb);
}
async function executeOperation(kind, amount, label, accountId, actor, token) {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`o:${token}`, async () => {
    const op = OPS[kind]; if (!op || !(amount > 0)) return { blocked: 'opération invalide' };
    const acc = await getRecord(T.accounts, accountId); const f = acc.fields; const accName = text(f[ACC.name]);
    if (f[ACC.active] === false) return { blocked: `le compte « ${accName} » est inactif` };
    if (accName === COD_TRANSIT_ACCOUNT_NAME) return { blocked: 'le compte de transit se gère dans « Remises & transferts »' };
    if (op.out && num(f[ACC.theoretical]) < amount) return { blocked: `solde insuffisant sur « ${accName} » (${fmt(f[ACC.theoretical])})` };
    const method = ACCOUNT_TYPE_TO_METHOD[sel(f[ACC.type])] || 'Autre';
    const by = `Saisi par ${actor.name} (${actor.id}) le ${nowStamp()} UTC`;
    let ref;
    if (kind === 'vente') {
      const pay = await create(T.payments, { [PAY.ref]: `VEN-${uid()}`, [PAY.date]: today(), [PAY.amount]: amount, [PAY.method]: method, [PAY.state]: 'Confirmé', [PAY.account]: [accountId], [PAY.journalDone]: true });
      ref = `PAY-${pay.id}`;
      const entry = await create(T.journal, { [J.ref]: ref, [J.date]: today(), [J.nature]: 'Vente client', [J.dir]: 'Entrée', [J.amount]: amount, [J.status]: 'Confirmé', [J.payment]: [pay.id], [J.account]: [accountId], [J.notes]: `Vente saisie au bot comptable${label ? ` — client : ${label}` : ''}. ${by}` });
      await patch(T.payments, pay.id, { [PAY.journal]: [entry.id] });
    } else if (kind === 'depense') {
      const exp = await create(T.expenses, { [EXP.ref]: `DEP-${uid()}`, [EXP.date]: today(), [EXP.payDate]: today(), [EXP.desc]: label || 'Dépense saisie au bot comptable', [EXP.amount]: amount, [EXP.status]: 'Payée', [EXP.account]: [accountId], [EXP.journalDone]: true, [EXP_X.category]: 'Autre', [EXP_X.method]: method });
      ref = `DEP-${exp.id}`; await ensureSimpleEntry('e', exp.id, actor);
    } else if (kind === 'achat') {
      const purchase = await create(T_PURCHASES, { [PUR.ref]: `ACH-${uid()}`, [PUR.supplier]: label || 'Fournisseur', [PUR.date]: today(), [PUR.currency]: 'FCFA', [PUR.goods]: amount, [PUR.status]: 'Commandé' });
      const sp = await create(T.supplierPay, { [SUP.ref]: `REG-${uid()}`, [SUP.date]: today(), [SUP.amount]: amount, [SUP.status]: 'Confirmé', [SUP.account]: [accountId], [SUP.purchase]: [purchase.id], [SUP.journalDone]: true, [SUP_X.supplier]: label || 'Fournisseur', [SUP_X.method]: method });
      ref = `FOU-${sp.id}`; await ensureSimpleEntry('s', sp.id, actor);
    } else {
      ref = `RET-${uid()}`;
      await create(T.journal, { [J.ref]: ref, [J.date]: today(), [J.nature]: 'Retrait', [J.dir]: 'Sortie', [J.amount]: amount, [J.status]: 'Confirmé', [J.account]: [accountId], [J.notes]: `${label || 'Sortie de caisse'}. ${by}` });
    }
    return { op, amount, accName, ref, label };
  });
}
function reportOperation(r) {
  if (r.busy) return '⏳ Opération déjà en cours.';
  if (r.denied) return DENIED_TEXT;
  if (r.blocked) return `⛔ ${esc(r.blocked)}`;
  return `✅ Enregistré — ${r.op.title} : <b>${fmt(r.amount)}</b>${r.label ? ` (${esc(r.label)})` : ''}\n${r.op.out ? 'Payé depuis' : 'Encaissé sur'} : ${esc(r.accName)}\nÉcriture du journal : ${esc(r.ref)}`;
}
const OP_ERROR_TEXT = '⚠️ Erreur pendant l’enregistrement. Ouvre « 🚨 Anomalies » : si une écriture reste à régulariser, un bouton « 📝 Créer l’écriture » l’y attend. Sinon, recommence la saisie.';

// ---- Annuler une opération (contre-écriture : statut « Annulé », jamais de suppression) -------------------
async function viewCancelList(chatId, actor) {
  if (!canValidate(actor)) return send(chatId, DENIED_TEXT);
  const [entries, accounts] = await Promise.all([readJournal(), readAccounts()]);
  const list = entries.filter(e => live(e) && !isTransfer(e)).sort(dateDesc).slice(0, 8);
  if (!list.length) return send(chatId, 'Aucune écriture à annuler.');
  return send(chatId, '<b>↩️ Annuler une opération</b>\nChoisis l’écriture (les 8 dernières).', list.map(e => [{ text: `↩️ ${fmt(jf(e)[J.amount])} · ${nature(e)} · ${String(jf(e)[J.date] || '').slice(5)} · ${accountName(accounts, e)}`.slice(0, 60), callback_data: `x:${e.id}` }]));
}
async function cancelPlan(rec) {
  const f = rec.fields; const ref = text(f[J.ref]);
  if (sel(f[J.status]) === 'Annulé') return { blocked: 'cette écriture est déjà annulée' };
  if (isTransfer(rec)) return { blocked: 'transfert de remise : à corriger via « Remises & transferts »' };
  const pid = ids(f[J.payment])[0]; const eid = ids(f[J.expense])[0]; const sid = ids(f[J.supplierPay])[0];
  if (pid) {
    const p = await getRecord(T.payments, pid);
    if (ids(p.fields[PAY.order]).length || !text(p.fields[PAY.ref]).startsWith('VEN-')) return { blocked: 'paiement client lié à une commande : à traiter dans le premier bot ou dans Airtable' };
    return { source: { table: T.payments, id: pid, fields: { [PAY.state]: 'Échoué' } } };
  }
  if (eid) return { source: { table: T.expenses, id: eid, fields: { [EXP.status]: 'Annulée' } } };
  if (sid) return { source: { table: T.supplierPay, id: sid, fields: { [SUP.status]: 'Annulé' } } };
  if (ids(f[J.delivery]).length || ids(f[J.order]).length || ids(f[J.purchase]).length) return { blocked: 'écriture liée à une commande ou une livraison : à corriger dans Airtable' };
  if (!ref.startsWith('RET-')) return { blocked: 'écriture non créée par ce bot : à corriger dans Airtable' };
  return {};
}
async function askCancel(chatId, actor, journalId) {
  if (!canValidate(actor)) return send(chatId, DENIED_TEXT);
  const rec = await getRecord(T.journal, journalId); const plan = await cancelPlan(rec); const f = rec.fields;
  const card = `<b>↩️ Annuler cette écriture ?</b>\n${esc(text(f[J.ref]))}\n${esc(nature(rec))} · ${esc(sel(f[J.dir]))} · <b>${fmt(f[J.amount])}</b>\nDate : ${esc(f[J.date] || '—')}`;
  if (plan.blocked) return send(chatId, `${card}\n\n⛔ ${esc(plan.blocked)}`);
  return send(chatId, `${card}\n\nL’écriture passera à « Annulé » (rien n’est supprimé) et l’opération d’origine sera annulée aussi.`, [[{ text: '✅ Oui, annuler', callback_data: `xc:${journalId}` }]]);
}
async function cancelEntry(journalId, actor) {
  if (!canValidate(actor)) return { denied: true };
  return withLock(`x:${journalId}`, async () => {
    const rec = await getRecord(T.journal, journalId); const plan = await cancelPlan(rec);
    if (plan.blocked) return { blocked: plan.blocked };
    if (plan.source) await patch(plan.source.table, plan.source.id, plan.source.fields);
    await patch(T.journal, journalId, { [J.status]: 'Annulé', [J.notes]: appendNote(rec.fields[J.notes], `Annulée par ${actor.name} (${actor.id}) le ${nowStamp()} UTC`) });
    return { cancelled: text(rec.fields[J.ref]), amount: num(rec.fields[J.amount]) };
  });
}

// ---- Routage Telegram -------------------------------------------------------------------------------
const ERROR_TEXT = '⚠️ Erreur Airtable : réessaie dans un instant. Si une opération était en cours, appuie à nouveau : elle reprend sans créer de doublon.';
function reportResult(kind, r) {
  if (r.busy) return '⏳ Opération déjà en cours.';
  if (r.denied) return '⛔ Action réservée aux personnes habilitées à valider.';
  if (r.blocked === 'payment') return 'ℹ️ Cette écriture est liée à un paiement client : elle se valide dans le premier bot.';
  if (r.blocked) return `⛔ ${r.blocked}`;
  if (r.already) return 'ℹ️ Déjà traité : rien n’a été modifié.';
  if (kind === 'v') return `✅ Validé : ${r.validated.join(', ')}${r.gap ? `\n💬 ${gapLabel(r.gap)} — commentaire enregistré dans l’écriture et la livraison.${r.gap.comment ? `\n📝 ${esc(r.gap.comment)}` : ''}` : ''}`;
  if (kind === 'f') return r.created ? '✅ Écriture créée et liée.' : 'ℹ️ L’écriture existait déjà : liaison rétablie, aucun doublon.';
  if (kind === 'r') {
    const head = `✅ Remise ${r.ref} enregistrée (${r.made.join(', ') || 'écritures déjà présentes, case cochée'}).`;
    if (r.shortage) return `${head}\n⚠️ Manque de ${fmt(r.expected - r.actual)} : écritures « À vérifier ». Appuie sur VALIDER dans « À valider » pour les confirmer.`;
    return r.surplus ? `${head}\nSurplus de ${fmt(r.surplus)} enregistré.` : head;
  }
  return 'OK';
}

async function openSection(chatId, actor, a, b) {
  if (a === 'menu') return io.telegram('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: '<b>Bot comptable NordShop</b>\n📋 Menu : touche une action.', reply_markup: MENU });
  const askKind = { ach: 'achat', ven: 'vente', dep: 'depense', sor: 'sortie' }[a];
  if (askKind) return askOperation(chatId, actor, askKind);
  const view = { sai: viewSaisir, val: viewPending, ano: viewAnomalies, cpt: viewAccounts, sol: viewAccounts,
    bil: viewBilan, mois: viewMonth, act: viewActivity, jrn: viewJournal, his: viewJournal, exp: viewExport,
    pf: viewPayments, pay: viewPayments, fac: viewInvoices, rem: viewRemises, ann: viewCancelList, ass: viewPartners }[a];
  return view ? view(chatId, actor, b) : undefined;
}

async function handleCallback(cb) {
  const actor = actorOf(cb.from?.id); const chatId = cb.message?.chat?.id;
  const ack = text0 => io.telegram('answerCallbackQuery', { callback_query_id: cb.id, text: text0, show_alert: false }).catch(() => {});
  if (!actor || !chatId) return ack('Accès refusé.');
  const [kind, a, b] = String(cb.data || '').split(':');
  try {
    if (kind === 'm') { await ack(); return openSection(chatId, actor, a, b); }
    if (kind === 'o') {
      if (!canValidate(actor)) { await ack('Réservé aux valideurs.'); return; }
      const m = String(cb.message?.text || '').match(new RegExp(`\\[OPC\\|(${OP_KEYS})\\|(\\d+)\\|([^\\]]*)\\]`));
      if (!m) { await ack('Demande expirée : recommence la saisie.'); return; }
      await ack();
      await io.telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      try { return send(chatId, reportOperation(await executeOperation(m[1], Number(m[2]), m[3].trim(), a, actor, `${chatId}:${cb.message.message_id}`))); }
      catch (error) { console.error('[COMPTA] Erreur saisie :', error.message); return send(chatId, OP_ERROR_TEXT).catch(() => {}); }
    }
    if (kind === 'x') { await ack(); return askCancel(chatId, actor, a); }
    if (kind === 'xc') {
      await ack();
      await io.telegram('editMessageReplyMarkup', { chat_id: chatId, message_id: cb.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      const r = await cancelEntry(a, actor);
      return send(chatId, r.busy ? '⏳ Opération déjà en cours.' : r.denied ? DENIED_TEXT : r.blocked ? `⛔ ${esc(r.blocked)}` : `✅ Écriture ${esc(r.cancelled)} annulée (${fmt(r.amount)}). L’opération d’origine est annulée aussi.`);
    }
    if (kind === 'v') {
      if (canValidate(actor)) {
        const need = await codGapNeedingComment(a);
        if (need) {
          await ack();
          return io.telegram('sendMessage', { chat_id: chatId, text: `💬 Commentaire de l’écart — ${need.ref}\n${gapLabel(need.gap)} (attendu ${fmt(need.gap.expected)}, encaissé ${fmt(need.gap.actual)})\n\nRéponds à ce message avec ton commentaire (cause du ${need.gap.kind === 'surplus' ? 'surplus' : 'manque'}). L’écriture sera validée dès que tu auras répondu.\n[VALIDATION_ECART|${a}]`, reply_markup: { force_reply: true, selective: true, input_field_placeholder: 'Commentaire sur l’écart' } });
        }
      }
      const r = await validateJournalEntry(a, actor); await ack(); return send(chatId, reportResult('v', r));
    }
    if (kind === 'f') { const r = a === 'p' ? await ensurePaymentEntry(b, actor) : await ensureSimpleEntry(a, b, actor); await ack(); return send(chatId, reportResult('f', r)); }
    if (kind === 'r') { const r = await recordRemise(a, actor); await ack(); return send(chatId, reportResult('r', r)); }
    if (kind === 'd') {
      if (!canValidate(actor)) { await ack('Réservé aux valideurs.'); return; }
      await ack();
      const d = await getRecord(T.deliveries, a);
      return io.telegram('sendMessage', { chat_id: chatId, text: `✏️ Remise ${text(d.fields[DEL.ref])} [${a}]\nAttendu : ${fmt(d.fields[DEL.collected])}. Réponds à ce message avec le montant réellement remis (en chiffres).`, reply_markup: { force_reply: true, selective: true } });
    }
    return ack();
  } catch (error) {
    console.error('[COMPTA] Erreur callback :', cb.data, error.message);
    await ack(); return send(chatId, ERROR_TEXT).catch(() => {});
  }
}

async function handleMessage(msg) {
  const actor = actorOf(msg.from?.id); const chatId = msg.chat?.id; if (!chatId) return;
  if (!actor) return io.telegram('sendMessage', { chat_id: chatId, text: 'Accès refusé.' }).catch(() => {});
  const t = String(msg.text || '').trim();
  const priv = msg.chat?.type === 'private';
  try {
    const replied = msg.reply_to_message?.text || '';
    if (priv && replied) await sendKeyboard(chatId, '👇 Boutons permanents rétablis.').catch(() => {}); // une saisie guidée masque le clavier : on le remet
    const vg = replied.match(/\[VALIDATION_ECART\|(rec[A-Za-z0-9]{14})\]/);
    if (vg) {
      const comment = cleanComment(t);
      if (comment.length < 3) return io.telegram('sendMessage', { chat_id: chatId, text: '⚠️ Commentaire trop court. Explique l’écart en quelques mots, en répondant au message du bot.', reply_to_message_id: msg.message_id });
      return send(chatId, reportResult('v', await validateJournalEntry(vg[1], actor, comment)));
    }
    const op = replied.match(new RegExp(`\\[OP\\|(${OP_KEYS})\\]`));
    if (op) {
      if (!canValidate(actor)) return send(chatId, DENIED_TEXT);
      const parsed = parseOperation(t);
      if (!parsed) return io.telegram('sendMessage', { chat_id: chatId, text: '⚠️ Montant non reconnu. Réponds au message avec le montant en chiffres, puis un libellé facultatif. Exemple : 25000 Awa', reply_to_message_id: msg.message_id });
      return offerAccounts(chatId, op[1], parsed);
    }
    const m = replied.match(/^✏️ Remise .*\[(rec[A-Za-z0-9]{14})\]/);
    if (m && /^[\d\s.,]+(FCFA|F)?$/i.test(t)) {
      const amount = Number(t.replace(/[^\d]/g, ''));
      return send(chatId, reportResult('r', await recordRemise(m[1], actor, amount)));
    }
    if (priv) {
      const section = /^\/(start|menu)(@\w+)?$/i.test(t) ? '' : keyboardSection(t);
      if (section) return openSection(chatId, actor, section); // bouton du bas
      await sendKeyboard(chatId, '<b>Bot comptable NordShop</b>\n👇 Les boutons du bas restent affichés en permanence.');
    }
    return io.telegram('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: `<b>Bot comptable NordShop</b>\nConnecté : ${esc(actor.name)} (${actor.role === 'valideur' ? 'peut valider' : 'consultation'}).\nChoisis une rubrique.`, reply_markup: MENU });
  } catch (error) {
    console.error('[COMPTA] Erreur message :', error.message);
    await io.telegram('sendMessage', { chat_id: chatId, text: ERROR_TEXT }).catch(() => {});
  }
}

const seenUpdates = new Set();
async function processUpdate(update) {
  if (update.update_id !== undefined) { if (seenUpdates.has(update.update_id)) return; seenUpdates.add(update.update_id); if (seenUpdates.size > 500) seenUpdates.delete(seenUpdates.values().next().value); }
  if (update.callback_query) return handleCallback(update.callback_query);
  if (update.message) return handleMessage(update.message);
}

exports.handler = async event => {
  const secret = process.env.TELEGRAM_COMPTA_WEBHOOK_SECRET;
  if (!process.env.TELEGRAM_COMPTA_BOT_TOKEN || !secret) return json(503, { error: 'Bot comptable non configuré.' });
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  if (!safeEqual(headers['x-telegram-bot-api-secret-token'] || '', secret)) return json(403, { error: 'Accès refusé.' });
  let update; try { update = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON invalide.' }); }
  await ensureBotMenu();
  try { await processUpdate(update); } catch (error) { console.error('[COMPTA] Erreur :', error.message); }
  return json(200, { ok: true });
};

// Exposé uniquement pour les tests.
exports._test = { persistentKeyboard, keyboardSection, parseOperation, executeOperation, cancelEntry, cancelPlan, flowSummary, MENU, io, detectAnomalies, loadSnapshot, validateJournalEntry, ensurePaymentEntry, ensureSimpleEntry, recordRemise, actorOf, processUpdate, codGapNeedingComment, T, ORD, PAY, DEL, J, ACC, EXP, SUP, REC, seen: seenUpdates, COD_TRANSIT_ACCOUNT_NAME };
