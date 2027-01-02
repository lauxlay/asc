# 020 — Équipe et secteurs

> Lot **L1.20**, première moitié (`../03-application/09-decoupage-execution-opus.md`). Absences et véhicules : seconde moitié. · Périmètre : `packages/domain`, `packages/contracts`, `apps/api`, `apps/web`. Cycle complet 1→5.
> **Imbrications : L1.7** (utilisateurs, planning), **L1.17** (import du parc), **L1.18** (journal, réimport, annulation).

## Contexte

Une entreprise qui change de logiciel n'a pas que des appareils à reprendre. Elle a une équipe et des habitudes : qui travaille quels jours, dans quel secteur, et surtout **quel technicien va dans quel immeuble**. Sans cela, le premier planning est à refaire de mémoire (`../02-produit/11-reprise-de-l-existant.md`).

Persona : le patron, une fois à la reprise ; puis le dispatcher, chaque jour, qui veut savoir à qui confier une visite.

## Règles métier

### R1 — La fiche d'une personne

La fiche complète le compte utilisateur (spec 008, R1). Tout est facultatif sauf le nom.

| Champ | Règle |
|---|---|
| Intervient sur le terrain | Décide qui a une ligne au planning, **quel que soit son rôle** (question C6) |
| Téléphone | Texte libre |
| Secteurs | Aucun, un ou plusieurs |
| Jours travaillés | Du lundi au dimanche. Aucun coché = **non renseigné**, jamais « ne travaille pas » |
| Point de départ | Un dépôt ou une commune. L'écran dit de ne pas saisir d'adresse personnelle |
| Habilitations | Un nom, et une date de fin si elle existe |
| Références d'origine | Matricule dans l'ancien logiciel |

1. À la création, « intervient sur le terrain » est coché pour un technicien et décoché pour les autres rôles. Les comptes déjà créés gardent leur ligne au planning.
2. Une habilitation est **périmée** le lendemain de sa date de fin, et **à renouveler** dans les soixante jours qui précèdent. Sans date, elle est affichée sans échéance : rien n'est supposé.

### R2 — Une personne sans compte

1. Une personne importée **n'a pas de compte** : elle figure au planning, mais ne peut pas se connecter. Son e-mail peut manquer.
2. Un administrateur ouvre le compte depuis la fiche, avec un e-mail et un mot de passe initial. L'e-mail reste unique dans l'entreprise, sans tenir compte de la casse.
3. Essayer de se connecter sans compte ouvert donne la même erreur qu'un mot de passe faux (spec 008, R1.9).
4. Aucun mot de passe n'est lu dans un fichier.

### R3 — Secteurs

1. Un secteur a un **nom** et des **codes postaux**. Un immeuble est dans le secteur de son code postal : rien à saisir immeuble par immeuble.
2. Un code postal n'appartient qu'à un secteur. Le nom est unique, à l'écriture près.
3. L'écran propose les codes postaux du parc qui n'ont pas encore de secteur.
4. Un secteur encore donné à une personne ne se supprime pas : le retirer d'abord de sa fiche (même règle que C4).

### R4 — Le technicien d'un immeuble

1. Un immeuble peut avoir un **technicien habituel**, choisi sur sa fiche ou repris du fichier du parc.
2. À défaut, le logiciel **propose** le technicien du secteur, s'il est le seul. Deux techniciens sur le même secteur : aucun n'est proposé, le logiciel ne tire pas au sort.
3. Un technicien habituel désactivé, ou qui n'intervient plus sur le terrain, n'est plus proposé. La fiche de l'immeuble le signale, sans l'effacer.
4. Le technicien proposé s'affiche sur les cartes « À placer » du planning. Rien n'est affecté tout seul.

### R5 — Le planning

1. Une ligne par personne active **qui intervient sur le terrain**. Les autres apparaissent seulement si elles portent des OT dans la semaine : rien ne disparaît en silence (spec 008, R5.3).
2. On ne confie pas d'OT à une personne qui n'intervient pas sur le terrain : même refus que pour un compte désactivé.
3. Un jour non travaillé est grisé et annoncé. On peut quand même y placer un OT : une panne n'attend pas. La case affiche alors « Jour non travaillé ».

### R6 — Importer l'équipe

Un onglet de plus dans l'import, avec les règles communes : analyse sans rien écrire, colonnes reconnues, tout ou rien, réimport et annulation.

1. Colonnes : nom (obligatoire), prénom, matricule, e-mail, téléphone, secteur, jours travaillés, point de départ, habilitation, date de fin.
2. **Plusieurs lignes pour une personne** : ses habilitations et ses secteurs s'ajoutent. Plusieurs habilitations ou secteurs peuvent aussi tenir dans une cellule, séparés par une virgule ou un point-virgule. La même habilitation deux fois : la date la plus lointaine vaut.
3. Jours lus : « lundi au vendredi », « lun-ven », « lundi, mardi », « LMMJV », « tous les jours ». Une écriture inconnue est une erreur, jamais une supposition.
4. Un secteur inconnu est créé, sans code postal. S'il est écrit comme un code postal, il le prend.
5. **Reconnaître une personne** : même matricule, sinon même e-mail, sinon même nom, dans un sens ou dans l'autre (« Vidal Marc » = « Marc Vidal »). Deux matricules différents font deux personnes.
6. Une personne nouvelle est créée technicien, active, sur le terrain et sans compte. Une personne déjà là garde son rôle, son état et son compte.
7. L'e-mail d'un compte ouvert ne change jamais par import : c'est son identifiant de connexion.

### R7 — Le technicien habituel, dans le fichier du parc

1. Une colonne facultative de plus. La personne est cherchée par son nom ou son matricule.
2. Un nom inconnu, porté par deux personnes, ou celui de quelqu'un qui ne va pas sur le terrain est **signalé sans bloquer** : l'immeuble est repris sans technicien habituel. Importer l'équipe d'abord, puis redéposer le fichier, complète les immeubles.
3. Deux techniciens pour un même immeuble nouveau : le premier est pris, et c'est signalé.

### R8 — Réimporter et annuler

1. Les champs de la fiche et le technicien habituel se comparent comme les autres (spec 018).
2. Annuler l'import de l'équipe est refusé si une personne a servi : compte ouvert, fiche modifiée, OT confié, ou immeuble dont elle est le technicien habituel.

### R9 — Isolation (ADR-001)

Personnes et secteurs se lisent et s'écrivent dans le seul tenant du jeton.

### R10 — Données personnelles

1. Seulement ce qui sert au planning : ni adresse personnelle, ni paie, ni santé.
2. Le planning ne reçoit ni le téléphone, ni le point de départ, ni les habilitations : ils restent sur la page de l'équipe.
3. Comme tout le reste, la page de l'équipe est visible de tout utilisateur connecté, tant que les droits n'existent pas (L1.15, A2).

## Critères d'acceptation

- [x] R1.2, R4, R6 et R7 sont des fonctions pures de `packages/domain`, testées.
- [x] Contrat du repository des secteurs et nouvelles méthodes des utilisateurs vérifiés sur les deux adaptateurs.
- [x] Les utilisateurs et immeubles écrits avant ce lot se relisent.
- [x] R2 testée par l'API : connexion refusée sans compte, compte ouvert, e-mail déjà pris.
- [x] R8 testée : réimport, conflit, annulation, refus d'annuler.
- [x] R9 testée avec deux tenants.
- [x] E2E : importer quatre techniciens, ouvrir un compte, donner un code postal à un secteur, retrouver le technicien proposé sur un immeuble et au planning.
- [x] `pnpm check` et `pnpm e2e` verts.

## Hors scope

- **Absences, congés et véhicules** : seconde moitié de L1.20.
- **Avertir si l'habilitation manque pour un OT** : L1.21, quand on saura laquelle chaque travail demande.
- **Justificatif d'une habilitation** : il faut d'abord stocker des fichiers (L2.11).
- **Tournées types** : L1.21.
- **Droits sur ces données** : L1.15.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Secteur d'un immeuble | Déduit de son code postal | Rien à saisir, et un immeuble ajouté demain y est déjà |
| Technicien inconnu dans le fichier du parc | Signalé, sans bloquer | Le parc ne doit pas attendre l'équipe |
| Personne importée | Technicien, sur le terrain, sans compte | C'est l'équipe du planning qu'on reprend |
| Jour non travaillé | Avertit, n'interdit pas | Les pannes du week-end existent |
| Habilitation périmée | En rouge | C'est du réglementaire, comme une échéance dépassée (spec 013) |
