'use strict';
// Trajet en voiture par les rues, calculé sur les données OpenStreetMap.
// Avec ORS_API_KEY : openrouteservice. Sans clé : serveur public de FOSSGIS (1 demande par seconde au plus, d'où la file et la mémoire).
const DELAI_MS = 9000; const ESPACEMENT_MS = 1100; const GARDE_MS = 5 * 60 * 1000;
const memoire = new Map(); let file = Promise.resolve(); let derniere = 0;
const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111195, (a[0] - b[0]) * 111195 * Math.cos(a[1] * Math.PI / 180));

// Coupe le tracé complet en étapes, d'après la longueur annoncée de chacune.
function decouper(ligne, etapes) {
  const cumul = [0]; for (let i = 1; i < ligne.length; i += 1) cumul.push(cumul[i - 1] + metres(ligne[i - 1], ligne[i]));
  const somme = etapes.reduce((s, e) => s + e.m, 0); const echelle = somme ? cumul.at(-1) / somme : 0;
  let debut = 0; let vise = 0;
  return etapes.map((e, n) => {
    vise += e.m * echelle; let fin = debut;
    if (n === etapes.length - 1) fin = ligne.length - 1; else while (fin < ligne.length - 1 && cumul[fin] < vise - 0.5) fin += 1;
    const morceau = ligne.slice(debut, fin + 1); debut = fin;
    return { line: morceau.length > 1 ? morceau : [ligne[fin], ligne[fin]], m: Math.round(e.m), s: Math.round(e.s) };
  });
}
async function demander(points) {
  const signal = AbortSignal.timeout(DELAI_MS);
  if (process.env.ORS_API_KEY) {
    const r = await fetch('https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson', { method: 'POST', signal, headers: { Authorization: process.env.ORS_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ coordinates: points, radiuses: points.map(() => -1) }) });
    if (!r.ok) throw new Error(`openrouteservice ${r.status}`);
    const f = (await r.json()).features?.[0];
    return f ? decouper(f.geometry.coordinates, f.properties.segments.map(x => ({ m: x.distance || 0, s: x.duration || 0 }))) : null;
  }
  const attente = derniere + ESPACEMENT_MS - Date.now(); if (attente > 0) await new Promise(r => setTimeout(r, attente));
  derniere = Date.now();
  const r = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${points.map(p => p.join(',')).join(';')}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(DELAI_MS), headers: { 'User-Agent': 'NordShop-Livreur/1.0 (nordshop-h4db.onrender.com)' } });
  if (!r.ok) throw new Error(`FOSSGIS ${r.status}`);
  const t = (await r.json()).routes?.[0];
  return t ? decouper(t.geometry.coordinates, t.legs.map(x => ({ m: x.distance, s: x.duration }))) : null;
}
async function itineraire(bruts) {
  const points = bruts.map(p => p.map(v => Math.round(v * 1e5) / 1e5)); // environ 1 m
  const cle = JSON.stringify(points); const connu = memoire.get(cle);
  if (connu && Date.now() - connu.le < GARDE_MS) return connu.legs;
  const tache = file.then(() => demander(points)); file = tache.catch(() => {});
  try {
    const legs = await tache;
    if (legs) { memoire.set(cle, { le: Date.now(), legs }); if (memoire.size > 100) memoire.delete(memoire.keys().next().value); }
    return legs;
  } catch (error) { console.warn('[LIVREUR] itinéraire :', error.message); return null; }
}
module.exports = { itineraire, decouper };
