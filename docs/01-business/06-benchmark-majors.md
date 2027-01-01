# Benchmark des grands ascensoristes

> Statut : refait le 01/01/2027 à partir de leurs pages publiques, guides et fiches d'application.

Otis, KONE, Schindler et TK Elevator ne vendent pas leurs outils aux PME. Mais un syndic qui a connu leur portail attendra la même chose de ses autres prestataires. Ce document dit ce qu'il y voit vraiment.

## Ce que voit leur client

| | Otis | KONE | Schindler | TK Elevator |
|---|---|---|---|---|
| Outil | Customer Portal, eService | KONE Online, KONE Mobile | ActionBoard | Portail client, MAX |
| Visites passées et à venir | Historique | Calendrier et liste, filtrables par adresse ou contrat | Calendrier, tâches effectuées | Bon d'intervention consultable après chaque passage |
| Suivi d'une panne | Appels ouverts | De la demande à la fin des travaux | En cours, avec heure d'arrivée estimée sur certains marchés | Signalée, technicien en route, réparée |
| Notifications | Temps réel | Push, au choix de l'utilisateur | Push, par appareil, locataires possibles | E-mail, portail ou push, par événement et par appareil |
| Chiffres | Indicateurs clés | Coût des réparations, export de rapports | Disponibilité sur deux ans | Disponibilité, temps de réponse, principales causes de panne |
| Contrat et factures | Non trouvé | Contrat, factures payées ou en retard | Contrat et factures | Non trouvé |
| Partage | Non trouvé | Portefeuilles et équipes | Groupes d'utilisateurs | Tous les appareils dans un compte |
| Prix | Selon la formule | Avec le contrat | Inclus ; version Pro payante | Non trouvé |

Chez Schindler France, la version payante ajoute les rapports personnalisés, les alertes et l'information des occupants. La **transparence de base est donc gratuite** : la faire payer au syndic nous placerait en dessous.

## Le détail qui sert le plus

L'API de KONE expose l'état d'une intervention en sept étapes : nouvel ordre, planifié, **technicien en route**, travail commencé, **en attente de reprise**, technicien reparti, terminé. Elle indique à part si une personne est bloquée et si l'appareil fonctionne.

Notre OT n'a que cinq statuts et ne sait dire ni « en route », ni « en attente de pièce », ni « l'appareil reste à l'arrêt ». C'est pourtant ce que le client demande au téléphone. Repris en L1.16 et L2.8.

## Ce qu'on reprend, et où

| Idée | Source | Lot |
|---|---|---|
| Étapes d'intervention lisibles par le client | KONE, TK Elevator | L1.16, L2.8, L4.3 |
| Appareil en service ou à l'arrêt, distinct de l'état de l'OT | KONE | L1.16 |
| Notifications réglées par événement et par appareil | TK Elevator | L3.5, L4.3 |
| Bon d'intervention disponible dès la fin du passage | TK Elevator | L2.6, L4.2 |
| Disponibilité, temps de réponse, causes de panne | TK Elevator, Schindler | L3.11, L4.6 |
| Portefeuilles d'immeubles partagés entre gestionnaires | KONE, Schindler | L4.1 |
| « Une demande est déjà ouverte » avant d'en créer une | Schindler | Fait (L1.6), à reprendre en L4.4 |
| Panne grave ou à traiter à la prochaine visite | KONE | L3.4 |
| Coût des réparations par appareil | KONE | L3.11, L5.5 |

**Leçon d'usage** : sur l'App Store, un client d'Otis se plaint que la demande d'intervention échoue et le renvoie vers le centre d'appel. Une demande en ligne doit toujours donner un numéro et un état.

## Ce qu'on ne reprend pas

| Idée | Pourquoi |
|---|---|
| Capteurs et maintenance prédictive | Matériel propriétaire. À rouvrir avec un fabricant de boîtiers (L5.6) |
| Déblocage à distance | Engage la sécurité des personnes, réservé au fabricant |
| Appel de cabine au téléphone, écrans et publicité en cabine | Aucun rapport avec la maintenance |

Limites : le tutoriel du portail Otis et les documents français de TK Elevator n'ont pas pu être lus. Les outils des techniciens ne sont presque pas décrits publiquement.

Sources : [Otis ONE](https://www.otis.com/fr/fr/products-services/otis-signature-service/otis-one), [Otis eService](https://apps.apple.com/us/app/otis-eservice/id632376485), [guide KONE Online, 2019](https://www.kone.com.au/Images/KONE_Online_user_guide_tcm46-91442.pdf), [API KONE](https://www.kone.de/Images/kone-offene-schnittstellen-api_tcm26-101752.pdf), [KONE Mobile](https://apps.apple.com/ae/app/kone-mobile/id964767987), [Schindler France, ActionBoard](https://www.schindler.fr/fr/services/services-digitaux/actionboard.html), [Schindler, portail](https://www.schindler.com/en/services/digital/online-portfolio-management.html), [Schindler, page ActionBoard de Singapour](https://www.schindler.sg/en/services/digital/actionboard.html), [TK Elevator, portail](https://www.tkelevator.com/au-en/service/customer-portal.html)
