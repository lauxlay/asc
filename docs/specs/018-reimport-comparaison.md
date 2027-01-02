# 018 — Réimporter un fichier mis à jour

> Lot **L1.18**, seconde moitié (`../03-application/09-decoupage-execution-opus.md`). S'appuie sur le journal des imports ([spec 017](017-journal-annulation-imports.md)). · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.3**, **L1.17** (les trois imports), **L1.13** (dernière visite), **L1.8** (visites générées).

## Contexte

Pendant quelques semaines, l'ancien logiciel et le nôtre tournent ensemble (`../02-produit/11-reprise-de-l-existant.md`, étape 5). L'ancien continue de changer : visites faites, téléphones corrigés, appareils ajoutés. Jusqu'ici, redéposer un fichier de parc était une erreur, et les écarts sur un contact ou un contrat étaient seulement signalés.

Persona : le patron ou le dispatcher, chaque semaine de la double marche.

Le risque propre à ce lot est d'**écraser une valeur corrigée chez nous**, sans que personne ne s'en aperçoive.

## Le principe

Trois valeurs se comparent, champ par champ :

- **la nôtre**, aujourd'hui sur la fiche ;
- **celle du fichier** ;
- **la dernière connue de l'ancien logiciel** : son empreinte est au journal.

| Chez nous | Dans le fichier | Résultat |
|---|---|---|
| Identique au fichier | | Rien |
| Inchangée depuis le dernier import | Changée | **Mise à jour**, montrée avant de confirmer |
| Changée | Inchangée depuis le dernier import | **La nôtre est gardée**, sans question |
| Changée | Changée aussi | **Question** : garder la nôtre, ou prendre celle du fichier |
| Vide, et jamais importée | Renseignée | Complétée |
| Saisie à la main, ou importée avant le journal | Différente | **Question** : on ne sait pas laquelle est la plus récente |

## Règles métier

### R1 — Reconnaître une fiche

1. **Client** : règles de la spec 015 (R3), inchangées.
2. **Contact** : même nom, chez le même client et pour le même immeuble. Un contact renommé est donc un nouveau contact.
3. **Immeuble** : même adresse. À défaut, même référence d'origine, si elle ne désigne qu'un immeuble et n'a qu'une adresse dans le fichier : son adresse a été corrigée.
4. **Appareil** : dans son immeuble, même référence d'origine, sinon même repère. Un repère identique avec une **autre** référence est une erreur : rien ne dit si l'appareil a été remplacé.
5. **Contrat** : même numéro.
6. Un appareil dont la référence est déjà connue dans un **autre** immeuble est créé, et signalé : c'est souvent une adresse mal écrite.

### R2 — Ce qui se compare

| Fiche | Champs |
|---|---|
| Client (import des clients seulement) | nom, type |
| Contact | fonction, e-mail, téléphone |
| Immeuble | nom, adresse (en un bloc), accès |
| Appareil | repère, type, mise en service, dernier contrôle, dernière visite |
| Contrat | type, début, fin, appareils couverts |

1. **Une case vide ne dit rien** : elle n'efface jamais une valeur.
2. La casse, les accents et la ponctuation des téléphones ne sont pas des écarts.
3. Plusieurs valeurs dans le fichier pour un même champ : si l'une est la nôtre, il n'y a pas d'écart ; sinon, question.
4. **Les appareils couverts par un contrat donnent toujours une question** : c'est une décision, et elle crée des visites.
5. Un contrat reconduit chez nous, sans terme, n'est pas en écart avec une date de fin passée.
6. **Changer le client d'un immeuble reste une erreur** (spec 015, R7.1) : le faire d'abord sur la fiche.
7. Les références d'origine s'ajoutent, elles ne se remplacent pas.

### R3 — Trancher

1. Tant qu'une question reste ouverte, rien n'est importé. Aucune réponse n'est cochée d'avance.
2. Deux boutons répondent à toutes les questions d'un coup.
3. Une réponse ne vaut que pour les deux valeurs montrées. Si l'une change avant la confirmation, la question est reposée.
4. Une valeur gardée est retenue : le même fichier, redéposé, ne repose pas la question.
5. L'écart d'un **code d'accès** est annoncé sans afficher les codes.

### R4 — Fiches absentes du fichier

Si le fichier cite au moins une fiche déjà reprise, l'écran liste celles de même nature, reprises par un import précédent, qui n'y sont plus. Les appareils des immeubles cités viennent en premier. **Rien n'est supprimé** et rien n'est bloqué : un fichier peut ne porter que sur une partie du parc.

### R5 — Après l'import

1. Une dernière visite mise à jour recale les visites à venir, comme à la main (spec 014, R4).
2. Un contrat qui gagne des appareils ou change de fin reçoit les visites manquantes, comme à la main (spec 009, R4). Aucune visite n'est supprimée.
3. Un contrat mis à jour respecte les règles de la spec 005 : un an minimum, un seul contrat à la fois par appareil.
4. Redéposer le même fichier ne crée et ne change rien, et n'est pas noté au journal.

### R6 — Annuler

Un réimport s'annule comme un import (spec 017) : chaque champ mis à jour retrouve sa valeur d'avant, les visites recalées leur date, et les choix faits sont oubliés. Un contrat remis comme avant ne doit pas en chevaucher un autre ajouté depuis.

Pour cela, le journal garde la **valeur d'avant** des seuls champs mis à jour. Elle est effacée à l'annulation, ou quand la fiche du client, du contact ou de l'immeuble est supprimée.

### R7 — Isolation (ADR-001)

Le journal et les fiches comparés sont ceux du seul tenant du jeton.

## Écran

Dans les trois onglets d'import, une carte « Comparaison avec votre parc » : les questions, puis les valeurs mises à jour, puis les fiches absentes.

## Critères d'acceptation

- [x] Chaque ligne du tableau « Le principe » testée dans le domaine.
- [x] R1 et R2 testées pour les trois imports.
- [x] Redéposer les trois fichiers d'exemple ne change rien et ne note rien.
- [x] Réimporter puis annuler laisse les collections identiques à avant.
- [x] R7 testée avec deux tenants.
- [x] E2E : importer, modifier une fiche à la main, réimporter un fichier mis à jour, trancher le conflit.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Supprimer ou archiver les fiches absentes** : à la main, fiche par fiche.
- **Reconnaître un contact renommé** : il est ajouté, et l'ancien est listé comme absent.
- **Supprimer les visites prévues après une fin de contrat avancée** : même comportement qu'à la main.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Valeur saisie à la main et différente | Question | La garder en silence cacherait l'écart ; la remplacer perdrait une saisie |
| Mise à jour sans question si rien n'a changé chez nous | Appliquée, et montrée | 500 dernières visites par semaine : une question par ligne découragerait |
| Adresse en un bloc | Un seul choix | Garder notre rue avec leur ville n'aurait pas de sens |
| Fiches absentes | Listées, sans action | Un fichier partiel les ferait toutes supprimer |
