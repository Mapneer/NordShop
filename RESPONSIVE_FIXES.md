# Correctifs responsive NordShop — 30 novembre 2026

## Fichiers modifiés
- `public/css/responsive-fixes.css` (nouveau) : règles mobile-first pour réduire la typographie et les espacements, compacter le héros et l'en-tête, rendre la navigation et les filtres défilables horizontalement, passer les cartes produits en grille de deux colonnes, réduire le panier flottant sans supprimer son glisser-déposer, et adapter la page de suivi.
- `public/index.html` : chargement du nouveau CSS après les feuilles existantes.
- `public/suivi.html` : chargement du même CSS pour harmoniser la page de suivi.
- `public/js/track.js` : une commande n'est plus considérée comme livrée sur le seul statut « Terminée » ; la livraison doit être confirmée par `deliveryStatus = Livrée` ou `receipt = Reçu par le client`.
- `public/js/app.js` : dédoublonnage explicite des libellés de catégories dans l'ordre d'affichage.

## Points couverts
- Typographie et rythme vertical mobiles réduits, avec `clamp()` pour les titres du héros.
- Panier flottant conservé à 50–52 px ; son script de déplacement et de recalage après redimensionnement est inchangé.
- En-tête compact, icônes ramenées à 38 px, navigation sur une seule ligne défilable ; pastille de livraison masquée sur mobile pour gagner de la hauteur.
- Héros compact et boutons réduits ; filtres/catégories défilables sans retour à la ligne.
- Cartes produits en deux colonnes sur mobile, images carrées en `contain`, noms limités à deux lignes et boutons compacts.
- Suivi : mise en page mobile en une colonne, boutons compacts, références récentes non coupées, frise à six colonnes avec cercles de 28 px et libellés courts.
- Le calcul des montants du panier et des sous-totaux utilise déjà prix unitaire × quantité dans `public/js/order.js` ; il n'a pas été modifié afin de ne pas altérer le calcul de commande sans preuve d'un défaut côté serveur.

## Vérifications et limites
- Les largeurs 360, 390 et 768 px ont été prises en compte par les breakpoints CSS (max 767 px, puis 768–1023 px).
- Les tests visuels dans un navigateur réel ne peuvent pas être exécutés dans cet environnement. Le rendu final doit être vérifié sur Render après déploiement.
- Le ZIP exclut `node_modules`, `.env` et `.git` ; les dépendances peuvent être réinstallées avec `npm install`.
