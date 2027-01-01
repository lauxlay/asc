# 011 — Types d'équipement : ascenseurs et portails

> Lot **L1.10** (`../03-application/09-decoupage-execution-opus.md`) · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications déclarées : L0.2, L1.1, L1.3, L1.4, L1.5, L1.6, L1.8.**
>
> **Parcours de référence** : « onboarding nouveau client » (`../02-produit/07-principes-ux.md`).

## Contexte

Décision du 01/01/2027 (`../../DECISIONS.md`) : le produit s'ouvre à la maintenance d'équipements d'immeuble, en commençant par l'axe **ascenseur + portail**. Le même prestataire, le même syndic et le même immeuble portent souvent les deux.

Jusqu'ici, tout appareil est un ascenseur : visite toutes les 6 semaines, contrôle quinquennal. Appliquer ces règles à un portail annoncerait des retards faux, ce qui est la pire chose que le tableau de conformité puisse faire.

## Modèle — un champ ajouté

| Champ | Type | Règle |
|---|---|---|
| `unit.equipmentType` | `elevator` \| `gate` | Obligatoire en base, `elevator` par défaut à la création et à la lecture des données antérieures |

`gate` couvre les portails et les portes de garage **automatiques ou semi-automatiques**. L'écran dit « Portail ».

## Règles métier

### R1 — Une fiche de règles par type

1. Toutes les règles qui dépendent du type vivent dans **un seul tableau** du domaine (`equipment/maintenance-rules.ts`). Ajouter un type, c'est ajouter une ligne ; aucun `if (type === …)` ailleurs.
2. Les valeurs :

| Règle | Ascenseur | Portail |
|---|---|---|
| Échéance légale de visite | 6 semaines (`visit_6w`) | 6 mois (`visit_6m`) |
| Fenêtre d'alerte de la visite | 7 jours | 30 jours |
| Cadence de génération | 35 jours | 161 jours (23 semaines) |
| Contrôle quinquennal | 5 ans, alerte à 6 mois | sans objet |
| Criticité « personne bloquée » | oui | non |

3. Le calcul de la visite est le même pour tous : dernière visite réalisée, sinon prise d'effet du contrat (spec 001, R1).

### R2 — Conformité

1. Un portail **n'a jamais** d'échéance quinquennale, même si une date de mise en service ou de contrôle est renseignée.
2. L'écran distingue « sans objet » (la règle n'existe pas pour ce type) de « — » (date inconnue).
3. Le tableau se filtre par type. Ce filtre change le **périmètre** : les compteurs le suivent. Le filtre par statut, lui, ne change toujours pas les compteurs (spec 006, R5).

### R3 — Génération des visites

1. Chaque appareil d'un contrat suit la cadence de son type. Un contrat peut mêler ascenseurs et portails.
2. L'ancrage sur `startsOn`, l'horizon de 12 mois et l'idempotence (spec 009) ne changent pas. Les dates des ascenseurs restent identiques.

### R4 — Ordres de travail

1. « Personne bloquée » est refusée (`422`) sur un type qui n'a pas de cabine, à la création comme à la modification.
2. L'écran de saisie ne propose que les criticités permises.

### R5 — Import CSV

1. Colonne facultative « Type d'appareil ». Absente ou vide : ascenseur.
2. Valeurs reconnues, sans casse ni accents : « ascenseur » ; « portail », « portail automatique », « porte de garage », « porte automatique de garage ».
3. Une valeur inconnue est une erreur de ligne. La traiter en ascenseur donnerait de fausses échéances.

### R6 — Données antérieures

Un appareil enregistré avant ce lot se lit `elevator`.

## Critères d'acceptation

- [ ] Règles testées dans le domaine, dont les fins de mois (31 août + 6 mois).
- [ ] Les tests existants des ascenseurs passent sans changement de dates.
- [ ] Lecture des données antérieures couverte par `legacy-records.test.ts`.
- [ ] **E2E Playwright** : ajouter un portail, le couvrir, voir 2 visites sur douze mois, pas de quinquennal, et pas de « personne bloquée ».
- [ ] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- Portes piétonnes, barrières, monte-charges, escaliers mécaniques : types suivants, une ligne de règles chacun après vérification réglementaire.
- Fiche technique propre à chaque type (motorisation, cellules, tablier).
- Checklists par type → avec **L2.3**.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Échéance de visite d'un portail | 6 mois | L'arrêté du 12/11/1990 (habitation) demande deux visites par an. Sur un lieu de travail, l'arrêté du 21/12/1993 renvoie au dossier de maintenance : cadence à saisir au cas par cas, remontée en **B8** |
| Cadence de génération d'un portail | 161 jours | Même logique de marge que B7 : environ trois semaines de rattrapage |
| Une entité `unit`, pas une table par type | Un champ | Contrats, OT, planning et recherche marchent déjà sur `unit` |
| Contrats « minimal / étendu » pour un portail | Conservés | Ce sont les contrats types des ascenseurs (arrêté du 7/11/2012). Le type n'influe sur aucune échéance. Remonté en **B9** |
| Libellé court « Portail » | Oui | Le mot du gardien au téléphone |
