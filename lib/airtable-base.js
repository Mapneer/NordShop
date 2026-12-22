'use strict';
// ─────────────────────────────────────────────────────────────────────────────
//  UNE SEULE source pour la base Airtable : site, documents, négociation et bots l'utilisent tous.
//  Priorité : variable AIRTABLE_BASE_ID (Render / Netlify / .env), sinon la base NordShop ci-dessous.
//  Pour changer de base partout : modifier DEFAULT_BASE_ID ici (ou la variable AIRTABLE_BASE_ID sur chaque hébergeur).
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_BASE_ID = 'appfMjKKcYn8RMfX2'; // « NordShop_boutique intégrale »

let logged = false;
function getBaseId() {
  const fromEnv = String(process.env.AIRTABLE_BASE_ID || '').trim();
  const id = fromEnv || DEFAULT_BASE_ID;
  if (!logged) {
    logged = true;
    console.log(`[Airtable] base utilisée : ${id.slice(0, 6)}…${id.slice(-4)} (${fromEnv ? 'variable AIRTABLE_BASE_ID' : 'valeur par défaut'})`);
  }
  return id;
}

module.exports = { getBaseId, DEFAULT_BASE_ID };
