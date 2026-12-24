'use strict';
// Itinéraire pour la page équipe /tournee : serveur OSRM de FOSSGIS (données OpenStreetMap, gratuit).
// Ses règles : 1 demande par seconde au plus, mention affichée, pas d'usage intensif. D'où la file d'attente et la mémoire courte.
// Seules des coordonnées partent vers ce service, jamais le nom ni le téléphone du client.
const PROFILS = { vehicle: ['routed-car', 'driving'], pedestrian: ['routed-foot', 'foot'] };
const memoire = new Map();
let file = Promise.resolve();
const pause = ms => new Promise(r => setTimeout(r, ms));

const COTE = { right: 'à droite', left: 'à gauche', 'slight right': 'légèrement à droite', 'slight left': 'légèrement à gauche', 'sharp right': 'franchement à droite', 'sharp left': 'franchement à gauche' };
function consigne(step) {
  const { type, modifier: m, exit } = step.maneuver || {};
  const rue = String(step.name || '').slice(0, 80);
  const sur = rue ? ` sur ${rue}` : '';
  if (type === 'arrive') return 'Tu es arrivé';
  if (type === 'depart') return `Pars${sur || ' sur la route'}`;
  if (/roundabout|rotary/.test(type)) return exit ? `Au rond-point, prends la ${exit === 1 ? '1re' : `${exit}e`} sortie${sur}` : `Traverse le rond-point${sur}`;
  if (m === 'uturn') return 'Fais demi-tour';
  if (!COTE[m]) return `Continue tout droit${sur}`;
  if (type === 'end of road') return `Au bout, tourne ${COTE[m]}${sur}`;
  if (type === 'fork') return `À la fourche, garde ta ${/right/.test(m) ? 'droite' : 'gauche'}${sur}`;
  return `Tourne ${COTE[m]}${sur}`;
}
const sens = step => { const m = String(step.maneuver?.modifier || ''); return step.maneuver?.type === 'arrive' ? 'arrivee' : /roundabout|rotary/.test(step.maneuver?.type) ? 'rond' : m === 'uturn' ? 'demi' : /right/.test(m) ? 'droite' : /left/.test(m) ? 'gauche' : 'droit'; };

function mettreEnForme(data) {
  const route = data?.routes?.[0];
  if (data?.code !== 'Ok' || !route?.geometry?.coordinates?.length) { const e = new Error('Aucun chemin trouvé.'); e.code = 'aucun'; throw e; }
  let d = 0; const etapes = [];
  for (const step of route.legs.flatMap(l => l.steps)) {
    // Une sortie de rond-point est déjà annoncée à l'entrée ; un simple changement de nom de rue n'est pas une consigne.
    const inutile = /^exit /.test(step.maneuver.type) || (['new name', 'notification', 'continue'].includes(step.maneuver.type) && (!step.maneuver.modifier || step.maneuver.modifier === 'straight'));
    if (!inutile) etapes.push({ texte: consigne(step), sens: sens(step), d: Math.round(d) });
    d += step.distance;
  }
  return { distance: Math.round(route.distance), duree: Math.round(route.duration), ligne: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]), etapes };
}

function lirePoint(p) {
  const lat = Number(p?.lat); const lng = Number(p?.lng);
  return p && p.lat !== null && p.lng !== null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 85 && Math.abs(lng) <= 180 ? [lng.toFixed(5), lat.toFixed(5)].join(',') : '';
}
async function calculer(de, vers, mode) {
  const a = lirePoint(de); const b = lirePoint(vers); const profil = PROFILS[mode] || PROFILS.vehicle;
  if (!a || !b) { const e = new Error('Position invalide.'); e.code = 'position'; throw e; }
  const url = `https://routing.openstreetmap.de/${profil[0]}/route/v1/${profil[1]}/${a};${b}?overview=full&geometries=geojson&steps=true`;
  const connu = memoire.get(url);
  if (connu && Date.now() - connu.t < 10 * 60000) return connu.r;
  const tour = file.then(async () => {
    const reponse = await fetch(url, { headers: { 'User-Agent': 'NordShop-tournee/1.0 (+https://nordshop-h4db.onrender.com)', Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
    return mettreEnForme(await reponse.json());
  });
  file = tour.catch(() => {}).then(() => pause(1050));
  const r = await tour;
  if (memoire.size > 100) memoire.clear();
  memoire.set(url, { t: Date.now(), r });
  return r;
}
module.exports = { calculer, mettreEnForme, consigne };
