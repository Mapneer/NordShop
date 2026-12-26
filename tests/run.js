'use strict';
// « npm test » : vérifie la syntaxe des fichiers, puis lance les tests.
// (Une seule longue commande avec des « && » dans package.json se bloquait sous Windows.)
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const FILES = [
  'server.js', 'lib/livreur.js', 'lib/itineraire.js', 'public/js/livreur.js', 'public/js/livreur-style.js', 'lib/livreur-demo.js', 'lib/pages.js', 'public/js/theme.js', 'lib/telegram-boutons.js', 'lib/negociation.js', 'lib/carte-livraisons.js', 'lib/tournee.js', 'bots/NordShop_Livraison/tournee.js',
  'netlify/functions/negociation.js', 'netlify/functions/orders.js', 'netlify/functions/documents.js',
  'netlify/functions/compta.js', 'netlify/functions/admin.js', 'netlify/functions/livraison.js', 'public/tournee-sw.js',
  'bots/NordShop_Compta/bot-comptable.js', 'bots/NordShop_Admin/bot-admin.js', 'bots/NordShop_Livraison/bot-livraison.js',
  'public/js/order.js', 'public/js/home-eshop.js', 'public/js/footer.js', 'public/js/header-pages.js',
  'public/js/action-grid.js', 'public/js/product.js', 'public/js/redesign.js', 'public/js/cart-negociation.js', 'public/js/negociation.js', 'public/js/negociations.js', 'public/js/offres.js'
];
const run = args => spawnSync(process.execPath, args, { cwd: path.join(__dirname, '..'), stdio: 'inherit' }).status === 0;

const bad = FILES.filter(file => !run(['--check', file]));
if (bad.length) { console.error('Erreur de syntaxe :', bad.join(', ')); process.exit(1); }
console.log(`Syntaxe correcte : ${FILES.length} fichiers.`);
// --test-force-exit : les bots gardent des minuteries actives après les tests.
process.exit(run(['--test', '--test-force-exit', '--test-timeout=30000', 'tests/corrections.test.js', 'tests/tournee.test.js', 'tests/offres.test.js', 'tests/preuve.test.js', 'tests/negociation-offres.test.js', 'tests/livreur.test.js']) ? 0 : 1);
