'use strict';

// Point d'entrée du site pour le bot comptable (deuxième bot Telegram).
// Webhook : POST /api/telegram-compta (voir netlify.toml et server.js).
// La logique vit dans bots/NordShop_Compta/bot-comptable.js ; ce fichier ne fait que la brancher sur le site,
// comme orders.js le fait pour le premier bot.
const bot = require('../../bots/NordShop_Compta/bot-comptable.js');

exports.handler = event => bot.handler(event);
