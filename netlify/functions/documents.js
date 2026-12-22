'use strict';

// ---------------------------------------------------------------------------
// NordShop : facture + fiche de livraison en PDF (logo et nom de la marque).
//
//  generateDocuments(recordId)  -> appelée par orders.js quand la commande est confirmée :
//      génère les 2 PDF et les enregistre dans la livraison (LIVRAISONS). Aucun crédit Make.
//  POST /api/documents  { token, recordId }  -> même chose à la main (secours / régénération).
//  GET  /api/documents?type=facture|fiche&order=recXXXX&sig=...  -> lien signé, seulement
//      utile si le site est joignable depuis Internet (SITE_URL renseigné).
//
// Aucun nouveau secret : le jeton est MAKE_WEBHOOK_TOKEN
// et la signature des liens utilise PROOF_SECRET (ou, à défaut, AIRTABLE_TOKEN).
// ---------------------------------------------------------------------------

const { createHmac, timingSafeEqual } = require('crypto');
const { PDFDocument, StandardFonts, rgb, PDFName, PDFString } = require('pdf-lib');
const LOGO_BASE64 = require('./documents-logo');

const AIRTABLE_API = 'https://api.airtable.com/v0';
const BASE_ID = require('../../lib/airtable-base').getBaseId();
const TABLE_ORDERS = 'tblXE4ct4uX24SKDi';
const TABLE_LINES = 'tbl7mrLk4IoZ72W2C';
const TABLE_CLIENTS = 'tbloTw30Mi3qAS83d';
const TABLE_DELIVERIES = 'tblNDzf7BEtctjNE4';
const TABLE_PAYMENTS = 'tbljTA1HpCyOa5Yjo';
const TABLE_FINANCIAL = 'tbl7gZr0R30CzSlsk';

// Champs de contrôle du paiement client et de son écriture comptable.
const PAYMENT_FIELDS = {
  status: 'fldOUP003TZilflxg',
  order: 'fldwI4Ybxk52r5gnY',
  journal: 'fld15Uvts0xoyYF53',
  journalCreated: 'fldaNpj9cdSv2JS7p'
};
const FINANCIAL_FIELDS = {
  nature: 'fldFXojjXiVCCefPe',
  status: 'fldt2lbWup5vBu9ZP',
  payment: 'fldpVt1EVbw4rxnGZ',
  order: 'fldC3SJsQG11ScmzS'
};

// ===== À MODIFIER : informations imprimées sur les documents =================
const BUSINESS = {
  name: process.env.BUSINESS_NAME || 'NordShop',
  tagline: process.env.BUSINESS_TAGLINE || 'Boutique en ligne',
  address: process.env.BUSINESS_ADDRESS || '',        // ex. « Garoua, Cameroun »
  phone: process.env.BUSINESS_PHONE || '',            // ex. « +237 6XX XX XX XX »
  email: process.env.BUSINESS_EMAIL || '',
  taxId: process.env.BUSINESS_TAX_ID || '',           // NIF / RCCM, ex. « NIF : M0123… »
  vatRate: Number(process.env.VAT_RATE || 0),         // 0 = pas de TVA ; 19.25 = TVA camerounaise incluse
  vatNote: process.env.INVOICE_VAT_NOTE || '',        // ex. « TVA non applicable »
  invoicePrefix: process.env.INVOICE_PREFIX || 'FAC', // FAC-2026-0001
  payment: process.env.BUSINESS_PAYMENT || 'Orange Money 693 96 54 30  |  MTN MoMo 675 51 51 33'
};

// Champs créés à la main dans LIVRAISONS (référencés par leur NOM).
const NEW_FIELDS = {
  fiche: 'Fiche de livraison (PDF)',
  facture: 'Facture (PDF)',
  invoiceNo: 'N° facture',
  generated: 'Documents générés ?'
};

// Champs existants de COMMANDES / LIGNES (par identifiant).
const O = {
  reference: 'fldBr8SDbD4CXJit6', date: 'fldv6eE1NvkYc5VaO', status: 'fldcLnBwBFdhhVpOA',
  deliveryFee: 'fld8VqtArmG9eroGB', discount: 'flduYSF7Fsplc6Wsa', total: 'fldQMSCCYI4ThiAtl',
  reception: 'fldNGNEWYLUPZ7AWc', address: 'fldIasbMvAEakke08', payMethod: 'fldC0nTGSc9NFgFcK',
  paidConfirmed: 'fldlj481IcpY0R7F7', remaining: 'flddQqHedAOSLxe1R',
  clientName: 'fldWU8b9s4GF0YuUy', clientPhone: 'fldsy09l8dHsLXZIx', clientLink: 'fldSPgDOOPAw24yFt',
  lines: 'fldBp34YTM6cISrJC', createdTime: 'fldoUHwG5tNkyP7Wy', deliveries: 'fld7u9kJMoZmM4Bmk'
};
const DELIVERY_ORDER_LINK = 'Commande liée';
const L = {
  quantity: 'fldoodiXrbtzrpTyA', price: 'fldzxF9qLZZnqMz96', discount: 'fldgkGihB00KKgHvd',
  order: 'fldmPMYGjimg36A5o', productName: 'fldgDJJo63nvCTTrR', reference: 'fldYVIDvweQ4m8Irw'
};
const C = { city: 'fldi80SB4lIpd3462', whatsapp: 'fldndFdMlM2cJSlMU' };
const NOT_READY = ['Nouvelle', 'À confirmer', 'Annulée'];

// ---------------------------------------------------------------------------
const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(body)
});
const clean = (value, max) => String(value ?? '').trim().slice(0, max);
const first = value => (Array.isArray(value) ? value[0] : value);
const asList = value => (Array.isArray(value) ? value : (value === undefined || value === null || value === '' ? [] : [value]))
  .map(item => (item && typeof item === 'object' ? (item.value ?? item.name ?? '') : item))
  .map(item => String(item ?? '').trim()).filter(Boolean);
const selectName = value => String((value && typeof value === 'object' ? value.name : value) || '');
const num = value => { const n = Number(first(value)); return Number.isFinite(n) ? n : 0; };
const safeEqual = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const escapeFormula = value => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function airtable(path, method = 'GET', body) {
  if (!process.env.AIRTABLE_TOKEN) throw new Error('Airtable non configuré.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${AIRTABLE_API}/${BASE_ID}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data.error === 'string' ? data.error : (data.error?.message || data.error?.type || 'Erreur Airtable non détaillée.');
      const error = new Error(`Airtable HTTP ${response.status} : ${message}`);
      error.status = response.status;
      error.airtableType = data.error?.type || '';
      throw error;
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function airtableUpload(recordId, fieldName, filename, pdfBytes) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(`https://content.airtable.com/v0/${BASE_ID}/${recordId}/${encodeURIComponent(fieldName)}/uploadAttachment`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: 'application/pdf', file: Buffer.from(pdfBytes).toString('base64'), filename }),
      signal: controller.signal
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = typeof data.error === 'string' ? data.error : (data.error?.message || 'Erreur Airtable non détaillée.');
      throw new Error(`Airtable upload HTTP ${response.status} : ${message}`);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Texte compatible avec les polices PDF standard (Windows-1252) : on retire
// les emojis et on remplace les espaces insécables par de simples espaces.
// ---------------------------------------------------------------------------
const CP1252_EXTRA = new Set([0x20AC, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017D,
  0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x017E, 0x0178]);
function safe(value) {
  const text = String(value ?? '').replace(/[\u00A0\u202F\u2007\u2009]/g, ' ').replace(/[\r\t]+/g, ' ');
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0);
    if (char === '\n' || (code >= 32 && code <= 126) || (code >= 160 && code <= 255) || CP1252_EXTRA.has(code)) out += char;
    else if (code === 0x2212) out += '-';
  }
  return out.replace(/ {2,}/g, ' ').trim();
}
const fmt = value => {
  const n = Math.round(Number(value) || 0);
  return `${n < 0 ? '-' : ''}${String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
};
const money = value => `${fmt(value)} FCFA`;

function frDate(input) {
  if (!input) return '';
  const text = String(input);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text.slice(8, 10)}/${text.slice(5, 7)}/${text.slice(0, 4)}`;
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', year: 'numeric' })
    .formatToParts(date).map(part => [part.type, part.value]));
  return `${p.day}/${p.month}/${p.year}`;
}
const todayFr = () => frDate(new Date().toISOString());
const currentYear = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Douala', year: 'numeric' }).format(new Date());

// ---------------------------------------------------------------------------
// Lecture de la commande, de ses lignes et du client.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Position GPS du client : extraite de l'adresse (ligne « GPS : https://…?q=lat,lng (±N m) » écrite par le site)
// ou, si elle existe, de la colonne dédiée « Position GPS » de COMMANDES. Elle devient un lien cliquable sur la fiche.
// ---------------------------------------------------------------------------
const GPS_FIELD = process.env.AIRTABLE_GPS_FIELD || 'fldTrezEDwCoqcZJw'; // COMMANDES : « Position GPS » (facultatif)
function parseGps(text) {
  const m = String(text ?? '').match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)(?:\s*,\s*(\d{1,6})(?![\d.]))?/);
  if (!m) return null;
  const lat = Number(m[1]); const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const acc = m[3] || (String(text).match(/(?:±|\+\/-)\s*(\d{1,6})\s*m/) || [])[1] || '';
  const la = lat.toFixed(6); const ln = lng.toFixed(6);
  return {
    url: `https://www.google.com/maps/search/?api=1&query=${la},${ln}`,
    label: `${la}, ${ln}${acc ? ` (±${acc} m)` : ''}`
  };
}
// Sépare l'adresse écrite de la ligne GPS : renvoie { address, gps }.
function splitAddressAndGps(rawAddress, rawGpsField) {
  let gps = null;
  const kept = [];
  for (const line of String(rawAddress ?? '').split(/\r?\n/)) {
    if (/^\s*GPS\s*:/i.test(line)) { if (!gps) gps = parseGps(line.replace(/^\s*GPS\s*:/i, '')); continue; }
    kept.push(line);
  }
  if (!gps && rawGpsField) gps = parseGps(Array.isArray(rawGpsField) ? rawGpsField[0] : rawGpsField);
  return { address: safe(kept.join('\n')), gps };
}

async function loadOrder(recordId) {
  const order = await airtable(`${TABLE_ORDERS}/${recordId}?returnFieldsByFieldId=true`, 'GET');
  const f = order.fields || {};

  let lineRecords = [];
  const lineIds = Array.isArray(f[O.lines]) ? f[O.lines] : [];
  if (lineIds.length) {
    for (let i = 0; i < lineIds.length; i += 20) {
      const ids = lineIds.slice(i, i + 20);
      const query = new URLSearchParams({ returnFieldsByFieldId: 'true', filterByFormula: `OR(${ids.map(id => `RECORD_ID()='${escapeFormula(id)}'`).join(',')})` });
      const page = await airtable(`${TABLE_LINES}?${query}`, 'GET');
      lineRecords.push(...(page.records || []));
    }
  } else {
    // Secours : on parcourt la table des lignes et on garde celles liées à la commande.
    let offset;
    do {
      const query = new URLSearchParams({ pageSize: '100', returnFieldsByFieldId: 'true' });
      if (offset) query.set('offset', offset);
      const page = await airtable(`${TABLE_LINES}?${query}`, 'GET');
      lineRecords.push(...(page.records || []).filter(r => (r.fields?.[L.order] || []).includes(recordId)));
      offset = page.offset;
    } while (offset && lineRecords.length < 200);
  }
  lineRecords.sort((a, b) => String(a.fields?.[L.reference] || '').localeCompare(String(b.fields?.[L.reference] || '')));

  const items = lineRecords.map(record => {
    const lf = record.fields || {};
    const quantity = num(lf[L.quantity]);
    const unitPrice = num(lf[L.price]);
    const discount = num(lf[L.discount]);
    return {
      name: safe(first(lf[L.productName]) || 'Produit'),
      quantity, unitPrice, discount,
      total: Math.max(0, quantity * unitPrice - discount)
    };
  });

  let client = {};
  const clientId = first(f[O.clientLink]);
  if (clientId) {
    try { client = (await airtable(`${TABLE_CLIENTS}/${clientId}?returnFieldsByFieldId=true`, 'GET')).fields || {}; } catch { client = {}; }
  }

  const subtotal = items.reduce((sum, item) => sum + item.total, 0);
  const deliveryFee = num(f[O.deliveryFee]);
  const discount = num(f[O.discount]);
  const computed = subtotal - discount + deliveryFee;
  const airtableTotal = Number(first(f[O.total]));
  const total = Number.isFinite(airtableTotal) && airtableTotal > 0 ? airtableTotal : computed;
  const paid = num(f[O.paidConfirmed]);
  const remainingRaw = Number(first(f[O.remaining]));
  const remaining = Number.isFinite(remainingRaw) ? Math.max(0, remainingRaw) : Math.max(0, total - paid);

  return {
    id: recordId,
    status: selectName(f[O.status]),
    reference: safe(f[O.reference]) || recordId,
    orderDate: frDate(f[O.date] || f[O.createdTime] || order.createdTime),
    clientName: safe(asList(f[O.clientName]).join(', ')) || 'Client',
    clientPhone: safe(asList(f[O.clientPhone])[0] || ''),
    clientWhatsApp: safe(client[C.whatsapp] || ''),
    clientCity: safe(client[C.city] || ''),
    ...splitAddressAndGps(f[O.address], f[GPS_FIELD]),
    reception: safe(selectName(f[O.reception])),
    payMethod: safe(selectName(f[O.payMethod])),
    items, subtotal, discount, deliveryFee, total, adjustment: total - computed, paid, remaining,
    invoiceNo: '',
    generated: false
  };
}

// Les documents sont rattachés à la fiche LIVRAISONS : elle peut contenir une ou plusieurs commandes regroupées.
// Les 4 colonnes ajoutées à la main sont lues par leur NOM (leurs identifiants ne sont pas connus d'avance).
// Si l'une d'elles n'existe pas, Airtable répond UNKNOWN_FIELD_NAME et le message d'aide s'affiche.
async function findDeliveryId(recordId, { wait = false } = {}) {
  for (let attempt = 0; attempt < (wait ? 4 : 1); attempt += 1) {
    if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 2500));
    // Lecture d'un seul enregistrement : l'API Airtable n'accepte pas le paramètre fields[] ici (erreur 422).
    const query = new URLSearchParams({ returnFieldsByFieldId: 'true' });
    const order = await airtable(`${TABLE_ORDERS}/${recordId}?${query}`, 'GET');
    const id = first(order.fields?.[O.deliveries]);
    if (id) return String(id);
  }
  const error = new Error('Aucune livraison liée à cette commande.');
  error.code = 'NO_DELIVERY';
  throw error;
}

async function loadNewFields(deliveryId) {
  // Lecture directe de la fiche : on récupère notamment TOUTES les commandes liées.
  const delivery = await airtable(`${TABLE_DELIVERIES}/${deliveryId}`, 'GET');
  const fields = delivery.fields || {};
  const linkedOrderIds = Array.isArray(fields[DELIVERY_ORDER_LINK])
    ? [...new Set(fields[DELIVERY_ORDER_LINK].filter(Boolean).map(String))]
    : [];
  return {
    invoiceNo: safe(fields[NEW_FIELDS.invoiceNo] || ''),
    storedInvoiceFile: Array.isArray(fields[NEW_FIELDS.facture]) ? String(fields[NEW_FIELDS.facture][0]?.filename || '') : '',
    generated: fields[NEW_FIELDS.generated] === true,
    linkedOrderIds,
    linkedOrders: linkedOrderIds.length || 1
  };
}

function uniqueJoined(values, separator = ' / ') {
  return [...new Set(values.map(value => safe(value)).filter(Boolean))].join(separator);
}

async function loadOrderWithDocs(recordId, options) {
  const deliveryId = await findDeliveryId(recordId, options);
  const deliveryData = await loadNewFields(deliveryId);
  const orderIds = deliveryData.linkedOrderIds.length ? deliveryData.linkedOrderIds : [recordId];
  // On lit chaque commande liée à la livraison, et non uniquement celle qui a déclenché l'appel.
  const orders = await Promise.all(orderIds.map(id => loadOrder(id)));
  const primary = orders.find(order => order.id === recordId) || orders[0];
  if (!primary) throw new Error('Aucune commande liée à cette livraison.');

  const combined = {
    ...primary,
    deliveryId,
    ...deliveryData,
    orderIds,
    orderStatuses: orders.map(order => order.status),
    reference: uniqueJoined(orders.map(order => order.reference), ' + '),
    orderDate: uniqueJoined(orders.map(order => order.orderDate)),
    clientName: uniqueJoined(orders.map(order => order.clientName)),
    clientPhone: uniqueJoined(orders.map(order => order.clientPhone)),
    clientWhatsApp: uniqueJoined(orders.map(order => order.clientWhatsApp)),
    clientCity: uniqueJoined(orders.map(order => order.clientCity)),
    address: uniqueJoined(orders.map(order => order.address)),
    gpsList: [...new Map(orders.filter(order => order.gps).map(order => [order.gps.url, order.gps])).values()],
    reception: uniqueJoined(orders.map(order => order.reception)),
    payMethod: uniqueJoined(orders.map(order => order.payMethod)),
    items: orders.flatMap(order => order.items),
    subtotal: orders.reduce((sum, order) => sum + order.subtotal, 0),
    discount: orders.reduce((sum, order) => sum + order.discount, 0),
    deliveryFee: orders.reduce((sum, order) => sum + order.deliveryFee, 0),
    total: orders.reduce((sum, order) => sum + order.total, 0),
    adjustment: orders.reduce((sum, order) => sum + order.adjustment, 0),
    paid: orders.reduce((sum, order) => sum + order.paid, 0),
    remaining: orders.reduce((sum, order) => sum + order.remaining, 0)
  };
  return combined;
}

// Statut destiné au suivi du site : même calcul que la facture PDF, sur toutes les commandes regroupées.
async function getInvoicePaymentStatus(recordId) {
  const data = await loadOrderWithDocs(recordId, { wait: false });
  return {
    invoicePaymentStatus: data.remaining <= 0 ? 'Payé' : 'À régler',
    invoiceRemaining: Math.max(0, Number(data.remaining) || 0)
  };
}

// Numéro de facture séquentiel par année : FAC-2026-0001, FAC-2026-0002, …
async function nextInvoiceNumber(deliveryId) {
  const prefix = `${BUSINESS.invoicePrefix}-${currentYear()}-`;
  const formula = `LEFT({${NEW_FIELDS.invoiceNo}},${prefix.length})='${escapeFormula(prefix)}'`;
  const query = new URLSearchParams({ pageSize: '1', filterByFormula: formula });
  query.append('fields[]', NEW_FIELDS.invoiceNo);
  query.set('sort[0][field]', NEW_FIELDS.invoiceNo);
  query.set('sort[0][direction]', 'desc');
  const page = await airtable(`${TABLE_DELIVERIES}?${query}`, 'GET');
  const last = String(page.records?.[0]?.fields?.[NEW_FIELDS.invoiceNo] || '');
  let seq = (parseInt(last.slice(prefix.length), 10) || 0) + 1;

  for (let attempt = 0; attempt < 4; attempt += 1, seq += 1) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    await airtable(`${TABLE_DELIVERIES}/${deliveryId}`, 'PATCH', { fields: { [NEW_FIELDS.invoiceNo]: candidate } });
    // Contrôle anti-doublon (deux commandes confirmées au même instant).
    const check = new URLSearchParams({ filterByFormula: `{${NEW_FIELDS.invoiceNo}}='${escapeFormula(candidate)}'` });
    check.append('fields[]', NEW_FIELDS.invoiceNo);
    const same = await airtable(`${TABLE_DELIVERIES}?${check}`, 'GET');
    const owners = (same.records || []).map(r => r.id).sort();
    if (owners.length <= 1 || owners[0] === deliveryId) return candidate;
  }
  throw new Error('Numéro de facture non attribué (conflits répétés).');
}

// ---------------------------------------------------------------------------
// Dessin des PDF.
// ---------------------------------------------------------------------------
const NAVY = rgb(12 / 255, 29 / 255, 57 / 255);
const GOLD = rgb(217 / 255, 178 / 255, 56 / 255);
const GOLD_SOFT = rgb(252 / 255, 246 / 255, 226 / 255);
const GREY = rgb(0.38, 0.41, 0.46);
const LINE = rgb(0.87, 0.89, 0.92);
const PANEL = rgb(0.965, 0.972, 0.98);
const WHITE = rgb(1, 1, 1);
const LINK_BLUE = rgb(0.05, 0.27, 0.78);

// Lien cliquable (annotation PDF) sur un rectangle de la page.
function addLink(page, url, x, y, width, height) {
  const context = page.doc.context;
  const annotation = context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [x, y, x + width, y + height], Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) }
  });
  const ref = context.register(annotation);
  const existing = page.node.Annots();
  if (existing) existing.push(ref); else page.node.set(PDFName.of('Annots'), context.obj([ref]));
}
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 40;
const CONTENT_W = PAGE_W - MARGIN * 2;

function wrap(text, font, size, maxWidth) {
  const lines = [];
  for (const paragraph of safe(text).split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      let piece = word;
      while (font.widthOfTextAtSize(piece, size) > maxWidth && piece.length > 1) {
        let cut = piece.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(piece.slice(0, cut), size) > maxWidth) cut -= 1;
        if (current) { lines.push(current); current = ''; }
        lines.push(piece.slice(0, cut));
        piece = piece.slice(cut);
      }
      const tentative = current ? `${current} ${piece}` : piece;
      if (current && font.widthOfTextAtSize(tentative, size) > maxWidth) { lines.push(current); current = piece; } else current = tentative;
    }
    lines.push(current);
  }
  return lines.length ? lines : [''];
}

async function newDocument(title) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(title));
  pdf.setAuthor(BUSINESS.name);
  pdf.setCreator(BUSINESS.name);
  pdf.setProducer(BUSINESS.name);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(Buffer.from(LOGO_BASE64, 'base64'));
  return { pdf, regular, bold, logo };
}

function drawText(page, text, x, y, { font, size = 10, color = NAVY, align = 'left', width = 0 } = {}) {
  const value = safe(text);
  let px = x;
  if (align === 'right') px = x - font.widthOfTextAtSize(value, size);
  if (align === 'center') px = x + (width - font.widthOfTextAtSize(value, size)) / 2;
  page.drawText(value, { x: px, y, size, font, color });
}

function drawHeader(page, ctx, title, number, dateText) {
  const { regular, bold, logo } = ctx;
  const bandH = 112;
  page.drawRectangle({ x: 0, y: PAGE_H - bandH, width: PAGE_W, height: bandH, color: NAVY });
  page.drawRectangle({ x: 0, y: PAGE_H - bandH - 3, width: PAGE_W, height: 3, color: GOLD });
  page.drawImage(logo, { x: MARGIN, y: PAGE_H - bandH + 24, width: 64, height: 64 });
  drawText(page, BUSINESS.name, MARGIN + 78, PAGE_H - 58, { font: bold, size: 22, color: WHITE });
  const sub = [BUSINESS.tagline, BUSINESS.address, BUSINESS.phone, BUSINESS.email].filter(Boolean);
  let sy = PAGE_H - 74;
  for (const part of sub.length > 2 ? [sub.slice(0, 2).join('  |  '), sub.slice(2).join('  |  ')] : [sub.join('  |  ')]) {
    drawText(page, part, MARGIN + 78, sy, { font: regular, size: 8.5, color: GOLD });
    sy -= 11;
  }
  drawText(page, title, PAGE_W - MARGIN, PAGE_H - 54, { font: bold, size: 23, color: GOLD, align: 'right' });
  if (number) drawText(page, number, PAGE_W - MARGIN, PAGE_H - 74, { font: bold, size: 10.5, color: WHITE, align: 'right' });
  drawText(page, dateText, PAGE_W - MARGIN, PAGE_H - 88, { font: regular, size: 9, color: rgb(0.8, 0.84, 0.9), align: 'right' });
  return PAGE_H - bandH - 26;
}

function drawFooter(pages, ctx, label) {
  const { regular } = ctx;
  pages.forEach((page, index) => {
    page.drawLine({ start: { x: MARGIN, y: 52 }, end: { x: PAGE_W - MARGIN, y: 52 }, thickness: 0.8, color: GOLD });
    const parts = [`${BUSINESS.name} - ${label}`, BUSINESS.taxId, BUSINESS.vatNote].filter(Boolean);
    drawText(page, parts.join('  |  '), MARGIN, 38, { font: regular, size: 8, color: GREY });
    drawText(page, `Page ${index + 1}/${pages.length}`, PAGE_W - MARGIN, 38, { font: regular, size: 8, color: GREY, align: 'right' });
  });
}

// Bloc d'information (étiquette + lignes), renvoie sa hauteur.
function infoBox(page, ctx, x, topY, width, heading, rows, measureOnly = false, forcedHeight = 0) {
  const { regular, bold } = ctx;
  const inner = width - 24;
  const prepared = [];
  for (const [label, value] of rows) {
    if (!value) continue;
    const lines = wrap(value, regular, 9.5, inner - (label ? 62 : 0));
    prepared.push({ label, lines });
  }
  const height = Math.max(forcedHeight, 34 + prepared.reduce((sum, row) => sum + row.lines.length * 12.5 + 3, 0) + 6);
  if (measureOnly) return height;
  page.drawRectangle({ x, y: topY - height, width, height, color: PANEL, borderColor: LINE, borderWidth: 0.8 });
  page.drawRectangle({ x, y: topY - height, width: 3, height, color: GOLD });
  drawText(page, heading, x + 14, topY - 18, { font: bold, size: 8.5, color: GREY });
  let y = topY - 34;
  for (const row of prepared) {
    if (row.label) drawText(page, row.label, x + 14, y, { font: bold, size: 9, color: GREY });
    row.lines.forEach((line, i) => drawText(page, line, x + 14 + (row.label ? 62 : 0), y - i * 12.5, { font: regular, size: 9.5, color: NAVY }));
    y -= row.lines.length * 12.5 + 3;
  }
  return height;
}

function infoRow(page, ctx, topY, left, right) {
  const gap = 16;
  const width = (CONTENT_W - gap) / 2;
  const h = Math.max(
    infoBox(page, ctx, MARGIN, topY, width, left.heading, left.rows, true),
    infoBox(page, ctx, MARGIN + width + gap, topY, width, right.heading, right.rows, true)
  );
  infoBox(page, ctx, MARGIN, topY, width, left.heading, left.rows, false, h);
  infoBox(page, ctx, MARGIN + width + gap, topY, width, right.heading, right.rows, false, h);
  return topY - h - 22;
}

// Tableau paginé. columns : [{ title, width, align, get(item, index) }]
function drawTable(state, ctx, columns, items, { rowMinHeight = 26, checkboxCols = [] } = {}) {
  const { regular, bold } = ctx;
  const drawHead = () => {
    const page = state.page;
    page.drawRectangle({ x: MARGIN, y: state.y - 24, width: CONTENT_W, height: 24, color: NAVY });
    let x = MARGIN;
    for (const col of columns) {
      const pad = 8;
      if (col.align === 'right') drawText(page, col.title, x + col.width - pad, state.y - 16, { font: bold, size: 8.5, color: WHITE, align: 'right' });
      else if (col.align === 'center') drawText(page, col.title, x, state.y - 16, { font: bold, size: 8.5, color: WHITE, align: 'center', width: col.width });
      else drawText(page, col.title, x + pad, state.y - 16, { font: bold, size: 8.5, color: WHITE });
      x += col.width;
    }
    state.y -= 24;
  };
  drawHead();
  items.forEach((item, index) => {
    const nameCol = columns.find(col => col.wrap);
    const nameLines = nameCol ? wrap(nameCol.get(item, index), regular, 9.5, nameCol.width - 16) : [''];
    const rowH = Math.max(rowMinHeight, nameLines.length * 12.5 + 12);
    if (state.y - rowH < 150) {
      state.page = state.pdf.addPage([PAGE_W, PAGE_H]);
      state.pages.push(state.page);
      state.y = PAGE_H - 50;
      drawHead();
    }
    const page = state.page;
    if (index % 2 === 1) page.drawRectangle({ x: MARGIN, y: state.y - rowH, width: CONTENT_W, height: rowH, color: rgb(0.985, 0.987, 0.992) });
    page.drawLine({ start: { x: MARGIN, y: state.y - rowH }, end: { x: MARGIN + CONTENT_W, y: state.y - rowH }, thickness: 0.6, color: LINE });
    let x = MARGIN;
    for (const col of columns) {
      const textY = state.y - 17;
      if (col.checkbox) {
        page.drawRectangle({ x: x + col.width / 2 - 7, y: state.y - rowH / 2 - 7, width: 14, height: 14, borderColor: NAVY, borderWidth: 1 });
      } else if (col.wrap) {
        nameLines.forEach((line, i) => drawText(page, line, x + 8, textY - i * 12.5, { font: regular, size: 9.5, color: NAVY }));
      } else if (col.align === 'right') {
        drawText(page, col.get(item, index), x + col.width - 8, textY, { font: col.boldCell ? bold : regular, size: 9.5, color: NAVY, align: 'right' });
      } else if (col.align === 'center') {
        drawText(page, col.get(item, index), x, textY, { font: regular, size: 9.5, color: NAVY, align: 'center', width: col.width });
      } else {
        drawText(page, col.get(item, index), x + 8, textY, { font: regular, size: 9.5, color: NAVY });
      }
      x += col.width;
    }
    state.y -= rowH;
  });
}

// ---------------------------------------------------------------------------
// FACTURE : mise en page « premium » (marine + or, logo en filigrane, badge de statut, cartes arrondies).
// La fiche de livraison utilise EXACTEMENT les mêmes éléments (en-tête, cartes, tableau, pied de page) : voir buildDeliverySlip.
// ---------------------------------------------------------------------------
const NAVY_SOFT = rgb(24 / 255, 49 / 255, 90 / 255);
const GREEN = rgb(0.13, 0.55, 0.33);
const GREEN_SOFT = rgb(0.9, 0.96, 0.92);
const LIGHT_TEXT = rgb(0.8, 0.84, 0.9);
const INVOICE_COLS = [
  { title: 'N°', width: 30, align: 'center' },
  { title: 'DÉSIGNATION', width: 235 },
  { title: 'QTÉ', width: 50, align: 'center' },
  { title: 'PRIX UNITAIRE', width: 100, align: 'right' },
  { title: 'TOTAL (FCFA)', width: 100, align: 'right' }
];

function roundedRect(page, x, topY, width, height, radius, options = {}) {
  const r = Math.min(radius, width / 2, height / 2);
  const path = `M ${r} 0 H ${width - r} Q ${width} 0 ${width} ${r} V ${height - r} Q ${width} ${height} ${width - r} ${height} H ${r} Q 0 ${height} 0 ${height - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(path, { x, y: topY, ...options });
}

function fitImage(image, box) {
  const ratio = image.width / image.height;
  return ratio >= 1 ? { width: box, height: box / ratio } : { width: box * ratio, height: box };
}

function invoicePage(state, ctx) {
  const page = state.pdf.addPage([PAGE_W, PAGE_H]);
  state.pages.push(page);
  const size = fitImage(ctx.logo, 320); // filigrane : le logo, très pâle, derrière le contenu
  page.drawImage(ctx.logo, { x: (PAGE_W - size.width) / 2, y: (PAGE_H - size.height) / 2 - 30, width: size.width, height: size.height, opacity: 0.05 });
  return page;
}

function drawInvoiceHeader(page, ctx, data, settled, opts = {}) {
  const title = opts.title || 'FACTURE';
  const titleSize = opts.titleSize || 32;
  const numberText = opts.numberText || `N° ${data.invoiceNo}`;
  const dateText = opts.dateText || `Émise le ${todayFr()}`;
  const badgeLabels = opts.badgeLabels || ['RÉGLÉE', 'À RÉGLER'];
  const { regular, bold, logo } = ctx;
  const bandH = 150;
  page.drawRectangle({ x: 0, y: PAGE_H - bandH, width: PAGE_W, height: bandH, color: NAVY });
  page.drawCircle({ x: PAGE_W - 40, y: PAGE_H + 10, size: 150, color: NAVY_SOFT });
  page.drawRectangle({ x: 0, y: PAGE_H - bandH - 4, width: PAGE_W, height: 4, color: GOLD });

  roundedRect(page, MARGIN, PAGE_H - 32, 84, 84, 16, { color: WHITE });
  const logoSize = fitImage(logo, 68);
  page.drawImage(logo, { x: MARGIN + (84 - logoSize.width) / 2, y: PAGE_H - 32 - 84 + (84 - logoSize.height) / 2, width: logoSize.width, height: logoSize.height });

  const tx = MARGIN + 100;
  drawText(page, BUSINESS.name, tx, PAGE_H - 62, { font: bold, size: 26, color: WHITE });
  drawText(page, BUSINESS.tagline, tx, PAGE_H - 80, { font: regular, size: 10, color: GOLD });
  let sy = PAGE_H - 98;
  for (const part of [BUSINESS.address, BUSINESS.phone, BUSINESS.email].filter(Boolean)) {
    drawText(page, part, tx, sy, { font: regular, size: 8.5, color: LIGHT_TEXT });
    sy -= 12;
  }

  drawText(page, title, PAGE_W - MARGIN, PAGE_H - 66, { font: bold, size: titleSize, color: GOLD, align: 'right' });
  drawText(page, numberText, PAGE_W - MARGIN, PAGE_H - 88, { font: bold, size: 12, color: WHITE, align: 'right' });
  drawText(page, dateText, PAGE_W - MARGIN, PAGE_H - 104, { font: regular, size: 9, color: LIGHT_TEXT, align: 'right' });

  // Badge de statut : à cheval sur le bas du bandeau.
  const badgeW = 112;
  const badgeX = PAGE_W - MARGIN - badgeW;
  const badgeTop = PAGE_H - bandH + 16;
  roundedRect(page, badgeX, badgeTop, badgeW, 30, 15, { color: settled ? GREEN : GOLD });
  drawText(page, settled ? badgeLabels[0] : badgeLabels[1], badgeX, badgeTop - 20, { font: bold, size: 11, color: settled ? WHITE : NAVY, align: 'center', width: badgeW });
  return PAGE_H - bandH - 40;
}

function startInvoiceContinuation(state, ctx, data, label) {
  state.page = invoicePage(state, ctx);
  state.page.drawRectangle({ x: 0, y: PAGE_H - 42, width: PAGE_W, height: 42, color: NAVY });
  state.page.drawRectangle({ x: 0, y: PAGE_H - 45, width: PAGE_W, height: 3, color: GOLD });
  drawText(state.page, BUSINESS.name, MARGIN, PAGE_H - 27, { font: ctx.bold, size: 13, color: WHITE });
  drawText(state.page, label || `Facture N° ${data.invoiceNo}`, PAGE_W - MARGIN, PAGE_H - 27, { font: ctx.bold, size: 10.5, color: GOLD, align: 'right' });
  state.y = PAGE_H - 45 - 28;
}

function invoiceCard(page, ctx, x, topY, width, heading, rows, measureOnly = false, forcedHeight = 0) {
  const { regular, bold } = ctx;
  const inner = width - 28;
  const prepared = [];
  for (const [label, value, link] of rows) {
    if (!value) continue;
    const lines = wrap(value, label ? regular : bold, label ? 9.5 : 11, inner - (label ? 62 : 0));
    prepared.push({ label, lines, lineH: label ? 12.5 : 14.5, link: link || '' });
  }
  const height = Math.max(forcedHeight, 38 + prepared.reduce((sum, row) => sum + row.lines.length * row.lineH + 4, 0) + 8);
  if (measureOnly) return height;
  roundedRect(page, x, topY, width, height, 9, { color: WHITE, borderColor: LINE, borderWidth: 0.9 });
  page.drawCircle({ x: x + 17, y: topY - 19, size: 3.2, color: GOLD });
  drawText(page, heading, x + 27, topY - 22, { font: bold, size: 8.5, color: GREY });
  page.drawLine({ start: { x: x + 14, y: topY - 31 }, end: { x: x + width - 14, y: topY - 31 }, thickness: 0.6, color: LINE });
  let y = topY - 48;
  for (const row of prepared) {
    if (row.label) drawText(page, row.label, x + 14, y, { font: bold, size: 9, color: GREY });
    row.lines.forEach((line, i) => {
      const font = row.label ? regular : bold;
      const size = row.label ? 9.5 : 11;
      const lx = x + 14 + (row.label ? 62 : 0);
      const ly = y - i * row.lineH;
      drawText(page, line, lx, ly, { font, size, color: row.link ? LINK_BLUE : NAVY });
      if (row.link && line) { // texte bleu souligné + zone cliquable
        const w = font.widthOfTextAtSize(safe(line), size);
        page.drawLine({ start: { x: lx, y: ly - 1.6 }, end: { x: lx + w, y: ly - 1.6 }, thickness: 0.6, color: LINK_BLUE });
        addLink(page, row.link, lx, ly - 3, w, size + 3);
      }
    });
    y -= row.lines.length * row.lineH + 4;
  }
  return height;
}

function invoiceInfoRow(page, ctx, topY, left, right) {
  const gap = 16;
  const width = (CONTENT_W - gap) / 2;
  const h = Math.max(
    invoiceCard(page, ctx, MARGIN, topY, width, left.heading, left.rows, true),
    invoiceCard(page, ctx, MARGIN + width + gap, topY, width, right.heading, right.rows, true)
  );
  invoiceCard(page, ctx, MARGIN, topY, width, left.heading, left.rows, false, h);
  invoiceCard(page, ctx, MARGIN + width + gap, topY, width, right.heading, right.rows, false, h);
  return topY - h - 26;
}

function drawInvoiceTable(state, ctx, data) {
  const { regular, bold } = ctx;
  const drawHead = () => {
    const page = state.page;
    roundedRect(page, MARGIN, state.y, CONTENT_W, 28, 7, { color: NAVY });
    let x = MARGIN;
    INVOICE_COLS.forEach((col, index) => {
      const color = index === INVOICE_COLS.length - 1 ? GOLD : WHITE;
      if (col.align === 'right') drawText(page, col.title, x + col.width - 10, state.y - 18, { font: bold, size: 8.5, color, align: 'right' });
      else if (col.align === 'center') drawText(page, col.title, x, state.y - 18, { font: bold, size: 8.5, color, align: 'center', width: col.width });
      else drawText(page, col.title, x + 10, state.y - 18, { font: bold, size: 8.5, color });
      x += col.width;
    });
    state.y -= 28;
  };
  drawHead();
  data.items.forEach((item, index) => {
    const nameLines = wrap(item.name, regular, 9.5, INVOICE_COLS[1].width - 20);
    const rowH = Math.max(32, nameLines.length * 12.5 + 16);
    if (state.y - rowH < 70) { startInvoiceContinuation(state, ctx, data); drawHead(); }
    const page = state.page;
    if (index % 2 === 0) page.drawRectangle({ x: MARGIN, y: state.y - rowH, width: CONTENT_W, height: rowH, color: PANEL });
    page.drawLine({ start: { x: MARGIN, y: state.y - rowH }, end: { x: MARGIN + CONTENT_W, y: state.y - rowH }, thickness: 0.6, color: LINE });
    const textY = state.y - rowH / 2 - 3;
    let x = MARGIN;
    page.drawCircle({ x: x + INVOICE_COLS[0].width / 2, y: textY + 3.2, size: 9.5, color: GOLD_SOFT, borderColor: GOLD, borderWidth: 0.7 });
    drawText(page, String(index + 1), x, textY, { font: bold, size: 8.5, color: NAVY, align: 'center', width: INVOICE_COLS[0].width });
    x += INVOICE_COLS[0].width;
    const top = state.y - rowH / 2 + ((nameLines.length - 1) * 12.5) / 2 - 3;
    nameLines.forEach((line, i) => drawText(page, line, x + 10, top - i * 12.5, { font: regular, size: 9.5, color: NAVY }));
    x += INVOICE_COLS[1].width;
    drawText(page, String(item.quantity), x, textY, { font: bold, size: 9.5, color: NAVY, align: 'center', width: INVOICE_COLS[2].width });
    x += INVOICE_COLS[2].width;
    drawText(page, fmt(item.unitPrice), x + INVOICE_COLS[3].width - 10, textY, { font: regular, size: 9.5, color: NAVY, align: 'right' });
    x += INVOICE_COLS[3].width;
    drawText(page, fmt(item.total), x + INVOICE_COLS[4].width - 10, textY, { font: bold, size: 9.5, color: NAVY, align: 'right' });
    state.y -= rowH;
  });
}

function drawInvoiceFooter(pages, ctx) {
  const { regular, bold } = ctx;
  pages.forEach((page, index) => {
    page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: 34, color: NAVY });
    page.drawRectangle({ x: 0, y: 34, width: PAGE_W, height: 2.5, color: GOLD });
    const parts = [BUSINESS.name, BUSINESS.taxId, BUSINESS.vatNote].filter(Boolean);
    drawText(page, parts.join('  |  '), MARGIN, 13, { font: regular, size: 8, color: LIGHT_TEXT });
    drawText(page, `Page ${index + 1}/${pages.length}`, PAGE_W - MARGIN, 13, { font: bold, size: 8, color: GOLD, align: 'right' });
  });
}

async function buildInvoice(data) {
  const ctx = await newDocument(`Facture ${data.invoiceNo} - ${BUSINESS.name}`);
  const { pdf, regular, bold } = ctx;
  const state = { pdf, pages: [], y: 0 };
  const settled = data.remaining <= 0;
  state.page = invoicePage(state, ctx);
  state.y = drawInvoiceHeader(state.page, ctx, data, settled);

  state.y = invoiceInfoRow(state.page, ctx, state.y,
    { heading: 'FACTURÉ À', rows: [['', data.clientName], ['Tél.', data.clientPhone], ['WhatsApp', data.clientWhatsApp], ['Ville', data.clientCity]] },
    { heading: 'COMMANDE', rows: [['Réf.', data.reference], ['Date', data.orderDate], ['Paiement', data.payMethod], ['Réception', data.reception]] });

  drawInvoiceTable(state, ctx, data);

  // Totaux (sur une nouvelle page s'il ne reste pas assez de place).
  if (state.y < 290) startInvoiceContinuation(state, ctx, data);
  const page = state.page;
  const boxW = 240;
  const boxX = PAGE_W - MARGIN - boxW;
  const rows = [['Sous-total produits', money(data.subtotal)]];
  if (data.discount > 0) rows.push(['Remise', `- ${money(data.discount)}`]);
  rows.push(['Frais de livraison', money(data.deliveryFee)]);
  if (Math.abs(data.adjustment) >= 1) rows.push(['Ajustement', money(data.adjustment)]);
  if (BUSINESS.vatRate > 0) {
    const ht = data.total / (1 + BUSINESS.vatRate / 100);
    rows.push([`dont TVA ${String(BUSINESS.vatRate).replace('.', ',')} %`, money(data.total - ht)]);
  }
  let top = state.y - 24;
  const cardH = rows.length * 21 + 22;
  roundedRect(page, boxX, top, boxW, cardH, 9, { color: WHITE, borderColor: LINE, borderWidth: 0.9 });
  rows.forEach(([label, value], i) => {
    const ry = top - 24 - i * 21;
    drawText(page, label, boxX + 14, ry, { font: regular, size: 9.5, color: GREY });
    drawText(page, value, boxX + boxW - 14, ry, { font: regular, size: 9.5, color: NAVY, align: 'right' });
  });
  let y = top - cardH - 12;
  roundedRect(page, boxX, y, boxW, 46, 10, { color: NAVY });
  drawText(page, 'TOTAL À PAYER', boxX + 14, y - 28, { font: bold, size: 10, color: GOLD });
  drawText(page, money(data.total), boxX + boxW - 14, y - 29, { font: bold, size: 16, color: WHITE, align: 'right' });
  y -= 46 + 22;
  drawText(page, 'Déjà payé', boxX + 14, y, { font: regular, size: 9.5, color: GREY });
  drawText(page, money(data.paid), boxX + boxW - 14, y, { font: regular, size: 9.5, color: NAVY, align: 'right' });
  y -= 14;
  roundedRect(page, boxX, y, boxW, 36, 9, { color: settled ? GREEN_SOFT : GOLD_SOFT, borderColor: settled ? GREEN : GOLD, borderWidth: 1.1 });
  drawText(page, settled ? 'FACTURE RÉGLÉE' : 'RESTE À PAYER', boxX + 14, y - 22, { font: bold, size: 10, color: settled ? GREEN : NAVY });
  if (!settled) {
    drawText(page, money(data.remaining), boxX + boxW - 14, y - 23, { font: bold, size: 13, color: NAVY, align: 'right' });
  }
  const bottomRight = y - 36;

  // Colonne de gauche : moyens de paiement (ou confirmation) + remerciement.
  const leftW = boxX - MARGIN - 22;
  let leftBottom = top;
  if (!settled && BUSINESS.payment) {
    const methods = BUSINESS.payment.split('|').map(part => part.trim()).filter(Boolean);
    const hint = wrap(`Indiquez la référence ${data.invoiceNo} lors du paiement.`, regular, 8, leftW - 28);
    const h = 40 + methods.length * 24 + hint.length * 10 + 10;
    roundedRect(page, MARGIN, top, leftW, h, 9, { color: WHITE, borderColor: LINE, borderWidth: 0.9 });
    page.drawCircle({ x: MARGIN + 17, y: top - 19, size: 3.2, color: GOLD });
    drawText(page, 'PAYER PAR MOBILE MONEY', MARGIN + 27, top - 22, { font: bold, size: 8.5, color: GREY });
    page.drawLine({ start: { x: MARGIN + 14, y: top - 31 }, end: { x: MARGIN + leftW - 14, y: top - 31 }, thickness: 0.6, color: LINE });
    methods.forEach((method, i) => {
      const my = top - 52 - i * 24;
      const dot = /orange/i.test(method) ? rgb(1, 0.47, 0) : (/mtn/i.test(method) ? rgb(1, 0.8, 0) : GOLD);
      const match = /^(.*?)(\+?\d[\d\s]*)$/.exec(method);
      page.drawCircle({ x: MARGIN + 20, y: my + 3.2, size: 5, color: dot });
      if (match && match[1].trim()) {
        drawText(page, match[1].trim(), MARGIN + 34, my, { font: regular, size: 9.5, color: GREY });
        drawText(page, match[2].trim(), MARGIN + leftW - 14, my, { font: bold, size: 10.5, color: NAVY, align: 'right' });
      } else {
        drawText(page, method, MARGIN + 34, my, { font: bold, size: 10, color: NAVY });
      }
    });
    hint.forEach((part, i) => drawText(page, part, MARGIN + 14, top - 40 - methods.length * 24 - i * 10, { font: regular, size: 8, color: GREY }));
    leftBottom = top - h;
  } else if (settled) {
    const lines = wrap('Merci : votre commande est entièrement réglée.', regular, 9.5, leftW - 28);
    const h = 40 + lines.length * 13 + 8;
    roundedRect(page, MARGIN, top, leftW, h, 9, { color: GREEN_SOFT, borderColor: GREEN, borderWidth: 0.9 });
    drawText(page, 'PAIEMENT REÇU', MARGIN + 14, top - 22, { font: bold, size: 9, color: GREEN });
    lines.forEach((part, i) => drawText(page, part, MARGIN + 14, top - 40 - i * 13, { font: regular, size: 9.5, color: NAVY }));
    leftBottom = top - h;
  }
  const thanksY = Math.min(leftBottom - 34, bottomRight + 6);
  drawText(page, 'Merci pour votre confiance !', MARGIN, thanksY, { font: bold, size: 13, color: NAVY });
  page.drawRectangle({ x: MARGIN, y: thanksY - 9, width: 46, height: 2.5, color: GOLD });
  drawText(page, `L'équipe ${BUSINESS.name}`, MARGIN, thanksY - 24, { font: regular, size: 9, color: GREY });

  drawInvoiceFooter(state.pages, ctx);
  return pdf.save();
}

const SLIP_COLS = [
  { title: 'N°', width: 30, align: 'center' },
  { title: 'ARTICLE', width: 285 },
  { title: 'QTÉ', width: 50, align: 'center' },
  { title: 'PRÉPARÉ', width: 75, align: 'center' },
  { title: 'REMIS', width: 75, align: 'center' }
];

// Même tableau que la facture (cercles dorés, lignes alternées), avec deux cases à cocher.
function drawSlipTable(state, ctx, data, slipLabel) {
  const { regular, bold } = ctx;
  const drawHead = () => {
    const page = state.page;
    roundedRect(page, MARGIN, state.y, CONTENT_W, 28, 7, { color: NAVY });
    let x = MARGIN;
    SLIP_COLS.forEach((col, index) => {
      const color = index >= 3 ? GOLD : WHITE;
      if (col.align === 'center') drawText(page, col.title, x, state.y - 18, { font: bold, size: 8.5, color, align: 'center', width: col.width });
      else drawText(page, col.title, x + 10, state.y - 18, { font: bold, size: 8.5, color });
      x += col.width;
    });
    state.y -= 28;
  };
  drawHead();
  data.items.forEach((item, index) => {
    const nameLines = wrap(item.name, regular, 9.5, SLIP_COLS[1].width - 20);
    const rowH = Math.max(32, nameLines.length * 12.5 + 16);
    if (state.y - rowH < 70) { startInvoiceContinuation(state, ctx, data, slipLabel); drawHead(); }
    const page = state.page;
    if (index % 2 === 0) page.drawRectangle({ x: MARGIN, y: state.y - rowH, width: CONTENT_W, height: rowH, color: PANEL });
    page.drawLine({ start: { x: MARGIN, y: state.y - rowH }, end: { x: MARGIN + CONTENT_W, y: state.y - rowH }, thickness: 0.6, color: LINE });
    const textY = state.y - rowH / 2 - 3;
    let x = MARGIN;
    page.drawCircle({ x: x + SLIP_COLS[0].width / 2, y: textY + 3.2, size: 9.5, color: GOLD_SOFT, borderColor: GOLD, borderWidth: 0.7 });
    drawText(page, String(index + 1), x, textY, { font: bold, size: 8.5, color: NAVY, align: 'center', width: SLIP_COLS[0].width });
    x += SLIP_COLS[0].width;
    const top = state.y - rowH / 2 + ((nameLines.length - 1) * 12.5) / 2 - 3;
    nameLines.forEach((line, i) => drawText(page, line, x + 10, top - i * 12.5, { font: regular, size: 9.5, color: NAVY }));
    x += SLIP_COLS[1].width;
    drawText(page, String(item.quantity), x, textY, { font: bold, size: 9.5, color: NAVY, align: 'center', width: SLIP_COLS[2].width });
    x += SLIP_COLS[2].width;
    for (const col of [SLIP_COLS[3], SLIP_COLS[4]]) {
      roundedRect(page, x + col.width / 2 - 8, state.y - rowH / 2 + 8, 16, 16, 4, { color: WHITE, borderColor: NAVY, borderWidth: 1 });
      x += col.width;
    }
    state.y -= rowH;
  });
}

async function buildDeliverySlip(data) {
  const ctx = await newDocument(`Fiche de livraison ${data.reference} - ${BUSINESS.name}`);
  const { pdf, regular, bold } = ctx;
  const state = { pdf, pages: [], y: 0 };
  const settled = data.remaining <= 0;
  const slipLabel = `Fiche de livraison ${data.reference}`;
  state.page = invoicePage(state, ctx);
  state.y = drawInvoiceHeader(state.page, ctx, data, settled, {
    title: 'FICHE DE LIVRAISON', titleSize: 21,
    numberText: `Commande ${data.reference}`, dateText: `Éditée le ${todayFr()}`,
    badgeLabels: ['PAYÉE', 'À ENCAISSER']
  });

  state.y = invoiceInfoRow(state.page, ctx, state.y,
    { heading: 'LIVRER À', rows: [['', data.clientName], ['Tél.', data.clientPhone], ['WhatsApp', data.clientWhatsApp], ['Adresse', data.address || data.clientCity],
      ...(data.gpsList || []).map((gps, i, all) => [all.length > 1 ? `GPS ${i + 1}` : 'GPS', `Ouvrir sur la carte\n${gps.label}`, gps.url]),
      ['Mode', data.reception]] },
    { heading: 'COMMANDE', rows: [['Réf.', data.reference], ['Date', data.orderDate], ['Paiement', data.payMethod], ['Articles', String(data.items.reduce((s, i) => s + i.quantity, 0))], ['Frais livr.', money(data.deliveryFee)]] });

  drawSlipTable(state, ctx, data, slipLabel);

  if (state.y < 330) startInvoiceContinuation(state, ctx, data, slipLabel);
  const page = state.page;
  let y = state.y - 26;

  // Montant à encaisser (le livreur doit le voir en premier) : même bloc que « RESTE À PAYER » de la facture.
  roundedRect(page, MARGIN, y, CONTENT_W, 66, 9, { color: settled ? GREEN_SOFT : GOLD_SOFT, borderColor: settled ? GREEN : GOLD, borderWidth: 1.1 });
  drawText(page, settled ? 'COMMANDE DÉJÀ RÉGLÉE' : 'MONTANT À ENCAISSER À LA LIVRAISON', MARGIN + 14, y - 20, { font: bold, size: 10.5, color: settled ? GREEN : NAVY });
  drawText(page, settled ? '0 FCFA' : money(data.remaining), PAGE_W - MARGIN - 14, y - 22, { font: bold, size: 15, color: settled ? GREEN : NAVY, align: 'right' });
  drawText(page, `Frais de livraison : ${money(data.deliveryFee)}`, MARGIN + 14, y - 40, { font: regular, size: 8.5, color: GREY });
  drawText(page, `Total commande ${money(data.total)}  -  déjà payé ${money(data.paid)}`, MARGIN + 14, y - 54, { font: regular, size: 8.5, color: GREY });
  y -= 66 + 20;

  // Réception du colis : trois cartes arrondies comme celles de la facture.
  const gap = 14;
  const colW = (CONTENT_W - gap * 2) / 3;
  const boxH = 84;
  ['NOM DU RÉCEPTIONNAIRE', 'DATE DE RÉCEPTION', 'SIGNATURE DU CLIENT'].forEach((label, i) => {
    invoiceCard(page, ctx, MARGIN + i * (colW + gap), y, colW, label, [], false, boxH);
  });
  y -= boxH + 16;
  invoiceCard(page, ctx, MARGIN, y, CONTENT_W, 'OBSERVATIONS', [], false, 66);
  drawText(page, 'État du colis, remarques du client', MARGIN + 14, y - 48, { font: regular, size: 8.5, color: GREY });

  drawInvoiceFooter(state.pages, ctx);
  return pdf.save();
}

// ---------------------------------------------------------------------------
// Liens signés (e-mail Make) et réponse du service.
// ---------------------------------------------------------------------------
const signKey = () => process.env.PROOF_SECRET || process.env.AIRTABLE_TOKEN || '';
const sign = (type, recordId) => createHmac('sha256', signKey()).update(`doc:${type}:${recordId}`).digest('hex');
const baseUrl = event => (process.env.SITE_URL || process.env.URL || `https://${event.headers?.host || event.headers?.Host || 'localhost'}`).replace(/\/+$/, '');
const linkFor = (event, type, recordId) => `${baseUrl(event)}/api/documents?type=${type}&order=${recordId}&sig=${sign(type, recordId)}`;
const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
const pdfName = (type, data) => (type === 'facture' ? `Facture-${data.invoiceNo}${data.remaining <= 0 ? '-PAYEE' : ''}.pdf` : `Fiche-livraison-${data.reference}.pdf`).replace(/[^\w.\-]+/g, '_');

function missingFieldHint(error) {
  if (error.status === 422 && /UNKNOWN_FIELD_NAME/i.test(`${error.airtableType} ${error.message}`)) {
    return `Un champ est introuvable dans LIVRAISONS. Crée ces 4 colonnes : ${Object.values(NEW_FIELDS).join(' | ')}.`;
  }
  return '';
}

// Génère et enregistre la facture + la fiche de livraison de toutes les commandes liées à une livraison.
// Appelée directement par orders.js (aucun appel réseau entre Make et le site) ou par POST /api/documents.
// ANTI-DOUBLON : le site ET Make peuvent demander la génération en même temps pour une même fiche.
// Les demandes d'une même commande sont donc traitées l'une après l'autre : la seconde constate que
// les documents existent déjà (« Documents générés ? » coché) et ne renvoie rien.
const docLocks = new Map();
async function generateDocuments(recordId, options = {}) {
  const key = String(recordId || '');
  const previous = docLocks.get(key) || Promise.resolve();
  const run = previous.catch(() => {}).then(() => generateDocumentsUnlocked(recordId, options));
  docLocks.set(key, run);
  try { return await run; } finally { if (docLocks.get(key) === run) docLocks.delete(key); }
}

async function generateDocumentsUnlocked(recordId, { force = false, wait = true, refresh = false } = {}) {
  try {
    if (!process.env.AIRTABLE_TOKEN) return { ok: false, httpStatus: 503, error: 'Airtable non configuré.' };
    if (!RECORD_ID.test(String(recordId || ''))) return { ok: false, httpStatus: 400, error: 'recordId invalide.' };
    const data = await loadOrderWithDocs(recordId, { wait });
    const documentsUrl = `https://airtable.com/${BASE_ID}/${TABLE_DELIVERIES}/${data.deliveryId}`;
    const info = { reference: data.reference, documentsUrl };
    const notReadyOrders = (data.orderStatuses || [data.status]).filter(status => NOT_READY.includes(status));
    if (notReadyOrders.length && !force) return { ok: false, httpStatus: 409, error: `Au moins une commande liée n'est pas confirmée (statut : ${notReadyOrders.join(', ')}).` };
    if (!data.items.length) return { ok: false, httpStatus: 409, error: 'Commande sans ligne : documents non générés.' };
    if (data.generated && data.invoiceNo && !force && !refresh) return { ok: true, httpStatus: 200, alreadyGenerated: true, invoiceNumber: data.invoiceNo, ...info };

    if (!data.invoiceNo) data.invoiceNo = await nextInvoiceNumber(data.deliveryId);
    const [facture, fiche] = [await buildInvoice(data), await buildDeliverySlip(data)];

    // Toujours vider les deux champs avant l'envoi : l'envoi AJOUTE un fichier, il ne remplace pas l'ancien.
    // (évite un doublon si une génération précédente s'est arrêtée à mi-chemin)
    await airtable(`${TABLE_DELIVERIES}/${data.deliveryId}`, 'PATCH', { fields: { [NEW_FIELDS.facture]: [], [NEW_FIELDS.fiche]: [] } });
    await airtableUpload(data.deliveryId, NEW_FIELDS.facture, pdfName('facture', data), facture);
    await airtableUpload(data.deliveryId, NEW_FIELDS.fiche, pdfName('fiche', data), fiche);
    await airtable(`${TABLE_DELIVERIES}/${data.deliveryId}`, 'PATCH', { fields: { [NEW_FIELDS.generated]: true } });

    console.log('[DOCUMENTS] Générés pour', data.reference, data.invoiceNo, `(${data.linkedOrders} commande(s))`);
    return { ok: true, httpStatus: 200, alreadyGenerated: false, invoiceNumber: data.invoiceNo, ...info };
  } catch (error) {
    console.error('[DOCUMENTS] Erreur :', error.message);
    if (error.code === 'NO_DELIVERY') return { ok: false, httpStatus: 409, code: 'NO_DELIVERY', error: 'Aucune livraison (LIVRAISONS) liée à cette commande pour le moment.' };
    return { ok: false, httpStatus: 502, error: missingFieldHint(error) || 'Génération des documents impossible.', detail: error.message };
  }
}

// Met la facture à jour quand un paiement change (preuve validée, encaissement à la livraison clôturé) :
// le PDF rangé dans LIVRAISONS (base) est régénéré avec « PAYÉE » en vert dès que TOUTES les commandes liées sont réglées.
// Le lien signé du site régénère déjà le PDF à chaque ouverture : il suit donc le même état.
// Seule la dernière facture est conservée : l'ancien PDF est remplacé, jamais ajouté à côté (numéro conservé).
// Rien n'est refait si le PDF stocké reflète déjà l'état de paiement (nom du fichier « …-PAYEE.pdf »).
let syncQueue = Promise.resolve();
function syncInvoicePayment(recordId) {
  const run = syncQueue.catch(() => {}).then(() => syncInvoicePaymentUnlocked(recordId));
  syncQueue = run;
  return run;
}
async function syncInvoicePaymentUnlocked(recordId) {
  try {
    if (!process.env.AIRTABLE_TOKEN) return { ok: false, error: 'Airtable non configuré.' };
    if (!RECORD_ID.test(String(recordId || ''))) return { ok: false, error: 'recordId invalide.' };
    let data;
    // Airtable recalcule « Reste à payer » quelques secondes après un paiement : on patiente avant de conclure.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      data = await loadOrderWithDocs(recordId, { wait: false });
      if (!data.generated || !data.invoiceNo) return { ok: true, skipped: 'documents non générés' };
      if (data.remaining <= 0) break;
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 2500));
    }
    const settled = data.remaining <= 0;
    const storedPaid = /-PAYEE\.pdf$/i.test(data.storedInvoiceFile || '');
    if (settled === storedPaid) return { ok: true, unchanged: true, settled };
    const result = await generateDocumentsUnlocked(recordId, { refresh: true, wait: false });
    console.log('[DOCUMENTS] Facture', data.invoiceNo, settled ? 'passée à « PAYÉE »' : 'repassée à « Reste à payer »');
    return { ...result, settled };
  } catch (error) {
    console.error('[DOCUMENTS] Mise à jour du statut de paiement :', error.message);
    return { ok: false, error: error.message };
  }
}

// Déclenchement après encaissement client : on ne fait confiance qu'aux
// liens et statuts réellement enregistrés dans Airtable, jamais au seul payload.
async function refreshDocumentsForClientPayment(paymentId) {
  if (!RECORD_ID.test(String(paymentId || ''))) return { ok: false, httpStatus: 400, error: 'Identifiant du paiement invalide.' };
  try {
    const payment = await airtable(`${TABLE_PAYMENTS}/${paymentId}?returnFieldsByFieldId=true`, 'GET');
    const pf = payment.fields || {};
    if (selectName(pf[PAYMENT_FIELDS.status]) !== 'Confirmé') {
      return { ok: false, httpStatus: 409, error: 'Paiement client non confirmé dans Airtable.' };
    }
    if (pf[PAYMENT_FIELDS.journalCreated] !== true) {
      return { ok: false, httpStatus: 409, error: 'Écriture du journal financier pas encore créée.' };
    }
    const journalIds = asList(pf[PAYMENT_FIELDS.journal]);
    const paymentOrderIds = asList(pf[PAYMENT_FIELDS.order]);
    if (!journalIds.length || !paymentOrderIds.length) {
      return { ok: false, httpStatus: 409, error: 'Le paiement doit être lié à une écriture financière et à une commande.' };
    }

    const journalRows = await Promise.all(journalIds.map(id => airtable(`${TABLE_FINANCIAL}/${id}?returnFieldsByFieldId=true`, 'GET')));
    const validOrderIds = new Set(paymentOrderIds);
    for (const row of journalRows) {
      const jf = row.fields || {};
      if (selectName(jf[FINANCIAL_FIELDS.nature]) !== 'Vente client' || selectName(jf[FINANCIAL_FIELDS.status]) !== 'Confirmé') {
        return { ok: false, httpStatus: 409, error: 'L’écriture financière n’est pas une vente client confirmée.' };
      }
      if (!asList(jf[FINANCIAL_FIELDS.payment]).includes(paymentId)) {
        return { ok: false, httpStatus: 409, error: 'L’écriture financière ne référence pas ce paiement client.' };
      }
      const journalOrderIds = asList(jf[FINANCIAL_FIELDS.order]);
      if (!journalOrderIds.length || journalOrderIds.some(id => !validOrderIds.has(id))) {
        return { ok: false, httpStatus: 409, error: 'Les commandes liées au paiement et au journal financier ne correspondent pas.' };
      }
    }

    const results = [];
    for (const orderId of paymentOrderIds) {
      const result = await generateDocuments(orderId, { refresh: true, wait: true });
      results.push({ orderId, ...result });
      if (!result.ok) return { ok: false, httpStatus: result.httpStatus || 502, error: result.error || 'Régénération des documents impossible.', results };
    }
    return { ok: true, httpStatus: 200, refreshed: true, paymentId, results };
  } catch (error) {
    console.error('[DOCUMENTS] Actualisation après paiement client :', error.message);
    return { ok: false, httpStatus: 502, error: 'Vérification du paiement ou régénération des PDF impossible.', detail: error.message };
  }
}

exports.handler = async event => {
  const method = String(event.httpMethod || 'GET').toUpperCase();
  if (method === 'OPTIONS') return { statusCode: 204, headers: { Allow: 'GET, POST, OPTIONS' }, body: '' };
  if (!process.env.AIRTABLE_TOKEN) return json(503, { error: 'Service non configuré côté serveur.' });

  // ----- Lien signé : le PDF est régénéré à la demande -----
  if (method === 'GET') {
    const q = event.queryStringParameters || {};
    const type = q.type === 'facture' ? 'facture' : (q.type === 'fiche' ? 'fiche' : '');
    const recordId = String(q.order || '');
    if (!type || !RECORD_ID.test(recordId) || !safeEqual(q.sig || '', sign(type, recordId))) return json(403, { error: 'Lien invalide.' });
    try {
      const data = await loadOrderWithDocs(recordId);
      if (type === 'facture' && !data.invoiceNo) return json(404, { error: 'Facture pas encore générée.' });
      const bytes = type === 'facture' ? await buildInvoice(data) : await buildDeliverySlip(data);
      return {
        statusCode: 200,
        isBase64Encoded: true,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `inline; filename="${pdfName(type, data)}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff'
        },
        body: Buffer.from(bytes).toString('base64')
      };
    } catch (error) {
      console.error('[DOCUMENTS] Lien :', error.message);
      if (error.code === 'NO_DELIVERY') return json(404, { error: 'Livraison introuvable pour cette commande.' });
      return json(502, { error: 'Document momentanément indisponible.' });
    }
  }

  // ----- Appel de Make : génération + enregistrement dans Airtable -----
  if (method !== 'POST') return json(405, { error: 'Méthode non autorisée.' });
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'JSON invalide.' }); }

  // Webhook Airtable autonome : distinct du jeton Make et sans modification des flux existants.
  if (body.action === 'refreshClientPayment') {
    const webhookToken = process.env.AIRTABLE_WEBHOOK_TOKEN || '';
    if (!webhookToken) return json(503, { error: 'AIRTABLE_WEBHOOK_TOKEN absent côté serveur.' });
    if (!safeEqual(body.token || '', webhookToken)) return json(403, { error: 'Jeton du webhook Airtable refusé.' });
    const result = await refreshDocumentsForClientPayment(String(body.recordId || ''));
    const { httpStatus, ...payload } = result;
    return json(httpStatus || (result.ok ? 200 : 502), payload);
  }

  const expected = process.env.MAKE_WEBHOOK_TOKEN || '';
  if (!expected) return json(503, { error: 'MAKE_WEBHOOK_TOKEN absent côté serveur.' });
  if (!safeEqual(body.token || '', expected)) return json(403, { error: 'Jeton refusé.' });
  const recordId = String(body.recordId || '');
  if (!RECORD_ID.test(recordId)) return json(400, { error: 'recordId invalide.' });

  // Synchronisation ciblée après confirmation d'un encaissement (sans renuméroter la facture).
  // Appel réservé au serveur / à une automatisation authentifiée avec le même jeton.
  if (body.action === 'syncPayment') {
    const result = await syncInvoicePayment(recordId);
    return json(result.ok ? 200 : 502, result);
  }

  if (body.action === 'refreshDocuments') {
    const result = await generateDocuments(recordId, { refresh: true, wait: true });
    const { httpStatus, ...payload } = result;
    return json(httpStatus || (result.ok ? 200 : 502), payload);
  }

  const force = body.force === true;
  const result = await generateDocuments(recordId, { force, wait: true });
  const { httpStatus, ...payload } = result;
  if (result.ok && process.env.SITE_URL) {
    // Liens signés : utiles seulement si le site est joignable depuis Internet (SITE_URL renseigné).
    payload.ficheUrl = linkFor(event, 'fiche', recordId);
    payload.factureUrl = linkFor(event, 'facture', recordId);
  }
  return json(httpStatus || (result.ok ? 200 : 502), payload);
};

// Fiche de livraison à la demande (bouton « 📄 Fiche » du bot Livraison) : PDF toujours à jour, avec le lien GPS cliquable.
async function getDeliverySlip(recordId) {
  if (!RECORD_ID.test(String(recordId || ''))) throw new Error('recordId invalide.');
  const data = await loadOrderWithDocs(recordId, { wait: false });
  if (!data.items.length) throw new Error('Commande sans ligne : fiche impossible.');
  const bytes = await buildDeliverySlip(data);
  return { bytes, filename: pdfName('fiche', data), reference: data.reference, clientName: data.clientName, clientPhone: data.clientPhone, gps: (data.gpsList || [])[0] || null, gpsCount: (data.gpsList || []).length };
}

// Exposés pour les tests locaux.
exports.getDeliverySlip = getDeliverySlip;
exports.generateDocuments = generateDocuments;
exports.syncInvoicePayment = syncInvoicePayment;
exports.refreshDocumentsForClientPayment = refreshDocumentsForClientPayment;
exports.getInvoicePaymentStatus = getInvoicePaymentStatus;
exports.documentSignature = sign;
exports._internals = { buildInvoice, buildDeliverySlip, safe, fmt };
