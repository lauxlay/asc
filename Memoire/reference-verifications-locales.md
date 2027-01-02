---
description: "Pièges des vérifications locales : Node 22, ports e2e occupés, cache Turbo"
type: reference
modifie: 2027-01-01
tags:
  - memoire/reference
---

- **Node 22 obligatoire.** Le poste démarre en Node 20 : pnpm 11 plante sur `node:sqlite`. Faire `nvm use` d'abord.
- **Port 4173 déjà pris** par un autre projet : `cd apps/web && E2E_WEB_PORT=4273 E2E_API_PORT=3998 pnpm exec playwright test`, après `pnpm build`.
- **`playwright test` lancé seul ne reconstruit rien** : il teste le dernier `dist/`.
- **Cache Turbo :** un nouveau dossier source de `apps/web` doit être ajouté à `inputs` de `build` dans `turbo.json`, et une variable lue au build à `env`. Sinon, l'ancien build est resservi sans erreur.
- **Zod : `.partial()` garde les `.default()`.** Un `PATCH` dérivé du schéma de création remet alors à zéro les champs non envoyés. Écrire le schéma de modification en entier.
- **`--repeat-each` ne marche pas sur les e2e** : la base est partagée, le second passage retombe sur les fiches du premier.
- **Ne pas enrichir `seed.ts`** pour une démonstration : les e2e s'appuient dessus. Utiliser `apps/api/scripts/demo-data.mjs`.

**Raison :** chaque point a fait échouer ou menti une vérification le 01/01/2027.
