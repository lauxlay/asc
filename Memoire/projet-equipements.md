---
description: "Ajouter un type d'équipement : où l'écrire, quoi vérifier, sources réglementaires des portails"
type: projet
modifie: 2027-01-01
tags:
  - memoire/projet
---

Ajouter un type : une valeur dans `EQUIPMENT_TYPES`, une ligne dans `equipment/maintenance-rules.ts`, ses libellés et son icône dans `apps/web`, ses mots dans `import-plan.ts`. Le typecheck signale les oublis, sauf les mots de l'import.

- **Vérifier la règle avant de la coder.** Une fausse échéance légale est pire que pas d'échéance.
- **Portail d'habitation :** deux visites par an (arrêté du 12/11/1990). Trouvé dans des sources secondaires, texte officiel non relu.
- **Portail de lieu de travail :** l'arrêté du 21/12/1993 ne fixe pas de cadence, il renvoie au dossier de maintenance. Le logiciel applique 6 mois partout, voir B8.
- « Sans objet » et « — » ne veulent pas dire la même chose dans le tableau de conformité : règle inexistante, ou date inconnue.

**À appliquer :** avant les barrières, portes piétonnes, monte-charges ou escaliers mécaniques. Voir la [spec 011](../docs/specs/011-types-equipement-portails.md).
