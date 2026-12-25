# Négociation de prix — mode d'emploi

Le client négocie depuis le site (bouton **Négocier**). L'équipe **répond depuis la page `/negociations`** ; Telegram sert
uniquement d'**alerte** avec un lien vers cette page.

## 1. Variables à ajouter (Netlify → Site configuration → Environment variables, ou `.env`)

| Variable | Obligatoire | Rôle |
|---|---|---|
| `NEGO_ADMIN_PASSWORD` | **oui** | Mot de passe de la page `/negociations`. Sans elle, la page reste fermée (503). |
| `AIRTABLE_BASE_ID` | non : sinon la base NordShop de `lib/airtable-base.js` | Doit être la base qui contient les tables **NÉGOCIATIONS** et **MESSAGES DE NÉGOCIATION** (voir §2). |
| `SITE_URL` | recommandé | Adresse publique du site (https) : sert au lien « Ouvrir et répondre » de l'alerte Telegram. |
| `NEGO_SESSION_SECRET` | non | Secret de signature des connexions équipe (par défaut dérivé du mot de passe). |
| `NEGO_OFFER_HOURS` | non | Durée de validité d'un prix accepté (défaut : 12). |
| `TELEGRAM_TOPICS` | non | Ajouter `negociations:ID_DU_SUJET` pour envoyer les alertes dans un sujet précis du groupe. |

L'alerte réutilise les variables Telegram déjà présentes (`TELEGRAM_BOT_TOKEN` ou le bot unifié, `TELEGRAM_GROUP_ID` / `TELEGRAM_CHAT_ID`).
Le jeton Airtable (`AIRTABLE_TOKEN`) doit avoir `data.records:read` et `data.records:write` et couvrir la base.

## 2. Tables Airtable (créées dans la base « Boutique — Gestion intégrale »)

* **PRODUITS** : champ `Prix plancher (FCFA)`.
* **NÉGOCIATIONS** (une ligne par discussion) : `Référence négociation`, `Fil (identifiant)`, `Prénom du client`, `Produit concerné`,
  `Produit consulté (texte)`, `Prix affiché (FCFA)`, `Prix proposé (FCFA)`, `Prix accepté (FCFA)`, `Statut`, `Pris en charge par`,
  `Client lié`, `Commande liée`, `Code offre`, `Offre valable jusqu'au`, `Notes internes` + champs calculés.
* **MESSAGES DE NÉGOCIATION** (une ligne par message) : `Référence message`, `Négociation liée`, `Auteur`, `Message`, `Envoyé le`,
  `Identifiant message (site)`, `Rédigé par`, `ID message Telegram`, `Notifié Telegram ?`, `Type de message`, `Prix du message (FCFA)`,
  `Code offre du message`, `Validité de l'offre (message)`, `Produit de l'offre`, `SKU de l'offre`, `Fil (Lookup)`.

Le code désigne ces tables et champs par leur **nom exact**. Si tu les renommes, adapte les constantes `N`, `M`, `P` en haut de `lib/negociation.js`.

## 3. Déroulement

1. Le client écrit → message enregistré (MESSAGES, `Auteur` = Client), discussion créée ou mise à jour (NÉGOCIATIONS), **alerte Telegram**.
   Le prix cité dans le message est lu automatiquement (`Prix proposé (FCFA)`).
2. L'équipe ouvre `/negociations` : liste triée par activité, conversation, réponse libre, **Contre-offre**, **Accepter**, **Refuser**.
3. **Prix plancher** : si le prix proposé est sous `Prix plancher (FCFA)`, l'alerte part quand même et on peut répondre, mais
   **le serveur refuse d'accepter** ce prix (même si la page est contournée). Le plancher n'est jamais montré au client.
4. **Accepter** → `Statut` = Acceptée, `Prix accepté (FCFA)`, `Code offre` (usage unique) et `Offre valable jusqu'au` ; le client voit
   « Commander à ce prix » (1 unité).
5. **Commande** : le panier envoie le code ; `netlify/functions/orders.js` le **vérifie dans Airtable** (statut, validité, usage unique,
   même produit, au-dessus du plancher). Le prix de la ligne devient le prix négocié ; `Commande liée` et `Client lié` sont remplis.
   Les unités en plus sont vendues au prix normal. Un prix venant du navigateur n'est jamais cru.
6. Une offre non utilisée passe à `Expirée` (affichage immédiat, enregistrement dans Airtable à l'ouverture de la liste).

## 4. Consommation de requêtes Airtable (important)

Aucune minuterie : le site n'interroge Airtable que **sur sollicitation**. Client : à l'ouverture de la discussion, au retour sur l'onglet,
avec le bouton ↻ et après l'envoi d'un message. Page équipe : à l'ouverture, avec ↻, après une action, et au retour sur l'onglet si la
dernière lecture date de plus de 2 minutes (`STALE_MS` dans `public/js/negociations.js`). Les nouveaux messages clients sont signalés par Telegram.

## 5. Premier essai (liste de contrôle)

1. Définir `NEGO_ADMIN_PASSWORD` et vérifier `AIRTABLE_BASE_ID`, redéployer / redémarrer.
2. Ouvrir `/negociations` : se connecter (prénom écrit comme dans ASSOCIÉS pour lier `Pris en charge par` / `Rédigé par`).
3. Sur le site, ouvrir **Négocier**, écrire « Je propose 4000 FCFA » : une ligne apparaît dans NÉGOCIATIONS et MESSAGES, l'alerte Telegram arrive.
4. Dans la page équipe : répondre, faire une contre-offre, accepter un prix **au-dessus** du plancher ; essayer **sous** le plancher (bouton bloqué).
5. Côté client : « Commander à ce prix » → le panier affiche « Prix négocié » ; passer la commande ; vérifier `Commande liée` dans NÉGOCIATIONS.

## 6. Fichiers

Nouveaux : `lib/negociation.js`, `netlify/functions/negociation.js`, `public/negociations.html`, `public/css/negociations.css`,
`public/js/negociations.js`, `docs/NEGOCIATION.md`.
Modifiés : `netlify/functions/orders.js` (prix négocié vérifié), `server.js` (routes), `package.json` (contrôle de syntaxe),
`public/js/negociation.js`, `public/css/negociation.css`, `public/js/order.js`, `public/js/product-cart.js`, pages HTML (numéros de version).

## 7. Règle : pas de négociation sans produit

- Le bouton « Négocier » n'ouvre une discussion que sur une **fiche produit** (la page expose `window.nsProduct`). Ailleurs (accueil, suivi),
  une fenêtre invite à choisir un produit.
- Le site envoie `productId` (ou `sku`) ; le serveur refuse (422, code `product-required`) tout message dont le produit n'est pas reconnu.
  Le produit n'est plus deviné d'après le texte du client.
- **Un fil par navigateur ET par produit** : la colonne « Fil (identifiant) » contient `<navigateur>_<recProduit>`.
- Anciens fils (clé = navigateur seul) : réutilisés si le client écrit à nouveau sur le même produit (ou si le fil n'avait aucun produit) ;
  sinon un nouveau fil est créé. Sur `/negociations`, un fil sans produit porte le badge « À rattacher à un produit » et le bouton
  « Rattacher le produit » (action `link`) ; la contre-offre et l'acceptation sont bloquées tant qu'il n'est pas rattaché.
- Une proposition égale ou supérieure au prix affiché n'est pas enregistrée comme proposition.
- Suivi dans Airtable : créer une vue de NÉGOCIATIONS filtrée sur « Produit concerné » vide (doit rester vide pour les nouveaux fils).

## 8. Règle : tous les prix ne sont pas négociables

- Un produit n'est **négociable que si « Prix plancher (FCFA) » est rempli** dans PRODUITS. Sans plancher = prix fixe.
- Volet « Mes négociations » : discussions déjà lancées + bouton **+ Ajouter** → **recherche** d'un article dans toute la boutique
  (pas de liste par catégories : le client ne sait pas à l'avance ce qui est négociable). Une fois l'article choisi, le site demande au
  serveur (`GET /api/negociation?negotiable=recXXXX`, réponse oui/non) ; si non : « Le prix de cet article est fixe ».
- Le serveur refuse aussi tout message sur un article à prix fixe (422, code `not-negotiable`). Le plancher n'est jamais envoyé au client.

- **Un article concerné par une offre en cours n'est pas négociable** (prix réduit, Black Friday, vente flash, lot, livraison offerte sur cet article) :
  422, code `on-offer`. Dans un « Panier entier », il garde son prix d'offre et seuls les autres articles baissent. Il redevient négociable à la fin
  de l'offre. Un prix accepté avant le début de l'offre reste valable jusqu'à son échéance ; le client paie le moins cher des deux.

## 9. Synchronisation, panier et journal de diagnostic (v10)

**Le serveur est la source de vérité.** Le navigateur ne garde qu'un cache : au chargement de la page (une fois toutes les 5 min par onglet), à l'ouverture de
« Mes négociations » / d'une discussion et au retour sur l'onglet, le site appelle `GET /api/negociation?sync=1&thread=ID` (2 requêtes Airtable) et fusionne
l'historique complet (messages client **et** équipe, dédoublonnés par `id`) avec le stockage local. Les messages « Non envoyé » ne sont jamais supprimés ;
renvoyer un message utilise le même `id` (aucun doublon). Une pastille « Réponse » apparaît dans « Mes négociations » et sur l'onglet Négocier (classe `nm-reply` sur `<body>`).

* **Limite connue** : le seul lien entre un navigateur et ses discussions est l'identifiant de fil (`ns_nego_thread_v1`, doublé d'un cookie de secours). Si le client
  vide *toutes* les données du site (ou change d'appareil), cet identifiant est perdu : les discussions existent toujours dans Airtable et l'équipe les voit, mais le client
  repart d'une page blanche. Seule une identification du client (téléphone, compte) pourrait y remédier.
* **Panier** : « Mes négociations » propose **Ajouter au panier** (offre valable) ; la ligne du panier (accueil et fiches produit) affiche le badge « Négocié », le compte à
  rebours et « Voir la discussion » ; à l'expiration elle devient « Offre expirée » (prix normal, bouton « Renégocier ») ; la fiche produit affiche le bandeau « Ton prix négocié ».
  Après commande, la discussion passe à « Commandée ✓ » (champ `Commande liée`, exposé par `sync` sans donnée sensible).
* **Page équipe** : la liste charge **toutes** les discussions (l'ancienne version s'arrêtait aux 100 plus anciennes) ; « À traiter » regroupe tout fil dont le dernier message est du client,
  même si l'offre est déjà acceptée ; l'actualisation reprend dès qu'on touche l'écran ou qu'on revient sur l'onglet.
* **Journal** : lignes `[NEGO] …` dans la console du serveur (fil, produit, nombre de messages client/équipe). Les couper : variable `NEGO_DEBUG=0`.
* Fichiers modifiés : `lib/negociation.js`, `netlify/functions/negociation.js`, `public/js/negociation.js`, `public/js/negociations.js`, `public/js/order.js`,
  `public/js/product-cart.js`, `public/css/negociation.css`, `public/index.html`, `public/suivi.html`, `public/produit/dynamique.html`, `public/negociations.html`.

## Suppression d'une discussion

* **Équipe** (`/negociations`) : icône 🗑 dans l'en-tête de la conversation → confirmation → la discussion **et tous ses messages** sont supprimés d'Airtable
  (tables NÉGOCIATIONS et MESSAGES DE NÉGOCIATION, par lots de 10). Une offre en cours est annulée ; une commande liée n'est pas supprimée (seule la négociation l'est).
  Le client la voit disparaître à sa prochaine ouverture de « Mes négociations » (jamais s'il a un message en cours d'envoi, « Non envoyé » ou écrit il y a moins de 2 min).
* **Client** : icône 🗑 dans le chat et lien « Supprimer » dans « Mes négociations » → confirmation → suppression **côté serveur puis côté navigateur** (messages, index, pastille,
  offre du panier). Si le serveur est injoignable, rien n'est supprimé et un message l'explique. **Refusée (409) si une commande est liée** : le bouton n'est alors pas proposé,
  l'historique de la commande est conservé.
* API : `POST /api/negociation { action: 'delete', thread, productId }` (le secret est l'identifiant du navigateur + le produit) ;
  `POST /api/negociation-admin { action: 'delete', id }` (session équipe).

## Dépannage : liste équipe sans aperçu (« Aucun message »)

Cause corrigée (décembre 2026) : le tri des messages était envoyé à Airtable sous une forme invalide (`sort=[object Object]`) ; Airtable refusait, l'erreur était avalée et la liste équipe
n'affichait aucun dernier message (ni compteur, ni ordre par activité). Le tri est maintenant envoyé sous la forme `sort[0][field]=Envoyé le&sort[0][direction]=desc`.
Si le problème revient, la console du serveur contient `[NEGO] Derniers messages illisibles (liste équipe sans aperçu) : …` avec la cause exacte.

## 10. Deux types de négociation : « Par article » et « Panier entier » (v11)

Chaque discussion a un **type**, toujours visible côté équipe (page `/negociations`, alerte Telegram, colonne **« Type de négociation »** de NÉGOCIATIONS, calculée d'après « Fil (identifiant) ») :

| | Par article | Panier entier |
|---|---|---|
| Clé « Fil (identifiant) » | `<navigateur>_<recProduit>` | `<navigateur>_G<empreinte>` (l'empreinte vient du contenu du panier : mêmes articles + mêmes quantités = même discussion) |
| Où le client l'ouvre | fiche produit, ou « Négocier le prix » → un article | « Négocier le prix » dans le panier (accueil ET fiches produit) → **Tout le panier** |
| Prix proposé / accepté | prix d'**1 unité** de l'article (les autres unités au prix normal) | **total** du panier |
| Plancher | « Prix plancher (FCFA) » du produit | **Plancher du panier** = Σ (plancher × quantité) des articles négociables + prix normal des articles à prix fixe |
| Colonnes remplies | Produit concerné (1 produit), Prix affiché | Produit concerné (**tous** les produits du panier), Prix affiché (= total normal), **Détail du panier**, **Panier négocié (données)** (JSON `{lines:[{p,q}]}`), **Plancher du panier (FCFA)** |

**Côté équipe** : la liste porte le badge de type (« Panier entier » / « Par article ») ; la conversation d'un panier affiche le contenu ligne par ligne (quantité, prix unitaire, sous-total, plancher, 🔒 = prix fixe), le total normal et le plancher du panier. « Contre-offre » et « Accepter » portent sur le **total** ; le serveur refuse un total sous le plancher du panier ou ≥ au total normal (relus à neuf dans PRODUITS à chaque acceptation).

**Lien avec la commande** (les deux types) :
1. L'acceptation crée un code `NG…` (usage unique, 12 h) et le client voit « Ajouter au panier » / « Commander à ce prix ».
2. Par article : la ligne est vendue au prix négocié (« Prix unitaire vendu »). Panier entier : le panier est remis **à l'identique** (articles et quantités), le prix global est gardé dans `ns_cart_offer_v1` (js/basket-offer.js) ; si le client modifie le panier, l'encart passe à « Panier modifié » (prix normal) avec un bouton « Renégocier le panier ».
3. À la commande, `orders.js` envoie `basketOffer` (code global) **ou** `offer` par article — jamais les deux (422). Le serveur vérifie : statut Acceptée, non expiré, non utilisé, **contenu identique**, total ≥ plancher du panier. Aucun prix venant du navigateur n'est cru.
4. Panier entier : la remise (total normal − prix accepté) est répartie sur les lignes **au prorata de leur marge de manœuvre** (prix − plancher) et écrite dans **« Remise ligne (FCFA) »** de LIGNES DE COMMANDE : un article à prix fixe ne baisse jamais, aucune ligne ne passe sous son plancher, la somme est exacte au franc. Total ligne = quantité × prix − remise, le total de la commande, la facture et le suivi en tiennent compte.
5. Traçabilité : `Commande liée` et `Client lié` de NÉGOCIATIONS sont remplis ; la commande reçoit dans **COMMANDES → Notes** une ligne « Négociation panier entier NEG-… : total X négocié à Y (remise Z) » (ou « Négociation par article NEG-… »), et son champ « NÉGOCIATIONS » liste la discussion.

API : `POST /api/negociation { thread, basket:[{productId,sku,name,qty}], basketId, text, id }` (panier entier) ; `GET /api/negociation?negotiable=recA,recB,…` (au moins un article négociable ?). Les prix planchers ne sont jamais envoyés au client.

Fichiers de cette version : `lib/negociation.js`, `netlify/functions/negociation.js`, `netlify/functions/orders.js`, `public/js/basket-offer.js` (nouveau), `public/js/negociation.js`, `public/js/cart-negociation.js`, `public/js/order.js`, `public/js/product-cart.js`, `public/js/negociations.js`, `public/css/negociation.css`, `public/css/negociations.css`, `public/index.html`, `public/suivi.html`, `public/produit/dynamique.html`, `public/negociations.html`.
