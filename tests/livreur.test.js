'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
delete process.env.ORS_API_KEY;
const { decouper, itineraire } = require('../lib/itineraire');
const ligne = [[13, 9], [13.01, 9], [13.02, 9], [13.02, 9.01]];
const m = 0.01 * 111195;

test('Itinéraire : le tracé est coupé à chaque client, sans trou', () => {
  const l = decouper(ligne, [{ m: 2 * m * Math.cos(9 * Math.PI / 180), s: 100 }, { m, s: 60 }]);
  assert.deepStrictEqual(l.map(x => x.line), [ligne.slice(0, 3), ligne.slice(2)]);
  assert.deepStrictEqual(l.map(x => x.s), [100, 60]);
});
test('Itinéraire : même demande gardée en mémoire, panne = pas de trajet', async t => {
  let n = 0; let panne = false; t.mock.method(console, 'warn', () => {});
  t.mock.method(global, 'fetch', async () => { n += 1; if (panne) throw new Error('coupure'); return { ok: true, json: async () => ({ routes: [{ geometry: { coordinates: ligne }, legs: [{ distance: 3000, duration: 200 }] }] }) }; });
  assert.strictEqual((await itineraire([[13, 9], [13.02, 9.01]]))[0].m, 3000);
  await itineraire([[13, 9], [13.02, 9.01]]); assert.strictEqual(n, 1);
  panne = true; assert.strictEqual(await itineraire([[13, 9], [13.5, 9.5]]), null);
});
