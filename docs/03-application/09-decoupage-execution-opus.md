# Découpage du MVP en lots d'exécution (Claude Opus)

> Statut : draft | Complète `02-produit/06-backlog-priorise-planning.md` (le « quand ») avec le « comment exécuter ».
> Un **lot** = une unité de travail exécutable par Opus en une session = **une branche `feat/lN-M-nom` = une PR** ≈ ≤ 1 journée. Jamais plus gros.
> La PR n'est mergée que si : CI verte (dont suite e2e complète) + review (agent review ou humain). Jamais de commit direct sur `main`.

## Le cycle obligatoire de CHAQUE lot

Aucun lot n'est terminé sans avoir traversé les 5 étapes, dans l'ordre :

```
1. FEATURE   contracts (Zod) → domain (logique pure + tests unit) → api (endpoint + tests intégration)
2. UI        intégration dans web/portal — composants shadcn/ui par défaut, zéro custom design
3. E2E       test navigateur Playwright du PARCOURS UTILISATEUR réel (pas de l'endpoint)
4. RÉGRESSION la suite e2e COMPLÈTE (tous les lots précédents) tourne et passe
5. REVIEW    agent review : conformité spec + imbrications déclarées vérifiées
```

### Règles du cycle

- **Le test e2e simule le métier, pas la technique** : « le dispatcher saisit une panne en < 4 champs et la voit dans le planning », pas « POST /work-orders renvoie 201 ».
- **Suite de régression cumulative** : chaque lot AJOUTE ses tests e2e à la suite ; la suite entière tourne en CI sur chaque PR. Un test e2e supprimé ou skippé = bloquant en review.
- **Imbrications déclarées** : chaque lot liste les lots antérieurs qu'il touche (champ « Imbrications »). La review vérifie spécifiquement ces zones — c'est là que vivent les régressions.
- **Design** : shadcn/ui + Tailwind par défaut, thème unique « Signalétique » (`../specs/013-direction-signaletique.md`), zéro composant custom tant qu'un défaut fait le travail. L'énergie va dans les parcours (`02-produit/07-principes-ux.md`), pas les pixels.
- **Mobile** : Playwright ne couvre pas React Native → équivalent = **Maestro** (tests de flows Expo) + le scénario « mode avion » de `05-mobile-offline.md`. Même logique cumulative.

## Prompt type pour lancer un lot avec Opus

```
Exécute le lot L<N> défini dans 03-application/09-decoupage-execution-opus.md.
Contexte obligatoire : CLAUDE.md, la spec docs/specs/<spec>, 07-phase0-fondations.md.
Respecte le cycle 5 étapes. Termine par : pnpm check vert + suite e2e complète verte
+ liste des imbrications vérifiées.
```

---

## Phase 0 — Fondations (pas de UI métier, cycle réduit 1→4)

| Lot | Contenu | Sortie vérifiable |
|---|---|---|
| **L0.1** | Bootstrap monorepo dans **`asc/`** (repo git existant) : pnpm+turbo, apps vides, packages, Biome, tsconfig strict, CI `pnpm check` + copie CLAUDE.md, `.claude/agents/`, nomenclature dans `asc/docs/` | CI verte sur repo vierge ; premier commit conventionnel |
| **L0.2** | `packages/domain` : entités + `computeDeadlines` (règle 6 sem. + quinquennal) tests exhaustifs | 100 % des cas limites de dates testés |
| **L0.3** | Repositories JSON (ADR-001) + suite de tests de contrat + écriture atomique | Suite de contrat verte |
| **L0.4** | Auth JWT mono-tenant + squelette NestJS + premier endpoint `units` | Login + CRUD unit via API |
| **L0.5** | Squelette web (React+Vite+TanStack), login, layout navigation, **config PWA (ADR-003 : manifest, service worker, install)** + **setup Playwright + 1er e2e** (login) | e2e login vert en CI ; app installable |
| **L0.6** | Docker + compose dev + déploiement staging Dokploy (ADR-002) | Staging accessible en HTTPS |

## Phase 1 — Back-office P0

Chaque lot = cycle complet 1→5. « Imbrications » = zones à re-tester.

| Lot | Feature | E2E navigateur ajouté | Imbrications |
|---|---|---|---|
| **L1.1** | Parc : CRUD sites + appareils | Créer un site, y ajouter un appareil, le retrouver par recherche adresse | — |
| **L1.2** | Clients & contacts (syndic, gardien) rattachés aux sites | Créer un client, rattacher 2 sites | L1.1 |
| **L1.3** | Import parc CSV (mapping assisté) | Importer 50 appareils depuis un CSV, vérifier le parc | L1.1, L1.2 |
| **L1.4** | Contrats minimal/étendu liés aux appareils | Créer un contrat, lier 3 appareils, voir les échéances générées | L1.1, L0.2 |
| **L1.5** | Moteur d'échéances branché : tableau conformité (dues/faites/retard) | Un appareil sans visite depuis 7 sem. apparaît en rouge | L1.4, L0.2 |
| **L1.6** | OT : création manuelle (visite/panne/réparation), statuts, fiche | Saisir une panne en ≤ 4 champs et < 30 s (cible UX chronométrée dans le test) | L1.1 |
| **L1.7** | Planning : vue semaine par technicien, drag & drop d'OT | Déplacer un OT, vérifier l'affectation persistée | L1.6 |
| **L1.8** | Génération auto des visites périodiques dans le planning | Un contrat créé génère ses visites plannifiables sur 12 mois | L1.4, L1.5, L1.7 |
| **L1.9** | Recherche globale Cmd+K (appareils, sites, clients, OT) | Trouver un appareil par nom d'immeuble au clavier uniquement | L1.1, L1.2, L1.6 |
| **L1.10** | Types d'équipement : ascenseurs et portails, règles propres à chacun | Un portail sous contrat reçoit 2 visites par an, sans quinquennal ni « personne bloquée » | L0.2, L1.1, L1.3→L1.6, L1.8 |
| **L1.11** | Page de présentation publique | La lire, rejoindre l'application, y accéder avec la PWA installée | L0.5, L0.6 |
| **L1.12** | Direction visuelle « Signalétique », planning lisible | Repérer aujourd'hui, déplier les visites lointaines, utiliser le menu à 390 px | L1.5, L1.7, L1.8, L1.11 |
| **L1.13** | Une visite faite remet la conformité à jour, dernière visite avant reprise ([spec 014](../specs/014-visite-faite-conformite.md)) | Clôturer une visite en retard, voir l'appareil repasser à jour ; importer un parc avec ses dernières visites, n'y voir aucun faux retard | L1.3, L1.5, L1.6, L1.8 |
| **L1.17**, 1re moitié | Reprise des clients, contacts, gardiens et accès ([spec 015](../specs/015-reprise-clients-contacts.md)) | Importer les clients puis un parc déjà rattaché, rapprocher deux noms de syndic, lire un vieux fichier Windows | L1.2, L1.3, L1.9 |
| **L1.17**, 2e moitié | Reprise des contrats, fichiers Excel ([spec 016](../specs/016-reprise-contrats-excel.md)) | Importer un parc complet en trois fichiers Excel, voir des échéances justes et aucun faux retard | L1.3, L1.4, L1.5, L1.8, L1.13 |
| **L1.18**, 1re moitié | Journal des imports et annulation ([spec 017](../specs/017-journal-annulation-imports.md)) | Annuler un import inutilisé et retrouver le parc d'avant ; un import qui a servi refuse et dit pourquoi | L1.3, L1.8, L1.17 |
| **L1.18**, 2e moitié | Réimport d'un fichier mis à jour, comparaison et conflits ([spec 018](../specs/018-reimport-comparaison.md)) | Importer, corriger une fiche à la main, redéposer le fichier mis à jour, trancher le conflit, ne plus être interrogé ensuite | L1.3, L1.13, L1.17 |
| **L1.19** | Carte des appareils, positions d'après l'adresse ou à la main ([spec 019](../specs/019-carte-appareils.md)) | Importer trois immeubles dont un introuvable, le placer à la main, filtrer les retards, ouvrir une fiche depuis la carte | L1.1, L1.3, L1.5, L1.18 |
| **L1.20**, 1re moitié | Équipe, secteurs et technicien habituel ([spec 020](../specs/020-equipe-secteurs.md)) | Importer quatre techniciens, ouvrir un compte, donner un code postal à un secteur, retrouver le technicien proposé sur un immeuble et au planning | L1.7, L1.17, L1.18 |

## Lots à venir

Affinés le 01/01/2027 d'après les concurrents (`../01-business/02-analyse-concurrentielle.md`), les grands ascensoristes (`../01-business/06-benchmark-majors.md`) et les textes (`../02-produit/05-conformite-reglementaire.md`).

**Les numéros existants ne changent pas** : le code et les specs les citent. Les lots ajoutés prennent la suite. L'ordre à suivre est celui des tableaux, pas celui des numéros. Chaque lot aura sa spec avant d'être codé.

### Ordre d'exécution

| Étape | Lots, dans l'ordre | Ce qu'on peut montrer à la fin |
|---|---|---|
| **1. Finir le bureau** | ~~L1.13~~, ~~L1.17~~, ~~L1.18~~, ~~L1.19~~ (faits) → L1.20 → L1.14 → L1.16 → L1.15 → L1.21 | Un parc et une équipe réels repris, la carte des appareils en retard, une tournée composée sur la carte |
| **2. Le terrain** | L2.1 → L2.2 → L2.5 → L2.3 → L2.4 → L2.8 → L2.6 → L2.7 → L2.10 → L2.9 → L2.11 → L2.12 → L3.6 → L2.13 | Une journée de technicien sans réseau, puis un premier client qui quitte son ancien outil |
| **3. Vendre et facturer** | L3.13 → L3.8 → L3.5 → L3.4 → L3.7 → L3.1 → L3.2 → L3.3 → L3.14 → L3.12 → L3.9 → L3.10 → L3.11 | De la panne à la facture, et le rapport annuel |
| **4. Le client** | L4.1 → L4.2 → L4.3 → L4.4 → L4.5 → L4.7 → L4.6 → L4.8 | Le portail du syndic |
| **5. Grandir** | L5.x selon la demande | |

Cinq changements d'ordre à retenir :

- **La carte arrive dès l'étape 1, l'optimisation automatique après le mobile.** Composer une tournée à la main sur une carte ne demande que des positions. L'optimiser demande des durées réelles, que le mobile mesure (L2.4).
- **La reprise de l'existant commence dès l'étape 1 et se termine avant la facturation.** Elle était prévue à la fin de la phase 3, alors qu'aucun client ne peut démarrer sans elle. Méthode : `../02-produit/11-reprise-de-l-existant.md`.
- **L2.5 (envoi différé) passe avant la checklist.** Construire la saisie puis lui ajouter le hors-ligne obligerait à la réécrire.
- **L3.13 (base de données) passe avant la facturation et le portail** : numéros de facture sans trou, puis utilisateurs extérieurs.
- **L3.2 (factures) est lié à une date.** Nos clients doivent émettre des factures électroniques au **1er septembre 2027**. Si le lot n'est pas prêt, ils gardent leur outil de facturation : ne pas promettre l'inverse.

## Phase 1, suite — Finir le bureau

### L1.17 — Reprendre clients, contacts et contrats *(nouveau)*

- **Pourquoi** : l'import actuel s'arrête aux immeubles et appareils. Sans contrat, aucune échéance de visite n'existe.
- **Règles** : un fichier unique ou plusieurs, reliés par la **référence d'origine** de l'ancien outil, conservée sur chaque fiche et trouvable par la recherche. Un nom de syndic proche d'un client existant est proposé, jamais fusionné sans accord. Le contrat garde son numéro et sa vraie date de début. Les visites ne sont générées qu'à partir de la reprise. Fichiers Excel et CSV, y compris les accents des anciens exports Windows.
- **Coupé en deux** : clients et contacts (**fait**, [spec 015](../specs/015-reprise-clients-contacts.md)), puis contrats et fichiers Excel (**fait**, [spec 016](../specs/016-reprise-contrats-excel.md)).
- **E2E** : importer un parc complet en trois fichiers, rapprocher deux noms de syndic, voir des échéances justes et aucun faux retard.
- **Touche** : L1.2, L1.3, L1.4, L1.8, L1.9, L1.13.

### L1.18 — Réimporter, comparer, annuler *(nouveau)*

- **Pourquoi** : pendant quelques semaines, l'ancien outil continue de changer. Aujourd'hui, réimporter un appareil existant est une erreur (C3).
- **Règles** : la référence d'origine reconnaît une fiche déjà reprise. La simulation montre ajouts, changements et fiches disparues du fichier. Une valeur modifiée chez nous n'est jamais écrasée sans choix explicite ; rien n'est supprimé automatiquement. Chaque import est daté, signé et **annulable** tant que ses fiches n'ont pas servi.
- **Coupé en deux** : journal et annulation (**fait**, [spec 017](../specs/017-journal-annulation-imports.md)), puis réimport, comparaison et conflits (**fait**, [spec 018](../specs/018-reimport-comparaison.md)).
- **E2E** : importer, modifier une fiche à la main, réimporter un fichier mis à jour, trancher le conflit ; annuler un import inutilisé et retrouver le parc d'avant.
- **Touche** : L1.3, L1.17.

### L1.19 — Carte des appareils *(nouveau)*

- **Pourquoi** : voir d'un coup d'œil où sont les retards, et préparer des tournées courtes. Praxedo affiche déjà les interventions sur une carte.
- **Règles** : chaque immeuble est placé d'après son adresse, à la création comme à l'import. Trois états visibles : placé, **à vérifier** si le service d'adresses est peu sûr, introuvable. On déplace le repère à la main, et un réimport ne l'écrase jamais. Un portail peut avoir sa propre position, car son entrée est parfois dans une autre rue. Carte filtrable par équipement, échéance et client, appareils proches regroupés. La même information existe en liste, utilisable au clavier.
- **Données** : seule l'adresse part vers le service, jamais le nom du client, un contact ou un code d'accès. Carte indisponible : le reste de l'application fonctionne.
- **E2E** : importer trois immeubles dont un introuvable, le placer à la main, filtrer les retards, ouvrir une fiche depuis la carte. Le service d'adresses est simulé dans les tests.
- **Touche** : L1.1, L1.3, L1.5, L1.17, L1.18. Les adresses du jeu de démonstration sont fictives : leur donner des positions. **Fait**, avec les services de l'IGN ([ADR-004](decisions/004-carte-et-adresses-ign.md)).

### L1.20 — Reprendre les ressources : équipe, secteurs, véhicules *(nouveau)*

- **Pourquoi** : une entreprise n'a pas que des appareils à migrer. Sans son équipe et ses habitudes, le planning est à reconstruire de mémoire.
- **Règles** : import des techniciens avec téléphone, secteur, jours travaillés, **compétences et habilitations avec leur date de fin**, point de départ. Technicien habituel de chaque immeuble. Véhicules : nom, immatriculation, technicien. Congés et absences saisis ou importés. Un marqueur « intervient sur le terrain » décide qui figure au planning (C6). Aucun mot de passe importé : chaque compte est activé par un administrateur. Le point de départ est un dépôt ou une commune ; l'adresse personnelle n'est jamais exigée.
- **Coupé en deux** : équipe et secteurs (**fait**, [spec 020](../specs/020-equipe-secteurs.md)), puis absences et véhicules.
- **E2E** : importer quatre techniciens, retrouver le technicien habituel proposé sur un immeuble, affecter un absent et voir l'avertissement.
- **Touche** : L1.7, L1.17, L1.18. Les pièces se reprennent en L2.10.

### L1.14 — Téléalarme : qui est encore en 2G, 3G ou RTC ? *(nouveau)*

- **Pourquoi** : obligation en vigueur depuis le 1er avril 2026, qu'aucun concurrent ne mentionne sur les pages lues. Argument de vente immédiat.
- **Règles** : ascenseurs seulement. L'appareil porte le réseau de son alarme (RTC, 2G, 3G, 4G ou internet, inconnu), le matériel, et si des travaux sont nécessaires. Chaque lettre recommandée est enregistrée avec sa date et son numéro. Une relance est due six mois après la dernière, jusqu'aux travaux. Les lettres déjà envoyées avec l'ancien outil se reprennent avec leur date. « Inconnu » est affiché comme tel, jamais comme conforme.
- **E2E** : filtrer les appareils à alerter, enregistrer une lettre, voir la relance datée ; passer l'appareil en 4G, voir l'alerte disparaître.
- **Touche** : L1.1, L1.5, L1.17. Le produit prépare le texte de la lettre, il ne l'envoie pas.

### L1.16 — Chronologie d'une panne *(nouveau)*

- **Pourquoi** : KONE montre sept étapes à son client, nos OT n'en ont que cinq, sans les plus demandées.
- **Règles** : heures de prise en charge, d'arrivée, de dégagement des personnes et de remise en service. Un OT peut être **en attente** avec un motif : pièce, accès, accord du client. L'appareil est **en service ou à l'arrêt**, indépendamment de l'OT. À la clôture d'une panne, la cause vient d'une liste courte propre au type d'équipement. Le délai de dégagement promis est porté par le contrat.
- **E2E** : saisir une personne bloquée, enregistrer l'arrivée puis le dégagement, lire le délai ; laisser un appareil à l'arrêt en attente de pièce et le retrouver en un clic.
- **Touche** : L1.4, L1.6, L1.7. **Décision** : la liste des causes, avec un professionnel (A3).

### L1.15 — Droits par rôle *(nouveau)*

- **Pourquoi** : tout utilisateur connecté peut tout faire (A2). Le coût augmente à chaque lot.
- **Règles** : une table unique rôle × action dans `packages/domain`, appliquée par l'API. L'écran masque ce qui est interdit, l'API le refuse. Il reste toujours un administrateur actif.
- **E2E** : un technicien ne peut ni résilier un contrat ni créer un compte ; le comptable consulte sans modifier le planning.
- **Touche** : tous les lots qui précèdent. **Décision** : valider la table (A2). À faire au plus tard avant la phase 2.

### L1.21 — Composer la tournée sur la carte *(nouveau)*

- **Pourquoi** : regrouper les visites d'un même quartier est le gain de temps le plus simple, sans aucun calcul savant.
- **Règles** : la carte montre les visites à placer et les tournées de la semaine, une couleur et un numéro par technicien. On choisit un immeuble, une commune ou un secteur, et toutes ses visites dues se placent ensemble. Les arrêts d'une journée ont un **ordre**, proposé d'après la distance et modifiable au bureau comme par le technicien. La distance à vol d'oiseau est annoncée comme une estimation. Aucune visite proposée après sa date limite. Avertissement si le technicien est absent, déjà très chargé ou sans l'habilitation. Pour une panne, les techniciens dont un arrêt du jour est proche sont proposés d'abord.
- **E2E** : placer d'un geste les trois appareils d'un immeuble, réordonner la journée, recharger, retrouver l'ordre. Même parcours au clavier.
- **Touche** : L1.7, L1.8, L1.19, L1.20. Revient sur la spec 008 (R3), qui laissait l'ordre au seul technicien.

## Phase 2 — Terrain (Maestro remplace Playwright sur mobile)

### L2.1 — Connexion et tournée du jour

- **Règles** : tournée du jour et du lendemain, dans l'ordre choisi en L1.21, avec immeuble, code d'accès et contact. Un bouton ouvre l'itinéraire dans l'application GPS du téléphone. Les pannes affectées dans la journée apparaissent en tête. La session tient plusieurs jours sans réseau.
- **Test** : voir sa tournée, puis la même en mode avion.
- **Touche** : L1.7, L1.15, L1.21.

### L2.2 — Fiche appareil sans réseau

- **Règles** : la fiche et les dernières interventions des appareils de la tournée sont chargées d'avance. Recherche d'un autre appareil du secteur possible pour une panne imprévue. Date du dernier chargement toujours visible.
- **Test** : en mode avion, ouvrir une fiche et lire la cause des dernières pannes.
- **Touche** : L2.1, L1.16.

### L2.5 — Envoi différé *(avancé)*

- **Règles** : toute saisie va d'abord dans une file sur le téléphone, avec un identifiant créé sur place : renvoyer deux fois n'enregistre qu'une fois. La file survit à un arrêt de l'application. Heure du téléphone et heure de réception sont toutes deux gardées. Un OT réaffecté pendant la coupure mais réalisé sur place reste réalisé, et le planificateur est prévenu.
- **Test** : changer l'état d'un OT en mode avion, tuer l'application, retrouver le réseau, voir un seul changement au bureau. Le scénario complet « 5 visites, 20 photos, 2 signatures » est rejoué à la fin de L2.4.
- **Touche** : L2.1, L2.2.

### L2.3 — Checklists par équipement et par échéance

- **Règles** : ordre physique du lieu. **Ascenseur** : points des six semaines à chaque visite, alarme comprise ; câbles tous les six mois ; parachutes et nettoyages une fois par an. Le logiciel ajoute les points dus ce jour-là. **Portail** : les dix points de l'arrêté de 1990, et quatre de plus une visite sur deux. Un point se coche fait, anomalie ou impossible avec motif. Un modèle modifié ne change pas les visites passées.
- **À couper en deux** : modèles et calcul des points dus, puis saisie mobile.
- **Test** : dérouler une visite de portail en mode avion ; voir les câbles apparaître après six mois.
- **Touche** : L1.10, L2.5. **Décision** : relire les modèles avec un professionnel (A4).

### L2.4 — Photos, signature, clôture

- **Règles** : heures d'arrivée et de départ, **nom et signature du technicien**, exigés par le carnet. La signature du client est facultative : il est rarement là. Photos compressées sur place, envoyées après le reste. Clôture en 60 secondes et 6 gestes.
- **Test** : clôture chronométrée en mode avion, puis le scénario complet de L2.5.
- **Touche** : L1.13, L2.3, L2.5.

### L2.8 — Dépannage sur mobile *(nouveau)*

- **Pourquoi** : le découpage ne prévoyait que la visite. La panne est l'autre moitié du métier.
- **Règles** : un bouton par étape, « en route », « arrivé », « personnes dégagées », « remis en service » ou « laissé à l'arrêt ». Cause choisie dans la liste. Pour un portail laissé à l'arrêt : position ouverte ou fermée et mesures prises.
- **Test** : traiter une personne bloquée de bout en bout, sans réseau.
- **Touche** : L1.16, L2.4.

### L2.6 — Rapport et carnet

- **Règles** : chaque intervention clôturée ajoute une ligne au carnet, jamais modifiable. Une correction est une nouvelle ligne qui cite l'ancienne. Contenu exact fixé dans `05-conformite-reglementaire.md`. Rapport PDF prêt dès la réception. Un portail a un **livret**, avec ses propres mentions.
- **E2E** : après envoi mobile, rapport et ligne de carnet apparaissent au bureau.
- **Touche** : L1.13, L2.4, L2.8.

### L2.7 — Consulter et exporter le carnet

- **Règles** : par appareil ou par immeuble, sur une période. Export PDF et tableur, avec une empreinte qui permet de vérifier que le fichier n'a pas été modifié. Possible même après la fin du contrat.
- **E2E** : exporter un an de carnet d'un immeuble.
- **Touche** : L2.6.

### L2.10 — Pièces utilisées *(nouveau)*

- **Règles** : liste simple de pièces avec référence et prix facultatif. Le technicien ajoute pièce et quantité, ou un texte libre. Le catalogue de l'ancien outil s'importe. Aucun stock géré.
- **E2E** : une pièce saisie sur mobile se retrouve au carnet et dans l'historique de l'appareil.
- **Touche** : L2.4, L2.8, L2.6. Prépare L3.1.

### L2.9 — Astreinte *(nouveau)*

- **Pourquoi** : le dégagement est dû 24 h/24, et Progilift envoie déjà l'appel au technicien d'astreinte.
- **Règles** : calendrier d'astreinte avec remplaçant. Une panne saisie hors horaires propose la personne d'astreinte. SMS pour une personne bloquée, avec accusé de lecture et passage au remplaçant sans réponse.
- **E2E** : saisir une personne bloquée un dimanche, voir la personne d'astreinte proposée, puis le remplaçant.
- **Touche** : L1.6, L1.7, L2.8. **Décision** : délai avant de passer au remplaçant (A5). Demande un service de SMS payant.

### L2.11 — Reprendre l'historique et les anciens carnets *(nouveau)*

- **Pourquoi** : un technicien a besoin des pannes passées, et un syndic de la continuité de son carnet.
- **Règles** : visites et pannes passées importées, et PDF rattachés en lot par référence d'appareil. Chaque ligne affiche « reprise », sa source et sa date d'import. Jamais présentée comme signée chez nous, jamais complétée par supposition. Une ligne reprise ne se modifie pas : on la corrige par une nouvelle ligne.
- **E2E** : importer deux ans de pannes et un carnet PDF, les lire sur la fiche, exporter un carnet qui distingue le repris du relevé.
- **Touche** : L1.13, L1.17, L1.18, L2.2, L2.6, L2.7.

### L2.12 — Export complet *(nouveau)*

- **Pourquoi** : obligation européenne envers nos clients, et argument face à un prospect qui craint d'être enfermé.
- **Règles** : un administrateur exporte tout, seul et sans frais : parc, clients, contrats, OT, carnet, photos et documents, en CSV et fichiers, avec une notice des colonnes. Chaque nouveau type de donnée s'ajoute à l'export dans son propre lot. L'export est tracé.
- **E2E** : exporter, réimporter dans un espace vide, retrouver les mêmes nombres et les mêmes échéances.
- **Touche** : L1.15, L1.17, L2.7, L2.11.

### L3.6 — Progilift et jour de bascule *(avancé, élargi)*

- **Pourquoi** : c'est le moment où un client quitte vraiment son outil. Il doit être prêt avant le premier client réel.
- **Règles** : correspondances de colonnes enregistrées par outil d'origine, Progilift d'abord. Écran de bascule : ce qui reste à faire, comparaison des nombres et de **chaque échéance**, liste des écarts à expliquer. Travaux et pannes en cours repris un par un. Date de bascule enregistrée, bloquée s'il reste une échéance légale différente sans explication.
- **E2E** : reprendre un parc fictif au format Progilift, corriger un écart d'échéance, basculer.
- **Touche** : L1.17, L1.18, L1.16, L2.11, L2.12. **Bloqué** : il faut un vrai export, anonymisé (A8).

### L2.13 — Tournées optimisées *(nouveau, ex-L5.2)*

- **Pourquoi** : Praxedo en fait un argument majeur, et le temps de route est du temps non facturé.
- **Règles** : le calcul propose des tournées pour un jour ou une semaine selon les temps de trajet par la route, les durées **mesurées** par type d'équipement, les dates limites, les habilitations, les horaires et les absences. Il propose, **le planificateur décide** : rien ne s'applique seul, et un arrêt peut être verrouillé. Une panne urgente déclenche une nouvelle proposition pour la journée. Le gain est affiché en minutes et en kilomètres, face au planning actuel. Une visite qui ne tient nulle part est signalée, jamais oubliée. Aucun suivi permanent des techniciens.
- **À couper en deux** : temps de trajet et durées, puis calcul.
- **E2E** : optimiser une semaine de dix visites dont une verrouillée et une à échéance proche, comparer, accepter, annuler.
- **Touche** : L1.20, L1.21, L2.4, L2.8. **Décision** : moteur de calcul (A9).

## Phase 3 — Vendre et facturer

### L3.13 — Passage en base de données *(nouveau)*

- **Pourquoi** : prévu par l'ADR-001, absent des lots.
- **Règles** : mêmes interfaces, mêmes tests de contrat, script de passage rejouable, vérifié par comptage **et par comparaison de toutes les échéances avant et après**. Cela concerne les données de nos propres clients : retour arrière possible jusqu'à la validation. Sauvegarde et **restauration testée**. Choisir entre SQLite et PostgreSQL dans un nouvel ADR (A6).
- **E2E** : toute la suite existante, sans modification.
- **Touche** : tout le stockage.

### L3.8 — Tâches de fond et e-mails *(nouveau)*

- **Règles** : tâches quotidiennes relançables sans doublon, journal des envois et des échecs. Première utilisation : prolonger chaque nuit les visites générées, aujourd'hui limitées à un bouton.
- **E2E** : avancer la date, voir les visites du mois suivant apparaître ; un envoi en échec est visible et relançable.
- **Touche** : L1.8.

### L3.5 — Notifications

- **Règles** : au technicien, OT affecté ou retiré. Au bureau, visite en retard, relance de téléalarme due, contrat à échéance. Un résumé quotidien plutôt qu'un message par appareil. Chacun choisit par événement.
- **E2E** : une visite passe en retard, elle figure une seule fois dans le résumé du lendemain.
- **Touche** : L1.5, L1.14, L2.1, L3.8.

### L3.4 — Urgent, ou à la prochaine visite

- **Règles** : à la saisie, un second bouton rattache le signalement à la prochaine visite. Il devient un point de la checklist. Interdit pour une personne bloquée, un appareil à l'arrêt ou un défaut de sécurité. Si la visite est annulée, il revient dans « À placer ».
- **E2E** : rattacher un voyant grillé, le retrouver dans la checklist du technicien.
- **Touche** : L1.6, L1.8, L1.16, L2.3.

### L3.7 — Contrat complet : prix, révision, préavis *(nouveau)*

- **Pourquoi** : la formule de révision est une clause obligatoire, et aucun concurrent n'en parle sur les pages lues. Une révision oubliée est une perte directe.
- **Règles** : prix par appareil, périodicité de facturation, formule et indices, date de révision. Le logiciel calcule, montre le détail, et une personne valide. Reconduction et préavis sont **saisis par contrat**, sans valeur inventée. Alerte avant la date limite. Pour un portail, les pièces de sécurité sont comprises.
- **E2E** : réviser un contrat avec deux indices saisis, retrouver le calcul ligne à ligne ; voir l'alerte de préavis.
- **Touche** : L1.4, L1.10, L3.5. **Décision** : A1, B9.

### L3.1 — Devis

- **Règles** : créé depuis une anomalie, une panne ou une observation du contrôleur, avec ses photos et pièces. Lignes, TVA, validité. Un devis envoyé ne se modifie plus : on en crée une version. Accepté, il crée l'OT de travaux.
- **E2E** : d'une anomalie de visite au devis accepté, puis à l'OT planifiable.
- **Touche** : L1.6, L2.3, L2.10.

### L3.2 — Factures

- **Règles** : numérotation sans trou, facture émise non modifiable, avoir pour corriger. SIREN et adresse de facturation du client. Format Factur-X, transmis par une **plateforme agréée** partenaire. Export comptable.
- **À couper en deux** : facture et avoir, puis transmission.
- **E2E** : facturer un devis accepté, l'annuler par un avoir, exporter.
- **Touche** : L1.2, L3.1, L3.13. **Décision urgente** : quelle plateforme (A7).

### L3.3 — Facturer les contrats

- **Règles** : échéancier selon la périodicité du contrat, prorata d'entrée et de sortie, prix révisé appliqué à sa date. Brouillons générés ensemble, contrôlés puis émis.
- **E2E** : facturer un trimestre de trois contrats, dont un commencé en cours de période.
- **Touche** : L3.2, L3.7, L3.8.

### L3.14 — Reprendre les prix et l'encours *(nouveau)*

- **Règles** : prix en vigueur, date et indices de la dernière révision, prochaine période à facturer. Les anciennes factures ne sont **pas** recréées : elles restent dans l'ancien outil. Nos numéros suivent une série distincte. Contrôle avant la première facturation : ni période oubliée, ni période facturée deux fois.
- **E2E** : reprendre un contrat déjà facturé jusqu'en mars, générer la facture d'avril au bon prix.
- **Touche** : L1.18, L3.3, L3.6, L3.7.

### L3.12 — Documents, entrée et sortie de contrat *(nouveau)*

- **Règles** : documents rangés par appareil ou contrat (notice, plan d'entretien, état initial, rapport de contrôle). Liste à compléter à la prise en charge. À la sortie : état final si demandé, documents à rendre, carnet exporté, le tout en un dossier.
- **E2E** : prendre en charge un appareil avec état initial, puis produire son dossier de sortie.
- **Touche** : L1.4, L2.7.

### L3.9 — Contrôle quinquennal *(nouveau)*

- **Pourquoi** : parcours UC5 décrit, mais porté par aucun lot.
- **Règles** : ascenseurs seulement. Organisme, rendez-vous, technicien accompagnateur, rapport joint. La date du contrôle met à jour l'échéance. Chaque observation est suivie jusqu'à sa levée et peut devenir un devis.
- **E2E** : enregistrer un contrôle avec deux observations, en chiffrer une, lever l'autre.
- **Touche** : L1.5, L1.14, L3.1, L3.12.

### L3.10 — Rapport annuel d'activité *(nouveau)*

- **Pourquoi** : obligatoire pour les ascenseurs, et c'est le document que le syndic montre en assemblée générale.
- **Règles** : par contrat et par année : visites faites et dues, pannes et causes, durées d'arrêt, pièces, carnet en annexe. Les visites manquées sont écrites. Document figé une fois émis.
- **E2E** : produire le rapport d'un immeuble mixte ascenseur et portail.
- **Touche** : L1.13, L1.16, L2.6, L2.7.

### L3.11 — Pilotage *(nouveau)*

- **Règles** : pannes répétées, soit le même appareil en panne dans les 30 jours ; délai moyen d'arrivée et de dégagement ; pannes par appareil et par an ; coût et marge par contrat. Chaque chiffre ouvre la liste des interventions qui le composent. La période de 30 jours est **notre proposition** : aucune source n'en donne.
- **E2E** : deux pannes rapprochées font apparaître l'appareil, et la liste les montre.
- **Touche** : L1.16, L2.10, L3.3.

## Phase 4 — Portail client

Inclus dans l'abonnement de l'entreprise : Schindler donne le sien. Chaque lot vérifie aussi qu'un client ne voit **jamais** les données d'un autre. Le portail parle de « votre ascenseur » et de « votre portail », jamais d'OT.

| Lot | Contenu | E2E | Touche |
|---|---|---|---|
| **L4.1** | Invitation par e-mail, portefeuilles d'immeubles, lecture seule. Dès l'accueil : en règle ou non, prochaine visite, dernier passage | Un gestionnaire voit ses deux immeubles, pas le troisième | L1.15, L3.13 |
| **L4.2** | Visites, bons d'intervention, carnet et documents, avec export | Télécharger le carnet et le dernier bon | L2.6, L2.7, L3.12 |
| **L4.3** | Panne suivie étape par étape, notifications par événement et par appareil | « Technicien en route » visible et reçu par e-mail | L1.16, L2.8, L3.5 |
| **L4.4** | Demande d'intervention : numéro rendu aussitôt, demande déjà ouverte signalée. Pour une personne bloquée, le numéro d'urgence s'affiche à la place du formulaire | Signaler deux fois la même panne n'en crée qu'une | L1.6, L3.4 |
| **L4.5** | QR code sur l'appareil, sans compte, suivi par lien, protection contre les abus | Signaler en deux gestes depuis un téléphone | L4.4 |
| **L4.7** | Devis à accepter ou refuser, factures à télécharger. L'acceptation garde la date et l'auteur | Accepter un devis, voir l'OT au planning | L3.1, L3.2, L4.1 |
| **L4.6** | Dossier d'assemblée générale : rapport annuel, disponibilité, dépenses, contrôles | Un PDF complet en un clic | L3.10, L3.11 |
| **L4.8** | Preuve de passage : scan sur place, heure, photo, position si autorisée | Un passage sans scan est affiché « non prouvé », pas masqué | L2.4, L4.2 |

La **disponibilité** se calcule sur les heures d'arrêt enregistrées en L1.16. Sans ces heures, le portail écrit « non mesuré ».

## Phase 5 — Grandir

Un lot ne sort de cette liste qu'à la demande d'un client.

| Lot | Contenu | Origine |
|---|---|---|
| **L5.1** | API publique et webhooks, avec les étapes d'intervention | Praxedo, KONE |
| **L5.3** | Connecteurs comptables et prélèvement | Praxedo, Mainteny |
| **L5.4** | Aide au diagnostic d'après les pannes passées | TK Elevator |
| **L5.5** | Rapport « réparer ou moderniser » | KONE |
| **L5.6** | Alertes reçues de boîtiers tiers | Otis, KONE, Schindler |
| **L5.7** | Compte rendu dicté, relu par le technicien | Notre idée, à tester sur le terrain |
| **L5.8** | Autres équipements : portes piétonnes, monte-charges, escaliers mécaniques | Roadmap |
| **L5.9** | Supervision de plusieurs prestataires, vendue au syndic | Vision |

---

## Garde-fous transverses

1. Un lot qui grossit en cours de route se COUPE en deux, il ne déborde pas.
2. Un e2e flaky se répare immédiatement (retry ≠ réparation) — une suite de régression douteuse ne protège plus rien.
3. Jeu de données de démo (`seed`) maintenu à chaque lot : les e2e ET les démos design partners tournent dessus.
4. Après chaque phase : passe de l'agent review sur l'ensemble + mise à jour de ce doc (lots réels vs prévus).
