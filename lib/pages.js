'use strict';
// Pages HTML du site : chaque feuille de style et chaque script reçoit une empreinte de son contenu (?v=…).
// Un fichier modifié change donc d'adresse tout seul : les téléphones ne gardent jamais une ancienne version,
// et les fichiers inchangés restent en mémoire un an (pages plus rapides).
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const PUBLIC = path.join(__dirname, '..', 'public');
const FICHIERS = ['', 'produit'].flatMap(d => fs.readdirSync(path.join(PUBLIC, d)).filter(f => f.endsWith('.html')).map(f => path.posix.join(d, f)));
const empreintes = new Map(); const pages = new Map();
const garder = Boolean(process.env.RENDER); // en local, les fichiers sont relus à chaque fois

function empreinte(url) { // url : « /css/fond.css »
  if (garder && empreintes.has(url)) return empreintes.get(url);
  let v = '';
  try { v = createHash('sha256').update(fs.readFileSync(path.join(PUBLIC, path.posix.normalize(url)))).digest('hex').slice(0, 10); } catch { /* fichier absent : adresse inchangée */ }
  if (v) empreintes.set(url, v);
  return v;
}
function lire(file) {
  if (garder && pages.has(file)) return pages.get(file);
  const html = fs.readFileSync(path.join(PUBLIC, file), 'utf8')
    .replace(/\b(href|src)="(\/[\w./-]+\.(?:css|js))(?:\?v=[^"]*)?"/g, (tout, attr, url) => { const v = empreinte(url); return v ? `${attr}="${url}?v=${v}"` : tout; });
  pages.set(file, html);
  return html;
}
function cache(url, version) {
  if (/^\/fonts\//.test(url)) return 'public, max-age=2592000';
  if (/^\/[\w./-]+\.(?:css|js)$/.test(url) && version && version === empreinte(url)) return 'public, max-age=31536000, immutable';
  return 'public, max-age=300';
}
module.exports = { lire, cache, empreinte, existe: file => FICHIERS.includes(file) };
