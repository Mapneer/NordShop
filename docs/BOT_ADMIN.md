# Bot admin (troisième bot Telegram)

Supervision stratégique de la base RTB. Il ne remplace ni le bot Commercial ni le bot Compta : il **lit tout**, **tranche quelques exceptions**, **exporte** et **vide** les données.

```
Telegram → https://<ton-site>/api/telegram-admin → netlify/functions/admin.js → bots/NordShop_Admin/bot-admin.js → Airtable
```

## Fichiers

| Fichier | Statut |
|---|---|
| `bots/NordShop_Admin/bot-admin.js` | nouveau (le bot) |
| `netlify/functions/admin.js` | nouveau (point d'entrée) |
| `server.js` | modifié : route `POST /api/telegram-admin`, `adminBotConfigured` dans `/api/health` |
| `netlify.toml` | modifié : redirection `/api/telegram-admin` + dossier du bot inclus |
| `package.json` | modifié : `npm test` vérifie aussi le bot admin |

## Variables d'environnement (Render / Netlify / .env — jamais dans le code)

| Variable | Rôle |
|---|---|
| `TELEGRAM_ADMIN_BOT_TOKEN` | jeton du 3e bot (BotFather → `/newbot`) |
| `TELEGRAM_ADMIN_WEBHOOK_SECRET` | secret du webhook : lettres, chiffres, `_` et `-` (différent des deux autres bots) |
| `TELEGRAM_CHAT_ID` | propriétaire (déjà présent) : seul à pouvoir exporter et vider |
| `ADMIN_EQUIPE` | facultatif : `111111111:Salim:admin,222222222:Noura:lecture` |
| `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID` | déjà présents |

Droits du jeton Airtable : `data.records:read` + `data.records:write` (décisions et suppression) ; `schema.bases:read` facultatif (ordre des colonnes d'export, tables ajoutées plus tard, `_structure.json`).

## Installation

1. Créer le bot dans @BotFather, ajouter les deux variables `TELEGRAM_ADMIN_…`, déployer.
2. Déclarer le webhook (remplacer les deux valeurs) :
   `https://api.telegram.org/bot<JETON>/setWebhook?url=https://<ton-site>/api/telegram-admin&secret_token=<SECRET>&allowed_updates=["message","callback_query"]`
3. Contrôler : réponse `"ok":true`, et `GET /api/health` → `adminBotConfigured: true`. Envoyer `/start` au bot.

## Menu

- **Lecture** (tous) : 📊 Vue d'ensemble · 💰 Trésorerie · 🚨 Alertes & anomalies · 📦 Stock & achats · 📈 Performance · 🔎 Demande du marché · 🗺️ Roadmap produits · 👥 Équipe & droits.
- **🛠️ Décisions** (admin + propriétaire) — chaque bouton ne modifie qu'un champ :

| Bouton | Table › champ modifié |
|---|---|
| Réassigner une commande | COMMANDES › `Responsable actuel` |
| Publier / archiver un produit | PRODUITS › `Statut de publication` |
| Classer un mot-clé | MOTS-CLÉS REGROUPÉS › `Statut` |
| Faire avancer la roadmap | ROADMAP PRODUITS › `Étape roadmap` |
| Clôturer une alerte | ALERTES › `Statut` = Résolue |

- **📤 Exporter** (propriétaire, conversation privée) : une table → CSV ; un groupe ou toute la base → ZIP de CSV (+ `_resume.txt`, `_structure.json`). CSV : séparateur `;`, UTF-8, ouvrable dans Excel ; les champs liés contiennent des identifiants `recXXXX`, les pièces jointes des liens temporaires.
- **🗑️ Vider les données** (propriétaire, conversation privée) :
  - périmètres : une table, un groupe (Ventes, Finance, Stock & achats, Recherches du site, Référentiels), **Données de test** (tout sauf référentiels : PRODUITS, COMPTES, ASSOCIÉS, ROADMAP PRODUITS), ou **toute la base** ;
  - supprime **uniquement les enregistrements** : tables, champs, formules, rollups, vues, automatisations et interfaces ne sont pas touchés ;
  - étapes obligatoires : comptage par table → **sauvegarde ZIP envoyée automatiquement** (suppression refusée si elle échoue ou dépasse 50 Mo) → réponse exacte `SUPPRIMER <code à 6 chiffres>` (valable 15 min, lié au périmètre et à ta personne) ;
  - si un lot échoue (panne Airtable), le bot réessaie ; relancer la suppression reprend là où elle s'est arrêtée.

## À savoir

- Hébergement : sur **Render / en local**, les travaux longs (export, suppression) continuent après la réponse à Telegram. Sur **Netlify**, la fonction est limitée en durée : préférer Render pour de gros volumes.
- Suppression ≈ 40 enregistrements/seconde (limite Airtable : 5 requêtes/s). Mettre en pause les scénarios Make et le site pendant une suppression : une commande reçue entre-temps serait recréée ou supprimée.
- Un export contient des données clients (noms, téléphones, adresses) : le garder en lieu sûr.

## Boutons permanents et menu flottant
- **Boutons du bas (permanents)** : en conversation privée, le bot affiche un clavier « persistant » (il ne se replie pas). Envoie `/start` une fois pour l'activer ; il est aussi rétabli automatiquement dès que tu écris un texte libre ou après une saisie guidée (montant, commentaire, code de suppression).
- **Menu flottant** : le bouton « Menu » de Telegram, à gauche du champ de saisie, liste les commandes. Il est enregistré automatiquement au premier message reçu après chaque démarrage du site (`setMyCommands` + `setChatMenuButton`), rien à configurer.
- Les menus à boutons sous les messages (inline) restent disponibles.
- Limite de Telegram : l'utilisateur peut toujours replier le clavier avec l'icône en forme de carré dans le champ de saisie ; un bot ne peut pas l'en empêcher. Un seul `/start` le ré-affiche.
