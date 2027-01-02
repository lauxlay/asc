# 015 — Reprendre les clients et les contacts

> Lot **L1.17**, première moitié (`../03-application/09-decoupage-execution-opus.md`). La seconde moitié est la [spec 016](016-reprise-contrats-excel.md). · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.2** (clients, contacts), **L1.3** (import du parc), **L1.9** (recherche).

## Contexte

L'import s'arrêtait aux immeubles et aux appareils. Les immeubles arrivaient sans client, et il fallait les rattacher un par un. Pour 300 immeubles, personne ne le fait.

Persona : le patron ou le dispatcher, le jour de la reprise. Méthode générale : `../02-produit/11-reprise-de-l-existant.md`.

Le risque propre à ce lot est le **doublon de client** : « Cabinet Dupont » et « Cabinet Dupond SARL » sont peut-être le même syndic, peut-être pas. Le logiciel ne peut pas le savoir. Il le signale et laisse choisir.

## Modèle — champs ajoutés

| Entité | Champ | Type | Règle |
|---|---|---|---|
| `customer`, `site`, `unit` | `originRefs` | texte[] | Références de l'ancien logiciel. Plusieurs quand deux anciennes fiches n'en font plus qu'une |
| `site` | `accessInfo` | texte \| `null` | Codes d'accès, clés, consignes d'arrivée |

Les fichiers écrits avant ce lot se lisent avec `[]` et `null`.

## Deux fichiers, dans l'ordre qu'on veut

| Fichier | Une ligne par | Ce qu'il crée |
|---|---|---|
| **Clients et contacts** | client, ou contact s'il y en a plusieurs | clients, contacts |
| **Immeubles et appareils** (spec 004) | appareil | immeubles, appareils, et désormais le client, le gardien et l'accès |

Un **fichier unique** marche aussi : on le dépose dans chacun des deux onglets, les colonnes inutiles sont ignorées.

## Règles métier

### R1 — Colonnes du fichier des clients

| Destination | Obligatoire | Noms reconnus, entre autres |
|---|---|---|
| `customerName` | oui | client, nom du client, syndic, raison sociale, nom |
| `customerOriginRef` | non | référence client, code client, n° client |
| `customerType` | non | type de client, type |
| `contactName` | non | contact, nom du contact, interlocuteur, gestionnaire |
| `contactRole` | non | fonction, rôle, qualité |
| `contactEmail` | non | email, e-mail, courriel, mail |
| `contactPhone` | non | téléphone, tél, portable |

Même comportement que la spec 004 (R1, R2, R4) : correspondance devinée et modifiable, erreurs rendues d'un coup avec leur ligne, **tout ou rien**.

### R2 — Colonnes ajoutées au fichier du parc

Toutes facultatives : `siteOriginRef`, `unitOriginRef`, `customerOriginRef`, `customerName`, `accessInfo`, `guardianName`, `guardianPhone`. Un fichier sans ces colonnes s'importe exactement comme avant.

### R3 — Reconnaître un client

Dans cet ordre :

1. **Même référence d'origine** qu'un client connu : c'est lui, quel que soit le nom écrit. Le nom déjà enregistré est gardé, l'écart est signalé.
2. **Même nom exact** (sans casse, accents ni espaces superflus), et au plus un des deux porte une référence : c'est lui. Il reçoit la référence s'il n'en avait pas.
3. **Nom proche**, ou même nom avec une autre référence : le logiciel **propose et attend**. L'import reste bloqué tant que l'utilisateur n'a pas répondu « c'est le même client » ou « c'est un autre client ».
4. Sinon : nouveau client.

La comparaison se fait aussi **entre les lignes du fichier**, pas seulement avec les clients existants.

Une référence inconnue **sans nom** est une erreur : on ne crée pas un client sans nom.

### R4 — Ce qu'est un nom proche

1. Les mots qui ne distinguent rien sont retirés : formes juridiques (SARL, SAS, SCI…), « cabinet », « agence », « syndic », « copropriété », « résidence », articles.
2. Sont proches : deux noms qui se réduisent aux mêmes mots, ou dont l'un contient tous les mots de l'autre (« Foncia » et « Foncia Lyon »).
3. Est proche aussi une **faute de frappe** : une lettre d'écart, deux à partir de dix caractères, jamais sous cinq caractères.
4. **Les nombres doivent être identiques.** « Copropriété 12 rue des Lilas » et « Copropriété 14 rue des Lilas » ne sont pas proches : sans cette règle, chaque rue produirait des dizaines de questions.

La règle se trompe parfois, et c'est sans gravité : elle pose une question, elle ne décide rien.

### R5 — Type du client

1. Lu dans le fichier : syndic, copropriété, professionnel, particulier et leurs synonymes courants. Une valeur non reconnue est une erreur de ligne.
2. Absent du fichier : l'utilisateur choisit **une fois** le type des clients concernés. Tant qu'il ne l'a pas fait, l'import est bloqué. Rien n'est supposé.
3. Deux types différents pour le même client dans le fichier : erreur.
4. Le type d'un client déjà enregistré n'est jamais modifié.

### R6 — Contacts

1. Plusieurs lignes du même client donnent plusieurs contacts.
2. Le même nom chez le même client, pour le même immeuble, ne fait **qu'un** contact. Les coordonnées se complètent. Si elles se contredisent, c'est une erreur.
3. Un contact déjà enregistré est **laissé tel quel**. Un écart avec le fichier est signalé, pas appliqué. Ce n'est pas bloquant : redéposer le même fichier ne crée et ne change rien. **Remplacé par la [spec 018](018-reimport-comparaison.md)**, comme le nom (R3.1), le type (R5.4) et l'accès (R7.4) : l'écart se compare et, au besoin, se tranche.
4. Coordonnées sans nom : le contact porte le nom du client, avec le rôle « Standard ».
5. Rôle absent : « Contact ».
6. Excel efface le zéro des numéros : neuf chiffres sans zéro en tête le retrouvent (`612345678` → `0612345678`).

### R7 — Immeuble, gardien et accès

1. Un immeuble du fichier est rattaché à son client. Un immeuble déjà au parc **sans client** reçoit celui du fichier. S'il en a **un autre**, c'est une erreur : changer de syndic est une décision, pas un effet d'import.
2. Deux clients pour la même adresse dans le fichier : erreur.
3. Le gardien devient un contact de l'immeuble, rôle « Gardien ». Il lui faut un client (spec 003, R2) : sinon, erreur.
4. L'accès d'un immeuble déjà renseigné n'est jamais écrasé : l'écart est signalé. Deux accès différents dans le fichier pour une même adresse sont gardés tous les deux.

### R8 — Fichiers Windows

Un fichier qui n'est pas de l'UTF-8 valide est lu en Windows-1252, l'encodage d'Excel et des anciens logiciels français. « Résidence » reste « Résidence ».

### R9 — Recherche

La référence d'origine trouve le client, l'immeuble et l'appareil. **L'accès n'est jamais cherchable** ni affiché dans les résultats.

### R10 — Isolation (ADR-001)

Clients, immeubles et contacts sont lus, comparés et écrits dans le seul tenant du jeton. Une réponse de rapprochement qui vise un client d'un autre tenant est ignorée, et la question reste posée.

## Écrans

- **Import** : deux onglets. Une carte « Clients à vérifier » pose chaque question de R3, avec le nom du fichier et les clients proposés.
- **Fiche immeuble** : accès, modifiable, et gardien. **Fiche client** : références d'origine.

## Critères d'acceptation

- [x] R3 et R4 testées dans le domaine, comparaison dans le fichier et avec l'existant.
- [x] Rien n'est écrit tant qu'un rapprochement, un type ou une erreur reste ouvert.
- [x] Redéposer le même fichier de clients ne crée et ne modifie rien.
- [x] Un parc importé sans ces colonnes se comporte comme avant.
- [x] R10 testée avec deux tenants.
- [x] E2E : clients puis parc, deux noms de syndic rapprochés, fichier Windows, accès et gardien visibles.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Contrats et fichiers Excel** → [spec 016](016-reprise-contrats-excel.md).
- **Mettre à jour des fiches par réimport, annuler un import** → L1.18.
- **Fusionner deux clients déjà enregistrés** : la question est posée à l'import, pas après.
- **Accès sur le téléphone du technicien** → L2.1.
- **Droits de lecture des codes d'accès** → L1.15 (décision A2) : aujourd'hui, tout utilisateur connecté les voit.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Plusieurs références d'origine par fiche | Liste | Deux anciens clients rapprochés gardent chacun leur numéro : le fichier des contrats citera l'un ou l'autre |
| Accès en un seul champ libre | Texte | Code, clé, gardien à sonner : aucun export ne les sépare de la même façon |
| Contact déjà enregistré : signalé, pas une erreur | Signalé | L'erreur de la spec 004 protège d'un doublon d'appareil. Ici rien n'est dupliqué ni écrasé |
| Une seule réponse pour le type manquant | Une par import | Poser la question client par client découragerait. Un fichier mélangé porte en général la colonne |
| Référence d'origine non modifiable à l'écran | Lecture seule | C'est la trace de l'ancien outil |
