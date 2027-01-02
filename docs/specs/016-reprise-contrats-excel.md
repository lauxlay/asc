# 016 — Reprendre les contrats, et lire les fichiers Excel

> Lot **L1.17**, seconde moitié (`../03-application/09-decoupage-execution-opus.md`). La première est la [spec 015](015-reprise-clients-contacts.md). · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.4** (contrats), **L1.5** (conformité), **L1.8** (visites), **L1.13** (dernière visite), **L1.17** 1re moitié.

## Contexte

Sans contrat, un appareil repris n'a aucune échéance de visite. Il faut donc reprendre les contrats, avec leur numéro et leur vraie date de début.

Persona : le patron ou le dispatcher, le jour de la reprise. Méthode générale : `../02-produit/11-reprise-de-l-existant.md`.

Deux risques propres à ce lot :

1. **Une échéance perdue sans bruit.** Beaucoup de logiciels gardent la fin de la première période d'un contrat reconduit tacitement. Repris tel quel, ce contrat serait terminé, et ses appareils sortiraient du suivi.
2. **Un faux retard.** Un contrat de 2015 sans dernière visite connue donne une visite due en 2015.

## Modèle

Aucun champ ajouté. Le **numéro du contrat** est déjà sa référence : c'est elle qu'on reprend, et la recherche la trouve.

## Règles métier

### R1 — Colonnes du fichier des contrats

| Destination | Obligatoire | Noms reconnus, entre autres |
|---|---|---|
| `contractReference` | oui | numéro de contrat, n° contrat, contrat |
| `startsOn` | oui | début, date de début, prise d'effet |
| `endsOn` | non | fin, date de fin, échéance |
| `contractType` | non | type de contrat, formule |
| `unitRef` | non | code appareil, référence appareil, repère |
| `siteRef` | non | référence immeuble, code immeuble, immeuble |

Même comportement que les autres imports : correspondance devinée et modifiable, erreurs rendues d'un coup avec leur ligne, **tout ou rien**.

### R2 — Un contrat, une ou plusieurs lignes

1. Une ligne par contrat, ou une ligne par appareil couvert : les deux marchent. Le même numéro ne fait qu'un contrat.
2. Une date ou un type peut n'être écrit que sur une des lignes. S'ils se **contredisent**, c'est une erreur.
3. Une cellule peut citer plusieurs appareils ou plusieurs immeubles, séparés par une virgule, un point-virgule, un `+` ou un retour à la ligne.
4. Une ligne sans numéro, sans date et sans type est un appareil sans contrat : elle est ignorée. C'est ce qui permet de déposer le fichier unique.

### R3 — Retrouver les appareils couverts

1. `unitRef` cherche la référence d'origine, puis le repère. `siteRef` cherche la référence d'origine, puis le nom exact de l'immeuble.
2. Les deux ensemble : l'appareil est cherché dans cet immeuble. L'immeuble seul : **tous** ses appareils.
3. Introuvable, ou plusieurs réponses possibles : erreur. Rien n'est deviné.
4. Un contrat sans appareil est repris, et signalé : il ne produit aucune échéance.

### R4 — Dates

1. La date de début est gardée telle quelle, même très ancienne.
2. Règles de la spec 005 : un appareil n'a qu'un contrat à la fois, dans le fichier comme avec l'existant, et un an au minimum. **Le dernier jour est compris** : du 1er janvier au 31 décembre fait un an. L'ancienne borne refusait cette forme, la plus courante ; elle est corrigée partout, saisie à la main comprise.
3. **Date de fin passée** : l'utilisateur dit **une fois** ce que cela veut dire. « Reconduits » : le contrat continue sans terme. « Terminés » : la date est gardée et aucune visite n'est créée. Tant qu'il n'a pas répondu, l'import est bloqué. Un contrat terminé peut avoir duré moins d'un an : il a pu être résilié.

### R5 — Type de contrat

Lu dans le fichier : minimal, étendu et leurs synonymes courants. Une valeur non reconnue est une erreur de ligne. Absent, il se choisit **une fois** pour tous les contrats concernés, et bloque l'import d'ici là.

### R6 — Contrat déjà enregistré

Le même numéro désigne le même contrat. Il est **laissé tel quel** ; un écart de date, de type ou d'appareils est signalé, pas appliqué. Redéposer le même fichier ne crée et ne change rien. **Remplacé par la [spec 018](018-reimport-comparaison.md)** : l'écart se compare et, au besoin, se tranche.

### R7 — Visites

1. Les visites sont créées à l'import, **à partir du jour de la reprise**, selon la spec 009 et la dernière visite connue (spec 014). Jamais l'historique.
2. L'écran signale, avant de confirmer, les appareils qui **paraîtraient en retard faute de dernière visite connue**.
3. Il signale aussi les appareils du parc qui **restent sans contrat** : ils n'ont aucune échéance de visite.
4. Si la création des visites échoue, les contrats restent. L'écran le dit, et la fiche du contrat permet de relancer.

### R8 — Fichiers Excel

1. Les trois imports acceptent `.xlsx`, `.xlsm`, l'ancien `.xls`, et toujours le CSV. Le fichier est lu **dans le navigateur** : le serveur ne reçoit que du texte, comme avant.
2. Le contenu décide, pas l'extension.
3. Un classeur à plusieurs feuilles remplies laisse choisir la feuille. La première est prise d'abord.
4. Les numéros de ligne des messages sont **ceux d'Excel**.
5. Une date est lue d'après sa valeur, jamais d'après son affichage : Excel peut montrer `3/12/09` pour le 12 mars 2009.
6. Un format qui affiche des zéros en tête les garde (`01000`). Un long numéro n'est pas abrégé.
7. Fichier protégé par mot de passe, abîmé, ou page web renommée en `.xls` : message clair, rien n'est lu à moitié.

### R9 — Code postal

Excel efface le zéro des codes postaux des départements 01 à 09. Quatre chiffres le retrouvent (`1000` → `01000`), dans l'import du parc.

### R10 — Isolation (ADR-001)

Contrats, appareils et immeubles sont lus, comparés et écrits dans le seul tenant du jeton.

## Écrans

- **Import** : troisième onglet « Contrats ». Une carte « Contrats à vérifier » pose les questions de R4.3 et R5.
- **Choix du fichier** : Excel ou CSV, et la feuille s'il y en a plusieurs.

## Critères d'acceptation

- [x] R2 à R7 testées dans le domaine.
- [x] Rien n'est écrit tant qu'une question ou une erreur reste ouverte.
- [x] Redéposer le même fichier ne crée aucun contrat ni aucune visite.
- [x] Les visites d'un import sont exactement celles de la même saisie à la main.
- [x] R10 testée avec deux tenants.
- [x] E2E : un parc complet en trois fichiers Excel, deux noms de syndic rapprochés, échéances justes, aucun faux retard.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Mettre à jour un contrat par réimport, annuler un import** → L1.18.
- **Prix, indices, révision** → L3.14.
- **Préavis et alerte de fin de contrat** → décision produit en attente (spec 005).
- **Titres ou logos au-dessus des en-têtes** : la première ligne remplie doit porter les noms de colonnes.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Date de fin passée | Une question par import | Se tromper dans un sens perd des échéances, dans l'autre en invente. Seul le client sait ce que son logiciel y écrivait |
| Dernière visite inconnue | Signalée, pas bloquante | La bloquer empêcherait de commencer ; la taire afficherait un retard de dix ans sans explication |
| Appareils d'un immeuble cité seul | Tous | C'est le cas courant : un contrat par immeuble |
| Lecture d'Excel | SheetJS 0.20.3, chargée seulement à l'ouverture d'un classeur | Seule bibliothèque trouvée qui lit aussi l'ancien `.xls`, fréquent à la reprise. Elle vient du site de l'éditeur : la version publiée sur npm est ancienne et a des failles connues |
| Excel converti en CSV dans le navigateur | Une seule règle de lecture | Le serveur et ses contrôles restent les mêmes pour tous les fichiers |
