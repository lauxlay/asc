# 017 — Journal des imports et annulation

> Lot **L1.18**, première moitié (`../03-application/09-decoupage-execution-opus.md`). La seconde réimporte un fichier mis à jour et montre les écarts ; elle s'appuie sur ce journal. · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.3**, **L1.17** (les trois imports), **L1.8** (visites générées).

## Contexte

Un import crée des centaines de fiches d'un coup. Si le fichier était le mauvais, ou une colonne mal choisie, il faut aujourd'hui tout supprimer à la main. La méthode de reprise promet une porte de sortie (`../02-produit/11-reprise-de-l-existant.md`) : **l'import s'annule tant que rien n'a servi**.

Persona : le patron ou le dispatcher, pendant les essais de reprise.

Le risque propre à ce lot est de **supprimer du travail** : une visite planifiée, un contact corrigé, une panne saisie sur un appareil importé. Dans le doute, l'annulation refuse et dit pourquoi.

## Modèle — `import_run`, nouvelle collection

| Champ | Règle |
|---|---|
| `kind` | `customers`, `parc` ou `contracts` |
| `fileName` | Nom du fichier, et de la feuille s'il y en a plusieurs. `null` si inconnu |
| `importedAt`, `importedBy` | Date et auteur, pris par le serveur |
| `counts` | Nombre de fiches créées, par nature, et de fiches complétées |
| `created` | Pour chaque fiche créée : son identifiant et l'empreinte de chaque champ |
| `updated` | Pour chaque client ou immeuble complété : les champs changés, leur valeur d'avant, l'empreinte de la nouvelle |
| `cancelledAt`, `cancelledBy` | `null` tant que l'import n'est pas annulé |

**Une empreinte, pas une copie.** Le journal doit savoir si une fiche a changé, pas ce qu'elle contient. Y recopier les téléphones et les codes d'accès les garderait après leur suppression de la fiche. La [spec 018](018-reimport-comparaison.md) ajoute une exception bornée : la valeur d'avant des champs mis à jour.

## Règles métier

### R1 — Ce qui est noté

1. Chaque import qui crée ou complète au moins une fiche est noté, avec sa date, son auteur et son fichier.
2. Un import qui ne change rien n'est pas noté.
3. Le journal est écrit **avant** les fiches : une panne en cours d'écriture laisse un import annulable, jamais des fiches sans trace.
4. Les imports faits avant ce lot n'y figurent pas et ne s'annulent pas.

### R2 — Ce que fait une annulation

1. Les fiches créées par l'import sont supprimées : clients, contacts, immeubles, appareils, contrats et visites générées.
2. Les fiches qu'il avait complétées retrouvent leur valeur d'avant, pour les seuls champs qu'il avait changés.
3. Une fiche déjà supprimée à la main n'empêche rien.
4. **Tout ou rien** : un seul obstacle, et rien n'est touché.
5. L'import reste dans le journal, marqué annulé, avec ses nombres. Ses empreintes et valeurs d'avant sont effacées.
6. Un import annulé ne s'annule pas une seconde fois. Le fichier peut être importé de nouveau.

### R3 — Ce qui empêche l'annulation

1. **Une fiche de l'import a été modifiée depuis.**
2. **Une visite de l'import a servi** : planifiée, affectée, commencée, clôturée, annulée ou réécrite. Une date limite recalée par le logiciel ne compte pas.
3. **Une autre fiche en dépend** : contact, immeuble, appareil, contrat, panne ou visite ajoutés depuis.
4. Un **import suivant** en dépend : le message nomme cet import, à annuler d'abord. Il ne liste pas ses centaines de fiches.

### R4 — Demander avant d'agir

L'écran montre d'abord ce qui serait supprimé et remis, ou ce qui bloque. L'annulation demande une confirmation. Les obstacles sont revérifiés au moment d'agir.

### R5 — Isolation (ADR-001)

Le journal se lit et s'annule dans le seul tenant du jeton. L'import d'un autre tenant est inconnu (`404`).

## Écran

**Import**, onglet « Historique » : les imports du plus récent au plus ancien, avec fichier, date, auteur et nombres. « Annuler cet import » ouvre le détail et la confirmation.

## Critères d'acceptation

- [x] R2 et R3 testées dans le domaine, obstacle par obstacle.
- [x] La collection a son port, ses deux adaptateurs et sa suite de contrat.
- [x] Importer puis annuler laisse les collections **identiques** à avant, pour les trois imports.
- [x] R5 testée avec deux tenants.
- [x] E2E : annuler un import inutilisé et retrouver le parc d'avant ; un import qui a servi refuse et dit pourquoi.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Réimporter un fichier mis à jour, comparer, trancher un conflit** → seconde moitié de L1.18. Réimporter un appareil existant reste une erreur d'ici là.
- **Annuler une partie d'un import** : on corrige le fichier et on recommence.
- **Rétablir un import annulé** : on redépose le fichier.
- **Réserver l'annulation à certains rôles** → L1.15 (décision A2).

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Fiche modifiée depuis | Bloque tout | Une annulation partielle laisserait un parc que personne ne sait décrire |
| Numéros d'OT des visites supprimées | Perdus | Un trou est sans conséquence (spec 007) ; un numéro réattribué ne l'est pas |
| Empreintes par champ, et non par fiche | Par champ | La comparaison du réimport devra dire **quel** champ a été changé chez nous |
| Aucune limite de durée | Aucune | Ce qui compte est que rien n'ait servi, pas le nombre de jours |
