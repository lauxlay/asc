# 019 — Carte des appareils

> Lot **L1.19** (`../03-application/09-decoupage-execution-opus.md`). · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.1** (immeubles), **L1.3**, **L1.17**, **L1.18** (imports), **L1.5** (conformité). Décision : [ADR-004](../03-application/decisions/004-carte-et-adresses-ign.md).

## Contexte

Le dispatcher sait quels appareils sont en retard, pas où ils sont. Il prépare ses tournées de mémoire. La carte montre les retards d'un coup d'œil, et donnera leurs positions aux tournées (L1.21).

Le risque propre à ce lot est d'**envoyer un technicien à la mauvaise adresse**. Une position douteuse se montre comme douteuse.

## Modèle — `placement`, nouvelle collection

| Champ | Règle |
|---|---|
| `id` | Identifiant de l'immeuble, ou de l'appareil qui a sa propre position |
| `point` | Latitude et longitude. `null` si l'adresse est introuvable |
| `source` | `address` (service d'adresses) ou `manual` (placé à la main) |
| `reliable` | `false` si le service d'adresses est peu sûr |
| `address` | L'adresse de l'immeuble au moment du placement |
| `matchedAddress` | L'adresse que le service a comprise |

**À part, et non dans la fiche de l'immeuble.** La position se calcule après coup, pendant que la fiche peut être modifiée ou réimportée. Et l'adresse gardée à côté dit d'elle-même si la position est périmée : aucun écran qui change une adresse n'a à y penser.

## Règles métier

### R1 — Les états d'un immeuble

1. **En attente** : pas encore cherché, ou l'adresse a changé depuis.
2. **Placé**.
3. **À vérifier** : position montrée, mais le service est peu sûr, ou l'immeuble a été placé à la main et son adresse a changé depuis.
4. **Introuvable** : aucune position.

### R2 — Placer d'après l'adresse

1. Un immeuble est cherché dès sa création, à la main ou par import, et quand son adresse change. Une différence d'accent, de casse ou d'espace n'est pas un changement.
2. La réponse est **sûre** si elle donne le numéro exact, dans le même code postal, avec un score d'au moins 0,75, et si chaque mot de la voie s'y retrouve. Le score seul ne suffit pas : « 8 avenue de la Gare » revient « 8 rue de la Marne » avec 0,68, et « 18 chemin du Vallon » revient « 18 chemin du Vallombrey », mieux noté encore.
3. En dessous, à partir de 0,55 : **à vérifier**, avec l'adresse comprise. Sous 0,55 : **introuvable**.
4. Service en panne ou coupé : l'immeuble reste en attente, et la recherche reprend à la prochaine ouverture de la carte, une minute après au plus tôt.

### R3 — Placer à la main

1. On clique sur la carte, on déplace le repère, ou on tape des coordonnées. Ce dernier moyen suffit au clavier et sans fond de carte.
2. Une position placée à la main n'est **jamais** remplacée, ni par le service, ni par un réimport.
3. « C'est le bon endroit » confirme une position à vérifier.
4. « Replacer d'après l'adresse » oublie la position et relance la recherche.

### R4 — Un portail peut avoir sa propre position

Son entrée est parfois dans une autre rue. Elle se place à la main. Un ascenseur est toujours dans son immeuble. La règle vit avec les autres règles par équipement.

### R5 — La carte

1. Un repère par immeuble, plus un par portail placé à part. Sa couleur et son texte donnent le **pire** état de ses appareils. Un « ? » marque une position à vérifier.
2. Les repères proches se regroupent, avec leur nombre d'appareils. Choisir un groupe zoome dessus ; choisir un immeuble montre ses appareils et le lien vers sa fiche.
3. Filtres : équipement, échéance, client. Ils restent dans l'adresse de la page.
4. Un immeuble sans position ne disparaît pas : il est compté, et listé.
5. **La même information en liste**, sous la carte, utilisable au clavier et sans fond de carte.

### R6 — Données envoyées

La voie, le code postal et la ville, rien d'autre (ADR-004).

### R7 — Isolation (ADR-001)

Positions et carte se lisent et s'écrivent dans le seul tenant du jeton.

### R8 — Effacement

Supprimer un immeuble ou un appareil supprime sa position. Après une annulation d'import, les positions restées seules sont retirées aussitôt, ou à la prochaine recherche si le service d'adresses est en panne.

## Critères d'acceptation

- [x] R1, R2 et R4 testées dans le domaine, avec les réponses réelles du service.
- [x] Contrat du repository vérifié sur les deux adaptateurs.
- [x] Ce qui part vers le service est testé : ni nom, ni code d'accès, ni identifiant.
- [x] Service en panne : création et import réussissent, l'immeuble reste en attente.
- [x] Une position placée à la main survit à un réimport qui corrige l'adresse.
- [x] R7 testée avec deux tenants.
- [x] E2E : importer trois immeubles dont un introuvable, le placer à la main, filtrer les retards, ouvrir une fiche depuis la carte. Service d'adresses simulé.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Composer une tournée sur la carte** : L1.21.
- **Itinéraires et temps de trajet** : L2.13.
- **Fond de carte hors ligne**.
- **Adresses hors de France** : à placer à la main.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Adresse changée après un placement à la main | Position gardée, « à vérifier » | La remplacer perdrait une correction ; la taire enverrait au mauvais endroit |
| Annuler un import dont un immeuble a été placé à la main | Permis | La position n'est pas une donnée de l'ancien logiciel, et se refait vite |
| Portail sans position propre | Celle de l'immeuble | Le cas courant |
| Couleur des repères | Rouge pour le retard seulement | Charte (spec 013) |
