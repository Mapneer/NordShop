'use strict';

// Point d'entrée du site pour le bot admin (troisième bot Telegram).
// Webhook : POST /api/telegram-admin (route déclarée dans server.js).
// La logique vit dans bots/NordShop_Admin/bot-admin.js ; ce fichier ne fait que la brancher sur le site.
const bot = require('../../bots/NordShop_Admin/bot-admin.js');

exports.handler = event => bot.handler(event);
