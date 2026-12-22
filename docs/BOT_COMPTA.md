# Bot comptable (deuxième bot Telegram)

Complémentaire au premier bot (commandes, paiements des frais de livraison, préparation, livraisons).
Le bot comptable **consulte et contrôle** la comptabilité d'Airtable et fait les écritures simples qui manquent. Il ne remplace pas le premier bot : la validation des preuves de paiement des frais de livraison reste dans le premier bot.

## Où il est branché

```
Telegram → https://<ton-site>/api/telegram-compta → netlify/functions/compta.js → bots/NordShop_Compta/bot-comptable.js → Airtable
```

| Fichier | Rôle |
|---|---|
| `bots/NordShop_Compta/bot-comptable.js` | Le bot (menus, anomalies, écritures, remises). |
| `netlify/functions/compta.js` | Point d'entrée du site (comme `orders.js` pour le premier bot). |
| `netlify.toml` | Redirection `/api/telegram-compta` (+ inclusion du dossier du bot dans la fonction). |
| `server.js` | Route `POST /api/telegram-compta` pour Render et le mode local. |
| `.env.example` | Variables du bot. |

`GET /api/health` affiche `comptaBotConfigured: true` quand les variables sont en place.

## Installation (une seule fois)

1. Dans Telegram, ouvre **@BotFather** → `/newbot` → crée un **deuxième** bot (ex. « NordShop Compta »). Copie son jeton.
2. Dans Render (Environment) — ou Netlify — ajoute :
   - `TELEGRAM_COMPTA_BOT_TOKEN` : le jeton du 2e bot ;
   - `TELEGRAM_COMPTA_WEBHOOK_SECRET` : un mot de passe long inventé (lettres, chiffres, `_` et `-` uniquement), différent de celui du premier bot ;
   - `COMPTA_EQUIPE` (facultatif) : `111111111:Ahidjo:valideur,222222222:Awa:lecture`.
   `AIRTABLE_TOKEN`, `AIRTABLE_BASE_ID` et `TELEGRAM_CHAT_ID` sont déjà là : le bot les réutilise (le propriétaire a tous les droits).
3. Déploie le site, puis déclare le webhook en ouvrant cette adresse dans le navigateur (remplace les deux valeurs) :

   `https://api.telegram.org/bot<JETON_BOT_COMPTA>/setWebhook?url=https://nordshop-k573.onrender.com/api/telegram-compta&secret_token=<SECRET>&allowed_updates=["message","callback_query"]`

   La réponse doit contenir `"ok":true`. Contrôle avec `…/bot<JETON>/getWebhookInfo` (pas d'erreur, `pending_update_count` à 0).
4. Ouvre le 2e bot dans Telegram et envoie `/start` : le menu apparaît.

## Rôles

- **Propriétaire** (`TELEGRAM_CHAT_ID`) : tous les droits.
- **valideur** : consulte, enregistre les écritures manquantes, valide, enregistre les remises.
- **lecture** : consulte seulement. Toute autre personne reçoit « Accès refusé ».

## Menu

💳 Paiements · 🧾 Factures · 📒 Journal financier · 🏦 Comptes & caisses · 💸 Remises & transferts · 🚨 Anomalies · ✅ À valider.

Garde-fous : chaque écriture porte une référence unique (`PAY-…`, `DEP-…`, `FOU-…`, `TRF-OUT/IN-…`) partagée avec le premier bot, un verrou empêche le double clic, et un second appui ne crée jamais de doublon. Une remise inférieure au montant attendu crée des écritures « À vérifier » qu'il faut valider à la main.

## Dépannage

- Le bot ne répond pas : `getWebhookInfo` (champ `last_error_message`) ; vérifier que le secret du webhook est identique à `TELEGRAM_COMPTA_WEBHOOK_SECRET`.
- Réponse 503 : `TELEGRAM_COMPTA_BOT_TOKEN` ou `TELEGRAM_COMPTA_WEBHOOK_SECRET` manquant. Réponse 403 : secret différent.
- « Erreur Airtable » : le jeton `AIRTABLE_TOKEN` doit avoir accès en lecture/écriture à toutes les tables comptables de la base (paiements, livraisons, journal, comptes, dépenses, règlements fournisseurs, rapprochements).


## Menu « style NordShop accounting » (boutons ajoutés)

Lecture (tout le monde) : 💰 Solde · 🧾 Bilan · 📚 Historique · 📅 Ce mois · 👥 Associés · 🕒 Activité · 📤 Export (CSV du journal).

Saisie (valideurs uniquement) : 🛒 Achat · 💵 Vente · 🧰 Dépense · 🏛️ Sortie de caisse · ↩️ Annuler une opération.
Le bot demande « montant + libellé » (ex. `25000 Awa`), puis le compte. Chaque saisie crée la fiche d'origine
(PAIEMENTS, DÉPENSES ou PAIEMENTS FOURNISSEURS + ACHATS) avec « Écriture journal créée ? » déjà cochée, puis l'écriture
du JOURNAL FINANCIER : les automatisations Airtable ne créent donc pas de doublon. Une sortie est refusée si le solde du
compte est insuffisant. « Annuler » passe l'écriture et son origine à « Annulé » (rien n'est supprimé).

Pas encore faits (aucune table Airtable correspondante) : Créances, Crédit client, Créance payée, Clôturer le cycle,
Associé (+), Départ (−), Taux, Arrondi, Capital.

## Boutons permanents et menu flottant
- **Boutons du bas (permanents)** : en conversation privée, le bot affiche un clavier « persistant » (il ne se replie pas). Envoie `/start` une fois pour l'activer ; il est aussi rétabli automatiquement dès que tu écris un texte libre ou après une saisie guidée (montant, commentaire, code de suppression).
- **Menu flottant** : le bouton « Menu » de Telegram, à gauche du champ de saisie, liste les commandes. Il est enregistré automatiquement au premier message reçu après chaque démarrage du site (`setMyCommands` + `setChatMenuButton`), rien à configurer.
- Les menus à boutons sous les messages (inline) restent disponibles.
- Limite de Telegram : l'utilisateur peut toujours replier le clavier avec l'icône en forme de carré dans le champ de saisie ; un bot ne peut pas l'en empêcher. Un seul `/start` le ré-affiche.
