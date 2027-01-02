# Décisions

Les décisions importantes du projet, la plus récente en haut. Une décision remplacée n'est pas effacée : on ajoute la nouvelle en indiquant celle qu'elle remplace.

Les décisions d'architecture restent dans les [ADR](docs/03-application/decisions/) : stockage sans BDD (001), Docker (002), back-office en PWA (003). Les questions métier encore ouvertes sont dans le [registre](docs/02-produit/09-decisions-metier-en-attente.md).

## Modèle à copier

```markdown
## YYYY-MM-DD - Titre court

**Décision :** ce qui a été décidé.

**Raison :** pourquoi ce choix, et les options écartées si c'est utile.

**Note :** lien vers la note de mémoire, s'il y en a une.
```

<!-- Ajouter les décisions sous cette ligne -->

## 2027-01-01 - De l'ascenseur à la maintenance d'équipements

**Décision :** le produit couvre la maintenance d'équipements d'immeuble, pas seulement les ascenseurs. Premier axe : ascenseur et portail. Les autres équipements viennent ensuite. Remplace « extension portes automatiques » classée « plus tard » dans la roadmap.

**Raison :** non notée.

**Note :** [projet-equipements](Memoire/projet-equipements.md)

## 2027-01-01 - Même méthode de travail que rental-simulator

**Décision :** règles dans `AGENTS.md`, état dans `CONTEXT.md`, choix dans `DECISIONS.md`, savoir durable dans `Memoire/`, historique dans `logs/`. Tout est lisible par n'importe quel agent et dans Obsidian.

**Raison :** retrouver la même logique d'un projet à l'autre. Une différence : ce dépôt garde des `CLAUDE.md` d'une ligne, qui renvoient vers `AGENTS.md`, parce que des agents et des docs existants les citent.

**Note :** [preference-methode](Memoire/preference-methode.md)

## 2027-01-01 - Direction visuelle « Signalétique », aux couleurs de maia-78.fr

**Décision :** le back-office et la page de présentation passent en anthracite et orange, d'après les couleurs de maia-78.fr, avec une composition inspirée des panneaux d'immeuble. Remplace le thème neutre par défaut de shadcn/ui.

**Raison :** choisie par le propriétaire parmi trois maquettes (Signalétique, Registre, Pupitre). Seules les couleurs sont reprises du site, ni le logo ni les textes.

**Note :** [spec 013](docs/specs/013-direction-signaletique.md)

## 2027-01-01 - Un contrat repris en cours de route reçoit sa visite déjà due

**Décision :** à la génération, si la première échéance légale tombe avant le prochain créneau, une visite est créée à cette date exacte, même passée.

**Raison :** le planning proposait une visite après la date limite affichée par la conformité.

**Note :** [spec 009, R8](docs/specs/009-visites-periodiques.md)

## 2027-01-02 - Reprise des clients : trois règles

**Décision :** à l'import, un contact déjà enregistré n'est pas modifié, l'écart est signalé ; le type de client manquant se choisit une fois par import ; un téléphone à neuf chiffres retrouve le zéro effacé par Excel.

**Raison :** validé par le propriétaire en fusionnant la PR #20, où ces trois choix étaient posés.

**Note :** [spec 015](docs/specs/015-reprise-clients-contacts.md)

## 2027-01-02 - Reprise des contrats : quatre règles

**Décision :** à l'import, une seule réponse par fichier dit ce que signifient les dates de fin passées ; une dernière visite inconnue est signalée sans bloquer ; un immeuble cité seul couvre tous ses appareils ; un code postal à quatre chiffres retrouve son zéro.

**Raison :** validé par le propriétaire en fusionnant la PR #21, où ces quatre choix étaient posés.

**Note :** [spec 016](docs/specs/016-reprise-contrats-excel.md)

## 2027-01-02 - Annulation d'un import : trois règles

**Décision :** une seule fiche modifiée bloque toute l'annulation ; aucune limite de durée ; les numéros d'OT des visites supprimées ne sont pas réutilisés.

**Raison :** validé par le propriétaire en fusionnant la PR #22, où ces trois choix étaient posés.

**Note :** [spec 017](docs/specs/017-journal-annulation-imports.md)

## 2027-01-02 - Réimport d'un fichier : cinq règles

**Décision :** une valeur saisie à la main et différente du fichier déclenche une question ; une valeur inchangée chez nous se met à jour sans question ; l'adresse se garde ou se remplace en un bloc ; les fiches absentes du fichier sont listées, sans action ; changer les appareils couverts par un contrat demande toujours un accord.

**Raison :** validé par le propriétaire en fusionnant la PR #23, où ces cinq choix étaient posés.

**Note :** [spec 018](docs/specs/018-reimport-comparaison.md)

## 2027-01-02 - Carte et adresses : les services de l'IGN

**Décision :** le fond de carte et la recherche d'adresses viennent de l'IGN. Notre serveur n'envoie que la voie, le code postal et la ville.

**Raison :** choisie par le propriétaire face à Google Maps et au placement à la main : gratuit, sans clé, et les positions peuvent être gardées.

**Note :** [ADR-004](docs/03-application/decisions/004-carte-et-adresses-ign.md)

## 2027-01-02 - Carte des appareils : quatre règles

**Décision :** une adresse changée après un placement à la main garde sa position, marquée « à vérifier » ; un immeuble placé à la main n'empêche pas d'annuler son import, et sa position est perdue ; un portail sans position propre prend celle de l'immeuble ; seul le retard est en rouge sur la carte.

**Raison :** validé par le propriétaire en fusionnant la PR #24, où ces quatre choix étaient posés.

**Note :** [spec 019](docs/specs/019-carte-appareils.md)
