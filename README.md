# NordShop v12.1.1

Boutique en ligne connectée à Airtable, hébergée sur Render : https://nordshop-h4db.onrender.com

## Circuit d'une commande

1. **Site** : le client commande. Le serveur crée la fiche COMMANDES, ses LIGNES DE COMMANDE, le CLIENT et le
   PAIEMENT des frais de livraison (preuve « À vérifier »).
2. **Bot Livraison (Telegram)** : l'équipe valide la preuve (MTN MoMo / Orange Money) ou la refuse.
   À la validation, le bot écrit lui-même l'écriture du JOURNAL FINANCIER, confirme la commande si le stock suffit,
   met à jour « Statut paiement » et horodate « Confirmée le ».
3. **Fiche LIVRAISONS ou demande de regroupement** (bot) : si une fiche « En attente » existe déjà pour le même
   client, le même jour, le même téléphone et une position GPS à moins de 300 m (ou la même adresse sans GPS), le bot
   crée une demande dans DEMANDES DE REGROUPEMENT et envoie la carte « Regrouper / Garder séparées » au propriétaire.
   La décision appartient au propriétaire et aux membres qui ont le droit `regroupement` (ou `tout`). Sinon, le bot
   crée une fiche LIVRAISONS séparée.
4. **Documents** : le site génère la facture et la fiche de livraison en PDF et les range dans LIVRAISONS.
5. **E-mail** : le site appelle le scénario Make « NordShop – Notifications e-mail commandes »
   (`action` = `confirmed`, `refuse` ou `documents_error`). Make sert uniquement aux e-mails.
6. **Préparation → départ → livré** (bot Livraison) : statuts de COMMANDES et LIVRAISONS, horodatage
   « En préparation le », « En livraison le » et « Livrée le » pour la frise de suivi du client, saisie du montant
   encaissé, paiement COD et journal.
7. **Argent remis à Ahidjo** : écritures de transfert, puis contrôle dans le bot Comptable.

Le stock se calcule par formules dans PRODUITS (stock initial + mouvements validés − ventes terminées − réservations).

### Automatisations Airtable

À allumer dans Airtable (onglet Automatisations) :

- **Retours stock** : remise en stock des quantités revendables retournées.
- **Entrée stock achats** : entrée en stock à la réception approuvée d'une ligne d'achat.

Les autres automatisations (Créer livraison, journaux, comptes, statut de paiement, réception) ont été supprimées :
le bot crée les fiches LIVRAISONS et les demandes de regroupement, et écrit les journaux. N'en recréez pas
d'équivalent, sinon les fiches et les demandes seraient créées en double.

## Structure

- `public/` : pages du site (index, produit, suivi, mon espace, négociations, blog), `css/`, `js/`
- `server.js` : serveur Express (Render) et routes `/api/*`
- `netlify/functions/` : code serveur appelé par `server.js` (le nom du dossier est historique)
  - `orders.js` : catalogue, commandes, suivi, recherche, validation des paiements, appel de Make
  - `documents.js`, `documents-logo.js` : facture et fiche de livraison PDF
  - `negociation.js` : négociation de prix (site et page `/negociations`)
  - `livraison.js`, `compta.js`, `admin.js` : points d'entrée des trois bots Telegram
- `bots/` : bot Livraison (paiements, regroupements, préparation, livraisons), bot Comptable, bot Admin
- `lib/` : base Airtable unique (`airtable-base.js`), cache, négociation, référencement (`seo.js`)
- `docs/` : guides d'installation des bots, négociation, factures, recherche
- `.env.example` : liste des variables (copier en `.env` en local, ne jamais partager les valeurs)

## Variables d'environnement

Toutes les variables sont listées dans `.env.example`. Sur Render : Service NordShop → Environment.
Les plus importantes : `AIRTABLE_TOKEN`, `SITE_URL`, `TELEGRAM_CHAT_ID`, les jetons des bots,
`MAKE_ORDER_WEBHOOK_URL` (adresse du webhook du scénario « Notifications e-mail commandes ») et `MAKE_WEBHOOK_TOKEN`.

## Lancer en local

1. `npm install`
2. Copier `.env.example` vers `.env` et remplir les valeurs
3. `npm start` puis ouvrir http://localhost:3000
4. Vérifier http://localhost:3000/api/health
5. `npm test` vérifie la syntaxe de tous les fichiers serveur

## Frais de livraison et documents PDF

Les frais de livraison sont calculés dans Airtable (formule « Frais livraison (FCFA) » de COMMANDES) : 500 FCFA,
ou 0 si « Livraison offerte ? » est cochée. La facture et la fiche de livraison relisent ces valeurs ; la fiche affiche
les frais séparément du montant à encaisser. Quand un paiement est validé, le bot met lui-même la facture à jour
(« PAYÉE » si tout est réglé). Le déclencheur `POST /api/documents` (action `refreshClientPayment`,
jeton `AIRTABLE_WEBHOOK_TOKEN`) reste disponible pour régénérer les PDF à la demande.

## Suivi des commandes regroupées

Lorsque plusieurs commandes d'un même client sont reliées à la même fiche LIVRAISONS, la page de suivi les présente
comme une seule livraison : références réunies, articles et total cumulés, statut commun, et liens vers la fiche
de livraison et la facture regroupées. Les commandes restent distinctes dans Airtable.

## Bot Livraison : /livraisons (tournée en une fois)

Un seul message liste :

- **📦 À envoyer** : commandes « En préparation » dont la fiche LIVRAISONS est « En attente ». Chaque ligne a une
  case (☐/☑) et un bouton « 🚚 Partir » ; dès qu'une case est cochée, « 🚚 Partir avec N commande(s) » apparaît.
- **🚚 En cours de livraison** : fiches « En cours de livraison », avec « ✅ Livré ».
- **🔄 Actualiser** relit Airtable.

Garde-fous : « Partir » seulement si la commande est « En préparation » ET la fiche « En attente » ; « Livré »
seulement si la fiche est « En cours de livraison » ; un double clic ne change rien. Affichage limité à 20 + 20 lignes.

## Équipe Telegram et /menu

- `/menu` affiche seulement les parties attribuées à la personne (paiements, encaissements à vérifier,
  regroupements, préparation, livraisons, stock bas, recherche produit, bilan).
- Les droits sont attribués dans `TELEGRAM_EQUIPE` / `TELEGRAM_LIVRAISON_EQUIPE` : `paiements`, `encaissement`,
  `regroupement`, `preparation`, `livraisons`, `livraisons_toutes`, `stock_bas`, `recherche`, `bilan`, `tout`.
  Le contrôle se fait sur l'identifiant de la personne qui clique.
- Groupe : ajouter le bot, désactiver son mode confidentialité dans @BotFather (`/setprivacy` → Disable),
  renseigner `TELEGRAM_GROUP_ID` (ou `TELEGRAM_LIVRAISON_GROUP_ID`) ; `TELEGRAM_TOPICS` range les notifications par sujet.
- `/id` (en privé) donne l'identifiant d'un membre ; `/groupe` (dans le groupe) donne le numéro du groupe.
- Le propriétaire (`TELEGRAM_CHAT_ID`) garde tous les droits.
- **Stock bas** : produits actifs dont le stock net est inférieur ou égal à `TELEGRAM_LOW_STOCK_THRESHOLD` (5 par défaut).

Guides détaillés : `docs/BOT_LIVRAISON.md`, `docs/BOT_COMPTA.md`, `docs/BOT_ADMIN.md`, `docs/NEGOCIATION.md`.
