# 013 — Direction visuelle « Signalétique » et planning lisible

> Lot **L1.12** (`../03-application/09-decoupage-execution-opus.md`) · Périmètre : `apps/web`, un champ dans `packages/contracts` et `apps/api`, une règle dans `packages/domain`.
> **Imbrications déclarées : L1.5 (conformité), L1.7 (planning), L1.8 (visites), L1.11 (présentation).**

## Contexte

Audit de l'écran d'accueil avec le jeu de présentation, à 1440 et 390 px : le numéro d'OT dominait les cartes alors que le dispatcher cherche un immeuble ; les cartes tenaient sur 4 à 9 lignes ; rien ne montrait le jour courant ; 59 cartes attendaient dans le backlog, un an de visites d'un coup ; sur mobile, le menu était invisible et la page débordait.

Trois directions ont été maquettées. Le propriétaire a retenu « Signalétique » le 01/01/2027, avec les couleurs de maia-78.fr.

## Règles

### R1 — Couleurs et polices

| Jeton | Valeur | Rôle |
|---|---|---|
| `brand` | `#FF9505` | L'action principale, et le repère « vous êtes ici » |
| `ink` | `#1A1C20` | La structure : bandeau, filets, filtre choisi, panne |
| `tint` | `#FFF4E3` | La colonne d'aujourd'hui |
| `accent` | `#FFECD1` | Survol et case visée pendant un déplacement |
| `destructive` | `#B3201A` | Réglementaire en retard et personne bloquée, rien d'autre |

1. L'orange n'est jamais une couleur de texte sur fond blanc : le contraste est insuffisant. En fond, il porte du texte anthracite.
2. Un filtre choisi est anthracite (`selected`), une action est orange (`default`) : un état ne ressemble pas à un bouton à presser.
3. Sofia Sans pour le texte, Sofia Sans Condensed pour les titres et les immeubles. Servies par nous, disponibles hors ligne (alphabet latin).
4. Ni ombre ni dégradé au repos. Seule une carte en cours de déplacement porte une ombre.

### R2 — La carte du planning

1. Ordre : nature de l'OT et numéro, **immeuble**, appareil, description (pannes) ou échéance (visites).
2. Le pictogramme dit l'équipement par sa forme et la nature par son fond : plein pour une panne ou une réparation, vide pour une visite, rouge pour une personne bloquée. Le mot est toujours écrit à côté.
3. Une visite dont l'échéance est passée affiche « Visite en retard », en rouge.
4. Un OT clôturé ou annulé est grisé.

### R3 — Le backlog

1. Il montre les OT sans échéance et ceux dus dans les **six semaines**. Les autres sont repliés derrière un bouton qui les compte.
2. Les six semaines se comptent depuis la semaine affichée, ou depuis aujourd'hui si elle est passée.
3. Rien n'est caché en silence : le nombre replié est toujours affiché.

### R4 — La semaine

1. La colonne d'aujourd'hui est la seule colorée. Sur un petit écran, la grille s'ouvre dessus et le nom du technicien reste visible.
2. Un week-end sans OT ne prend que la place de sa date.
3. Le nombre d'appareils en retard, celui de l'écran Conformité, est affiché en tête et y mène.
4. « Saisir une panne » est l'action principale de l'écran.

### R5 — Dates

Toute date affichée est en français (« 5 janv. 2027 »). L'ISO reste dans l'API et les champs de saisie.

## Critères d'acceptation

- [ ] `isBacklogDueSoon` est pure et testée aux bornes.
- [ ] E2E : backlog replié puis déplié ; menu accessible et aucun débordement à 390 px.
- [ ] Le déplacement au clavier (spec 008, R7) reste vert.
- [ ] Rendu regardé dans un navigateur à 1440 et 390 px.

## Hors scope

- Vue mobile dédiée du planning : le technicien aura son application (phase 2).
- Nom et logo du produit.
- Thème sombre.

## Choix

| Sujet | Choix | Pourquoi |
|---|---|---|
| Bibliothèques de composants | Aucune ajoutée | shadcn/ui et dnd-kit couvrent le besoin |
| `equipmentType` dans la carte | Champ de l'API, `null` si l'appareil a disparu | Le front ne devine pas le type d'après le repère |
| Conformité toujours relue | `staleTime: 0` | Le planning et l'écran Conformité partagent la donnée : sans cela, un appareil tout juste créé n'y apparaissait pas |
