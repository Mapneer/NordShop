'use strict';

// Point d'entrée du site pour le bot Livraison (bot Telegram dédié uniquement aux livraisons).
// Webhook : POST /api/telegram-livraison (voir netlify.toml et server.js).
// La logique vit dans bots/NordShop_Livraison/bot-livraison.js ; ce fichier ne fait que la brancher sur le site.
const bot = require('../../bots/NordShop_Livraison/bot-livraison.js');

exports.handler = event => bot.handler(event);
