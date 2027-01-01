---
description: "Compte GitHub du projet : lauxlay, pour pousser, ouvrir et fusionner les PR"
type: preference
modifie: 2027-01-01
tags:
  - memoire/preference
---

Sur ce dépôt, tout passe par le compte GitHub **`lauxlay`** : push, PR, fusion.

**Raison :** demande du propriétaire le 01/01/2027. Un autre compte peut être actif sur le poste, et GitHub lui refuse l'écriture (erreur 403).

**À appliquer :** vérifier avec `gh auth status` avant de pousser. Pour une seule commande, sans changer le compte actif : `GH_TOKEN="$(gh auth token --user lauxlay)" gh …`. Ne jamais afficher ni écrire le jeton.
