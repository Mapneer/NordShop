'use strict';

// =====================================================================================================
// NordShop — BOT ADMIN (troisième bot Telegram : supervision stratégique de la base RTB)
// Emplacement : bots/NordShop_Admin/bot-admin.js
//
// Point d'entrée : le SITE WEB, comme les deux autres bots.
//   Telegram  →  https://<ton-site>/api/telegram-admin  →  netlify/functions/admin.js  →  ce fichier
//   • Render / local : route POST /api/telegram-admin dans server.js
// Il ne remplace ni le bot Commercial ni le bot Compta : il LIT tout, tranche quelques exceptions et
// exporte / vide les données. Aucune automatisation Airtable ou Make n'est nécessaire.
//
// Variables d'environnement (Render / Netlify / .env) — JAMAIS dans le code :
//   AIRTABLE_TOKEN, AIRTABLE_BASE_ID        même base que le site
//        scopes du jeton : data.records:read, data.records:write (décisions + suppression),
//        schema.bases:read (facultatif : ordre des colonnes de l'export et tables ajoutées plus tard)
//   TELEGRAM_ADMIN_BOT_TOKEN                jeton du TROISIÈME bot (BotFather)
//   TELEGRAM_ADMIN_WEBHOOK_SECRET           secret du webhook (lettres, chiffres, _ et - uniquement)
//   TELEGRAM_CHAT_ID                        le propriétaire : seul à pouvoir EXPORTER et VIDER
//   ADMIN_EQUIPE                            « 111111111:Salim:admin,222222222:Noura:lecture »
//        admin = consulte + boutons de décision ; lecture = consulte seulement
// Guide d'installation : docs/BOT_ADMIN.md
// =====================================================================================================

const { timingSafeEqual, createHmac } = require('crypto');
const zlib = require('zlib');

const AIRTABLE_API = 'https://api.airtable.com/v0';
const TELEGRAM_API = 'https://api.telegram.org';
const BASE_ID = require('../../lib/airtable-base').getBaseId();
const MAX_FILE_BYTES = 49 * 1024 * 1024;          // limite Telegram : 50 Mo par fichier
const WIPE_TTL_MS = 15 * 60 * 1000;               // le code de suppression expire après 15 minutes
const DELETE_PAUSE_MS = 230;                      // Airtable : 5 requêtes / seconde / base

// ---- Catalogue des tables (identifiants réels de la base RTB) ---------------------------------------
// group : v = ventes · f = finance · s = stock & achats · r = recherches du site · k = référentiels
const TABLES = [
  { id: 'tbloTw30Mi3qAS83d', name: 'CLIENTS', primary: 'fld2rAEyjSzsOKP8C', group: 'v' },
  { id: 'tblXE4ct4uX24SKDi', name: 'COMMANDES', primary: 'fldBr8SDbD4CXJit6', group: 'v' },
  { id: 'tbl7mrLk4IoZ72W2C', name: 'LIGNES DE COMMANDE', primary: 'fldYVIDvweQ4m8Irw', group: 'v' },
  { id: 'tblNDzf7BEtctjNE4', name: 'LIVRAISONS', primary: 'fldjFFixaEDwTbek4', group: 'v' },
  { id: 'tblBjCoo7ZEETeiNf', name: 'DEMANDES DE REGROUPEMENT', primary: 'fld44VrafOj9VKfzR', group: 'v' },
  { id: 'tbljTA1HpCyOa5Yjo', name: 'PAIEMENTS', primary: 'fldqnziY9VelcVmuD', group: 'v' },
  { id: 'tbl7gZr0R30CzSlsk', name: 'JOURNAL FINANCIER', primary: 'fldWQnHYQhn6qbz3L', group: 'f' },
  { id: 'tblFYtIkBq63Mo9ni', name: 'DÉPENSES', primary: 'fldTf5D9W4Ma0BabL', group: 'f' },
  { id: 'tblEYIS0m6x942Fwc', name: 'PAIEMENTS FOURNISSEURS', primary: 'fld4dRx5aOcz1GN3P', group: 'f' },
  { id: 'tbl43vplfOWp0OqJh', name: 'RAPPROCHEMENTS BANCAIRES', primary: 'fld1YSdQKvj6r7fDW', group: 'f' },
  { id: 'tblkFBGu93zvFm1Y0', name: 'MOUVEMENTS DE STOCK', primary: 'fldeExewgALK1BLRC', group: 's' },
  { id: 'tblOLdm56NuzbrVAM', name: 'ACHATS & IMPORTATIONS', primary: 'flddIJ9dFL9JEsc3n', group: 's' },
  { id: 'tblqUeFY3xzjigaTD', name: "LIGNES D'ACHAT", primary: 'fld1ktl5Cr8O52Imu', group: 's' },
  { id: 'tbl79GmUBuI2MAtqO', name: 'ALERTES', primary: 'fldB46BXeRpQZj8CL', group: 's' },
  { id: 'tblL7lstYzl82u4X2', name: 'RECHERCHES INDIVIDUELLES', primary: 'fld84kySRw4rIOuIg', group: 'r' },
  { id: 'tblTBVYS0qbzmD0sr', name: 'MOTS-CLÉS REGROUPÉS', primary: 'fldXDGs4Y0zkeNwMT', group: 'r' },
  { id: 'tblaEnSAiYuXENghf', name: 'PRODUITS', primary: 'fld7AZf4Fc21PLQ6T', group: 'k' },
  { id: 'tblSEE7ZvZqG7GB6M', name: 'COMPTES', primary: 'fld0CcnwW6luOyp9P', group: 'k' },
  { id: 'tblr97ExqtOZHCu2U', name: 'ASSOCIÉS', primary: 'flduaRlx8fRseWyji', group: 'k' },
  { id: 'tblRyJfrCKSDMSxH4', name: 'ROADMAP PRODUITS', primary: 'fld0jzDpGwNIrBo71', group: 'k' }
];
const GROUPS = {
  v: '🛒 Ventes', f: '💰 Finance', s: '📦 Stock & achats', r: '🔎 Recherches du site', k: '📚 Référentiels'
};
const GROUP_HELP = {
  v: 'CLIENTS, COMMANDES, LIGNES DE COMMANDE, LIVRAISONS, DEMANDES DE REGROUPEMENT, PAIEMENTS',
  f: 'JOURNAL FINANCIER, DÉPENSES, PAIEMENTS FOURNISSEURS, RAPPROCHEMENTS BANCAIRES',
  s: "MOUVEMENTS DE STOCK, ACHATS & IMPORTATIONS, LIGNES D'ACHAT, ALERTES",
  r: 'RECHERCHES INDIVIDUELLES, MOTS-CLÉS REGROUPÉS',
  k: 'PRODUITS, COMPTES, ASSOCIÉS, ROADMAP PRODUITS'
};
const T = Object.fromEntries(TABLES.map(t => [t.name, t.id]));

// ---- Champs lus par les rubriques (identifiants réels) -----------------------------------------------
const ORD = {
  ref: 'fldBr8SDbD4CXJit6', status: 'fldcLnBwBFdhhVpOA', pay: 'fldNZoo1f3n2OybdA', date: 'fldv6eE1NvkYc5VaO',
  total: 'fldQMSCCYI4ThiAtl', sold: 'fldJI27oXMkthS71H', margin: 'fldChmWvVS8TOsprC', due: 'flddQqHedAOSLxe1R',
  source: 'fldfrtc1JN6HyBiCU', channel: 'fldT4goZzKo8nVU50', resp: 'fld6Bp9v43cYNxI95', next: 'fldwrImwEAuYXa3en',
  control: 'fldGMQuyzzxdKfjky', client: 'fldWU8b9s4GF0YuUy'
};
const LIG = { qty: 'fldoodiXrbtzrpTyA', total: 'flddNufVinFrxm93S', margin: 'flduAuAPcQmMGiV1a', product: 'fldgDJJo63nvCTTrR', status: 'fldF6zQ71nFcsemkX' };
const PRD = {
  name: 'fld7AZf4Fc21PLQ6T', sku: 'fldMD1QmGiHrWoFlK', alert: 'fldukkLFz1DwOnsCZ', net: 'fldiKBV7FXai2nZbe',
  reserved: 'fldsP5rnU4EdcQ9Ud', stock: 'fld7Q4tAKokD9bZOI', publication: 'fldPH41H32fh8debw', active: 'fldfZHcbPAaa8QVlZ'
};
const CLI = { recurrent: 'fldNBYmGZEnDucFiK', count: 'fldnkDfS3rhosrSPi' };
const ACC = { name: 'fld0CcnwW6luOyp9P', type: 'fldAMvwGyZTWcyUzj', theoretical: 'fldKCUWoinibLseBH', journalBal: 'fldXhAJT2xjsRq1nX', active: 'fld1Fh4GWK6zhs8RG' };
const DEL = { ref: 'fldjFFixaEDwTbek4', status: 'fldlQJ15d7OqL6M3L', collection: 'fldasq7RmRMlflTUk', handed: 'flddOtKfVXXYxSKg4', collected: 'fldfPYJmv84Y44XXD', planned: 'fldDhzVKpYXOMlmmP', person: 'fld6ir7Vui84YvBi1' };
const REC = { ref: 'fld1YSdQKvj6r7fDW', date: 'fldcgZdviMGkxS3UG', status: 'fldwHMNTnmIwd8U0P', gap: 'fld7OZuAH1wIt6DCl', coherence: 'fldpAyEDWMPPV170D' };
const ALE = { title: 'fldB46BXeRpQZj8CL', type: 'flddfdmr0saOYHIBf', status: 'fldbVlHWmVMghQXTL', details: 'fldXjtl4nM2fexK28' };
const PAY = { ref: 'fldqnziY9VelcVmuD', state: 'fldOUP003TZilflxg', accountCheck: 'fldlwJPhlsToUepvj' };
// JOURNAL FINANCIER : mêmes champs que le bot comptable (Référence mouvement, Nature, Sens, Montant, Statut, Notes)
const JRN = { ref: 'fldWQnHYQhn6qbz3L', nature: 'fldFXojjXiVCCefPe', dir: 'fldrDTWNoGsU1XSGF', amount: 'fldNE7hdWqTw8Sec8', status: 'fldt2lbWup5vBu9ZP', notes: 'fldpFpU0Xd0lPLwDF' };
const DEM = { ref: 'fld44VrafOj9VKfzR', decision: 'fldjIkuePOm4UlPY7', coherence: 'fldg5Mi2ty0eF0mnG' };
const ACH = { ref: 'flddIJ9dFL9JEsc3n', supplier: 'fldgpbjt47bZ4ClN1', status: 'fldiDu1d1pWRMChWs', totalImport: 'fldZzpvOyyoZI0s31', remaining: 'fldHy9f2TqKTVr5jD' };
const LAC = { ref: 'fld1ktl5Cr8O52Imu', approved: 'fld66KPQ3z9BUOB5g', toEnter: 'fldbuHMJclaeVoZPX', received: 'fld53wFKT7kJitQFA' };
const KEY = { key: 'fldXDGs4Y0zkeNwMT', example: 'fldkRbNdgWAOL7dBO', status: 'fldCpLd7iSRMsqFG4', wanted: 'fldEe4xzaRIJb1I70', count: 'fldWJooauRqmVxlkc', last: 'fldvDNNOhzrIOSFW8' };
const ROA = { name: 'fld0jzDpGwNIrBo71', stage: 'fld9eKi2w39WeVnGa', priority: 'fldUqPJ9dNZ9BMdCq', risk: 'fldFrtK0N8UgdEF4N', riskText: 'fld7gCYQP77WNiaOp', next: 'fldzONhgq3DW5J6bp', due: 'fldbYH5hxnlgzKwPX', progress: 'fldPeJzED51VbhgLX', owner: 'fldYn1YNVOBxyUJce' };
const ASS = { name: 'flduaRlx8fRseWyji', role: 'fldWNepzMXJaZxyn7', capital: 'fldEAlOVu3U65Hnln', active: 'fldghULC9dC5BTnvE', domains: 'fldH4GtPKS4DIzBIw', level: 'fldwbRzVUnf9RgNNZ', part: 'fldiPQwL0V10H7lEl' };

const TRANSIT_ACCOUNT = 'Encaissements en transit — Livreurs';
const ORDER_STATUSES = ['Nouvelle', 'À confirmer', 'Confirmée', 'En préparation', 'En cours de livraison', 'Terminée', 'Annulée', 'Rejetée'];
const CLOSED_STATUSES = ['Terminée', 'Annulée', 'Rejetée'];
// Listes de choix des boutons de décision (noms EXACTS des options Airtable)
const CHOICES = {
  resp: ['Abacar', 'Alifa', 'Ahidjo', 'Aucun'],
  pub: ['Brouillon', 'Publié', 'Archivé'],
  kw: ['À analyser', 'Produit à rechercher', "Produit en cours d'ajout", 'Produit disponible', 'Ignoré'],
  stage: ['Idée / À qualifier', 'À préparer', 'En cours', 'En validation', 'Prêt à publier', 'Publié / Terminé', 'Bloqué']
};

// ---- Utilitaires --------------------------------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const sel = v => (v && typeof v === 'object' && !Array.isArray(v) ? String(v.name || '') : String(v ?? ''));
const text = v => (Array.isArray(v) ? v.map(sel).join(' ') : sel(v)).trim();
const first = v => (Array.isArray(v) ? v[0] : v);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = n => `${new Intl.NumberFormat('fr-FR').format(Math.round(num(n))).replace(/[\u202f\u00a0]/g, ' ')} FCFA`;
const today = () => new Date().toISOString().slice(0, 10);
const f = r => r.fields || {};
const truthy = v => v === true || v === 1 || /^(oui|yes|true|1|✅)/i.test(text(v));
const safeEqual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const countBy = (rows, fn) => rows.reduce((m, r) => { const k = fn(r); m[k] = (m[k] || 0) + 1; return m; }, {});
const sumBy = (rows, fn) => rows.reduce((s, r) => s + num(fn(r)), 0);
const safeName = s => String(s).replace(/[\\/:*?"<>|]/g, '_').trim();
const daysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

// ---- Couche réseau (remplaçable dans les tests) -------------------------------------------------------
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
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(`${AIRTABLE_API}/${BASE_ID}/${path}`, {
          method, signal: controller.signal,
          headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) return data;
        if (attempt < 4 && (res.status === 429 || (method === 'GET' && res.status >= 500))) { await sleep(900 * (attempt + 1)); continue; }
        const err = new Error(`Airtable HTTP ${res.status} : ${typeof data.error === 'string' ? data.error : (data.error?.message || 'erreur')}`);
        err.status = res.status; throw err;
      } finally { clearTimeout(timer); }
    }
  },
  async airtableMeta() {
    if (!process.env.AIRTABLE_TOKEN) throw new Error('Airtable non configuré.');
    const res = await fetch(`${AIRTABLE_API}/meta/bases/${BASE_ID}/tables`, { headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}` } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Airtable meta HTTP ${res.status}`);
    return data;
  },
  async telegram(method, payload) {
    payload = require('../../lib/telegram-boutons').habiller(method, payload);
    const token = process.env.TELEGRAM_ADMIN_BOT_TOKEN;
    if (!token) throw new Error('Bot admin non configuré.');
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`Telegram ${method} : ${data.description || res.status}`);
    return data.result;
  },
  async telegramFile(method, fields, file) {
    const token = process.env.TELEGRAM_ADMIN_BOT_TOKEN;
    if (!token) throw new Error('Bot admin non configuré.');
    const form = new FormData();
    Object.entries(fields).forEach(([k, v]) => form.append(k, String(v)));
    form.append(file.field, new Blob([file.content], { type: file.type }), file.name);
    const res = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, { method: 'POST', body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(`Telegram ${method} : ${data.description || res.status}`);
    return data.result;
  }
};

// byName = true : colonnes lisibles (export) ; sinon identifiants de champs (rubriques)
async function listAll(table, { fields = [], formula, byName = false } = {}) {
  const out = []; let offset = '';
  do {
    const qs = new URLSearchParams({ pageSize: '100' });
    if (!byName) qs.set('returnFieldsByFieldId', 'true');
    fields.forEach(x => qs.append('fields[]', x));
    if (formula) qs.set('filterByFormula', formula);
    if (offset) qs.set('offset', offset);
    const data = await io.airtable(`${table}?${qs}`);
    out.push(...(data.records || [])); offset = data.offset || '';
  } while (offset);
  return out;
}
const patch = (table, id, fields) => io.airtable(`${table}/${id}`, 'PATCH', { fields });

// ---- Rôles ----------------------------------------------------------------------------------------------
function actorOf(userId) {
  const id = String(userId || '');
  if (!id) return null;
  if (id === String(process.env.TELEGRAM_CHAT_ID || '')) return { id, name: 'Propriétaire', role: 'owner' };
  for (const part of String(process.env.ADMIN_EQUIPE || '').split(',')) {
    const [pid, name, role] = part.split(':').map(s => (s || '').trim());
    if (pid && pid === id) return { id, name: name || 'Équipe', role: role === 'admin' ? 'admin' : 'lecture' };
  }
  return null;
}
const canDecide = actor => actor?.role === 'owner' || actor?.role === 'admin';
const isOwner = actor => actor?.role === 'owner';
const roleLabel = actor => (isOwner(actor) ? 'propriétaire : tous les droits' : actor.role === 'admin' ? 'admin : consultation + décisions' : 'consultation');

// =====================================================================================================
// EXPORT : CSV (Excel français : séparateur « ; », UTF-8 avec BOM) et ZIP (sans dépendance)
// =====================================================================================================
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c; }
  return t;
})();
const crc32 = buf => { let c = -1; for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ -1) >>> 0; };

function makeZip(files) {
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = []; const central = []; let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8'); const raw = file.data; const packed = zlib.deflateRawSync(raw);
    const deflated = packed.length < raw.length; const data = deflated ? packed : raw; const method = deflated ? 8 : 0; const crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, name, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    central.push(ch, name);
    offset += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

function cellText(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(cellText).filter(Boolean).join(' | ');
  if (typeof v === 'object') {
    if (v.url) return `${v.filename || 'fichier'} (${v.url})`;
    if (v.name) return String(v.name);
    if (v.email) return String(v.email);
    return JSON.stringify(v);
  }
  if (typeof v === 'boolean') return v ? 'oui' : '';
  return String(v);
}
function csvCell(v) {
  let s = cellText(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;   // pas de formule exécutée à l'ouverture dans Excel
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function toCsv(records, fieldOrder) {
  const seen = new Set(fieldOrder || []);
  const columns = [...(fieldOrder || [])];
  for (const r of records) for (const k of Object.keys(f(r))) if (!seen.has(k)) { seen.add(k); columns.push(k); }
  const lines = [['ID enregistrement', 'Créé (Airtable)', ...columns].map(csvCell).join(';')];
  for (const r of records) lines.push([r.id, r.createdTime || '', ...columns.map(c => f(r)[c])].map(csvCell).join(';'));
  return lines.join('\r\n');
}

// Catalogue vivant : les tables ajoutées plus tard apparaissent dans « Toute la base » si le jeton lit le schéma.
async function catalogue() {
  const tables = TABLES.map(t => ({ ...t, fields: null })); let meta = null;
  try {
    meta = await io.airtableMeta();
    const byId = new Map((meta.tables || []).map(t => [t.id, t]));
    for (const t of tables) { const m = byId.get(t.id); if (m) t.fields = (m.fields || []).map(x => x.name); }
    for (const m of meta.tables || []) if (!tables.some(t => t.id === m.id)) tables.push({ id: m.id, name: m.name, primary: m.primaryFieldId, group: 'o', fields: (m.fields || []).map(x => x.name) });
  } catch { /* jeton sans accès au schéma : le catalogue fixe suffit */ }
  return { tables, meta };
}
function scopeOf(code, cat) {
  if (code === 'A') return { label: 'toute la base', tables: cat };
  if (code === 'D') return { label: 'données de test (hors référentiels)', tables: cat.filter(t => ['v', 'f', 's', 'r'].includes(t.group)) };
  if (/^g[vfsrk]$/.test(code)) return { label: GROUPS[code[1]].replace(/^\S+\s/, '').toLowerCase(), tables: cat.filter(t => t.group === code[1]) };
  const m = /^t(\d{1,2})$/.exec(code);
  if (m && TABLES[Number(m[1])]) { const t = cat.find(x => x.id === TABLES[Number(m[1])].id); return { label: t.name, tables: [t] }; }
  return null;
}
const scopeTitle = code => { const s = scopeOf(code, TABLES); return s ? `${s.label} — ${s.tables.length} table(s)` : code; };

async function buildExport(code, onTable) {
  const { tables: cat, meta } = await catalogue();
  const scope = scopeOf(code, cat); if (!scope) throw new Error('Périmètre inconnu.');
  const files = []; const stats = [];
  for (const t of scope.tables) {
    const records = await listAll(t.id, { byName: true });
    stats.push({ name: t.name, count: records.length });
    files.push({ name: `${safeName(t.name)}.csv`, data: Buffer.from(`\ufeff${toCsv(records, t.fields)}`, 'utf8') });
    if (onTable) await onTable(t.name, records.length, stats.length, scope.tables.length);
  }
  const total = stats.reduce((s, x) => s + x.count, 0);
  if (scope.tables.length === 1) return { name: `${safeName(scope.tables[0].name)}-${today()}.csv`, type: 'text/csv', data: files[0].data, stats, total };
  const resume = `Export NordShop (base ${BASE_ID}) — ${today()}\r\nPérimètre : ${scope.label}\r\n\r\n${stats.map(s => `${s.name} : ${s.count} enregistrement(s)`).join('\r\n')}\r\n\r\nTotal : ${total}\r\nSéparateur CSV : « ; » · encodage UTF-8. Les champs liés contiennent des identifiants d'enregistrements Airtable (recXXXX) ; les pièces jointes sont des liens temporaires.\r\n`;
  files.push({ name: '_resume.txt', data: Buffer.from(resume, 'utf8') });
  if (meta) files.push({ name: '_structure.json', data: Buffer.from(JSON.stringify({ tables: (meta.tables || []).filter(m => scope.tables.some(t => t.id === m.id)) }, null, 2), 'utf8') });
  return { name: `nordshop-${safeName(scope.label).replace(/\s+/g, '-')}-${today()}.zip`, type: 'application/zip', data: makeZip(files), stats, total };
}

// =====================================================================================================
// Envoi Telegram, claviers, verrous, travaux longs
// =====================================================================================================
const send = (chatId, html, kb) => io.telegram('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: String(html).slice(0, 3900), disable_web_page_preview: true, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
const BACK = [{ text: '⬅️ Menu', callback_data: 'm:menu' }];
const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };

function menuFor(actor) {
  const kb = [
    [{ text: '📊 Vue d’ensemble', callback_data: 'm:ov' }, { text: '💰 Trésorerie', callback_data: 'm:tre' }],
    [{ text: '🚨 Alertes & anomalies', callback_data: 'm:ano' }, { text: '📦 Stock & achats', callback_data: 'm:stk' }],
    [{ text: '📈 Performance', callback_data: 'm:perf' }, { text: '🔎 Demande du marché', callback_data: 'm:mkt' }],
    [{ text: '🗺️ Roadmap produits', callback_data: 'm:road' }, { text: '👥 Équipe & droits', callback_data: 'm:team' }]
  ];
  if (canDecide(actor)) kb.push([{ text: '🛠️ Décisions', callback_data: 'm:dec' }]);
  if (isOwner(actor)) kb.push([{ text: '📤 Exporter', callback_data: 'm:exp' }, { text: '🗑️ Vider les données', callback_data: 'm:wipe' }]);
  return kb;
}
const showMenu = (chatId, actor) => send(chatId, `<b>Bot admin NordShop</b>\nConnecté : ${esc(actor.name)} (${roleLabel(actor)}).\nChoisis une rubrique.`, menuFor(actor));

// ===== Boutons permanents (bas de l'écran) + bouton « Menu » de Telegram ===============================
// Le clavier est « is_persistent » : il reste affiché et ne se replie pas. Conversation privée uniquement.
const kbKey = v => String(v || '').replace(/[\uFE0E\uFE0F]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const KB_MENU = '📋 Menu';
function persistentKeyboard(actor) {
  const rows = menuFor(actor).map(row => row.map(b => ({ text: b.text })));
  return { keyboard: [[{ text: KB_MENU }], ...rows], resize_keyboard: true, one_time_keyboard: false, is_persistent: true, input_field_placeholder: 'Choisis une rubrique' };
}
function keyboardSection(actor, text) { // texte d'un bouton du bas → code de la rubrique (ex. « ov »)
  const key = kbKey(text); if (key === kbKey(KB_MENU)) return 'menu';
  for (const row of menuFor(actor)) for (const b of row) if (kbKey(b.text) === key) return String(b.callback_data).split(':')[1];
  return '';
}
const sendKeyboard = (chatId, actor, text) => io.telegram('sendMessage', { chat_id: chatId, parse_mode: 'HTML', text, reply_markup: persistentKeyboard(actor) });
let botMenuReady = false;
async function ensureBotMenu() { // une seule fois par démarrage : commandes + bouton « Menu » à côté du champ de saisie
  if (botMenuReady) return; botMenuReady = true;
  try {
    await io.telegram('setMyCommands', { commands: [{ command: 'menu', description: 'Ouvrir le menu' }, { command: 'start', description: 'Afficher les boutons permanents' }] });
    await io.telegram('setChatMenuButton', { menu_button: { type: 'commands' } });
  } catch (error) { botMenuReady = false; console.error('[ADMIN] Menu Telegram :', error.message); }
}

const busy = new Set();
// Sur Render / en local, un travail long continue APRÈS la réponse au webhook (Telegram n'attend pas).
// Sur Netlify (variable NETLIFY), la fonction est coupée à la fin de la réponse : on attend donc le travail.
function runJob(key, chatId, work) {
  if (busy.has(key)) return send(chatId, '⏳ Une opération identique est déjà en cours.').catch(() => {});
  busy.add(key);
  const job = (async () => {
    try { await work(); }
    catch (error) { console.error('[ADMIN] Erreur travail :', key, error.message); await send(chatId, `⚠️ ${esc(error.message).slice(0, 300)}`).catch(() => {}); }
    finally { busy.delete(key); }
  })();
  return process.env.NETLIFY ? job : undefined;
}

// =====================================================================================================
// RUBRIQUES DE LECTURE
// =====================================================================================================
function periodStart(p) { return p === 'd' ? today() : p === 'w' ? daysAgo(6) : p === 'm' ? `${today().slice(0, 7)}-01` : ''; }
const PERIOD_LABEL = { d: 'aujourd’hui', w: '7 derniers jours', m: 'ce mois', t: 'depuis le début' };

async function viewOverview(chatId, actor, p = 't') {
  const orders = await listAll(T.COMMANDES, { fields: Object.values(ORD) });
  const start = periodStart(p);
  const rows = orders.filter(r => !start || String(f(r)[ORD.date] || '') >= start);
  const live = rows.filter(r => !['Annulée', 'Rejetée'].includes(sel(f(r)[ORD.status])));
  const by = countBy(rows, r => sel(f(r)[ORD.status]) || 'Sans statut');
  const ca = sumBy(live, r => f(r)[ORD.total]);
  const lines = [`<b>📊 Vue d’ensemble — ${PERIOD_LABEL[p]}</b>`, `Commandes : <b>${rows.length}</b> (hors annulées/rejetées : ${live.length})`, ''];
  for (const s of [...ORDER_STATUSES, 'Sans statut']) if (by[s]) lines.push(`• ${esc(s)} : ${by[s]}`);
  lines.push('', `Chiffre d’affaires (Total à payer) : <b>${fmt(ca)}</b>`,
    `Panier moyen : ${live.length ? fmt(ca / live.length) : '—'}`,
    `Ventes livrées : ${fmt(sumBy(rows, r => f(r)[ORD.sold]))}`,
    `Marge commandes livrées : <b>${fmt(sumBy(rows, r => f(r)[ORD.margin]))}</b>`,
    `Reste à encaisser : <b>${fmt(sumBy(live, r => f(r)[ORD.due]))}</b>`);
  const kb = [[['d', 'Aujourd’hui'], ['w', '7 jours'], ['m', 'Ce mois'], ['t', 'Total']].filter(x => x[0] !== p).map(([k, t]) => ({ text: t, callback_data: `ov:${k}` }))];
  return send(chatId, lines.join('\n'), [...kb, BACK]);
}

async function viewTreasury(chatId) {
  const [accounts, deliveries] = await Promise.all([
    listAll(T.COMPTES, { fields: Object.values(ACC) }),
    listAll(T.LIVRAISONS, { fields: Object.values(DEL) })
  ]);
  const lines = ['<b>💰 Trésorerie</b>'];
  let total = 0; let transit = 0;
  for (const a of accounts.filter(x => f(x)[ACC.active] !== false)) {
    const name = text(f(a)[ACC.name]); const theo = num(f(a)[ACC.theoretical]); const jb = f(a)[ACC.journalBal];
    const gap = jb !== undefined && Math.round(num(jb)) !== Math.round(theo) ? ` ⚠️ journal : ${fmt(jb)}` : '';
    lines.push(`• ${esc(name)} (${esc(text(f(a)[ACC.type]))}) : <b>${fmt(theo)}</b>${gap}`);
    total += theo; if (name === TRANSIT_ACCOUNT) transit += theo;
  }
  lines.push('', `Total des comptes : <b>${fmt(total)}</b>`, `dont en transit chez les livreurs : ${fmt(transit)}`, '');
  const st = countBy(deliveries, d => text(f(d)[DEL.collection]) || '—');
  const withCouriers = deliveries.filter(d => text(f(d)[DEL.collection]) === 'Collecté par le livreur' && !f(d)[DEL.handed]);
  lines.push('<b>Encaissements à la livraison</b>',
    `• À vérifier par Ahidjo : ${st['À vérifier par Ahidjo'] || 0}`,
    `• Écart à expliquer : ${st['Écart à expliquer'] || 0}`,
    `• Collecté par le livreur, argent pas encore remis : ${withCouriers.length} (${fmt(sumBy(withCouriers, d => f(d)[DEL.collected]))})`);
  return send(chatId, lines.join('\n'), [BACK]);
}

const isFine = v => { const t = text(v); return !t || /^(ok|✅|coh[eé]rent|conforme|aucun|—|-)/i.test(t); };
async function viewAnomalies(chatId) {
  const [recon, alerts, payments, requests, orders, journal] = await Promise.all([
    listAll(T.RAPPROCHEMENTS_BANCAIRES || T['RAPPROCHEMENTS BANCAIRES'], { fields: Object.values(REC) }),
    listAll(T.ALERTES, { fields: Object.values(ALE) }),
    listAll(T.PAIEMENTS, { fields: Object.values(PAY) }),
    listAll(T['DEMANDES DE REGROUPEMENT'], { fields: Object.values(DEM) }),
    listAll(T.COMMANDES, { fields: [ORD.ref, ORD.status, ORD.next, ORD.control, ORD.resp] }),
    listAll(T['JOURNAL FINANCIER'], { fields: Object.values(JRN) })
  ]);
  const lines = ['<b>🚨 Alertes & anomalies</b>'];
  const gaps = recon.filter(r => sel(f(r)[REC.status]) === 'Écart à expliquer');
  lines.push('', `<b>Rapprochements bancaires</b> — écarts à expliquer : ${gaps.length}`);
  gaps.slice(0, 5).forEach(r => lines.push(`• ${esc(text(f(r)[REC.ref]))} : ${fmt(f(r)[REC.gap])}`));
  const toControl = recon.filter(r => sel(f(r)[REC.status]) === 'À contrôler').length;
  if (toControl) lines.push(`• À contrôler : ${toControl}`);
  const openAlerts = alerts.filter(a => sel(f(a)[ALE.status]) !== 'Résolue');
  lines.push('', `<b>Alertes ouvertes</b> : ${openAlerts.length}`);
  Object.entries(countBy(openAlerts, a => sel(f(a)[ALE.type]) || 'Autre')).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  const badAccount = payments.filter(p => sel(f(p)[PAY.accountCheck]) === 'À corriger').length;
  const toVerify = payments.filter(p => sel(f(p)[PAY.state]) === 'À vérifier').length;
  lines.push('', `<b>Paiements</b> — à vérifier : ${toVerify} · compte livraison à corriger : ${badAccount}`);
  // Même ligne, même règle que le bot comptable : JOURNAL FINANCIER › Statut = « À vérifier » (écritures « Annulé » exclues).
  const jPending = journal.filter(e => sel(f(e)[JRN.status]) === 'À vérifier');
  lines.push(`<b>Journal financier</b> — écritures à valider (bot comptable) : ${jPending.length}`);
  jPending.slice(0, 5).forEach(e => lines.push(`• ${esc(text(f(e)[JRN.ref]))} : ${esc(sel(f(e)[JRN.dir]))} ${fmt(f(e)[JRN.amount])} (${esc(sel(f(e)[JRN.nature]))})`));
  const pending = requests.filter(r => sel(f(r)[DEM.decision]) === 'En attente').length;
  const incoherent = requests.filter(r => !isFine(f(r)[DEM.coherence])).length;
  lines.push(`<b>Regroupements</b> — en attente : ${pending} · incohérents : ${incoherent}`);
  const open = orders.filter(o => !CLOSED_STATUSES.includes(sel(f(o)[ORD.status])));
  const waiting = open.filter(o => text(f(o)[ORD.next]) && text(f(o)[ORD.next]) !== 'Aucune action');
  lines.push('', `<b>Commandes ouvertes</b> : ${open.length} — avec une action attendue : ${waiting.length}`);
  Object.entries(countBy(waiting, o => text(f(o)[ORD.next]))).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  const noOwner = open.filter(o => !text(f(o)[ORD.resp]) || text(f(o)[ORD.resp]) === 'Aucun').length;
  if (noOwner) lines.push(`⚠️ Sans responsable : ${noOwner}`);
  return send(chatId, lines.join('\n'), [BACK]);
}

async function viewStock(chatId) {
  const [products, purchases, buyLines] = await Promise.all([
    listAll(T.PRODUITS, { fields: Object.values(PRD) }),
    listAll(T['ACHATS & IMPORTATIONS'], { fields: Object.values(ACH) }),
    listAll(T["LIGNES D'ACHAT"], { fields: Object.values(LAC) })
  ]);
  const lines = ['<b>📦 Stock & achats</b>'];
  const flagged = products.filter(p => f(p)[PRD.active] !== false && text(f(p)[PRD.alert]) && text(f(p)[PRD.alert]) !== 'Stock OK');
  lines.push(`Produits en alerte : <b>${flagged.length}</b> sur ${products.length}`);
  Object.entries(countBy(flagged, p => text(f(p)[PRD.alert]))).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  flagged.sort((a, b) => num(f(a)[PRD.net]) - num(f(b)[PRD.net])).slice(0, 10)
    .forEach(p => lines.push(`  – ${esc(text(f(p)[PRD.name]))} : net ${num(f(p)[PRD.net])} (réservé ${num(f(p)[PRD.reserved])})`));
  const open = purchases.filter(a => sel(f(a)[ACH.status]) !== 'Annulé' && num(f(a)[ACH.remaining]) > 0);
  lines.push('', `<b>Achats / importations</b> : ${purchases.length}`, `Solde fournisseur restant : <b>${fmt(sumBy(open, a => f(a)[ACH.remaining]))}</b> (${open.length} achat(s))`);
  open.slice(0, 5).forEach(a => lines.push(`• ${esc(text(f(a)[ACH.ref]))} — ${esc(text(f(a)[ACH.supplier]))} : ${fmt(f(a)[ACH.remaining])}`));
  const wait = buyLines.filter(l => !f(l)[LAC.approved] && num(f(l)[LAC.toEnter]) > 0);
  lines.push('', `Lignes d’achat reçues, réception non approuvée : <b>${wait.length}</b>`);
  return send(chatId, lines.join('\n'), [BACK]);
}

async function viewPerformance(chatId) {
  const [orders, lig, clients] = await Promise.all([
    listAll(T.COMMANDES, { fields: Object.values(ORD) }),
    listAll(T['LIGNES DE COMMANDE'], { fields: Object.values(LIG) }),
    listAll(T.CLIENTS, { fields: Object.values(CLI) })
  ]);
  const live = orders.filter(o => !['Annulée', 'Rejetée'].includes(sel(f(o)[ORD.status])));
  const block = (title, keyFn) => {
    const g = {}; live.forEach(o => { const k = keyFn(o) || 'Non renseigné'; g[k] = g[k] || { n: 0, ca: 0 }; g[k].n += 1; g[k].ca += num(f(o)[ORD.total]); });
    return [`<b>${title}</b>`, ...Object.entries(g).sort((a, b) => b[1].ca - a[1].ca).map(([k, v]) => `• ${esc(k)} : ${v.n} cmd · ${fmt(v.ca)}`)];
  };
  const lines = ['<b>📈 Performance commerciale</b> (hors annulées/rejetées)', '',
    ...block('Source publicitaire', o => text(f(o)[ORD.source])), '', ...block('Canal de vente', o => text(f(o)[ORD.channel])), ''];
  const prod = {};
  lig.filter(l => !['Annulée', 'Rejetée'].includes(text(f(l)[LIG.status]))).forEach(l => {
    const k = text(f(l)[LIG.product]) || 'Sans produit'; prod[k] = prod[k] || { q: 0, ca: 0, m: 0 };
    prod[k].q += num(f(l)[LIG.qty]); prod[k].ca += num(f(l)[LIG.total]); prod[k].m += num(f(l)[LIG.margin]);
  });
  lines.push('<b>Top produits</b> (Total ligne · Marge brute ligne)');
  Object.entries(prod).sort((a, b) => b[1].ca - a[1].ca).slice(0, 8).forEach(([k, v]) => lines.push(`• ${esc(k)} : ${v.q} u · ${fmt(v.ca)} · marge ${fmt(v.m)}`));
  const rec = clients.filter(c => truthy(f(c)[CLI.recurrent])).length;
  lines.push('', `<b>Clients</b> : ${clients.length} dont récurrents : ${rec}${clients.length ? ` (${Math.round(rec * 100 / clients.length)} %)` : ''}`);
  return send(chatId, lines.join('\n'), [BACK]);
}

async function viewMarket(chatId) {
  const keys = await listAll(T['MOTS-CLÉS REGROUPÉS'], { fields: Object.values(KEY) });
  const lines = ['<b>🔎 Demande du marché</b>', `Mots-clés regroupés : ${keys.length}`];
  Object.entries(countBy(keys, k => text(f(k)[KEY.status]) || 'Sans statut')).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  const todo = keys.filter(k => ['À analyser', 'Produit à rechercher', "Produit en cours d'ajout"].includes(text(f(k)[KEY.status])))
    .sort((a, b) => num(f(b)[KEY.count]) - num(f(a)[KEY.count])).slice(0, 10);
  lines.push('', '<b>Plus demandés, pas encore au catalogue</b> (Nombre de recherches)');
  todo.forEach(k => lines.push(`• ${esc(text(f(k)[KEY.example]) || text(f(k)[KEY.key]))} : ${num(f(k)[KEY.count])} — ${esc(text(f(k)[KEY.status]))}`));
  if (!todo.length) lines.push('Aucun mot-clé en attente.');
  return send(chatId, lines.join('\n'), [BACK]);
}

async function viewRoadmap(chatId) {
  const items = await listAll(T['ROADMAP PRODUITS'], { fields: Object.values(ROA) });
  const open = items.filter(i => text(f(i)[ROA.stage]) !== 'Publié / Terminé')
    .sort((a, b) => String(f(a)[ROA.due] || '9999').localeCompare(String(f(b)[ROA.due] || '9999')));
  const lines = ['<b>🗺️ Roadmap produits</b>', `Initiatives : ${items.length} · ouvertes : ${open.length}`];
  Object.entries(countBy(items, i => text(f(i)[ROA.stage]) || 'Sans étape')).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  lines.push('');
  open.slice(0, 10).forEach(i => {
    const due = f(i)[ROA.due]; const late = due && due < today() ? ' ⏰ en retard' : '';
    lines.push(`<b>${esc(text(f(i)[ROA.name]))}</b> — ${esc(text(f(i)[ROA.stage]))} · priorité ${esc(text(f(i)[ROA.priority]) || '—')} · risque ${esc(text(f(i)[ROA.risk]) || '—')} · ${Math.round(num(f(i)[ROA.progress]) * 100)} %${due ? ` · échéance ${due}` : ''}${late}`);
    if (text(f(i)[ROA.riskText])) lines.push(`   ⚠️ ${esc(text(f(i)[ROA.riskText])).slice(0, 120)}`);
    if (text(f(i)[ROA.next])) lines.push(`   ➜ ${esc(text(f(i)[ROA.next])).slice(0, 120)}`);
  });
  return send(chatId, lines.join('\n'), [BACK]);
}

async function viewTeam(chatId) {
  const [partners, orders] = await Promise.all([
    listAll(T.ASSOCIÉS, { fields: Object.values(ASS) }),
    listAll(T.COMMANDES, { fields: [ORD.status, ORD.resp] })
  ]);
  const lines = ['<b>👥 Équipe & droits</b>'];
  partners.forEach(p => lines.push(`• <b>${esc(text(f(p)[ASS.name]))}</b> — ${esc(text(f(p)[ASS.role]) || '—')} · ${esc(text(f(p)[ASS.level]) || 'niveau ?')} · ${esc(text(f(p)[ASS.domains]) || 'aucun domaine')} · ${esc(text(f(p)[ASS.part]) || '—')} · capital ${Math.round(num(f(p)[ASS.capital]) * 1000) / 10} % · ${f(p)[ASS.active] === false ? 'inactif' : 'actif'}`));
  const open = orders.filter(o => !CLOSED_STATUSES.includes(sel(f(o)[ORD.status])));
  lines.push('', `<b>Charge actuelle</b> (commandes ouvertes par Responsable actuel) : ${open.length}`);
  Object.entries(countBy(open, o => text(f(o)[ORD.resp]) || 'Aucun')).forEach(([k, n]) => lines.push(`• ${esc(k)} : ${n}`));
  return send(chatId, lines.join('\n'), [BACK]);
}

// =====================================================================================================
// BOUTONS DE DÉCISION (écriture limitée à 5 champs précis — rien d'autre n'est jamais modifié)
// =====================================================================================================
const DECISIONS = {
  1: { label: 'Réassigner une commande', table: 'COMMANDES', field: ORD.resp, choices: 'resp', fieldName: 'Responsable actuel' },
  2: { label: 'Publier / archiver un produit', table: 'PRODUITS', field: PRD.publication, choices: 'pub', fieldName: 'Statut de publication' },
  3: { label: 'Classer un mot-clé', table: 'MOTS-CLÉS REGROUPÉS', field: KEY.status, choices: 'kw', fieldName: 'Statut' },
  4: { label: 'Faire avancer la roadmap', table: 'ROADMAP PRODUITS', field: ROA.stage, choices: 'stage', fieldName: 'Étape roadmap' },
  5: { label: 'Clôturer une alerte', table: 'ALERTES', field: ALE.status, fixed: 'Résolue', fieldName: 'Statut' }
};
async function candidates(n) {
  if (n === '1') { const r = await listAll(T.COMMANDES, { fields: [ORD.ref, ORD.status, ORD.resp, ORD.client] }); return r.filter(x => !CLOSED_STATUSES.includes(sel(f(x)[ORD.status]))).slice(0, 12).map(x => ({ id: x.id, label: `${text(f(x)[ORD.ref])} · ${text(f(x)[ORD.resp]) || 'sans responsable'}` })); }
  if (n === '2') { const r = await listAll(T.PRODUITS, { fields: [PRD.name, PRD.publication] }); return r.slice(0, 15).map(x => ({ id: x.id, label: `${text(f(x)[PRD.name])} · ${text(f(x)[PRD.publication]) || '—'}` })); }
  if (n === '3') { const r = await listAll(T['MOTS-CLÉS REGROUPÉS'], { fields: [KEY.key, KEY.example, KEY.status, KEY.count] }); return r.filter(x => ['À analyser', 'Produit à rechercher'].includes(text(f(x)[KEY.status]))).sort((a, b) => num(f(b)[KEY.count]) - num(f(a)[KEY.count])).slice(0, 12).map(x => ({ id: x.id, label: `${text(f(x)[KEY.example]) || text(f(x)[KEY.key])} · ${num(f(x)[KEY.count])}× · ${text(f(x)[KEY.status])}` })); }
  if (n === '4') { const r = await listAll(T['ROADMAP PRODUITS'], { fields: [ROA.name, ROA.stage] }); return r.filter(x => text(f(x)[ROA.stage]) !== 'Publié / Terminé').slice(0, 12).map(x => ({ id: x.id, label: `${text(f(x)[ROA.name])} · ${text(f(x)[ROA.stage]) || '—'}` })); }
  const r = await listAll(T.ALERTES, { fields: [ALE.title, ALE.status, ALE.type] }); return r.filter(x => text(f(x)[ALE.status]) !== 'Résolue').slice(0, 12).map(x => ({ id: x.id, label: `${text(f(x)[ALE.title]) || text(f(x)[ALE.type])}` }));
}
const decisionMenu = () => [...Object.entries(DECISIONS).map(([n, d]) => [{ text: `${n}. ${d.label}`, callback_data: `d:${n}` }]), BACK];

async function listForDecision(chatId, n) {
  const d = DECISIONS[n]; const list = await candidates(n);
  if (!list.length) return send(chatId, `ℹ️ ${esc(d.label)} : rien à traiter pour le moment.`, [[{ text: '⬅️ Décisions', callback_data: 'm:dec' }]]);
  const kb = list.map(x => [{ text: (n === '5' ? '✔ Résoudre · ' : '') + x.label.slice(0, 55), callback_data: n === '5' ? `c:5:${x.id}` : `p:${n}:${x.id}` }]);
  return send(chatId, `<b>🛠️ ${esc(d.label)}</b>\nChoisis l’élément (champ « ${esc(d.fieldName)} » de la table ${esc(d.table)}).`, [...kb, [{ text: '⬅️ Décisions', callback_data: 'm:dec' }]]);
}
async function chooseValue(chatId, n, id) {
  const d = DECISIONS[n]; const values = CHOICES[d.choices];
  const kb = chunk(values.map((v, i) => ({ text: v, callback_data: `c:${n}:${id}:${i}` })), 2);
  return send(chatId, `Nouvelle valeur du champ « ${esc(d.fieldName)} » :`, [...kb, [{ text: '⬅️ Annuler', callback_data: `d:${n}` }]]);
}
async function applyDecision(chatId, actor, n, id, i) {
  const d = DECISIONS[n]; const value = d.fixed || CHOICES[d.choices][Number(i)];
  if (!value || !/^rec[A-Za-z0-9]{14}$/.test(id)) return send(chatId, '⚠️ Demande invalide ou expirée.');
  await patch(T[d.table], id, { [d.field]: value });
  console.log(`[ADMIN] Décision ${n} par ${actor.name} (${actor.id}) : ${d.table}/${id} ${d.fieldName} → ${value}`);
  return send(chatId, `✅ ${esc(d.label)} : « ${esc(d.fieldName)} » = <b>${esc(value)}</b>.`, [[{ text: '🛠️ Autre décision', callback_data: `d:${n}` }, ...BACK]]);
}

// =====================================================================================================
// EXPORT (propriétaire, conversation privée)
// =====================================================================================================
const exportMenu = () => [
  [{ text: '📄 Une table', callback_data: 'xt' }, { text: '🗂️ Un groupe de tables', callback_data: 'xg' }],
  [{ text: '💾 Toute la base', callback_data: 'xe:A' }], BACK
];
const tablePicker = prefix => [...chunk(TABLES.map((t, i) => ({ text: t.name, callback_data: `${prefix}:t${i}` })), 2), BACK];
const groupPicker = prefix => [...Object.entries(GROUPS).map(([g, label]) => [{ text: label, callback_data: `${prefix}:g${g}` }]), BACK];

function runExport(chatId, code) {
  return runJob(`export:${code}`, chatId, async () => {
    const progress = await send(chatId, `⏳ Export en cours : ${esc(scopeTitle(code))}…`);
    const result = await buildExport(code);
    if (result.data.length > MAX_FILE_BYTES) throw new Error('Fichier trop gros pour Telegram (50 Mo) : exporte table par table.');
    const caption = `📤 ${esc(scopeTitle(code))}\n${result.total} enregistrement(s) au ${today()}.`;
    await io.telegramFile('sendDocument', { chat_id: chatId, parse_mode: 'HTML', caption }, { field: 'document', name: result.name, type: result.type, content: result.data });
    await io.telegram('deleteMessage', { chat_id: chatId, message_id: progress.message_id }).catch(() => {});
    await send(chatId, 'Export terminé.', [[{ text: '📤 Autre export', callback_data: 'm:exp' }, ...BACK]]);
  });
}

// =====================================================================================================
// SUPPRESSION DES ENREGISTREMENTS (propriétaire, conversation privée, sauvegarde + code obligatoires)
//   Ne supprime QUE des lignes. Tables, champs, formules, rollups, vues, automatisations et interfaces
//   restent intacts. Étapes : périmètre → comptage → sauvegarde envoyée → réponse « SUPPRIMER <code> ».
// =====================================================================================================
const WIPE_WARNING = '<b>🗑️ Vider les données</b>\nSupprime <b>uniquement les enregistrements</b> (les lignes). Les tables, champs, formules, rollups, vues, automatisations et interfaces ne sont pas touchés.\nUne sauvegarde ZIP/CSV t’est envoyée avant toute suppression, puis un code te sera demandé.\n\nChoisis ce qu’il faut vider :';
const wipeMenu = () => [
  [{ text: '🧪 Données de test (tout sauf référentiels)', callback_data: 'wc:D' }],
  ...Object.entries(GROUPS).map(([g, label]) => [{ text: label, callback_data: `wc:g${g}` }]),
  [{ text: '📄 Une seule table…', callback_data: 'wt' }],
  [{ text: '☢️ Toute la base', callback_data: 'wc:A' }], BACK
];
const wipeCode = (scope, ts, userId) => String(createHmac('sha256', String(process.env.TELEGRAM_ADMIN_WEBHOOK_SECRET || '')).update(`${scope}|${ts}|${userId}`).digest().readUInt32BE(0) % 1000000).padStart(6, '0');

async function countRecords(table) { return (await listAll(table.id, { fields: [table.primary] })).length; }

function runWipeSummary(chatId, code) {
  return runJob(`wipe-count:${code}`, chatId, async () => {
    const { tables: cat } = await catalogue(); const scope = scopeOf(code, cat);
    if (!scope) throw new Error('Périmètre inconnu.');
    await send(chatId, '⏳ Comptage des enregistrements…');
    const counts = []; for (const t of scope.tables) counts.push({ name: t.name, n: await countRecords(t) });
    const total = counts.reduce((s, c) => s + c.n, 0);
    if (!total) return send(chatId, `ℹ️ Rien à supprimer pour : ${esc(scope.label)} (0 enregistrement).`, [[{ text: '⬅️ Retour', callback_data: 'm:wipe' }]]);
    const lines = [`<b>⚠️ Suppression : ${esc(scope.label)}</b>`, '', ...counts.map(c => `• ${esc(c.name)} : ${c.n}`), '', `<b>Total : ${total} enregistrement(s)</b>`, '',
      'Les structures (champs, formules, automatisations, vues) sont conservées. Pense à mettre en pause les scénarios Make et le site pendant l’opération.'];
    return send(chatId, lines.join('\n'), [[{ text: '💾 Générer la sauvegarde, puis continuer', callback_data: `wb:${code}` }], [{ text: '⬅️ Annuler', callback_data: 'm:wipe' }]]);
  });
}

function runWipeBackup(chatId, actor, code) {
  return runJob(`wipe-backup:${code}`, chatId, async () => {
    const progress = await send(chatId, '⏳ Sauvegarde en cours avant suppression…');
    const result = await buildExport(code);
    if (result.data.length > MAX_FILE_BYTES) throw new Error('Sauvegarde trop grosse pour Telegram (50 Mo) : suppression refusée. Vide table par table, en exportant chacune avant.');
    await io.telegramFile('sendDocument', { chat_id: chatId, parse_mode: 'HTML', caption: `💾 Sauvegarde avant suppression — ${esc(scopeTitle(code))}\n${result.total} enregistrement(s). Garde ce fichier.` }, { field: 'document', name: result.name, type: result.type, content: result.data });
    await io.telegram('deleteMessage', { chat_id: chatId, message_id: progress.message_id }).catch(() => {});
    const ts = Date.now(); const secretCode = wipeCode(code, ts, actor.id);
    await io.telegram('sendMessage', {
      chat_id: chatId, parse_mode: 'HTML',
      text: `🛑 <b>DERNIÈRE ÉTAPE</b>\nTu vas supprimer ${result.total} enregistrement(s) : ${esc(scopeTitle(code))}.\nSauvegarde reçue ci-dessus.\n\nPour confirmer, <b>réponds à ce message</b> exactement :\n<code>SUPPRIMER ${secretCode}</code>\n(valable 15 minutes)\n[WIPE|${code}|${ts}]`,
      reply_markup: { force_reply: true, selective: true, input_field_placeholder: `SUPPRIMER ${secretCode}` }
    });
  });
}

function runWipe(chatId, actor, code) {
  return runJob('wipe', chatId, async () => {
    const { tables: cat } = await catalogue(); const scope = scopeOf(code, cat);
    if (!scope) throw new Error('Périmètre inconnu.');
    const progress = await send(chatId, '🗑️ Suppression en cours…');
    const state = {}; let lastEdit = 0;
    const render = (final) => `${final ? '✅ <b>Suppression terminée</b>' : '🗑️ <b>Suppression en cours…</b>'}\n${scope.tables.map(t => `• ${esc(t.name)} : ${state[t.name] ?? '…'}`).join('\n')}`.slice(0, 3900);
    const refresh = async force => { if (!force && Date.now() - lastEdit < 2500) return; lastEdit = Date.now(); await io.telegram('editMessageText', { chat_id: chatId, message_id: progress.message_id, parse_mode: 'HTML', text: render(false) }).catch(() => {}); };
    const report = []; let removed = 0; let leftTotal = 0;
    for (const t of scope.tables) {
      let deleted = 0; let lastError = '';
      for (let pass = 0; pass < 3; pass += 1) {
        const ids = (await listAll(t.id, { fields: [t.primary] })).map(r => r.id);
        if (!ids.length) break;
        for (let i = 0; i < ids.length; i += 10) {
          const part = ids.slice(i, i + 10);
          try {
            const res = await io.airtable(`${t.id}?${part.map(id => `records[]=${id}`).join('&')}`, 'DELETE');
            deleted += (res.records || []).filter(r => r.deleted).length;
          } catch (error) { lastError = error.message; }
          state[t.name] = `${deleted} supprimé(s)…`; await refresh();
          await sleep(DELETE_PAUSE_MS);
        }
      }
      const left = (await listAll(t.id, { fields: [t.primary] })).length;
      state[t.name] = `${deleted} supprimé(s)${left ? ` — ⚠️ ${left} restant(s)` : ' ✔'}`; removed += deleted; leftTotal += left;
      report.push({ name: t.name, deleted, left, lastError });
      await refresh(true);
    }
    console.log(`[ADMIN] Suppression ${code} par ${actor.name} (${actor.id}) : ${removed} supprimé(s), ${leftTotal} restant(s).`);
    await io.telegram('editMessageText', { chat_id: chatId, message_id: progress.message_id, parse_mode: 'HTML', text: render(true) }).catch(() => {});
    const errors = report.filter(r => r.left && r.lastError);
    await send(chatId, leftTotal
      ? `⚠️ ${removed} supprimé(s), <b>${leftTotal} restant(s)</b>${errors.length ? `\nDernière erreur : ${esc(errors[0].lastError).slice(0, 200)}` : ''}\nRelance la suppression (même périmètre) : elle reprend là où elle s’est arrêtée. Vérifie aussi que le jeton Airtable a le droit data.records:write.`
      : `✅ ${removed} enregistrement(s) supprimé(s). Structures, formules et automatisations intactes.`, [BACK]);
  });
}

// =====================================================================================================
// Routage Telegram
// =====================================================================================================
const DENIED = '⛔ Action réservée au propriétaire.';
async function openSection(chatId, actor, a, priv) {
  const views = { ov: viewOverview, tre: viewTreasury, ano: viewAnomalies, stk: viewStock, perf: viewPerformance, mkt: viewMarket, road: viewRoadmap, team: viewTeam };
  if (a === 'menu') return showMenu(chatId, actor);
  if (views[a]) return views[a](chatId, actor);
  if (a === 'dec') return canDecide(actor) ? send(chatId, '<b>🛠️ Décisions</b>\nChaque bouton ne modifie qu’un seul champ, indiqué avant validation.', decisionMenu()) : send(chatId, '⛔ Réservé aux admins.');
  if (a === 'exp') return isOwner(actor) && priv ? send(chatId, '<b>📤 Exporter</b>\nCSV pour une table ; ZIP de CSV pour un groupe ou toute la base.', exportMenu()) : send(chatId, isOwner(actor) ? '⛔ À faire en conversation privée avec le bot.' : DENIED);
  if (a === 'wipe') return isOwner(actor) && priv ? send(chatId, WIPE_WARNING, wipeMenu()) : send(chatId, isOwner(actor) ? '⛔ À faire en conversation privée avec le bot.' : DENIED);
}
async function handleCallback(cb) {
  const actor = actorOf(cb.from?.id); const chatId = cb.message?.chat?.id;
  const ack = (t0, alert) => io.telegram('answerCallbackQuery', { callback_query_id: cb.id, ...(t0 ? { text: t0, show_alert: Boolean(alert) } : {}) }).catch(() => {});
  if (!actor || !chatId) return ack('Accès refusé.', true);
  const [kind, a, b, c] = String(cb.data || '').split(':');
  const priv = cb.message?.chat?.type === 'private';
  try {
    // --- rubriques de lecture ---
    if (kind === 'm') { await ack(); return openSection(chatId, actor, a, priv); }
    if (kind === 'ov') { await ack(); return viewOverview(chatId, actor, a); }
    // --- décisions ---
    if (['d', 'p', 'c'].includes(kind)) {
      if (!canDecide(actor)) { await ack('Réservé aux admins.', true); return; }
      if (!DECISIONS[a]) { await ack(); return; }
      await ack();
      if (kind === 'd') return listForDecision(chatId, a);
      if (kind === 'p') return chooseValue(chatId, a, b);
      const key = `decision:${b}`; if (busy.has(key)) return;
      busy.add(key); try { return await applyDecision(chatId, actor, a, b, c); } finally { busy.delete(key); }
    }
    // --- export / suppression : propriétaire + conversation privée ---
    if (['xt', 'xg', 'xe', 'w', 'wt', 'wc', 'wb'].includes(kind)) {
      if (!isOwner(actor)) { await ack('Réservé au propriétaire.', true); return; }
      if (!priv) { await ack('À faire en conversation privée avec le bot.', true); return; }
      await ack();
      if (kind === 'xt') return send(chatId, 'Quelle table exporter (CSV) ?', tablePicker('xe'));
      if (kind === 'xg') return send(chatId, 'Quel groupe exporter (ZIP de CSV) ?\n' + Object.entries(GROUP_HELP).map(([g, h]) => `${GROUPS[g]} : ${h}`).join('\n'), groupPicker('xe'));
      if (kind === 'xe') return scopeOf(a, TABLES) ? runExport(chatId, a) : send(chatId, '⚠️ Périmètre inconnu.');
      if (kind === 'wt') return send(chatId, 'Quelle table vider ?', tablePicker('wc'));
      if (kind === 'wc') return scopeOf(a, TABLES) ? runWipeSummary(chatId, a) : send(chatId, '⚠️ Périmètre inconnu.');
      if (kind === 'wb') return scopeOf(a, TABLES) ? runWipeBackup(chatId, actor, a) : send(chatId, '⚠️ Périmètre inconnu.');
    }
    return ack();
  } catch (error) {
    console.error('[ADMIN] Erreur callback :', cb.data, error.message);
    await ack(); return send(chatId, `⚠️ ${esc(error.message).slice(0, 300)}`).catch(() => {});
  }
}

async function handleMessage(msg) {
  const actor = actorOf(msg.from?.id); const chatId = msg.chat?.id; if (!chatId) return;
  if (!actor) return io.telegram('sendMessage', { chat_id: chatId, text: 'Accès refusé.' }).catch(() => {});
  const t = String(msg.text || '').trim().replace(/\s+/g, ' ');
  const priv = msg.chat?.type === 'private';
  try {
    if (priv && msg.reply_to_message) await sendKeyboard(chatId, actor, '👇 Boutons permanents rétablis.').catch(() => {}); // une saisie guidée masque le clavier : on le remet
    const marker = /\[WIPE\|([A-Za-z0-9]{1,3})\|(\d{10,15})\]/.exec(msg.reply_to_message?.text || '');
    if (marker) {
      if (!isOwner(actor) || msg.chat?.type !== 'private') return send(chatId, DENIED);
      const [, code, tsRaw] = marker; const ts = Number(tsRaw);
      if (!scopeOf(code, TABLES)) return send(chatId, '⚠️ Périmètre inconnu.');
      if (Date.now() - ts > WIPE_TTL_MS || ts > Date.now() + 60000) return send(chatId, '⌛ Code expiré. Recommence depuis « 🗑️ Vider les données ».', [BACK]);
      const expected = `SUPPRIMER ${wipeCode(code, ts, actor.id)}`;
      if (!safeEqual(t.toUpperCase(), expected)) return io.telegram('sendMessage', { chat_id: chatId, text: '❌ Code incorrect : rien n’a été supprimé. Réponds exactement par la phrase indiquée.', reply_to_message_id: msg.message_id });
      return runWipe(chatId, actor, code);
    }
    if (priv) {
      const section = /^\/(start|menu)(@\w+)?$/i.test(t) ? '' : keyboardSection(actor, t);
      if (section) return openSection(chatId, actor, section, true); // bouton du bas
      await sendKeyboard(chatId, actor, `<b>Bot admin NordShop</b>\nConnecté : ${esc(actor.name)} (${roleLabel(actor)}).\n👇 Les boutons du bas restent affichés en permanence.`);
    }
    return showMenu(chatId, actor);
  } catch (error) {
    console.error('[ADMIN] Erreur message :', error.message);
    await io.telegram('sendMessage', { chat_id: chatId, text: '⚠️ Erreur : réessaie dans un instant.' }).catch(() => {});
  }
}

const seenUpdates = new Set();
async function processUpdate(update) {
  if (update.update_id !== undefined) { if (seenUpdates.has(update.update_id)) return; seenUpdates.add(update.update_id); if (seenUpdates.size > 500) seenUpdates.delete(seenUpdates.values().next().value); }
  if (update.callback_query) return handleCallback(update.callback_query);
  if (update.message) return handleMessage(update.message);
}

exports.handler = async event => {
  const secret = process.env.TELEGRAM_ADMIN_WEBHOOK_SECRET;
  if (!process.env.TELEGRAM_ADMIN_BOT_TOKEN || !secret) return json(503, { error: 'Bot admin non configuré.' });
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  if (!safeEqual(headers['x-telegram-bot-api-secret-token'] || '', secret)) return json(403, { error: 'Accès refusé.' });
  let update; try { update = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON invalide.' }); }
  await ensureBotMenu();
  try { await processUpdate(update); } catch (error) { console.error('[ADMIN] Erreur :', error.message); }
  return json(200, { ok: true });
};

// Exposé uniquement pour les tests.
exports._test = { persistentKeyboard, keyboardSection, menuFor, io, actorOf, processUpdate, toCsv, makeZip, crc32, wipeCode, scopeOf, buildExport, catalogue, busy, TABLES, GROUPS, seen: seenUpdates };
