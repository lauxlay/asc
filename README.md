# asc — SaaS de maintenance d'ascenseurs et de portails

Monorepo du SaaS de gestion / maintenance / intervention d'ascenseurs et de portails pour PME de maintenance, syndics-copros et particuliers.

Contexte produit, architecture et décisions : [`docs/`](docs/README.md). Conventions de travail : [`AGENTS.md`](AGENTS.md) · état du projet : [`CONTEXT.md`](CONTEXT.md).

## Prérequis

- **Node 22 LTS** (`.nvmrc` — `nvm use`)
- **pnpm 11** via Corepack (`corepack enable`)

## Démarrer

```bash
nvm use
corepack enable
pnpm install
pnpm check
```

## Commandes

| Commande | Effet |
|---|---|
| `pnpm check` | lint + typecheck + test + build — **identique à la CI** |
| `pnpm fix` | corrige lint et formatage (Biome) |
| `pnpm typecheck` / `pnpm test` / `pnpm build` | une étape à la fois |
| `pnpm e2e` | suite Playwright complète (navigateurs requis) |
| `pnpm dev` | serveurs de dev (au fur et à mesure des lots) |

## Présenter le produit

```bash
docker compose up --build                             # back-office sur /, présentation sur /presentation/
docker compose exec app node apps/api/dist/seed.js    # comptes de démonstration
pnpm --filter @asc/api demo                           # parc de présentation, par l'API (port 3000)
```

`CONTACT_EMAIL` dans `.env` ajoute le bouton de contact à la page de présentation.

## Structure

```
apps/
  api/        # NestJS — seule app à toucher au stockage (ADR-001)
  web/        # back-office React + Vite, PWA installable (ADR-003)
  portal/     # portail client Next.js
  mobile/     # app technicien Expo, offline-first
packages/
  domain/     # entités et règles métier PURES (zéro dépendance framework)
  contracts/  # schémas Zod des API, partagés client/serveur
  ui/         # composants React partagés web/portal
  config/     # presets tsconfig et Biome partagés
docs/         # nomenclature projet (business, produit, application, ADR, specs)
```

Règle de dépendances : `apps/* → contracts → domain`, `apps/* → ui`. Jamais d'import entre apps, jamais de logique métier hors de `domain`.

## Docker

```bash
cp .env.example .env          # renseigner JWT_SECRET : openssl rand -base64 48
docker compose up --build
docker compose exec app node apps/api/dist/seed.js   # jeu de démonstration
```

Une image unique sert l'API sur `/api` et le back-office sur `/`, avec `data/` en volume persistant. Détails et procédure de déploiement : [`docs/03-application/10-deploiement.md`](docs/03-application/10-deploiement.md).

## Contribuer

Un lot (`docs/03-application/09-decoupage-execution-opus.md`) = une branche `feat/lN-M-nom` = une PR. Commits conventionnels, merge uniquement CI verte + review, jamais de commit direct sur `main`.
