# Contexte du projet

Dernière mise à jour : 2027-01-01, par Claude

Règles : [AGENTS.md](AGENTS.md). Choix déjà faits : [DECISIONS.md](DECISIONS.md). Détail par sujet : [index de la mémoire](Memoire/INDEX.md).

## Description courte

Logiciel de maintenance d'ascenseurs et de portails pour les PME qui les entretiennent : parc, contrats, visites obligatoires, pannes et planning. Le nom « Ascenseur » est provisoire.

Monorepo pnpm en TypeScript : `apps/api` (NestJS), `apps/web` (back-office React et page de présentation), `packages/domain` (règles métier), `packages/contracts` (schémas Zod). `apps/mobile`, `apps/portal` et `packages/ui` sont encore des coquilles vides.

## État actuel

**Sur `main`** (dernier commit : 16/08/2026)
- Phase 0 faite, sauf une mise en ligne vérifiée : rien n'indique dans le dépôt qu'un staging tourne.
- Phase 1 faite : lots L1.1 à L1.9 (parc, clients, import CSV, contrats, conformité, OT, planning, visites générées, recherche).
- Phases 2 à 4 (mobile, devis et factures, portail syndic) : pas commencées.

**En relecture**, PR de la branche `feat/l1-10-equipements-portails` vers `main`
- Type d'équipement ascenseur ou portail ([spec 011](docs/specs/011-types-equipement-portails.md)).
- Page de présentation sur `/presentation/` ([spec 012](docs/specs/012-page-presentation.md)).
- Direction visuelle « Signalétique » et planning refait ([spec 013](docs/specs/013-direction-signaletique.md)).
- Visite de rattrapage des contrats repris en cours de route ([spec 009, R8](docs/specs/009-visites-periodiques.md)).
- Jeu de présentation (`pnpm --filter @asc/api demo`) et cette organisation des fichiers.

**Bloqué par une décision du propriétaire**
- Nom du produit : « Ascenseur » ne convient plus avec les portails.
- Page de présentation : adresse de contact (`CONTACT_EMAIL`) et mentions légales avant toute mise en ligne publique.

## Objectifs en cours

**Avant la présentation**
- [ ] Relire et fusionner la branche en cours.
- [ ] Trancher B8 et B9 (cadence et contrats des portails) avec un professionnel.

**Ensuite**
- [ ] Phase 2, en commençant par L2.1 : sans mobile, aucune visite ne peut être clôturée avec preuve.
- [ ] A2 : droits par rôle, avant tout utilisateur externe.

## Points importants à retenir

- **Clôturer une visite ne remet pas la conformité à jour.** Le tableau calcule depuis la prise d'effet du contrat, car l'historique des visites n'est pas encore relié (prévu en L2.4 et L2.6). En démonstration, un ascenseur sous contrat depuis plus de 6 semaines reste rouge quoi qu'on fasse.
- **Un parc repris apparaît en retard.** Le produit ignore la date de la dernière visite faite avant la reprise : il compte depuis le début du contrat.
- Les rôles sont déclaratifs : tout utilisateur connecté peut tout faire (A2).
- Le réglementaire est à faire valider par un juriste avant toute vente, ascenseurs compris.
- Pièges de l'environnement local : [reference-verifications-locales](Memoire/reference-verifications-locales.md).
