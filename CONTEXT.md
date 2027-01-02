# Contexte du projet

Dernière mise à jour : 2027-01-02, par Claude

Règles : [AGENTS.md](AGENTS.md). Choix déjà faits : [DECISIONS.md](DECISIONS.md). Détail par sujet : [index de la mémoire](Memoire/INDEX.md).

## Description courte

Logiciel de maintenance d'ascenseurs et de portails pour les PME qui les entretiennent : parc, contrats, visites obligatoires, pannes et planning. Le nom « Ascenseur » est provisoire.

Monorepo pnpm en TypeScript : `apps/api` (NestJS), `apps/web` (back-office React et page de présentation), `packages/domain` (règles métier), `packages/contracts` (schémas Zod). `apps/mobile`, `apps/portal` et `packages/ui` sont encore des coquilles vides.

## État actuel

**Sur `main`** (au 02/01/2027)
- Phase 0 faite, sauf une mise en ligne vérifiée : rien n'indique dans le dépôt qu'un staging tourne.
- Phase 1 faite : lots L1.1 à L1.9 (parc, clients, import CSV, contrats, conformité, OT, planning, visites générées, recherche).
- Phases 2 à 4 (mobile, devis et factures, portail syndic) : pas commencées.

**Ajouté les 01 et 02/01/2027** (lots L1.10 à L1.13, L1.17 à L1.20)
- Type d'équipement ascenseur ou portail ([spec 011](docs/specs/011-types-equipement-portails.md)).
- Page de présentation sur `/presentation/` ([spec 012](docs/specs/012-page-presentation.md)).
- Direction visuelle « Signalétique » et planning refait ([spec 013](docs/specs/013-direction-signaletique.md)).
- Visite de rattrapage des contrats repris en cours de route ([spec 009, R8](docs/specs/009-visites-periodiques.md)).
- Une visite clôturée remet la conformité à jour et recale les visites suivantes ; dernière visite avant reprise, saisie ou importée ([spec 014](docs/specs/014-visite-faite-conformite.md)).
- Import des clients et contacts ; l'import du parc rattache au client, crée le gardien et garde l'accès ([spec 015](docs/specs/015-reprise-clients-contacts.md)).
- Import des contrats, et fichiers Excel dans les trois imports ([spec 016](docs/specs/016-reprise-contrats-excel.md)).
- Journal des imports, et annulation tant que rien n'a servi ([spec 017](docs/specs/017-journal-annulation-imports.md)).
- Réimport d'un fichier mis à jour : comparaison avec le parc, conflits tranchés à l'écran ([spec 018](docs/specs/018-reimport-comparaison.md)).
- Carte des appareils, positions trouvées d'après l'adresse ou placées à la main ([spec 019](docs/specs/019-carte-appareils.md)).
- Équipe, secteurs et technicien habituel, saisis ou importés ([spec 020](docs/specs/020-equipe-secteurs.md)). Première moitié de L1.20, branche `feat/l1-20-equipe-secteurs`, pas encore fusionnée.
- Jeu de présentation (`pnpm --filter @asc/api demo`) et cette organisation des fichiers.

**Bloqué par une décision du propriétaire**
- Nom du produit : « Ascenseur » ne convient plus avec les portails.
- Page de présentation : adresse de contact (`CONTACT_EMAIL`) et mentions légales avant toute mise en ligne publique.

## Objectifs en cours

**Avant la présentation**
- [ ] Demander à un prospect un export anonymisé de son logiciel actuel (A8).
- [ ] Trancher B8 et B9 (cadence et contrats des portails) avec un professionnel.

**Ensuite**
- [ ] Finir le bureau : L1.20, seconde moitié (absences et véhicules), L1.14 (téléalarme 2G/3G), L1.16 (chronologie des pannes), L1.15 (droits, décision A2), L1.21 (tournée sur la carte).
- [ ] Puis le terrain, à partir de L2.1. Ordre complet dans le [découpage](docs/03-application/09-decoupage-execution-opus.md).
- [ ] Choisir la plateforme de facture électronique début 2027 (A7).

## Points importants à retenir

- **Une visite clôturée avant L1.13 n'a pas de date** et ne compte pas dans la conformité : la renseigner sur la fiche de l'OT.
- **Un parc repris sans date de dernière visite apparaît en retard**, et c'est voulu : rien n'est supposé. Importer la colonne « Dernière visite » ou la saisir sur la fiche de l'immeuble.
- **Conformité et planning partent de la même date** (`completedVisitsOf`, `packages/domain`). Ne jamais recalculer une échéance de visite ailleurs.
- **Un nom de client proche n'est jamais fusionné seul** : toute reconnaissance de client passe par `CustomerMatcher` (`packages/domain`), commun aux deux imports.
- **Un nouvel import passe par `ImportJournalService.record`**, avant d'écrire ses fiches ; une nouvelle fiche qui dépend d'une fiche importée s'ajoute aux obstacles de `planImportCancellation`.
- **Comparer un fichier et une fiche** passe par `ImportComparison` (`packages/domain`). Un nouveau champ importé s'y ajoute, et sa valeur d'avant dans `import-run.schema.ts` : sans cela, l'annulation ne la remettrait pas.
- **Seul `IgnGeocoder` envoie des données à l'extérieur** : voie, code postal, ville ([ADR-004](docs/03-application/decisions/004-carte-et-adresses-ign.md)). Ne pas retirer la marque d'encodage en tête de son fichier : sans elle, le service lit mal les accents et place ailleurs.
- **Les positions vivent à part** (`placements`), jamais dans la fiche de l'immeuble. Pour savoir où est un immeuble, passer par `locationOf` (`packages/domain`).
- **Qui peut recevoir un OT** : `canBeAssigned`. **Qui proposer pour un immeuble** : `technicianSuggester` (`packages/domain`). Ne jamais filtrer sur le rôle.
- **Une personne importée n'a pas de compte** (`passwordHash` nul) : son e-mail peut manquer, et elle ne peut pas se connecter.
- **Codes d'accès** (`site.accessInfo`) : jamais dans la recherche ni dans un message. Tout utilisateur connecté les voit encore (A2).
- Les rôles sont déclaratifs : tout utilisateur connecté peut tout faire (A2).
- Le réglementaire est à faire valider par un juriste avant toute vente, ascenseurs compris.
- Pièges de l'environnement local : [reference-verifications-locales](Memoire/reference-verifications-locales.md).
