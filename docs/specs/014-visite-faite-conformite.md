# 014 — Une visite faite remet la conformité à jour

> Lot **L1.13** (`../03-application/09-decoupage-execution-opus.md`) · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.3** (import), **L1.5** (conformité), **L1.6** (OT), **L1.8** (visites générées).

## Contexte

Le tableau de conformité ne savait pas qu'une visite avait été faite. Clôturer une visite ne changeait rien, et un parc repris apparaissait en retard le jour de son arrivée. Le dispatcher voyait donc du rouge qu'aucune action ne pouvait éteindre : c'est la meilleure façon de lui apprendre à l'ignorer.

Le moteur d'échéances (spec 001, R1.2) sait partir de la dernière visite réalisée. Il manquait la donnée : la **date réelle** d'une visite.

## Modèle — deux champs ajoutés

| Entité | Champ | Type | Règle |
|---|---|---|---|
| `work_order` | `completedOn` | jour ISO \| `null` | Jour où la visite a réellement eu lieu |
| `unit` | `lastVisitBeforeTakeoverOn` | jour ISO \| `null` | Dernière visite faite avant l'arrivée dans le logiciel |

Les fichiers écrits avant ce lot se lisent avec `null` dans les deux cas.

## Règles métier

### R1 — Clôturer une visite demande sa date

1. Passer un OT de type `visit` à `done` enregistre `completedOn`. Sans date fournie, c'est **aujourd'hui**.
2. La date n'est **jamais future** (`422`). Elle peut être passée : on saisit souvent le lendemain.
3. Seule une visite porte cette date. La fournir sur une panne ou une réparation est refusé (`422`) : un dépannage **ne compte jamais** comme une visite d'entretien.
4. Un OT qui n'est pas clôturé ne porte pas de date (`422`).
5. La date d'une visite déjà clôturée reste **corrigible**. Une faute de frappe ne doit pas déclarer un appareil conforme à tort. Cette liberté s'arrêtera avec le carnet d'entretien (L2.6), où une correction sera une nouvelle ligne.

### R2 — Dernière visite avant reprise

1. Elle se saisit à la création de l'appareil, se modifie depuis la fiche de l'immeuble et s'importe par CSV.
2. Jamais future : `422` à la saisie, erreur de ligne à l'import.
3. Vide signifie « inconnue ». Rien n'est supposé à sa place.

### R3 — Ce que la conformité compte

1. Visites prises en compte : les OT `visit`, `done`, **datés**, et la dernière visite avant reprise. La plus récente gagne (spec 001, R1.6).
2. Une visite clôturée avant ce lot n'a pas de date. Elle **ne compte pas** tant que quelqu'un ne l'a pas renseignée : mieux vaut un retard à vérifier qu'une conformité inventée.
3. Le tableau affiche la dernière visite connue à côté de l'échéance : le dispatcher voit d'où vient la date.
4. La fiche du contrat et le tableau donnent la même échéance.

### R4 — Le planning repart de la même date

Sans cette règle, la conformité et le planning se contrediraient : visite faite avec deux semaines d'avance, échéance légale le 3 mars, prochaine visite proposée le 9.

1. Le calendrier d'un appareil part de sa **dernière visite connue**, et du début du contrat s'il n'y en a aucune. Cela remplace l'ancrage fixe de la spec 009 (R1.2).
2. À la clôture d'une visite, à la correction de sa date, ou au changement de la dernière visite avant reprise, les visites à venir sont **recalées** : première à un intervalle de la dernière visite, puis une par intervalle.
3. Seules bougent les visites que personne n'a touchées : `new`, sans technicien. Une visite planifiée, en cours ou annulée **garde sa date** ; le créneau qu'elle couvre n'est pas rempli une seconde fois.
4. Si le prochain créneau tombe après la limite légale, la première visite prend la date de la limite, comme au rattrapage (spec 009, R8).
5. Recaler ne crée ni ne supprime aucune visite, et ne dépasse jamais la fin du contrat.
6. Regénérer après coup ne crée pas de doublon : un créneau est couvert par toute visite non datée située à moins d'un demi-intervalle.
7. Un échec du recalage ne fait pas échouer la clôture : la date réelle est l'information qui compte.

### R5 — Isolation (ADR-001)

Visites, appareils et contrats sont lus et recalés dans le seul tenant du jeton.

## Écrans

- **Fiche d'OT** : sur une visite en cours, « Clôturé » ouvre un champ « Date de la visite », rempli à aujourd'hui. Une visite clôturée affiche sa date et permet de la corriger.
- **Fiche d'immeuble** : « Dernière visite avant reprise » sur chaque appareil, modifiable, et dans le formulaire d'ajout.
- **Import** : colonne facultative « Dernière visite », devinée d'après son titre.
- **Conformité** : colonne « Dernière visite ».

## Critères d'acceptation

- [ ] R1, R3 et R4 sont des fonctions pures de `packages/domain`, testées : visite en avance, en retard, portail, visite planifiée ou annulée au milieu, fin de contrat.
- [ ] Les deux champs ont leur défaut de persistance et leur cas dans `legacy-records.test.ts`.
- [ ] L'écriture groupée du recalage est couverte par la suite de contrat du port.
- [ ] Après clôture, la conformité et la première visite au planning ne se contredisent pas.
- [ ] **E2E** : clôturer une visite en retard et voir l'appareil repasser à jour ; importer un parc avec ses dernières visites et n'y voir aucun faux retard.
- [ ] Régression L1.3, L1.5, L1.6, L1.8 verte. `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Démarrer et clôturer en un seul geste** : le cycle `new → in_progress → done` de la spec 007 ne change pas.
- **Visites suivantes à créer au-delà de l'horizon** : toujours à la demande, jusqu'aux tâches de fond (L3.8).
- **Heures d'arrivée et de départ** : L1.16. **Historique complet repris** : L2.11. **Contenu de la visite** : L2.3, L2.4.
- **Contrat qui commence plus tard** : si l'appareil est déjà en retard le jour de la prise d'effet, le rattrapage demande de regénérer ce jour-là.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Recaler le calendrier, pas seulement la conformité | Oui | Deux écrans ne donnent pas deux dates (spec 009, R8) |
| Visite planifiée jamais déplacée | Date limite conservée | Le dispatcher a déjà prévenu le client |
| Date corrigible après clôture | Oui, jusqu'au carnet (L2.6) | Une date fausse déclare un appareil conforme à tort |
| Visites clôturées sans date | Ignorées, à renseigner | Deviner depuis le jour planifié serait inventer une preuve |
| Dernière visite antérieure au contrat | Elle compte | L'appareil n'a pas été visité depuis : le retard est réel |
| Fin de contrat atteinte pendant le recalage | Les visites en trop gardent leur date | Rien n'est annulé sans décision humaine |
