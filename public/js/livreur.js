/* Page /livreur : carte du Cameroun, trajet par les rues qui se recalcule, encaissement. */
const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const lire = (s, k) => { try { return s.getItem(k) || ''; } catch (e) { return ''; } }, ecrire = (s, k, v) => { try { s.setItem(k, v); } catch (e) { /* mémoire du téléphone indisponible */ } };
const CAMEROUN = [[7.6, 0.9], [17.1, 13.9]], GAROUA = [13.39, 9.31];
const LOCALISER = 'Activez la localisation pour voir votre position.';
const ECART_M = 45, ARRIVE_M = 40;            // au-delà de 45 m du trajet : nouveau calcul ; à moins de 40 m du client : arrivé
let token = lire(sessionStorage, 'ns-livreur'), mode = lire(localStorage, 'ns-livreur-carte') === 'clair' ? 'clair' : 'sombre';
let stops = [], choisi = null, me = null, cap = null, precision = 0, dot = null, marks = [], follow = false;
let legs = null, demande = 0, dernierCalcul = 0, horsTrajet = 0, calcul = false, places = false;

const map = new maplibregl.Map({ container: 'map', style: nsStyle(mode), center: GAROUA, zoom: 12.5, minZoom: 5, maxZoom: 19, maxBounds: CAMEROUN, renderWorldCopies: false, attributionControl: false });
map.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-left');
map.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), 'bottom-left');
map.on('styleimagemissing', e => { const i = nsIcone(e.id); if (i && !map.hasImage(e.id)) map.addImage(e.id, i.image, i.options); });
map.on('rotate', () => { $('nord').firstElementChild.style.transform = `rotate(${-map.getBearing()}deg)`; });
map.on('style.load', () => poser());   // le trajet peut arriver avant la carte, ou la carte changer de teinte
map.on('dragstart', () => suivre(false));

// ── Géométrie (mètres, à plat : suffisant à l'échelle d'une ville) ──
const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111195, (a[0] - b[0]) * 111195 * Math.cos(a[1] * Math.PI / 180));
const longueur = l => l.slice(1).reduce((s, p, i) => s + metres(l[i], p), 0);
const angle = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI + 360) % 360;
// Point du trajet le plus proche. On regarde d'abord les 500 m à venir, pour ne pas sauter plus loin si la route repasse ici.
function projeter(p, l) {
  const kx = Math.cos(p[1] * Math.PI / 180); let m = { d: Infinity }, fait = 0;
  for (let i = 0; i < l.length - 1; i += 1) {
    if (fait > 500 && m.d < ECART_M) break;
    const ax = (l[i][0] - p[0]) * kx, ay = l[i][1] - p[1], bx = (l[i + 1][0] - p[0]) * kx, by = l[i + 1][1] - p[1], dx = bx - ax, dy = by - ay, n = dx * dx + dy * dy;
    const t = n ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / n)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy) * 111195;
    if (d < m.d) m = { d, i, point: [l[i][0] + t * (l[i + 1][0] - l[i][0]), l[i][1] + t * (l[i + 1][1] - l[i][1])] };
    fait += metres(l[i], l[i + 1]);
  }
  return m;
}

async function api(path, body) {
  const r = await fetch('/api/livreur/' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { $('login').hidden = false; $('app').hidden = true; }
  if (!r.ok) throw Error(d.error || 'Erreur réseau.'); return d;
}
const run = fn => async e => { e?.preventDefault(); $('msg').textContent = ''; try { await fn(e); } catch (x) { $('msg').textContent = x.message; } };

// ── Trajet ──
const trait = l => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: l } });
const vide = { type: 'FeatureCollection', features: [] };
let dessin = { trajet: vide, reste: vide, direct: vide };
const poser = () => { for (const k in dessin) map.getSource(k)?.setData(dessin[k]); };
const suivants = () => stops.filter(s => s.lat !== null).map(s => [s.lng, s.lat]);
function tracer() {
  const pts = [...(me ? [me] : []), ...suivants()];
  if (legs) dessin = { trajet: me && legs[0] ? trait(legs[0].line) : vide, reste: { type: 'FeatureCollection', features: legs.slice(me ? 1 : 0).map(l => trait(l.line)) }, direct: vide };
  else dessin = { trajet: vide, reste: vide, direct: pts.length > 1 ? trait(pts) : vide };
  poser(); annoncer();
}
function annoncer(texte) {
  const s = stops[0], l = me && legs?.[0], c = $('cap'); let t = texte || '';
  if (!t && s && s.lat !== null && me) {
    if (metres(me, [s.lng, s.lat]) < ARRIVE_M) t = '<b>Vous êtes arrivé</b>';
    else if (l) { const m = longueur(l.line), min = Math.max(1, Math.round(l.s * (l.m ? Math.min(1, m / l.m) : 1) / 60)); t = `<b>${m < 950 ? Math.max(10, Math.round(m / 10) * 10) + ' m' : (m / 1000).toFixed(1).replace('.', ',') + ' km'}</b> · environ ${min} min`; }
    else if (!calcul) t = 'Trajet par les rues indisponible';
  }
  c.innerHTML = t; c.hidden = !t;
}
async function calculer() {
  const pts = [...(me ? [me] : []), ...suivants()].slice(0, 50), n = demande += 1;
  dernierCalcul = Date.now(); horsTrajet = 0;
  if (pts.length < 2) { legs = null; return tracer(); }
  calcul = true;
  let l = null; try { l = (await api('route', { points: pts })).legs; } catch (e) { /* pointillés */ }
  if (n !== demande) return undefined;            // une demande plus récente est partie
  calcul = false; legs = l; if (legs && me) avancer(true);
  return tracer();
}
// À chaque position : on efface la partie déjà parcourue ; si le livreur a pris une autre rue, on recalcule.
function avancer(sansCalcul) {
  if (!legs?.[0]) { if (!sansCalcul && !calcul && stops.length && Date.now() - dernierCalcul > 30000) calculer(); return; }
  const p = projeter(me, legs[0].line), seuil = Math.max(ECART_M, Math.min(precision, 100));
  if (p.d <= seuil) { horsTrajet = 0; legs[0] = { ...legs[0], line: [p.point, ...legs[0].line.slice(p.i + 1)] }; if (legs[0].line.length < 2) legs[0].line.push(p.point); }
  else if (!sansCalcul && (horsTrajet += 1) >= 2 && !calcul && Date.now() - dernierCalcul > 8000) { annoncer('Nouveau trajet…'); calculer(); }
}
function cadrer() {
  const pts = [...(me ? [me] : []), ...suivants()]; if (!pts.length || follow) return;
  map.resize();                                   // le panneau vient de changer de hauteur
  const b = new maplibregl.LngLatBounds(pts[0], pts[0]); pts.forEach(p => b.extend(p)); map.fitBounds(b, { padding: { top: 105, bottom: 70, left: 45, right: 80 }, maxZoom: 16, bearing: 0, pitch: 0 });
}
function suivre(oui) {
  if (oui === follow) return; follow = oui; $('follow').setAttribute('aria-pressed', oui);
  if (oui && me) camera(); else if (oui) $('msg').textContent = LOCALISER;
}
const camera = () => map.easeTo({ center: me, zoom: Math.max(map.getZoom(), 16), bearing: cap ?? map.getBearing(), pitch: 45, duration: 700 });

// ── Livraisons ──
function afficher() {
  if (choisi) { const i = stops.findIndex(s => s.id === choisi); if (i > 0) stops.unshift(...stops.splice(i, 1)); if (i < 0) choisi = null; }
  const s = stops[0];
  $('next').innerHTML = s ? `<div class="tete"><div><small>Prochaine livraison</small><h1>${esc(s.client)}</h1></div>${s.tel ? `<a class="tel" href="tel:+${esc(s.tel)}" aria-label="Appeler ${esc(s.client)}"><svg viewBox="0 0 24 24"><path d="M6 3h3l2 5-2.500 1.500a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z"/></svg>Appeler</a>` : ''}</div>
  <p>${esc(s.repere)}${s.lat === null ? ' (pas de position GPS : appelez)' : ''}<br>${s.articles.map(esc).join(', ')}</p>
  <div class="du"><span>${s.du ? 'À encaisser' : 'Paiement'}</span><b>${s.du === null ? 'Montant à vérifier' : s.du ? s.du.toLocaleString('fr-FR') + ' FCFA' : 'Déjà payé'}</b></div>
  <div class="actes">${s.du ? '<select id="method" aria-label="Moyen de paiement"><option>Espèces</option><option>MTN MoMo</option><option>Orange Money</option></select>' : ''}${s.enRoute ? '' : `<button data-a="go"${s.du === null ? ' class="main"' : ''}>Partir</button>`}${s.du === null ? '' : '<button class="main" data-a="done">Reçu par le client</button>'}</div>` : '<h1>Aucune livraison</h1><p>Rien à livrer à votre nom pour le moment.</p>';
  $('suite').hidden = stops.length < 2; $('suite').firstElementChild.textContent = `Ensuite : ${stops.length - 1} livraison${stops.length > 2 ? 's' : ''}`;
  $('list').innerHTML = stops.slice(1).map((x, i) => `<li><button data-id="${esc(x.id)}"><i>${i + 2}</i><span>${esc(x.client)}<br><small>${esc(x.repere)}</small></span></button></li>`).join('');
  marks.forEach(m => m.remove());
  marks = stops.flatMap((x, i) => {
    if (x.lat === null) return [];
    const el = document.createElement('button'); el.className = 'pin' + (i ? '' : ' un'); el.textContent = i + 1; el.setAttribute('aria-label', `${i + 1}, ${x.client}`); el.onclick = () => choisir(x.id);
    return [new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([x.lng, x.lat]).addTo(map)];
  });
  legs = null; tracer();
}
async function load() {
  stops = (await api('stops' + (me ? `?lng=${me[0]}&lat=${me[1]}` : ''))).stops; places = Boolean(me);
  $('login').hidden = true; $('app').hidden = false;
  afficher(); cadrer(); await calculer();
}
const choisir = id => { if (stops[0]?.id === id) return; choisi = id; $('suite').open = false; afficher(); cadrer(); calculer(); };
$('login').onsubmit = run(async () => { token = (await api('login', { name: $('name').value, pin: $('pin').value })).token; ecrire(sessionStorage, 'ns-livreur', token); await load(); });
$('next').onclick = run(async e => {
  const action = e.target.dataset.a, s = stops[0]; if (!action) return;
  const method = $('method')?.value || 'Espèces';
  if (action === 'done' && !confirm(s.du ? `Confirmer : ${s.du.toLocaleString('fr-FR')} FCFA reçus (${method}) ?` : 'Confirmer la remise du colis ?')) return;
  e.target.disabled = true;
  try { await api('action', { id: s.id, action, amount: s.du, method }); if (action === 'go') { choisi = s.id; if (me) suivre(true); } else { choisi = null; suivre(false); } await load(); } finally { e.target.disabled = false; }
});
$('list').onclick = e => { const b = e.target.closest('button'); if (b) choisir(b.dataset.id); };
$('reload').onclick = run(load);
$('follow').onclick = () => { suivre(!follow); if (!follow) cadrer(); };
$('plus').onclick = () => map.zoomIn(); $('moins').onclick = () => map.zoomOut(); $('nord').onclick = () => { suivre(false); map.easeTo({ bearing: 0, pitch: 0 }); };
const sombre = () => document.documentElement.classList.contains('ns-dark');
const peindre = () => { $('theme').setAttribute('aria-checked', sombre()); document.querySelector('meta[name=theme-color]').content = sombre() ? '#121316' : '#f3efea'; };
$('theme').onclick = () => { document.documentElement.classList.toggle('ns-dark'); ecrire(localStorage, 'ns_theme', sombre() ? 'dark' : 'light'); peindre(); };
peindre();
const teinte = () => $('carte').classList.toggle('jour', mode === 'clair');
$('couches').onclick = () => { mode = mode === 'clair' ? 'sombre' : 'clair'; ecrire(localStorage, 'ns-livreur-carte', mode); teinte(); map.setStyle(nsStyle(mode, dessin), { diff: false }); };
teinte();
navigator.geolocation?.watchPosition(p => {
  const ici = [p.coords.longitude, p.coords.latitude], avant = me; precision = p.coords.accuracy || 0;
  if (Number.isFinite(p.coords.heading) && p.coords.speed > 1) cap = p.coords.heading; else if (avant && metres(avant, ici) > 8) cap = angle(avant, ici);
  me = ici; if ($('msg').textContent === LOCALISER) $('msg').textContent = '';
  if (!dot) {
    const el = document.createElement('div'); el.className = 'moi'; el.innerHTML = '<svg viewBox="0 0 44 44"><path d="M22 3 37 39 22 31 7 39z" fill="#ff624c" stroke="#fff" stroke-width="2.500" stroke-linejoin="round"/></svg>';
    dot = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat(me).addTo(map);
  }
  dot.setLngLat(me); if (cap !== null) dot.setRotation(cap);
  if (follow) camera();
  if (!stops.length) return;
  if (!places) { run(load)(); return; }           // première position : on remet les clients dans le bon ordre
  avancer(); tracer();
}, e => { if (!me || e.code === 1) $('msg').textContent = LOCALISER; }, { enableHighAccuracy: true, maximumAge: 2000 });
if (token) run(load)();
