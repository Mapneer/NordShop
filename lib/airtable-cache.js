'use strict';

// =====================================================================================================
// NordShop — cache mémoire partagé des lectures Airtable (site + bots Telegram).
// Un seul module, utilisé par orders.js (site + bot), bot-livraison.js, bot-comptable.js et bot-admin.js.
//
//  • Listes (lectures sans « / » dans le chemin) : gardées 60 s, catalogue produits 5 min.
//  • Fiches individuelles : gardées 2 min SEULEMENT pour PRODUITS et CLIENTS (jamais pour commandes, paiements,
//    livraisons, journal : les actions sensibles relisent toujours la donnée fraîche).
//  • Appels identiques simultanés = un seul appel Airtable (les autres attendent le même résultat).
//  • Airtable en panne ou limite atteinte (429 / 5xx / réseau) : la dernière copie (≤ 10 min) est servie.
//  • Toute écriture réussie vide TOUT le cache : les champs liés / calculés d'autres tables restent justes.
//  • Aucune donnée n'est écrite sur disque ; la mémoire est plafonnée (200 entrées).
// Variables facultatives : AIRTABLE_CACHE_TTL_S (liste, défaut 60), AIRTABLE_CACHE_OFF=1 (désactive tout).
// =====================================================================================================

const LIST_TTL_MS = Math.max(0, Number(process.env.AIRTABLE_CACHE_TTL_S || 60)) * 1000;
const PRODUCTS_TTL_MS = Math.max(LIST_TTL_MS, 5 * 60 * 1000);
const RECORD_TTL_MS = 2 * 60 * 1000;
const STALE_MAX_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 200;
const PRODUCTS_TABLE = 'tblaEnSAiYuXENghf';
const RECORD_CACHEABLE_TABLES = new Set([PRODUCTS_TABLE, 'tbloTw30Mi3qAS83d']); // PRODUITS, CLIENTS

const store = new Map();      // clé -> { data, at, ttl }
const inflight = new Map();   // clé -> Promise
const stats = { hits: 0, misses: 0, coalesced: 0, stale: 0, clears: 0 };

const off = () => process.env.AIRTABLE_CACHE_OFF === '1';

// Durée de conservation d'une lecture, ou 0 si elle ne doit jamais être gardée.
function ttlFor(path) {
  const clean = String(path || '');
  const base = clean.split('?')[0];
  const parts = base.split('/');
  const table = parts[0];
  if (parts.length === 1) return table === PRODUCTS_TABLE ? PRODUCTS_TTL_MS : LIST_TTL_MS;          // liste
  if (parts.length === 2 && RECORD_CACHEABLE_TABLES.has(table)) return RECORD_TTL_MS;              // fiche PRODUITS / CLIENTS
  return 0;
}

function evictIfFull() {
  while (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

function clearAll() {
  if (store.size) stats.clears += 1;
  store.clear();
}

const isTransient = error => !error || !error.status || error.status === 429 || error.status >= 500;

// fetcher : () => Promise<données>. Retourne les données (du cache ou d'Airtable).
async function run(baseId, path, method, fetcher) {
  const verb = String(method || 'GET').toUpperCase();
  if (off()) return fetcher();
  if (verb !== 'GET') {
    const result = await fetcher();
    clearAll(); // seulement après succès
    return result;
  }
  const ttl = ttlFor(path);
  if (!ttl) return fetcher();

  const key = `${baseId}:${path}`;
  const hit = store.get(key);
  const now = Date.now();
  if (hit && now - hit.at < hit.ttl) { stats.hits += 1; return hit.data; }

  if (inflight.has(key)) { stats.coalesced += 1; return inflight.get(key); }

  stats.misses += 1;
  const job = (async () => {
    try {
      const data = await fetcher();
      evictIfFull();
      store.set(key, { data, at: Date.now(), ttl });
      return data;
    } catch (error) {
      const old = store.get(key);
      if (old && Date.now() - old.at < STALE_MAX_MS && isTransient(error)) {
        stats.stale += 1;
        console.warn('[CACHE] Airtable indisponible : copie récente servie pour', String(path).split('?')[0]);
        return old.data;
      }
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, job);
  return job;
}

const snapshot = () => ({ entries: store.size, inflight: inflight.size, ...stats, enabled: !off() });

module.exports = { run, clearAll, snapshot, ttlFor };
