# Conformité réglementaire (France)

> Statut : draft — à faire valider par un juriste / expert métier avant commercialisation.

Le réglementaire est le cœur du produit : chaque règle ci-dessous doit être encodée dans le moteur d'échéances.

## Obligations d'entretien

- **Contrat d'entretien écrit obligatoire** (loi SAE 2003, décret 2004-964) pour tout propriétaire d'ascenseur, durée minimale 1 an. En copropriété, signé par le syndic sur mandat de l'AG.
- **Visites périodiques : au moins une toutes les 6 semaines** (~8–9/an), incluant vérification du fonctionnement des portes et de la précision d'arrêt.
- **Contrats types** (arrêté du 7 novembre 2012) : contrat minimal vs contrat étendu (pièces incluses). Le produit doit modéliser les deux.

## Contrôle technique quinquennal

- Tous les 5 ans, par un organisme/contrôleur agréé indépendant.
- Rapport remis au propriétaire/syndic et **consigné dans le carnet d'entretien**.

## Carnet d'entretien

- Chaque intervention doit y être consignée par le prestataire.
- Format papier **ou** électronique, **au choix du propriétaire** (la copro peut imposer son choix — cf. position de l'ARC). Conséquence produit : notre carnet numérique doit être exportable/imprimable et rester la propriété du client, pas de l'ascensoriste — argument commercial fort face aux carnets « verrouillés » des prestataires.
- Le conseil syndical a un droit de regard : prévoir un accès lecture.

## Portails et portes de garage automatiques

Règles propres, à ne pas confondre avec celles des ascenseurs (spec 011) :

- **Habitation** : contrat d'entretien écrit et **deux visites par an** (arrêté du 12 novembre 1990). Pas de contrôle quinquennal.
- **Lieux de travail** : entretien et vérification **périodiques et après toute défaillance**, consignés avec la date et l'intervenant (arrêté du 21 décembre 1993, article 9). La périodicité est fixée par le dossier de maintenance, pas par l'arrêté.
- À relire dans les textes officiels avant commercialisation : ces points viennent de sources secondaires.

## Autres exigences à instruire

- Étude de sécurité tous les 5 ans (à confirmer selon type d'appareil).
- Normes EN 81-20/50 (conception) — hors scope logiciel mais utile en référentiel de fiche appareil.
- Décret 2008-1325 et arrêtés SAE (travaux de mise en sécurité) — champ « travaux SAE » sur la fiche appareil.
- RGPD : données des occupants (signalements), géolocalisation des techniciens (voir 03-application/06).

## Traduction produit

| Règle | Feature |
|---|---|
| Visite ≤ 6 semaines | Génération auto + alerte retard + indicateur rouge parc |
| Portail : 2 visites par an | Échéance à 6 mois, signalée 30 jours avant, sans quinquennal |
| Quinquennal 5 ans | Échéance longue durée + alerte à 6 mois |
| Carnet obligatoire | Append-only, horodaté, export PDF, accès client |
| Contrat 1 an min | Gestion des dates, tacite reconduction, préavis résiliation |
| Choix papier/électronique | Export PDF du carnet toujours disponible |

Sources : [Prévention BTP — arrêté du 21/12/1993, article 9](https://content.preventionbtp.fr/pdf/droit_de_la_prevention/article-9-de-l-arrete-du-21-decembre-1993-relatif-aux-portes-et-portails-automatiques-et-semi-automatiques-sur-les-lieux-de-travail.pdf), [FFB — maintenance des portails motorisés](https://www.ffbatiment.fr/techniques-batiment/enveloppe-du-batiment/fermetures-stores-portails/dossier-bam/maintenance-des-portails-motorises-une-exigence-reglementaire), [Travaux.com — réglementation ascenseur](https://www.travaux.com/ascenseurs/guide-des-prix/reglementation-ascenseur), [ARC — carnet d'entretien électronique](https://arc-copro.fr/documentation/refusez-le-carnet-dentretien-electronique-de-votre-ascensoriste), [IRC — maintenance des ascenseurs](https://www.informationsrapidesdelacopropriete.fr/dossiers/4300-635-la-maintenance-des-ascenseurs)
