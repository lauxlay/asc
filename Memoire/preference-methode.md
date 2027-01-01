---
description: "Même méthode que rental-simulator, vérifications avant de fusionner, maquette d'abord"
type: preference
modifie: 2027-01-01
tags:
  - memoire/preference
---

- **Même logique que rental-simulator** (le projet ImmoSim du propriétaire) : une seule mémoire, celle-ci, sans copie dans la mémoire privée d'un agent.
- **Avant de fusionner :** `pnpm check` et `pnpm e2e` en local, et le dire dans la PR.
- **Maquette d'abord** pour une grande refonte visible : montrer et faire valider avant de coder.
- **Style, constaté sur ImmoSim :** pages épurées, une idée par section, peu de pastilles, pas d'animation continue d'ombre ou de flou.

**Raison :** demande du propriétaire le 01/01/2027. Les trois derniers points sont repris des notes d'ImmoSim, pas redemandés ici.

**À appliquer :** à chaque session. Voir [reference-verifications-locales](reference-verifications-locales.md).
