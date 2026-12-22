# NordShop v12.1.1

Boutique en ligne (site statique + fonctions Netlify) connectée à Airtable.

## Structure

- `public/` : site (index.html, suivi.html, produit/dynamique.html, css/, js/)
- `netlify/functions/orders.js` : catalogue, commandes, suivi, recherche, Telegram
- `netlify/functions/documents.js` et `documents-logo.js` : factures et fiches de livraison PDF
- `netlify.toml` : publication et redirections `/api/*`
- `server.js` : serveur local Express (même comportement que Netlify)
- `docs/` : guides factures/fiches et recherche intelligente Airtable
- `.env.example` : modèle de configuration (copier en `.env`, ne jamais partager)


## Bot comptable (deuxième bot Telegram)

Le bot comptable (`bots/NordShop_Compta/bot-comptable.js`) est branché sur le site comme le premier bot : le webhook Telegram appelle `POST /api/telegram-compta` (fonction `netlify/functions/compta.js`, route correspondante dans `server.js`). Il utilise la même base Airtable et le même propriétaire (`TELEGRAM_CHAT_ID`). Variables : `TELEGRAM_COMPTA_BOT_TOKEN`, `TELEGRAM_COMPTA_WEBHOOK_SECRET`, `COMPTA_EQUIPE` (voir `.env.example`). Installation pas à pas : `docs/BOT_COMPTA.md`.

## Frais de livraison et documents PDF

Les frais de livraison sont calculés dans Airtable, dans le champ formule de COMMANDES
(`fld8VqtArmG9eroGB`). Le site ne fixe plus de montant forfaitaire et ne renseigne pas
ce champ. La facture et la fiche de livraison relisent la valeur calculée depuis Airtable ;
la fiche affiche désormais les frais séparément du montant à encaisser.

## Suivi des commandes regroupées

Lorsque plusieurs commandes d’un même client sont reliées à la même fiche LIVRAISONS dans Airtable,
la page de suivi les présente comme une seule livraison : références réunies, articles et total cumulés,
statut commun et liens vers la fiche de livraison et la facture regroupées lorsqu’elles sont disponibles.
Les commandes restent distinctes dans Airtable ; seule leur présentation côté site est regroupée.

## En-tête du site

Le nom et le logo NordShop sont agrandis. Les quatre actions principales (Centre d’aide,
Suivre ma commande, Panier et WhatsApp) sont regroupées dans une barre séparée sous l’en-tête.
Le questionnaire reste accessible depuis le Centre d’aide.

## Lancer en local

1. `npm install`
2. Copier `.env.example` vers `.env` et remplir les valeurs
3. `npm start` puis ouvrir http://localhost:3000
4. Vérifier http://localhost:3000/api/health

## Déploiement Netlify

Renseigner les variables du `.env` dans les paramètres du site Netlify. Les dépendances sont installées automatiquement depuis `package.json`.

## Boutons Telegram de suivi de livraison

Après « 📦 Démarrer la préparation », le bot propose « 🚚 En cours de livraison » puis « ✅ Livré ».
Ils ne modifient que la colonne statut de la fiche LIVRAISONS (« En cours de livraison », puis « Reçu par le client »).
« Étape de suivi » (COMMANDES), les sorties de stock et la clôture de la commande sont faites par les automatisations Airtable.

## Commande /livraisons (tournée en une fois)

Envoie `/livraisons` au bot (seul `TELEGRAM_CHAT_ID` est écouté). Un seul message liste :

- **📦 À envoyer** : commandes COMMANDES `Statut commande` = « En préparation » dont la fiche LIVRAISONS est « En attente ». Chaque ligne a une case (☐/☑) et un bouton « 🚚 Partir ». Dès qu'une case est cochée, « 🚚 Partir avec N commande(s) » apparaît.
- **🚚 En cours de livraison** : fiches LIVRAISONS « En cours de livraison », avec « ✅ Livré ».
- **🔄 Actualiser** relit Airtable. Le message se met à jour après chaque clic (compte rendu : réussies / refusées et pourquoi).

Rien n'est stocké : la sélection est lue dans le clavier du message. Le bot met directement à jour les statuts COMMANDES et LIVRAISONS dans Airtable. Les automatisations Airtable gèrent les opérations de stock et de clôture prévues ; Make est réservé aux notifications e-mail. Garde-fous : « Partir » seulement si commande « En préparation » ET fiche « En attente » ;
« Livré » seulement si la fiche est « En cours de livraison » ; un double clic ne change rien. Affichage limité à 20 + 20 lignes (le reste après « Actualiser »).
Les modifications Airtable sont envoyées par lots de 10 fiches maximum.

## Équipe Telegram et /menu (6 personnes maximum)

- `/menu` affiche seulement les boutons des parties attribuées à la personne : paiements, préparation, livraisons, encaissements à vérifier, stock bas, recherche produit et bilan.
- Les droits sont attribués dans `TELEGRAM_EQUIPE` (voir `.env.example`). Le contrôle se fait sur l'identifiant de la personne qui clique, pas sur le groupe :
  un bouton cliqué par quelqu'un qui n'a pas la partie répond « Cette action ne fait pas partie de tes attributions ». Les droits possibles incluent `paiements`, `preparation`, `livraisons`, `livraisons_toutes`, `encaissement`, `stock_bas`, `recherche`, `bilan` et `tout`.
- Groupe : ajouter le bot, désactiver son mode confidentialité dans @BotFather (`/setprivacy` → Disable), renseigner `TELEGRAM_GROUP_ID`.
  Avec les sujets activés, `TELEGRAM_TOPICS` envoie chaque notification dans le bon sujet.
- Chaque membre envoie `/id` au bot (en privé) pour obtenir son identifiant.
- Le propriétaire (`TELEGRAM_CHAT_ID`) garde tous les droits. `TELEGRAM_LIVREURS` fonctionne toujours.
- `/groupe` : le propriétaire écrit cette commande dans le groupe, le bot répond avec le numéro du groupe (à copier dans `TELEGRAM_GROUP_ID`).
- **Encaissements à vérifier** : liste les paiements avec statut « À vérifier », affiche les informations de commande et les liens des preuves jointes. Les boutons permettent de valider (MTN MoMo / Orange Money) ou de refuser via le circuit de validation existant.
- **Stock bas** : affiche les produits actifs dont le stock net est inférieur ou égal à `TELEGRAM_LOW_STOCK_THRESHOLD` (5 par défaut), avec SKU, prix et stock.
- **Recherche produit** : recherche dans le nom, le SKU, la catégorie et la description des produits actifs ; affiche prix de vente, coût unitaire, stock net et physique, catégorie, SKU et description.
- **Actualiser** : recharge le menu ; chaque tableau dispose également de son bouton d’actualisation dédié.
- **Disposition** : « Mon menu » occupe seul la première ligne du clavier Telegram ; les huit autres boutons sont rangés sur deux colonnes (quatre lignes).


## Variante Telegram fournie

Menu centralisé uniquement. Les commandes slash supplémentaires sont désactivées.

Le fichier à déployer est `netlify/functions/orders.js`. Le bilan est réservé au propriétaire et aux membres auxquels le droit `bilan` (ou `tout`) est attribué dans `TELEGRAM_EQUIPE`. Les statistiques sont recalculées depuis Airtable à chaque demande et portent sur les 1 000 dernières fiches maximum par table.

L’entête a également été corrigée : les actions de droite (suivi, panier et WhatsApp) restent à droite ; seuls les quatre liens Boutique, Maison & Pratique, Beauté & Soins et Contact sont stylisés en boutons sous le logo et le nom.


### Présentation du menu Telegram
Le menu centralisé est présenté en mosaïque : deux boutons par ligne (Paiements / Préparation, puis Livraisons / Bilan pour le responsable). Les droits de chaque membre restent inchangés : seuls ses espaces autorisés sont affichés.


### Actualisation automatique des PDF après paiement client

Le serveur expose le déclencheur `POST /api/documents` avec l'action `refreshClientPayment`. Il vérifie dans Airtable le paiement confirmé, le drapeau de création du journal, puis l'écriture `Vente client` confirmée et ses liens vers le paiement et la commande. Il régénère ensuite la facture et la fiche de livraison en conservant le numéro de facture.

Configurer `AIRTABLE_WEBHOOK_TOKEN` dans les variables d'environnement Render. Dans Airtable, créer une seule automatisation déclenchée lorsqu'un enregistrement de `PAIEMENTS` est modifié et que `Statut` vaut `Confirmé` et `Écriture journal créée ?` est cochée. Ajouter une action « Exécuter un script » ou « Envoyer une requête HTTP » qui fait un POST JSON vers `https://nordshop-k573.onrender.com/api/documents` avec le corps suivant (remplacer les valeurs entre doubles accolades par les champs dynamiques Airtable et le jeton par la valeur configurée sur Render) :

```json
{
  "action": "refreshClientPayment",
  "recordId": "{{record.id}}",
  "token": "VOTRE_AIRTABLE_WEBHOOK_TOKEN"
}
```

Ne pas utiliser le jeton Make pour cette automatisation. Le webhook répond `200` lorsque les PDF sont actualisés ; les réponses `409` indiquent que les liens ou statuts Airtable ne sont pas encore prêts et peuvent être retentées.
