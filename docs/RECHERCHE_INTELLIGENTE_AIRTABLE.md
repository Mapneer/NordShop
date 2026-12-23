# Recherche intelligente et suivi des recherches sans résultat

## Tables Airtable

Base : `NordShop_boutique intégrale` (`appfMjKKcYn8RMfX2`, voir `lib/airtable-base.js`)

### `RECHERCHES INDIVIDUELLES` (`tblL7lstYzl82u4X2`)
Une ligne par recherche explicitement validée, qu’elle retourne des produits ou non. Les colonnes conservent le texte saisi, sa clé normalisée, la date, la page d'origine et le lien vers la fiche regroupée.

### `MOTS-CLÉS REGROUPÉS` (`tblTBVYS0qbzmD0sr`)
Une ligne par clé normalisée. Le champ `Nombre de recherches` est un compteur Airtable calculé à partir des recherches individuelles liées. Le champ `Produit correspondant` est lié à la table existante `PRODUITS` (`tblaEnSAiYuXENghf`).

## Fonctionnement du site

- La barre de recherche interroge le catalogue public provenant d'Airtable.
- Seuls les produits publiés, actifs, avec un prix valide et un stock net positif sont proposés.
- La recherche couvre le nom, la catégorie et la description du produit.
- À chaque validation, le serveur calcule le nombre de produits correspondants, puis crée ou actualise la fiche du mot-clé normalisé dans `MOTS-CLÉS REGROUPÉS`.
- Il crée ensuite une ligne dans `RECHERCHES INDIVIDUELLES`, même si le nombre de résultats est zéro.
- La recherche individuelle est reliée à sa fiche regroupée et conserve le nombre réel de résultats.
- Le compteur `Nombre de recherches` s'incrémente automatiquement grâce au lien Airtable.
- Si une recherche précédemment infructueuse correspond ensuite à un seul produit disponible, la fiche regroupée passe à `Produit disponible` et le produit est lié à la fiche `PRODUITS`.

## Normalisation

La normalisation applique : minuscules, suppression des accents, remplacement de la ponctuation par des espaces, suppression des espaces en début/fin et réduction des espaces multiples.

Exemple : ` CRÈME   Nivea! ` devient `creme nivea`.

Le texte original reste conservé dans `Mot-clé saisi` et `Exemple de saisie`.

## Route technique

- `POST /api/search`
- Corps JSON : `{ "query": "terme recherché", "page": "/" }`
- Réponse positive ou sans résultat : `{ "products": [...], "count": n, "tracked": true }`.

Le jeton Airtable reste exclusivement côté serveur dans `AIRTABLE_TOKEN`. Aucun jeton ne doit être placé dans le code HTML ou JavaScript public. Aucune adresse IP ni donnée personnelle n'est enregistrée dans ces tables.

## Vues Airtable conseillées

Les deux tables possèdent leur vue initiale `Grid view`. Créer ensuite dans Airtable les vues enregistrées suivantes :

1. `Toutes les recherches` — table `RECHERCHES INDIVIDUELLES`, tri par `Date et heure` décroissante.
2. `Top recherches` — table `MOTS-CLÉS REGROUPÉS`, tri par `Nombre de recherches` décroissant.
3. `À traiter` — table `MOTS-CLÉS REGROUPÉS`, filtre `Statut` = `À analyser` ou `Produit à rechercher`.
4. `Produits disponibles` — table `MOTS-CLÉS REGROUPÉS`, filtre `Statut` = `Produit disponible`.

Remarque : l'API Airtable disponible dans l'environnement de création permet de créer les tables, champs et liens, mais pas les vues enregistrées personnalisées. Les vues ci-dessus restent donc à créer dans l'interface Airtable.
