# Reprise de l'existant

> Statut : proposé le 01/01/2027. Dit comment une entreprise passe de son outil actuel au nôtre. Les lots sont dans `../03-application/09-decoupage-execution-opus.md`.

## Le principe

Aucun client n'arrive avec un parc vide. Il a un logiciel, des fichiers Excel, des carnets papier, et des visites dues la semaine prochaine. **La reprise n'est pas un import : c'est une période**, pendant laquelle l'ancien outil tourne encore.

Trois choses ne doivent jamais arriver :

1. Une échéance légale perdue ou fausse après la bascule.
2. Un historique repris qui passe pour un relevé fait dans notre outil.
3. Un client bloqué entre deux outils sans pouvoir revenir en arrière.

## D'où viennent les données

| Source | Ce qu'on sait | Conséquence |
|---|---|---|
| Excel, CSV | Cas le plus sûr, pris en charge pour clients, immeubles, appareils et contrats | Base de toutes les reprises |
| Progilift | **Aucune documentation publique d'export trouvée** | Obtenir un vrai fichier avant de coder |
| Praxedo | API et connecteurs annoncés, détail non lu | Commencer par un export de fichiers |
| Huoltu, Mainteny | Aucune information d'export trouvée | Passer par Excel |
| Carnets papier, PDF | Toujours présents | Joindre le document, ne pas ressaisir |

Quatre fichiers d'essai, fictifs, montrent le format attendu : [équipe](../exemples/reprise-equipe.csv), à importer en premier, [clients](../exemples/reprise-clients.csv), [parc](../exemples/reprise-parc.csv) et [contrats](../exemples/reprise-contrats.csv). Les mêmes, en [un classeur Excel](../exemples/reprise-complete.xlsx) de quatre feuilles. Une question est posée exprès : « Verdier SARL » ressemble à « Cabinet Verdier ». Deux contrats portent une date de fin passée, et un appareil reste sans contrat : l'import le signale. Une habilitation est périmée.

## Ce qu'on reprend

| Donnée | Reprise | Lot |
|---|---|---|
| Immeubles, appareils, type d'équipement | Fait | L1.3, L1.10 |
| Dernière visite, dernier contrôle quinquennal | Oui, **indispensable** aux échéances | L1.13, L1.3 |
| Clients, contacts, gardiens, codes d'accès | Fait | L1.17 |
| Contrats : numéro d'origine, dates, appareils couverts | Fait | L1.17 |
| Techniciens, téléphones, secteurs, jours travaillés | Fait | L1.20 |
| Habilitations et dates de fin | Fait ; le justificatif attend le stockage de fichiers | L1.20, L2.11 |
| Technicien habituel de chaque immeuble | Fait : c'est ce que l'ancien planning a de plus précieux | L1.20 |
| Tournées types | Oui | L1.21 |
| Véhicules, absences à venir | Oui | L1.20 |
| Catalogue de pièces | Oui, sans les quantités en stock | L2.10 |
| Position des immeubles | Recalculée d'après l'adresse, contrôlée à la main si le résultat est douteux | L1.19 (**fait**) |
| Comptes et mots de passe | **Non** : chaque compte est activé chez nous (**fait**) | L1.20 |
| Réseau de téléalarme, lettres déjà envoyées | Oui, sinon le délai de six mois repart à zéro | L1.14 |
| Pannes et travaux en cours | Oui, en petit nombre, contrôlés un par un | L3.6 |
| Visites et pannes passées | Oui, marquées « reprises » | L2.11 |
| Anciens carnets et rapports | Oui, fichiers joints | L2.11 |
| Prix, dernière révision, indices | Oui | L3.14 |
| Factures anciennes | **Non** : elles restent dans l'ancien outil, qui fait foi | — |
| Visites futures planifiées | **Non** : elles sont recalculées, puis comparées | L3.6 |

## Le déroulé

1. **Recevoir** un export et repérer ce qui manque.
2. **Simuler** : rien n'est écrit, toutes les erreurs et tous les doublons sont listés.
3. **Essayer** sur quelques immeubles, avec la personne qui fait le planning.
4. **Reprendre tout**, dans un espace d'essai.
5. **Tourner en double** : l'ancien outil reste la référence. On réimporte sans créer de doublon (**fait**, L1.18) : les changements s'appliquent, un conflit se tranche à l'écran, les fiches absentes sont listées.
6. **Comparer** : nombre d'immeubles, d'appareils, de contrats et de techniciens, immeubles sans position, puis chaque échéance. Tout écart est expliqué ou corrigé.
7. **Basculer** à une date choisie. L'ancien outil passe en lecture seule.
8. **Garder une porte de sortie** : l'import s'annule tant que rien n'a servi (**fait**, L1.18, onglet « Historique »), et tout peut être exporté.

**Condition pour basculer** : aucune échéance légale différente sans explication écrite. Objectif : premier planning en moins d'une journée, une fois le fichier propre reçu. Durée du double fonctionnement à fixer avec le premier client (A8).

## Valeur de l'historique repris

- Une ligne reprise porte sa source, son fichier d'origine et sa date d'import. Elle s'affiche « reprise de Progilift », **jamais comme signée chez nous**.
- Ce qui manque reste « non renseigné ». On n'invente ni heure, ni nom de technicien.
- Une dernière visite reprise compte pour calculer l'échéance, mais pas comme preuve de passage sur le portail.

## Données personnelles

- Un export réel contient des noms, des téléphones et des codes d'accès. **Jamais dans le dépôt Git, qui est public** : les fichiers de test sont fictifs ou anonymisés.
- Le fichier envoyé est supprimé après la reprise, sauf les documents que le client veut garder.
- Pour l'équipe, seulement ce qui sert au planning. Ni adresse personnelle obligatoire, ni donnée de paie ou de santé : une absence n'a pas de motif.
- Le client reste responsable de ses données. Le contrat doit le prévoir.

## Ce que dit la loi

Règlement européen 2023/2854 (Data Act), chapitre sur le changement de fournisseur, applicable depuis le 12 septembre 2025 :

- préavis de **deux mois** au plus, puis transition de **trente jours** au plus, sauf impossibilité technique justifiée ;
- données rendues dans un format **structuré, courant et lisible par une machine**, récupérables pendant au moins trente jours ensuite ;
- **aucun frais de changement à partir du 12 janvier 2027**. Les pénalités de résiliation anticipée ne sont pas visées.

**Pour nos prospects** : un éditeur en ligne ne pourra plus facturer la récupération de leurs données. Un logiciel installé chez le client n'est probablement pas concerné. À vérifier pour Progilift.

**Pour nous** : mêmes obligations, sans exception trouvée pour les petits éditeurs. D'où l'export complet (L2.12) avant le premier client payant, et une clause dans nos contrats. Une modification européenne était en discussion fin 2026 : à faire confirmer par un juriste.

Source : [règlement 2023/2854, articles 25, 29 et 30](https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=OJ:L_202302854)
