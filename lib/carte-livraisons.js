'use strict';
// Carte des livraisons pour MAPS.ME, Organic Maps ou Google Earth : fichier KML, lisible sans réseau.
// Un point par client et par lieu : ses commandes au même endroit (moins de 60 m) sont réunies.
const MEME_LIEU_M = 60;
const xml = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fcfa = n => `${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} FCFA`;

// « GPS : https://www.google.com/maps?q=9.312157,13.362241 (±20 m) » puis l'adresse écrite → { lat, lng, precision, repere }
function lirePosition(adresse, lienGps) {
  const lignes = String(adresse ?? '').split(/\r?\n/);
  const repere = lignes.filter(l => !/^\s*GPS\s*:/i.test(l)).join(' ').trim().replace(/^Position GPS partagée$/i, '');
  for (const texte of [lignes.find(l => /^\s*GPS\s*:/i.test(l)), Array.isArray(lienGps) ? lienGps[0] : lienGps]) {
    const m = /(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(String(texte ?? ''));
    if (!m) continue;
    const lat = Number(m[1]); const lng = Number(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    return { lat, lng, precision: Number((/±\s*(\d+)\s*m/.exec(texte) || [])[1]) || 0, repere };
  }
  return { lat: null, lng: null, precision: 0, repere };
}

function distance(a, b) {
  const rad = Math.PI / 180;
  return Math.hypot((a.lat - b.lat) * 111195, (a.lng - b.lng) * 111195 * Math.cos(a.lat * rad));
}

// Couleur du point = ce que le livreur doit savoir au premier regard.
const COULEURS = {
  red: ['#d8322a', 'En cours de livraison'], orange: ['#ee7a1a', 'À livrer, argent à encaisser'],
  green: ['#23895a', 'À livrer, rien à encaisser'], purple: ['#8a3fa0', 'Montant à vérifier avant de partir']
};
// Icône du point (lue par Organic Maps et les MAPS.ME récents, ignorée ailleurs).
const ICONES = [[/domicile/i, 'Building'], [/retrait/i, 'Shop'], [/rencontre/i, 'Sights']];
const inconnu = v => v === null || v === undefined || v === '';
const chiffresTel = tel => { const d = String(tel || '').replace(/\D/g, ''); return d.length === 9 ? `237${d}` : d; };
const dateFr = v => { const d = new Date(v); return !v || Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(d).replace(',', ' à'); };
const nettoie = v => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const html = v => xml(nettoie(v)).replace(/\r?\n/g, '<br>');
const ligne = (nom, valeur) => (valeur ? `<br>${nom} : ${valeur}` : '');

function couleurDe(commandes) {
  if (commandes.some(o => o.orderStatus === 'En cours de livraison')) return 'red';
  if (commandes.some(o => inconnu(o.amountDue))) return 'purple';
  return commandes.some(o => o.amountDue > 0) ? 'orange' : 'green';
}

// Fiche affichée quand le livreur touche le point : l'essentiel d'abord, puis le détail de chaque commande.
function ficheHtml(commandes, mieux, du, couleur) {
  const tel = chiffresTel(mieux.phone);
  const wa = chiffresTel(mieux.whatsapp || mieux.phone);
  const [teinte, etat] = COULEURS[couleur];
  const blocs = [`<b><font color="${teinte}">${etat.toUpperCase()}</font></b><br><b>À encaisser : ${du}</b>`];
  blocs.push(`<b>CLIENT</b><br>${html(mieux.client)}`
    + (tel ? `<br>Appeler : <a href="tel:+${tel}">+${tel}</a>` : '<br>Téléphone non renseigné')
    + (wa ? `<br><a href="https://wa.me/${wa}">Écrire sur WhatsApp</a>` : ''));
  const flou = mieux.precision > 50;
  blocs.push(`<b>LIEU</b>${ligne('Ville / quartier', html(mieux.ville))}${ligne('Repère', html(mieux.repere) || 'non renseigné')}`
    + `<br>Précision : ${mieux.precision ? `${mieux.precision} m${flou ? ' (approximatif)' : ''}` : 'inconnue'}`
    + `<br>${flou || !mieux.precision ? 'Appeler AVANT de partir : le point peut être décalé.' : 'Appeler en approchant : le client a peut-être commandé d’un autre endroit.'}`
    + `<br><a href="https://www.google.com/maps/search/?api=1&amp;query=${mieux.lat},${mieux.lng}">Ouvrir dans Google Maps</a>`);
  commandes.forEach((o, i) => {
    blocs.push(`<b>${commandes.length > 1 ? `COLIS ${i + 1} SUR ${commandes.length}` : 'COLIS'}</b><br>${html(o.ref)}`
      + (o.articles || []).map(a => `<br>• ${html(a)}`).join('')
      + ligne('Remise', html(o.reception)) + ligne('État', html(o.orderStatus)) + ligne('Commandé le', dateFr(o.date))
      + ligne('Livreur', o.livreur && o.livreur !== 'Aucun' ? html(o.livreur) : 'non attribué')
      + (inconnu(o.total) ? '' : ligne('Total', `${fcfa(o.total)}${o.frais > 0 ? ` (dont livraison ${fcfa(o.frais)})` : ''}`))
      + (o.paye > 0 ? ligne('Déjà payé', fcfa(o.paye)) : '')
      + ligne('Reste à encaisser', `<b>${inconnu(o.amountDue) ? 'à vérifier' : fcfa(o.amountDue)}</b>`) + ligne('Paiement', html(o.paiement)));
  });
  return blocs.join('<br><br>');
}

// items : { ref, client, phone, whatsapp, ville, orderStatus, amountDue (null = inconnu), total, frais, paye, paiement,
//           date, livreur, address, gps, articles, reception }
function carteLivraisons(items) {
  const points = []; const sansGps = [];
  for (const item of items) {
    const o = { ...item, ...lirePosition(item.address, item.gps) };
    if (o.lat === null) { sansGps.push(o); continue; }
    const tel = String(o.phone || '').replace(/\D/g, '').slice(-9);
    const groupe = tel && points.find(p => p.tel === tel && distance(p.commandes[0], o) < MEME_LIEU_M);
    if (groupe) groupe.commandes.push(o); else points.push({ tel, commandes: [o] });
  }
  for (const p of points) p.couleur = couleurDe(p.commandes);
  points.sort((a, b) => (b.couleur === 'red') - (a.couleur === 'red'));
  const fiches = points.map((p, i) => {
    const c = p.commandes;
    const mieux = [...c].sort((a, b) => (a.precision || 999) - (b.precision || 999))[0]; // position la plus précise
    const du = c.some(o => inconnu(o.amountDue)) ? 'montant à vérifier' : fcfa(c.reduce((s, o) => s + o.amountDue, 0));
    const icone = (ICONES.find(([motif]) => c.every(o => motif.test(o.reception || ''))) || [])[1];
    return { nom: `${i + 1}. ${nettoie(mieux.client)} - ${du}`, texte: ficheHtml(c, mieux, du, p.couleur), couleur: p.couleur, icone, lat: mieux.lat, lng: mieux.lng };
  });
  const jour = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Douala', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()).replace(/\//g, '-');
  const styles = Object.keys(COULEURS).map(c => `<Style id="placemark-${c}"><IconStyle><Icon><href>http://maps.me/placemarks/placemark-${c}.png</href></Icon></IconStyle></Style>`).join('\n');
  const reperes = fiches.map(f => `<Placemark><name>${xml(f.nom)}</name><description><![CDATA[${f.texte.replace(/\]\]>/g, '')}]]></description><styleUrl>#placemark-${f.couleur}</styleUrl>`
    + `<Point><coordinates>${f.lng},${f.lat}</coordinates></Point>`
    + (f.icone ? `<ExtendedData xmlns:mwm="https://maps.me"><mwm:icon>${f.icone}</mwm:icon></ExtendedData>` : '') + '</Placemark>');
  return {
    points: points.length, sansGps, fiches, nomFichier: `Livraisons-NordShop-${jour}.kml`,
    kml: `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>Livraisons NordShop ${jour}</name>\n${styles}\n${reperes.join('\n')}\n</Document></kml>\n`
  };
}
// Page équipe /tournee : arrêts dans un ordre de passage proposé (en cours d'abord, puis de proche en proche), sans GPS à la fin.
function arretsTournee(items) {
  const groupes = [];
  for (const item of items) {
    const o = { ...item, ...lirePosition(item.address, item.gps) };
    const tel = chiffresTel(o.phone).slice(-9);
    const g = o.lat !== null && tel && groupes.find(x => x.tel === tel && x.commandes[0].lat !== null && distance(x.commandes[0], o) < MEME_LIEU_M);
    if (g) g.commandes.push(o); else groupes.push({ tel, commandes: [o] });
  }
  const arrets = groupes.map(({ commandes: c }) => {
    const m = [...c].sort((a, b) => (a.precision || 999) - (b.precision || 999))[0];
    return {
      id: c[0].orderId || c[0].ref, client: nettoie(m.client), tel: chiffresTel(m.phone), wa: chiffresTel(m.whatsapp || m.phone),
      ville: nettoie(m.ville), repere: nettoie(m.repere), lat: m.lat, lng: m.lng, precision: m.precision,
      du: c.some(o => inconnu(o.amountDue)) ? null : c.reduce((s, o) => s + o.amountDue, 0),
      enCours: c.some(o => o.orderStatus === 'En cours de livraison'),
      livreurs: [...new Set(c.map(o => (o.livreur && o.livreur !== 'Aucun' ? o.livreur : '')))],
      colis: c.map(o => ({ ref: nettoie(o.ref), articles: (o.articles || []).map(nettoie), remise: nettoie(o.reception), du: inconnu(o.amountDue) ? null : o.amountDue, enCours: o.orderStatus === 'En cours de livraison' }))
    };
  });
  const ordre = [];
  for (const lot of [arrets.filter(a => a.lat !== null && a.enCours), arrets.filter(a => a.lat !== null && !a.enCours)]) {
    while (lot.length) {
      const ici = ordre[ordre.length - 1];
      const k = ici ? lot.reduce((best, a, i) => (distance(ici, a) < distance(ici, lot[best]) ? i : best), 0) : 0;
      ordre.push(lot.splice(k, 1)[0]);
    }
  }
  return [...ordre, ...arrets.filter(a => a.lat === null)];
}
module.exports = { arretsTournee, carteLivraisons, lirePosition, COULEURS };
