# Factures + fiches de livraison PDF (NordShop) — site hébergé sur votre ordinateur

## Comment ça marche
Quand le paiement est validé (bot Telegram) et que la commande passe à « Confirmée », le site crée lui-même la facture
(FAC-AAAA-0001, 0002…) et la fiche de livraison, et les range dans la livraison liée à la commande (table LIVRAISONS, colonnes 39 à 42).
Cela marche même si `MAKE_ORDER_WEBHOOK_URL` n'est pas défini dans `.env`. Make n'appelle jamais le site : aucun crédit Make en plus.

Lorsqu'une demande de regroupement est acceptée dans Telegram, le bot rattache d'abord toutes les commandes à la fiche LIVRAISONS cible, puis le site reconstruit automatiquement la facture et la fiche de livraison à partir de toutes les commandes liées. Les deux anciens PDF individuels de cette fiche sont remplacés par les deux PDF regroupés. Le numéro de facture de la livraison est conservé.
Si `MAKE_ORDER_WEBHOOK_URL` est défini, les données envoyées à Make contiennent en plus `invoiceNumber` et `documentsUrl`
(lien vers la livraison dans Airtable), à afficher dans l'e-mail.

## 1. Airtable (déjà fait) — table LIVRAISONS
39 `Fiche de livraison (PDF)` | 40 `Facture (PDF)` | 41 `N° facture` | 42 `Documents générés ?`

## 2. Site : mettre à jour
1. Colle le contenu du dossier sur ton projet (mêmes emplacements, remplace les fichiers).
2. Dans le dossier du projet : `npm install` (installe pdf-lib), puis redémarre le site comme d'habitude (`npm start`).
3. Rien à ajouter dans `.env` (MAKE_WEBHOOK_TOKEN est déjà là). Facultatif : BUSINESS_ADDRESS, BUSINESS_PHONE, BUSINESS_EMAIL, BUSINESS_TAX_ID, VAT_RATE, INVOICE_VAT_NOTE.

## 3. Important
- Le site doit être allumé au moment où la commande est confirmée (c'est déjà le cas pour l'e-mail de Make).
- Si une commande n'a pas ses PDF (site éteint, livraison pas encore créée), génère-les à la main depuis l'ordinateur du site :
```
curl -X POST http://localhost:3000/api/documents -H "Content-Type: application/json" -d "{\"token\":\"TON_MAKE_WEBHOOK_TOKEN\",\"recordId\":\"recXXXXXXXXXXXXXX\"}"
```
  (adapte le numéro de port si besoin ; `"force":true` régénère). Une livraison regroupée peut être régénérée à partir de n'importe laquelle de ses commandes liées. Pour forcer une reconstruction manuelle, ajoute `"force":true` à la requête.
