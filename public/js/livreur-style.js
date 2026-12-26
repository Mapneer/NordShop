/* Style de la carte livreur : sombre (par défaut) ou clair pour le plein soleil. Données OpenStreetMap, tuiles OpenFreeMap. */
(function () {
  var PAL = {
    sombre: { sol: '#18151b', ville: '#1a1c20', vert: '#1c290f', bois: '#1f3012', eau: '#17303f', bati: '#29282c', rue: '#525156', piste: '#454449', route: '#c08d58', grande: '#946331', rail: '#4b4a50', frontiere: '#77727d', texte: '#a9a49c', halo: '#141216', titre: '#d9d4cc', hors: '#0d0c0f', trajet: '#6f82ff', reste: '#ff8a72', bord: '#0f0d12' },
    clair: { sol: '#f3efea', ville: '#ece7e0', vert: '#cfe2b8', bois: '#bcd6a2', eau: '#a5cde6', bati: '#ddd5cb', rue: '#ffffff', piste: '#e2dad0', route: '#f7c77f', grande: '#eda553', rail: '#b0a9a0', frontiere: '#8d8690', texte: '#5c554e', halo: '#ffffff', titre: '#2b2622', hors: '#d8d1c8', trajet: '#3b50e0', reste: '#d9432e', bord: '#ffffff' }
  };
  var L = function (min, a, max, b) { return ['interpolate', ['exponential', 1.5], ['zoom'], min, a, max, b]; };
  var parmi = function (cle, liste) { return ['match', ['get', cle], liste, true, false]; };
  var NOM = ['coalesce', ['get', 'name:fr'], ['get', 'name:latin'], ['get', 'name']];
  var ICONES = ['match', ['get', 'class'], 'place_of_worship', ['match', ['get', 'subclass'], 'muslim', 'i-mosquee', 'christian', 'i-eglise', 'i-point'], 'fuel', 'i-essence', 'bus', 'i-bus', 'hospital', 'i-hopital', 'pharmacy', 'i-pharmacie',
    ['school', 'college'], 'i-ecole', ['shop', 'grocery', 'clothing_store'], 'i-magasin', 'lodging', 'i-hotel', 'park', 'i-parc', 'i-point'];
  var TYPES = ['place_of_worship', 'fuel', 'bus', 'hospital', 'pharmacy', 'school', 'college', 'shop', 'grocery', 'clothing_store', 'lodging', 'park', 'bank', 'police', 'stadium', 'restaurant', 'town_hall', 'post'];
  var vide = { type: 'FeatureCollection', features: [] };

  window.nsStyle = function (mode, trajet) {
    var c = PAL[mode] || PAL.sombre, layers = [{ id: 'sol', type: 'background', paint: { 'background-color': c.sol } }];
    var add = function (id, type, sl, paint, o) { layers.push(Object.assign({ id: id, type: type, source: 'osm', 'source-layer': sl, paint: paint }, o)); };
    var rond = { 'line-cap': 'round', 'line-join': 'round' };
    add('ville', 'fill', 'landuse', { 'fill-color': c.ville }, { filter: parmi('class', ['commercial', 'industrial', 'retail', 'school', 'hospital', 'military', 'stadium']) });
    add('vert', 'fill', 'landcover', { 'fill-color': c.vert }, { filter: parmi('class', ['grass', 'farmland', 'wetland']) });
    add('bois', 'fill', 'landcover', { 'fill-color': c.bois }, { filter: ['==', ['get', 'class'], 'wood'] });
    add('parc', 'fill', 'park', { 'fill-color': c.bois, 'fill-opacity': 0.6 });
    add('riviere', 'line', 'waterway', { 'line-color': c.eau, 'line-width': L(8, 0.6, 18, 8) }, { layout: rond });
    add('eau', 'fill', 'water', { 'fill-color': c.eau });
    add('batiment', 'fill', 'building', { 'fill-color': c.bati }, { minzoom: 14 });
    add('rail', 'line', 'transportation', { 'line-color': c.rail, 'line-width': L(10, 0.6, 18, 3) }, { filter: ['==', ['get', 'class'], 'rail'] });
    add('sentier', 'line', 'transportation', { 'line-color': c.route, 'line-opacity': 0.7, 'line-width': L(13, 0.8, 19, 4), 'line-dasharray': [3, 2] }, { filter: ['==', ['get', 'class'], 'path'], minzoom: 13 });
    add('piste', 'line', 'transportation', { 'line-color': c.piste, 'line-width': L(12, 0.7, 19, 14) }, { filter: parmi('class', ['service', 'track']), minzoom: 12, layout: rond });
    add('rue', 'line', 'transportation', { 'line-color': c.rue, 'line-width': L(11, 0.7, 19, 24) }, { filter: parmi('class', ['minor', 'tertiary']), minzoom: 9, layout: rond });
    add('route', 'line', 'transportation', { 'line-color': c.route, 'line-width': L(7, 0.8, 19, 30) }, { filter: parmi('class', ['secondary', 'primary']), layout: rond });
    add('grande', 'line', 'transportation', { 'line-color': c.grande, 'line-width': L(5, 1, 19, 34) }, { filter: parmi('class', ['trunk', 'motorway']), layout: rond });
    add('region', 'line', 'boundary', { 'line-color': c.frontiere, 'line-opacity': 0.5, 'line-dasharray': [3, 3], 'line-width': 1 }, { filter: ['==', ['get', 'admin_level'], 4] });
    var ligne = function (id, source, couleur, large, plus) { layers.push({ id: id, type: 'line', source: source, layout: rond, paint: Object.assign({ 'line-color': couleur, 'line-width': large }, plus) }); };
    ligne('reste', 'reste', c.reste, L(10, 1.5, 18, 5), { 'line-opacity': 0.55 });
    ligne('trajet-bord', 'trajet', c.bord, L(10, 6, 18, 17));
    ligne('trajet', 'trajet', c.trajet, L(10, 4, 18, 12));
    ligne('direct', 'direct', c.trajet, 4, { 'line-dasharray': [1, 2] });
    var police = ['Noto Sans Regular'], halo = { 'text-color': c.texte, 'text-halo-color': c.halo, 'text-halo-width': 1.4 };
    add('nom-rue', 'symbol', 'transportation_name', halo, { minzoom: 13, layout: { 'symbol-placement': 'line', 'text-field': NOM, 'text-font': police, 'text-size': L(13, 11, 18, 15) } });
    add('lieu', 'symbol', 'poi', halo, { minzoom: 13.5, filter: ['all', parmi('class', TYPES), ['<=', ['coalesce', ['get', 'rank'], 99], ['step', ['zoom'], 12, 15, 30, 16.5, 200]]],
      layout: { 'icon-image': ICONES, 'icon-size': 1, 'text-field': NOM, 'text-font': police, 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 1.2], 'text-max-width': 8, 'text-optional': true, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] } });
    add('quartier', 'symbol', 'place', halo, { minzoom: 11, filter: parmi('class', ['village', 'suburb', 'quarter', 'neighbourhood', 'hamlet']), layout: { 'text-field': NOM, 'text-font': police, 'text-size': L(11, 11, 16, 16), 'text-max-width': 8 } });
    add('ville-nom', 'symbol', 'place', Object.assign({}, halo, { 'text-color': c.titre }), { filter: parmi('class', ['city', 'town']), layout: { 'text-field': NOM, 'text-font': police, 'text-size': L(5, 12, 13, 22), 'text-max-width': 8 } });
    // Tout ce qui est hors du Cameroun est couvert, noms compris.
    layers.push({ id: 'hors', type: 'fill', source: 'hors', paint: { 'fill-color': c.hors, 'fill-antialias': false } }, { id: 'frontiere', type: 'line', source: 'hors', paint: { 'line-color': c.route, 'line-width': 2 } });
    return { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {
      osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, hors: { type: 'geojson', data: '/geo/hors-cameroun.json', tolerance: 0.2 },
      trajet: { type: 'geojson', data: (trajet && trajet.trajet) || vide }, reste: { type: 'geojson', data: (trajet && trajet.reste) || vide }, direct: { type: 'geojson', data: (trajet && trajet.direct) || vide } }, layers: layers };
  };

  // Pictogrammes dessinés ici : aucun fichier d'images à charger.
  var FOND = { 'i-bus': '#2f3fc4', 'i-hopital': '#c23d3d', 'i-pharmacie': '#2f8a55', 'i-parc': '#3b7a45', 'i-hotel': '#5b56b8', 'i-magasin': '#a8622a', 'i-essence': '#57555c', 'i-ecole': '#6b5a3c' };
  window.nsIcone = function (id) {
    if (id.indexOf('i-') !== 0) return null;
    var t = 48, k = document.createElement('canvas'); k.width = k.height = t; var x = k.getContext('2d'), fond = FOND[id] || '#6d4a2a', petit = id === 'i-point';
    x.fillStyle = fond; x.strokeStyle = '#d8d0c4'; x.lineWidth = 2; x.beginPath(); x.arc(24, 24, petit ? 9 : 21, 0, 7); x.fill(); x.stroke();
    x.fillStyle = x.strokeStyle = '#f3efea'; x.lineWidth = 3; x.lineCap = x.lineJoin = 'round';
    var r = function (a, b, l, h) { x.fillRect(a, b, l, h); }, trace = function (p) { x.beginPath(); p.forEach(function (q, i) { x[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); };
    if (id === 'i-mosquee') { x.beginPath(); x.arc(22, 24, 11, 0, 7); x.fill(); x.fillStyle = fond; x.beginPath(); x.arc(26.500, 24, 9, 0, 7); x.fill(); x.fillStyle = '#f3efea'; x.beginPath(); x.arc(31, 24, 2.500, 0, 7); x.fill(); }
    else if (id === 'i-eglise') { r(22, 11, 4, 26); r(15, 18, 18, 4); }
    else if (id === 'i-essence') { r(14, 13, 13, 22); x.fillStyle = fond; r(17, 16, 7, 6); trace([[29, 20], [33, 23], [33, 32], [29, 32]]); x.stroke(); }
    else if (id === 'i-bus') { r(13, 13, 22, 19); x.fillStyle = fond; r(16, 16, 16, 7); x.fillStyle = '#f3efea'; r(15, 32, 5, 4); r(28, 32, 5, 4); }
    else if (id === 'i-hopital') { r(15, 13, 4, 22); r(29, 13, 4, 22); r(17, 22, 14, 4); }
    else if (id === 'i-pharmacie') { r(21, 13, 6, 22); r(13, 21, 22, 6); }
    else if (id === 'i-ecole') { trace([[24, 14], [37, 21], [24, 28], [11, 21]]); x.fill(); trace([[16, 26], [16, 32], [32, 32], [32, 26]]); x.stroke(); }
    else if (id === 'i-magasin') { r(15, 20, 18, 15); x.beginPath(); x.arc(24, 20, 5, Math.PI, 0); x.stroke(); }
    else if (id === 'i-hotel') { r(12, 16, 3, 18); r(12, 26, 24, 5); r(33, 26, 3, 8); r(17, 21, 8, 4); }
    else if (id === 'i-parc') { x.beginPath(); x.arc(24, 20, 9, 0, 7); x.fill(); r(22, 26, 4, 11); }
    return { image: x.getImageData(0, 0, t, t), options: { pixelRatio: 2 } };
  };
})();
