# Décisions métier en attente

> Statut : vivant — registre des arbitrages produit soulevés pendant le développement et laissés ouverts.

## À quoi sert ce document

Chaque lot développé produit des choix que les docs ne couvraient pas. Ils sont tranchés sur le moment — sinon rien n'avance — avec l'option la plus simple, et consignés dans la table **« Choix non couverts par les docs »** de la spec du lot.

Ce document rassemble ceux qui **méritent une vraie décision métier**, pour qu'ils ne restent pas enterrés dans une spec que personne ne relit. Il ne bloque aucun développement : tout ce qui est listé ici a déjà une implémentation par défaut qui fonctionne.

**Cycle de vie d'une entrée** : soulevée ici → tranchée par le produit → la règle part dans le document de référence qui convient (`05-conformite-reglementaire.md` pour le réglementaire, `../03-application/03-modele-donnees.md` pour le modèle) → l'entrée disparaît d'ici, et la spec concernée est mise à jour.

## Vue d'ensemble

| # | Sujet | Origine | Urgence |
|---|---|---|---|
| **A1** | Durée du préavis de résiliation | Spec 001 → 005 | **Une feature attend** |
| **A2** | Qui a le droit de faire quoi ? (rôles) | Spec 008 | Portée par L1.15, avant L2.1 |
| **A3** | Quelles causes de panne proposer ? | Lot L1.16 | Avant L1.16 |
| **A4** | Que contiennent les checklists ? | Lot L2.3 | Avant L2.3 |
| **A5** | Quand passer au remplaçant d'astreinte ? | Lot L2.9 | Avant L2.9 |
| **A6** | SQLite ou PostgreSQL ? | Lot L3.13 | Avant L3.13 |
| **A7** | Quelle plateforme de facture électronique ? | Lot L3.2 | **Début 2027** |
| **A8** | Quel premier client, et quel export réel ? | Lot L3.6 | **Dès maintenant** |
| **A9** | Quelle carte, quel calcul de tournée ? | Lots L1.19, L2.13 | Avant L1.19 |
| ~~B1~~ | ~~Le gardien : contact du client ou de l'immeuble ?~~ | Spec 003 | ✅ **Tranchée** — voir ci-dessous |
| B2 | La liste des types de client est-elle complète ? | Spec 003 | Reprise de données si ça change |
| B3 | Un immeuble peut-il avoir plusieurs clients ? | Spec 003 | Reprise de données si ça change |
| B4 | Un appareil peut-il avoir deux contrats actifs ? | Spec 005 | Reprise de données si ça change |
| B5 | Appareils sans repère hérités : défaut ou reprise ? | Lot L1.1 | Reprise de données si ça change |
| B6 | Faut-il un soft delete ? | Spec 003 | Reprise de données si ça change |
| B7 | Quelle marge sur la cadence des visites ? | Spec 009 | Reprise de données si ça change |
| B8 | Quelle cadence pour les portails ? | Spec 011 | Reprise de données si ça change |
| B9 | Quels contrats types pour un portail ? | Spec 011 | Reprise de données si ça change |
| C1 | Le rôle d'un contact : texte libre ou liste fermée ? | Spec 003 | À revoir avec l'usage |
| C2 | Faut-il contraindre le code postal ? | Spec 002 | À revoir avec l'usage |
| C3 | Réimport : erreur ou mise à jour ? | Spec 004 | À revoir avec l'usage |
| C4 | Suppressions : refus ou cascade ? | Specs 002, 003, 005 | À revoir avec l'usage |
| C5 | Transfert de contrat : refus ou reprise automatique ? | Spec 005 | À revoir avec l'usage |
| C6 | Le planning doit-il ne montrer que les techniciens ? | Spec 008 | À revoir avec l'usage |
| C7 | Peut-on dater une intervention sans savoir qui la fera ? | Spec 008 | À revoir avec l'usage |

---

## A — À trancher avant de coder

### A1 — Durée du préavis de résiliation

**Origine** : la spec 001 (moteur d'échéances) a explicitement renvoyé au lot L1.4 les échéances contractuelles (`kind: contract`), en notant « la règle de préavis n'est pas arrêtée ». Le lot L1.4 est fait, et la règle n'est toujours pas arrêtée.

**Ce que disent les docs** : `05-conformite-reglementaire.md` liste la feature — « Contrat 1 an min | Gestion des dates, tacite reconduction, préavis résiliation » — mais **ne donne aucune durée**.

**Ce qui est en place** : les deux échéances réglementaires (visite 6 semaines, quinquennal 5 ans) sont calculées et affichées. La durée minimale d'un an est contrôlée à la signature. Le préavis, lui, n'existe pas.

**La question** : combien de temps avant le terme faut-il alerter, et selon quelle règle ?

- Une durée fixe (30 jours ? 3 mois ?) ?
- Une durée portée par le contrat lui-même, saisie au cas par cas ?
- Une durée qui dépend du type de contrat, ou de la nature du client (copropriété vs professionnel) ?

**Pourquoi ça ne s'invente pas** : une alerte de préavis ratée, c'est un contrat reconduit tacitement pour un an contre le gré du client. Une alerte inventée trop tôt ou trop tard est pire que pas d'alerte du tout, parce qu'on lui fera confiance.

**Ce que ça débloque** : un troisième type d'échéance dans le tableau de conformité (L1.5), et les notifications de L3.5.

**Élément nouveau (01/01/2027)** : l'article R. 134-7 laisse le contrat fixer la reconduction et la résiliation. Il n'impose trois mois de préavis que si des travaux importants sont confiés à une autre entreprise. **Recommandation** : une durée saisie sur chaque contrat, sans valeur par défaut (L3.7). À valider.

### A2 — Qui a le droit de faire quoi ?

**Origine** : le lot L1.7 ajoute la gestion des utilisateurs et a dû constater que **le rôle est purement déclaratif** depuis L0.4. Tout utilisateur authentifié peut tout faire : un `accountant` peut supprimer un immeuble, un `technician` peut résilier un contrat, et — depuis ce lot — créer un compte `admin`.

**Ce que disent les docs** : `../03-application/03-modele-donnees.md` fixe quatre rôles (`admin`, `dispatcher`, `technician`, `accountant`) et `06-securite-rgpd.md` évoque le moindre privilège, mais **aucune matrice rôle × permission n'existe**, et **aucun lot du découpage ne porte les autorisations**. Ce n'est pas un oubli de spec : c'est un trou dans la planification.

**La question**, en deux temps :

1. *Produit* : quelle matrice ? Qui crée des utilisateurs, qui signe un contrat, qui supprime un immeuble, qui voit les montants ?
2. *Planification* : dans quel lot ? Plus tard elle arrive, plus il y a d'endpoints écrits sans elle — et chacun devra être relu un par un.

**Pourquoi ça ne s'invente pas** : une matrice de permissions inventée se découvre en production, quand un utilisateur légitime est bloqué au mauvais moment. À l'inverse, un rôle qui ne protège rien donne une fausse assurance : l'écran affiche « comptable », et le comptable peut tout casser.

**Ce qui atténue le risque aujourd'hui** : Phase 0 mono-tenant, une poignée d'utilisateurs internes d'une même PME qui se connaissent. Le risque devient réel avec le portail client (Phase 4), où des utilisateurs **externes** entrent dans le système.

**Ce que ça débloque** : rien qui attende — d'où le classement. Mais c'est la seule entrée A dont le coût **augmente à chaque lot livré**.

**Proposition à valider (01/01/2027)**, pour L1.15 :

| | Administrateur | Planificateur | Technicien | Comptable |
|---|---|---|---|---|
| Comptes utilisateurs | Oui | Non | Non | Non |
| Parc, clients, import | Oui | Oui | Lecture | Lecture |
| Supprimer un immeuble ou un client | Oui | Non | Non | Non |
| Contrats | Oui | Lecture | Lecture, sans les prix | Oui |
| Planning et OT | Oui | Oui | Ses OT | Lecture |
| Devis et factures | Oui | Devis | Non | Oui |

### A3 — Quelles causes de panne proposer ?

Une liste courte par équipement, lisible par le client. Point de départ : portes, commande, traction, alarme, mauvais usage ou vandalisme, électricité de l'immeuble, cause inconnue ; pour un portail : cellules, moteur, guidage, télécommande, choc de véhicule. À corriger avec un technicien : changer la liste plus tard fausse les statistiques.

### A4 — Que contiennent les checklists ?

Les rythmes légaux sont connus (`05-conformite-reglementaire.md`). Le détail des points pour un ascenseur vient de l'annexe de l'arrêté du 18 novembre 2004, **non lue à ce jour**. À récupérer sur Légifrance, puis à relire avec un technicien.

### A5 — Quand passer au remplaçant d'astreinte ?

Combien de minutes sans réponse pour une personne bloquée ? Et qui est prévenu si personne ne répond ?

### A6 — SQLite ou PostgreSQL ?

L'ADR-001 prévoit SQLite puis PostgreSQL. **Recommandation** : aller directement à PostgreSQL si le portail client suit de près, pour ne migrer qu'une fois. Coût : un service de plus à héberger et à sauvegarder.

### A7 — Quelle plateforme de facture électronique ?

Nos clients doivent émettre au 1er septembre 2027. Trois choix : produire le fichier et laisser le client le transmettre, brancher une plateforme agréée, ou ne pas facturer dans l'outil la première année. Le deuxième demande un contrat avec un partenaire : c'est le délai à surveiller.

### A8 — Quel premier client, et quel export réel ?

Aucune documentation publique ne décrit les exports de Progilift. Sans vrai fichier, le lot L3.6 serait inventé. À demander à une entreprise intéressée : un export anonymisé, ou la simple liste des colonnes ; la version du logiciel, installée ou en ligne ; la durée acceptable de double fonctionnement. Le fichier ne doit **jamais** entrer dans le dépôt, qui est public.

### A9 — Quelle carte, quel calcul de tournée ?

**Recommandation pour la carte** : les services publics de l'IGN (Géoplateforme), avec la bibliothèque libre MapLibre. Leurs conditions admettent un usage commercial. Le service d'adresses accepte 50 requêtes par seconde et des fichiers CSV, et donne un score de fiabilité ; testé le 01/01/2027. Limites : pas de garantie de disponibilité trouvée, licence propre à chaque donnée, France seulement. Google Maps est payant à l'usage.

**Recommandation pour le calcul** : essayer VROOM avec OSRM, libres et hébergés chez nous. VROOM gère les horaires et les compétences. Coût : un serveur plus gros et des données routières à mettre à jour. Le service d'itinéraire de l'IGN est l'autre piste, limité en nombre d'appels.

À consigner dans un ADR : c'est la première fois que le produit enverrait des données, les adresses, à un service extérieur.

Sources : [limites de la Géoplateforme](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/limites-d-usage/), [géocodage](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/geocodage/), [conditions](https://cartes.gouv.fr/cgu/), [VROOM](https://github.com/VROOM-Project/vroom)

---

## B — À valider : déjà en place, une reprise de données si ça change

Ces choix sont **implémentés et fonctionnels**. Les changer plus tard reste possible, mais suppose de reprendre les données déjà saisies.

### ~~B1~~ — Le gardien : contact du client ou de l'immeuble ? ✅ tranchée

**Origine** : lot L1.2, spec 003. **Tranchée** par `10-benchmark-saisie-incident.md`.

**Le conflit était** : le modèle figé (`../03-application/03-modele-donnees.md`) rattache `contact` au **client** (`customer ── contact`), alors qu'un gardien est le contact d'**un immeuble précis**, pas d'un syndic qui en gère quarante. `contact.siteId` avait été ajouté par défaut, en attente d'arbitrage.

**Ce qui tranche** : le benchmark de la saisie d'incident exige le **modèle contact→immeubles dès le MVP** (§1) — « un numéro ou un nom tapé dans la recherche doit remonter *Mme Diallo — gardienne, 12 rue des Lilas (2 appareils)* ». C'est exactement ce que permet `contact.siteId`, et c'est ce qui rendra possible le CTI en P2.

Le lot L1.6 s'en sert immédiatement : le contact de l'immeuble pré-remplit le champ « contact sur place » d'un OT (spec 007, apport B).

**Conclusion** : le champ reste. `03-modele-donnees.md` gagne à être amendé pour refléter que `contact` porte un rattachement optionnel à un site — c'est une mise à jour de doc, pas un changement de code.

### B2 — La liste des types de client est-elle complète ?

**Origine** : lot L1.2, spec 003 — et le type **professionnel** a été ajouté après coup, en review, parce qu'il manquait.

**Ce qui est en place** : syndic, copropriété, professionnel, particulier.

**La question** : un cas réel manque-t-il encore ? Bailleur social, collectivité et établissement public sont des candidats plausibles pour un parc français, et ils ne se comportent ni comme un syndic ni comme un professionnel au moment de facturer (L3.2).

**Pourquoi maintenant** : le type est une énumération fermée, contrôlée à l'écriture. Chaque valeur ajoutée plus tard suppose de reclasser les clients déjà saisis sous une valeur par défaut inexacte.

### B3 — Un immeuble peut-il avoir plusieurs clients ?

**Origine** : lot L1.2, spec 003.

**Ce qui est en place** : `site.customerId` est un identifiant unique — un immeuble a un client, ou aucun.

**La question** : le multi-mandat existe-t-il dans le métier ? Un immeuble suivi à la fois par un syndic et par une copropriété, ou en co-propriété partagée entre deux mandants, imposerait une table de liaison.

**État actuel de l'analyse** : aucun cas de ce genre n'apparaît dans le backlog ni dans les parcours utilisateurs. Le champ scalaire a donc été retenu plutôt qu'une table de liaison spéculative.

### B4 — Un appareil peut-il avoir deux contrats actifs ?

**Origine** : lot L1.4, spec 005.

**Ce qui est en place** : **non**. Lier un appareil déjà couvert par un contrat dont la période se chevauche est refusé. Les contrats successifs restent évidemment acceptés.

**Pourquoi cette contrainte existe** : ce n'est pas un choix de confort. `computeDeadlines(unit, contract, …)` prend **un** contrat. Deux contrats actifs sur le même appareil rendraient le calcul d'échéance indéterminé — et l'échéance est la valeur centrale du produit.

**La question** : existe-t-il un cas réel de co-traitance, ou de contrat de travaux qui cohabiterait avec le contrat d'entretien ? Si oui, ce n'est pas la contrainte qu'il faut lever mais la signature du moteur d'échéances qu'il faut revoir — ce qui touche du code figé depuis L0.2.

### B5 — Appareils sans repère hérités : défaut ou reprise ?

**Origine** : lot L1.1 a ajouté `unit.reference`, obligatoire. Le défaut a été découvert au lot L1.2 : l'API refusait de démarrer sur un volume `data/` écrit avant ce changement.

**Ce qui est en place** : lecture tolérante. Un appareil enregistré avant L1.1 se lit avec le repère `« Sans repère »`, une valeur visiblement provisoire — inventer un repère plausible serait pire que d'avouer qu'on ne le connaît pas.

**La question** : si un environnement porte déjà des données réelles, faut-il un script de reprise qui attribue de vrais repères plutôt que de laisser ce défaut visible à l'écran ?

### B6 — Faut-il un soft delete ?

**Origine** : lot L1.2, spec 003.

**Ce que disent les docs** : `03-modele-donnees.md` prévoit « soft delete partout sauf logbook ».

**Ce qui est en place** : **rien**. Les suppressions sont réelles. Aucune feature ne consomme encore un état « supprimé », et l'implémenter sans besoin aurait ajouté un filtre à chaque lecture.

**La question** : quel est le premier besoin réel — restauration après fausse manœuvre, piste d'audit, obligation RGPD ? La réponse détermine si c'est un soft delete, un journal d'événements, ou les deux.

### B7 — Quelle marge sur la cadence des visites ?

**Origine** : lot L1.8, spec 009. Il a fallu choisir un intervalle pour **générer** les visites d'un contrat.

**Ce que disent les docs** : `05-conformite-reglementaire.md` fixe « **au moins une** toutes les 6 semaines (~8–9/an) ». C'est un **plafond légal**, pas une cadence de production.

**Ce qui est en place** : les visites sont générées tous les **35 jours** (5 semaines). Générer pile à 42 jours ne laisserait aucune marge : la moindre visite reportée d'un jour — technicien malade, accès impossible, immeuble en travaux — met l'appareil en infraction, et le tableau de conformité passe au rouge sans que personne ait mal travaillé. Cinq semaines laissent une semaine de rattrapage.

**Le coût du choix** : 10,4 visites par appareil et par an au lieu de 8,7, soit **~20 % de charge en plus**. Sur un parc de 200 appareils, environ 350 interventions annuelles supplémentaires. Ce n'est pas neutre commercialement.

**La question** : quelle marge l'ascensoriste veut-il vraiment ? Trois réponses défendables — 42 jours et on assume le risque, 35 jours et on paie la marge, ou une marge **paramétrable par tenant**, voire par contrat pour un client « premium ».

**Pourquoi ça ne s'invente pas durablement** : c'est un arbitrage entre risque réglementaire et coût de main-d'œuvre, c'est-à-dire une décision de dirigeant. **À surveiller** : changer la cadence plus tard n'est pas gratuit — les visites déjà générées gardent l'ancienne, et il faudra les régénérer.

### B8 — Quelle cadence pour les portails ?

**Origine** : lot L1.10, spec 011.

**Ce qui est en place** : échéance à 6 mois et visites générées tous les 161 jours (23 semaines), pour tous les portails.

**La question** : sur un lieu de travail, l'arrêté du 21/12/1993 renvoie au dossier de maintenance, qui peut demander plus. Faut-il une cadence portée par l'appareil ou le contrat ? Et la marge de trois semaines convient-elle ? C'est la même question que B7.

### B9 — Quels contrats types pour un portail ?

**Origine** : lot L1.10, spec 011.

**Ce qui est en place** : un contrat est « minimal » ou « étendu », y compris pour un portail, avec une durée minimale d'un an. Ces deux règles viennent des textes sur les **ascenseurs**.

**La question** : que signent réellement les entreprises pour un portail, et la durée d'un an s'y applique-t-elle ? Un contrat mixte ascenseur et portail existe-t-il, ou faut-il deux contrats ?

**Élément nouveau (01/01/2027)** : l'arrêté de 1990 inclut dans l'entretien les pièces de sécurité et les petites pièces usées. Un contrat « minimal » de portail couvre donc plus que son équivalent ascenseur. L'INC signale que des entreprises vendent pourtant des contrats sans ces pièces.

---

## C — À revoir avec l'usage : changement peu coûteux

Ces choix sont réversibles sans reprise de données lourde. Ils attendent surtout un retour de design partner.

### C1 — Le rôle d'un contact : texte libre ou liste fermée ?

Le rôle (« Gardien », « Gestionnaire », « Président du conseil syndical ») est aujourd'hui du **texte libre** : une énumération figée serait fausse dès le premier client réel. À transformer en liste fermée le jour où une feature en dépend — typiquement les notifications ciblées de L3.5, qui devront savoir à qui écrire.

### C2 — Faut-il contraindre le code postal ?

Le code postal n'est **pas** contraint à cinq chiffres. Une reprise de parc existant contient des saisies imparfaites, et bloquer un import de 500 lignes sur un code postal mal saisi coûterait plus que ça ne rapporte. À resserrer si la qualité des adresses devient un problème — la recherche par adresse en dépend.

### C3 — Réimport : erreur ou mise à jour ?

Réimporter un appareil déjà présent est une **erreur**, signalée ligne par ligne. Une mise à jour silencieuse écraserait des données saisies après l'import initial. La réconciliation d'un import avec un parc existant est un sujet à part entière, prévu dans la seconde moitié du lot L1.18. En attendant, un import qui n'a pas servi s'annule, et le fichier corrigé se redépose ([spec 017](../specs/017-journal-annulation-imports.md)).

Le rattachement au client est réglé par la [spec 015](../specs/015-reprise-clients-contacts.md) : même référence ou même nom, c'est lui ; nom proche, le logiciel demande et attend. Le type manquant se choisit une fois par import.

### C4 — Suppressions : refus ou cascade ?

Le produit refuse (`409`) plutôt que de supprimer en cascade, partout :

- un immeuble qui porte des appareils ou des contacts n'est pas supprimable ;
- un client rattaché à des immeubles ou des contacts non plus.

Seule exception : **annuler un import** supprime d'un coup les fiches qu'il a créées, après confirmation, et seulement si aucune n'a servi ([spec 017](../specs/017-journal-annulation-imports.md)).

**Raison** : dans un produit à valeur probante, la donnée de conformité ne disparaît pas par effet de bord. **À surveiller** : si les utilisateurs se retrouvent régulièrement à devoir détacher dix choses à la main pour supprimer un client créé par erreur, l'ergonomie devra être revue — probablement par une suppression en cascade **explicitement confirmée**, pas par un assouplissement de la règle.

### C5 — Transfert de contrat : refus ou reprise automatique ?

Lier un appareil déjà couvert est refusé (voir B4). Le produit **ne clôt pas automatiquement** le contrat précédent : ce serait une décision commerciale prise à la place de l'utilisateur. À revoir si le changement d'ascensoriste en cours d'année s'avère assez fréquent pour mériter un parcours dédié « reprendre cet appareil au 1er du mois ».

### C6 — Le planning doit-il ne montrer que les techniciens ?

Le planning affiche **une ligne par utilisateur actif, quel que soit son rôle**, et n'importe lequel peut recevoir un OT. Raison : dans une PME de six personnes, le patron et le dispatcher interviennent aussi, et un utilisateur a **un seul rôle** — filtrer sur `technician` rendrait le patron non affectable.

**À surveiller** : chez un ascensoriste de trente personnes dont un comptable et deux commerciaux, le planning affichera trois lignes toujours vides. Le jour où ça gêne, la réponse n'est pas forcément le filtre par rôle — plutôt un indicateur « intervient sur le terrain » porté par l'utilisateur, indépendant de son rôle applicatif.

### C7 — Peut-on dater une intervention sans savoir qui la fera ?

Non : un OT est planifié — technicien **et** jour — ou ne l'est pas (spec 008, R2). Raison : un OT à moitié planifié n'apparaît nulle part et se perd.

**Le cas réel qui pourrait faire changer d'avis** : « cette visite doit se faire jeudi, on verra qui ». Aujourd'hui il reste au backlog, sans sa date. Si le besoin se confirme, la réponse est une ligne « à affecter » par jour dans la grille — un ajout, pas une remise en cause de la règle.
