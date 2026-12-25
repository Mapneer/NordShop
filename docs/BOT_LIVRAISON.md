# Bot Livraison (bot Telegram dédié aux livraisons)

## Bot unique : le bot Livraison fait aussi le travail de l'ancien bot commercial
Le bot Livraison (`bots/NordShop_Livraison/bot-livraison.js`) réunit désormais TOUT :
- **Commercial** : 💳 paiements à valider (boutons MTN MoMo / Orange Money / Refuser sous chaque preuve), 💰 encaissements à vérifier, 🧩 regroupements (Regrouper / Garder séparées).
- **Livraison** : 📦 préparation, 🚚 tableau des livraisons (départ, tournée, montant encaissé, clôture), 💸 argent à remettre à Ahidjo.
Le code commercial reste dans `netlify/functions/orders.js` (il partage les fonctions du site) ; le bot Livraison l'appelle. Les messages commerciaux (preuves de paiement, cartes de regroupement) partent avec le jeton du bot Livraison, donc leurs boutons reviennent à lui.

Parties de `TELEGRAM_EQUIPE` / `TELEGRAM_LIVRAISON_EQUIPE` : `paiements`, `encaissement`, `regroupement`, `preparation`, `livraisons`, `livraisons_toutes`, `tout`.
Commandes : `/menu`, `/paiement`, `/encaissement`, `/regroupements`, `/preparation`, `/livraisons`.

L'ancien webhook `/api/telegram` reste en place : tant que le bot Livraison est configuré, il répond seulement « ce bot a fusionné avec le bot Livraison ».

## Mémoire cache (site + bots)
Module partagé `lib/airtable-cache.js` : listes gardées 60 s (catalogue produits 5 min), fiches PRODUITS/CLIENTS 2 min, appels identiques simultanés regroupés, copie récente (≤ 10 min) servie si Airtable est indisponible, tout le cache vidé après chaque écriture. Les boutons « 🔄 Actualiser » forcent des données fraîches. `AIRTABLE_CACHE_TTL_S` règle la durée des listes, `AIRTABLE_CACHE_OFF=1` désactive le cache ; `/api/health` affiche ses compteurs (`cacheAirtable`).

## Installation
1. @BotFather → créer un nouveau bot, copier son jeton.
2. Variables du site (Render/Netlify/.env) :
   - `TELEGRAM_LIVRAISON_BOT_TOKEN` = jeton du bot ; `TELEGRAM_LIVRAISON_WEBHOOK_SECRET` = secret au choix (lettres, chiffres, _ et -).
   - Équipe : `TELEGRAM_LIVRAISON_EQUIPE` (sinon `TELEGRAM_EQUIPE` est relue ; parties utiles : `preparation`, `livraisons`, `livraisons_toutes`, `tout`) et `TELEGRAM_LIVREURS` inchangée.
   - Facultatif : `TELEGRAM_LIVRAISON_GROUP_ID` (groupe des livreurs), `DOCS_WAIT_MS`.
3. Webhook : `https://<site>/api/telegram-livraison` avec le secret (`setWebhook?url=…&secret_token=…`).
4. Chaque personne ouvre le bot Livraison et envoie `/start` (le propriétaire aussi : sinon le bot ne peut pas lui écrire).
5. `/api/health` affiche `livraisonBotConfigured`.

## Parties du bot commercial (`TELEGRAM_EQUIPE`)
`paiements`, `encaissement`, `regroupement`, `tout`. Les anciennes parties `preparation`, `livraisons`, `stock_bas`, `recherche`, `bilan` n'y ont plus d'effet.

## Boutons permanents et menu flottant
- **Boutons du bas (permanents)** : en conversation privée, le bot affiche un clavier « persistant » (il ne se replie pas). Envoie `/start` une fois pour l'activer ; il est aussi rétabli automatiquement dès que tu écris un texte libre ou après une saisie guidée (montant, commentaire, code de suppression).
- **Menu flottant** : le bouton « Menu » de Telegram, à gauche du champ de saisie, liste les commandes. Il est enregistré automatiquement au premier message reçu après chaque démarrage du site (`setMyCommands` + `setChatMenuButton`), rien à configurer.
- Les menus à boutons sous les messages (inline) restent disponibles.
- Limite de Telegram : l'utilisateur peut toujours replier le clavier avec l'icône en forme de carré dans le champ de saisie ; un bot ne peut pas l'en empêcher. Un seul `/start` le ré-affiche.

## Carte du jour (MAPS.ME)

Bouton « 🗺️ Carte du jour » : envoie un fichier KML des commandes « En préparation » et « En cours de livraison » ayant une position GPS (`lib/carte-livraisons.js`). Un livreur ne reçoit que les commandes dont la colonne « Responsable actuel » (COMMANDES) porte son nom. Les commandes sans position sont listées dans un message séparé.

## 🧭 Ma tournée et 👥 Répartir

- `lib/tournee.js` : regroupe par client et lieu, ordonne (plus proche voisin + 2-opt, à vol d'oiseau), partage par zone. `bots/NordShop_Livraison/tournee.js` : messages et boutons (`T:` tournée, `R:` répartition).
- **Répartir** (responsable) : cocher qui livre, les commandes sans « Responsable actuel » sont partagées et chaque livreur est prévenu. Ensuite, une commande passée « En préparation » va d'elle-même au livreur en activité le plus proche.
- **Ma carte KML** : ses clients dans MAPS.ME, avec les numéros de sa liste.
- **Ma tournée** : un client à la fois. L'afficher passe la commande « En cours de livraison » ; « Livré » puis « Oui » clôture au montant exact ; le suivant arrive tout seul. « Autre montant » garde la saisie habituelle.
- Une fiche regroupée reste « En cours de livraison » jusqu'à la clôture de sa dernière commande ; montants et écritures s'additionnent.

- Dans « 🚚 Livraisons », une fiche regroupée = une seule ligne, un seul départ et une seule saisie, pour la **somme** de ses commandes (`lireFicheRegroupee`, `fusionnerFiches`).
  Le montant reçu est partagé dans l'ordre (`partagerMontant`) : un paiement et une écriture par commande, un manque sur un seul paiement partiel.

## Fiche PDF au départ

Quand une livraison passe « En cours de livraison » (bouton 🚚, départ groupé ou « Ma tournée »), la fiche PDF arrive toute seule dans la discussion, avec le montant à encaisser. Une seule fiche par livraison regroupée. Le bouton « 📄 Fiche » permet de la redemander.
