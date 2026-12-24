'use strict';
// Tournée des livreurs : regrouper les commandes par arrêt, les mettre dans un bon ordre, les répartir par zone.
// Calcul à vol d'oiseau : gratuit, sans service extérieur ni limite de nombre.
const { lirePosition } = require('./carte-livraisons');
const MEME_LIEU_M = 60;
const chiffresTel = tel => { const d = String(tel || '').replace(/\D/g, ''); return d.length === 9 ? `237${d}` : d; };
const distance = (a, b) => Math.hypot((a.lat - b.lat) * 111195, (a.lng - b.lng) * 111195 * Math.cos(a.lat * Math.PI / 180));
const aGps = a => a.lat !== null;

// Un arrêt = un client à un endroit ; ses commandes au même endroit (ou sans GPS mais à la même adresse) sont réunies.
function grouper(items) {
  const arrets = [];
  for (const item of items) {
    const p = lirePosition(item.address, item.gps); const tel = chiffresTel(item.phone);
    const a = tel && arrets.find(x => x.tel === tel && ((item.deliveryId && x.commandes.some(c => c.deliveryId === item.deliveryId))
      || (aGps(x) && aGps(p) ? distance(x, p) < MEME_LIEU_M : aGps(x) === aGps(p) && x.repere.toLowerCase() === p.repere.toLowerCase())));
    if (!a) { arrets.push({ id: item.orderId, client: item.client, tel, ...p, commandes: [item] }); continue; }
    a.commandes.push(item);
    if (aGps(p) && (!aGps(a) || (p.precision || 999) < (a.precision || 999))) Object.assign(a, p, { repere: p.repere || a.repere }); // position la plus précise
  }
  for (const a of arrets) a.du = a.commandes.some(c => c.amountDue === null || c.amountDue === undefined) ? null : a.commandes.reduce((s, c) => s + c.amountDue, 0);
  return arrets;
}

// De proche en proche, puis on défait les croisements (2-opt). Sans GPS : à la fin.
function ordonner(arrets, depart) {
  const reste = arrets.filter(aGps); const route = [];
  if (!reste.length) return [...arrets];
  let ici = depart;
  if (!ici) { // sans départ connu : l'arrêt le plus proche du centre
    const c = { lat: reste.reduce((s, a) => s + a.lat, 0) / reste.length, lng: reste.reduce((s, a) => s + a.lng, 0) / reste.length };
    ici = reste.reduce((m, a) => (distance(a, c) < distance(m, c) ? a : m));
  }
  while (reste.length) {
    let k = 0;
    for (let i = 1; i < reste.length; i += 1) if (distance(ici, reste[i]) < distance(ici, reste[k])) k = i;
    ici = reste.splice(k, 1)[0]; route.push(ici);
  }
  const d = (a, b) => (a && b ? distance(a, b) : 0);
  for (let tour = 0, mieux = true; mieux && tour < 30; tour += 1) {
    mieux = false;
    for (let i = depart ? 0 : 1; i < route.length - 1; i += 1) for (let j = i + 1; j < route.length; j += 1) {
      const avant = i ? route[i - 1] : depart;
      if (d(avant, route[j]) + d(route[i], route[j + 1]) + 1 < d(avant, route[i]) + d(route[j], route[j + 1])) {
        route.splice(i, j - i + 1, ...route.slice(i, j + 1).reverse()); mieux = true;
      }
    }
  }
  return [...route, ...arrets.filter(a => !aGps(a))];
}

// Partage les arrêts non attribués entre les livreurs : même nombre pour chacun, chacun sa zone.
// charges : Map nom -> arrêts déjà attribués. Renvoie une Map nom -> nouveaux arrêts.
function repartir(arrets, livreurs, charges = new Map()) {
  const plan = new Map(livreurs.map(n => [n, []]));
  if (!livreurs.length) return plan;
  const deja = n => (charges.get(n) || []); const total = n => deja(n).length + plan.get(n).length;
  const moinsCharge = () => livreurs.reduce((m, n) => (total(n) < total(m) ? n : m));
  const libres = [];
  for (const a of arrets) { // un client déjà chez un livreur reste chez lui
    const n = a.tel && livreurs.find(x => deja(x).some(b => b.tel === a.tel && (!aGps(a) || !aGps(b) || distance(a, b) < 500)));
    if (n) plan.get(n).push(a); else libres.push(a);
  }
  const gps = libres.filter(aGps);
  if (gps.length) {
    const moy = l => ({ lat: l.reduce((s, a) => s + a.lat, 0) / l.length, lng: l.reduce((s, a) => s + a.lng, 0) / l.length });
    const c = moy(gps); let xx = 0; let yy = 0; let xy = 0;
    for (const a of gps) { const x = a.lng - c.lng; const y = a.lat - c.lat; xx += x * x; yy += y * y; xy += x * y; }
    const angle = Math.atan2(2 * xy, xx - yy) / 2; // axe le plus long de la zone à livrer : on coupe en travers
    const place = a => (a.lng - c.lng) * Math.cos(angle) + (a.lat - c.lat) * Math.sin(angle);
    const tri = [...gps].sort((a, b) => place(a) - place(b));
    const ordre = livreurs.map((n, i) => { const l = [...deja(n), ...plan.get(n)].filter(aGps); return { n, p: l.length ? place(moy(l)) : null, i }; })
      .sort((a, b) => (a.p === null || b.p === null ? a.i - b.i : a.p - b.p));
    // Quotas : on remplit d'abord les moins chargés, puis chacun reçoit un morceau continu de la zone.
    const quota = new Map(livreurs.map(n => [n, 0]));
    for (let k = 0; k < tri.length; k += 1) { const n = livreurs.reduce((m, x) => (total(x) + quota.get(x) < total(m) + quota.get(m) ? x : m)); quota.set(n, quota.get(n) + 1); }
    let debut = 0;
    for (const { n } of ordre) { plan.get(n).push(...tri.slice(debut, debut + quota.get(n))); debut += quota.get(n); }
  }
  for (const a of libres.filter(x => !aGps(x))) plan.get(moinsCharge()).push(a);
  return plan;
}

// Une nouvelle commande en cours de journée : le livreur le plus proche, sans dépasser de plus de 4 arrêts le moins chargé.
function choisirLivreur(arret, charges) {
  const noms = [...charges.keys()].filter(n => charges.get(n).length);
  if (!noms.length) return '';
  const meme = noms.find(n => charges.get(n).some(b => arret.tel && b.tel === arret.tel));
  if (meme) return meme;
  const min = Math.min(...noms.map(n => charges.get(n).length));
  const ouverts = noms.filter(n => charges.get(n).length <= min + 4);
  const cout = n => (aGps(arret) ? Math.min(...charges.get(n).filter(aGps).map(b => distance(arret, b)), 1e9) : charges.get(n).length);
  return ouverts.reduce((m, n) => (cout(n) < cout(m) ? n : m));
}
module.exports = { grouper, ordonner, repartir, choisirLivreur, distance };
