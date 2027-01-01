# Règles pour les agents

Ce fichier s'adresse à tout agent qui travaille dans ce dépôt, quel que soit l'outil. Une demande explicite de l'utilisateur prime sur ces règles. `CLAUDE.md` ne fait que renvoyer ici : ne rien y écrire.

SaaS de maintenance d'équipements d'immeuble, en commençant par les **ascenseurs et les portails**, pour les PME de maintenance, les syndics et les particuliers. Concurrents à battre : Progilift (métier, mais fermé et daté) et Praxedo (planning, mais ni métier ni offline).

## Avant de travailler

1. Lire [CONTEXT.md](CONTEXT.md) en entier.
2. Lire les derniers logs de `logs/` (les 3 plus récents, s'il y en a).
3. Consulter [DECISIONS.md](DECISIONS.md) et les [ADR](docs/03-application/decisions/) avant de proposer un choix qui a pu être déjà tranché.
4. Parcourir l'index [Memoire/INDEX.md](Memoire/INDEX.md) : lire les notes « Préférences de travail », puis seulement celle du sujet traité.

Un log, une note ou un contexte décrit l'état du projet à sa date : vérifier dans le code avant de s'y fier.

En cas de contradiction, suivre cet ordre :

1. le code, pour ce qui existe ;
2. les ADR et `DECISIONS.md`, pour ce qui est voulu ;
3. `CONTEXT.md` et `Memoire/` ;
4. `logs/`.

Corriger ensuite la note ou le contexte dépassé.

## Où écrire

Sans demande explicite, un agent n'écrit que dans :

| Emplacement | Usage |
|-------------|-------|
| `logs/` | Un log par session de travail |
| `CONTEXT.md` | Avec précaution : corriger ou compléter ce qui a changé, sans réécrire ni effacer le reste |
| `DECISIONS.md` | Ajouter une décision prise ou validée par l'utilisateur, sans modifier les anciennes |
| `Memoire/` | Créer ou compléter une note, et tenir l'index à jour |

## Ce qu'il ne faut pas faire sans demande explicite

- Modifier le code, les tests, la configuration ou la documentation existante.
- Supprimer, déplacer ou renommer un fichier.
- Faire un commit, un push, une fusion ou un déploiement.

Ne jamais écrire de mot de passe, de clé, de jeton ni de donnée personnelle dans ces fichiers.

## Documentation de référence

- **Nomenclature** : `docs/01-business/`, `docs/02-produit/`, `docs/03-application/` (voir [docs/README.md](docs/README.md)). Les dossiers du même nom hors du dépôt sont d'anciennes copies.
- Priorités : `docs/02-produit/06-backlog-priorise-planning.md` · Réglementaire : `docs/02-produit/05-conformite-reglementaire.md` · Questions métier ouvertes : `docs/02-produit/09-decisions-metier-en-attente.md`
- Specs de features : `docs/specs/` — **pas de code sans spec**.

## Décisions non négociables (ADR)

1. Stockage Phase 0 **sans BDD** : fichiers JSON derrière des interfaces repository. UUID applicatifs, `tenant_id` partout, jamais d'accès fichier hors repository (ADR-001).
2. Déploiement Docker + VPS Dokploy/Coolify, volume `data/` persistant (ADR-002).
3. Mobile **offline-first** : aucune feature ne doit exiger le réseau côté technicien.
4. Carnet d'entretien append-only (valeur probante) : INSERT only.

## Conventions

- TypeScript strict partout, Node 22 LTS, monorepo pnpm + Turborepo (structure : `docs/03-application/07-phase0-fondations.md`).
- Code en anglais, glossaire FR→EN figé dans `docs/03-application/03-modele-donnees.md` (`appareil`=`unit`, `portail`=`gate`, `visite`=`maintenance_visit`…).
- Zod à toutes les frontières ; logique métier pure dans `packages/domain` (zéro dépendance framework).
- **Ce qui dépend du type d'équipement** vit dans `packages/domain/src/equipment/maintenance-rules.ts`, jamais dans un `if` ailleurs.
- Dépendances : `apps/* → contracts → domain` ; jamais d'import entre apps.
- Commits conventionnels ; `pnpm check` = lint + typecheck + test + build et `pnpm e2e` = suite Playwright complète — les deux réunis sont exactement ce que fait la CI (`pnpm fix` pour auto-corriger le lint/format). `pnpm e2e` est séparé parce qu'il exige les navigateurs Playwright (`pnpm --filter @asc/web exec playwright install chromium`).
- **Un lot = une branche `feat/lN-M-nom` = une PR** ; merge uniquement CI verte + review ; jamais de commit direct sur `main`.
- Cycle de dev par lot (`docs/03-application/09-decoupage-execution-opus.md`) : feature → intégration UI → **e2e navigateur Playwright du parcours** → suite de régression complète verte → review. Non négociable. Design : shadcn/ui par défaut, zéro custom tant qu'un défaut suffit.
- Multi-agents : rôles dans `.claude/agents/`, périmètres et workflow dans `docs/03-application/08-organisation-multi-agents.md`. Ne pas sortir de son périmètre.
- Règles locales : [apps/api/AGENTS.md](apps/api/AGENTS.md), [apps/web/AGENTS.md](apps/web/AGENTS.md).

## Logs

`Memoire/` dit ce qui est vrai aujourd'hui et se corrige. `logs/` dit ce qui s'est passé : ne pas réécrire un ancien log. Pour l'histoire d'un sujet, chercher son nom dans `logs/` au lieu de tout lire.

Nom du fichier : `logs/YYYY-MM-DD-nom-agent.md`. Si le fichier du jour existe déjà, ajouter une section à la fin au lieu de l'écraser.

```markdown
# YYYY-MM-DD - nom-agent

## Demande
Ce que l'utilisateur a demandé.

## Fait
Ce qui a été fait, avec les fichiers touchés.

## Vérifié
Les contrôles lancés et leur résultat, ou « rien ».

## Reste à faire
Les points ouverts et les blocages.
```

## Notes de mémoire

Une note de `Memoire/` garde un fait durable que ni le code, ni git, ni `docs/` ne donnent : une préférence, une règle, un piège, un défaut connu.

- **Garder une phrase seulement si elle évite une erreur future.** Ni numéro de PR, ni commit, ni récit de chantier : git et `logs/` les ont déjà.
- **Ne pas recopier `docs/`** : y renvoyer. Une tâche va dans `CONTEXT.md`, une décision dans `DECISIONS.md`.
- **Une note par sujet, 3 Ko au plus.** Compléter la note existante avant d'en créer une, et retirer ce qui n'est plus vrai.
- **Index :** une ligne par note, reprise de sa `description` (120 caractères au plus).

Nom du fichier : `preference-sujet.md`, `projet-sujet.md` ou `reference-sujet.md`.

```markdown
---
description: "Résumé en une ligne"
type: projet
modifie: YYYY-MM-DD
tags:
  - memoire/projet
---

Le fait ou la règle.

**Raison :** la raison.

**À appliquer :** ce qu'il faut faire en conséquence.
```

## Obsidian

Ouvrir **la racine du dépôt** comme coffre. Partout, des liens Markdown relatifs avec l'extension : ils marchent dans Obsidian, sur GitHub et pour tous les agents. Pas de liens `[[…]]`.
