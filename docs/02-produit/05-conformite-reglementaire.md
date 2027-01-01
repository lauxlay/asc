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

## Téléalarme et arrêt des réseaux 2G, 3G et RTC

Décret n° 2026-166 du 4 mars 2026. En vigueur depuis le **1er avril 2026** pour l'entretien, le **15 mai 2026** pour le contrôle technique.

- L'entreprise d'entretien vérifie **toutes les six semaines** que l'alarme et la communication avec le service d'intervention fonctionnent.
- Si l'alarme passe par le RTC ou un réseau 3G ou plus ancien, et que des travaux sont nécessaires, elle alerte le propriétaire **par lettre recommandée avec avis de réception**, renouvelée **au moins tous les six mois** jusqu'aux travaux.
- Elle informe par écrit le propriétaire du matériel et du réseau utilisés, et met ce document à jour à chaque changement (selon justice.fr).
- Le contrôle quinquennal vérifie que l'alarme est compatible avec un autre réseau.

Schindler France annonce la fin de la 2G au 15 décembre 2026. Les dates de chaque opérateur restent à vérifier.

## Opérations d'entretien et leur rythme

| Rythme | Ascenseur |
|---|---|
| Six semaines au plus | Visite, portes palières et serrures, précision d'arrêt, alarme |
| Six mois | État des câbles |
| Un an | Parachutes ; nettoyage de la cuvette, du toit de cabine et du local des machines |
| Selon besoin | Petites pièces, dépannage, dégagement des personnes bloquées |

- **Un dépannage ne remplace jamais une visite d'entretien.**
- Le dégagement des personnes bloquées est assuré **24 h/24, tous les jours**. Aucun délai chiffré trouvé dans la loi : il est **fixé par le contrat**.

## Ce que le contrat doit contenir (article R. 134-7)

Durée d'un an au moins, reconduction et résiliation ; disponibilité des pièces et délai garanti pour les petites ; carnet ; assurances ; pénalités et litiges ; sous-traitance ; avenants ; **formule détaillée de révision des prix** ; présence d'un représentant du propriétaire ; accompagnement du contrôleur technique.

- **Annexes** : état initial contradictoire et plan d'entretien.
- **Préavis de trois mois** : seulement si des travaux importants sont confiés à une autre entreprise. Sinon, c'est le contrat qui fixe le préavis.
- **Fin de contrat** : la notice et les documents fournis par le propriétaire lui sont rendus. S'il le demande, un état final est établi dans les deux mois qui précèdent.
- **Rapport annuel d'activité** obligatoire, avec le contenu du carnet en annexe si celui-ci est électronique.

## Carnet d'entretien

- **Pour chaque visite** : date, heures d'arrivée et de départ, **nom et signature du technicien**, nature des observations, travaux et pièces remplacées.
- **Pour chaque incident** : date, cause et réparations.
- Références du contrat et date d'échéance.
- Format papier **ou** électronique, **au choix du propriétaire** (la copro peut imposer son choix — cf. position de l'ARC). Conséquence produit : notre carnet numérique doit être exportable/imprimable et rester la propriété du client, pas de l'ascensoriste — argument commercial fort face aux carnets « verrouillés » des prestataires.
- Le conseil syndical a un droit de regard : prévoir un accès lecture.

## Portails et portes de garage automatiques

Règles propres, à ne pas confondre avec celles des ascenseurs (spec 011) :

- **Habitation** : contrat d'entretien écrit et **deux visites par an** (arrêté du 12 novembre 1990). Pas de contrôle quinquennal.
  - **Chaque visite** : dispositifs de sécurité, débrayage manuel, limiteur d'effort, articulations, zones d'accostage, signalisation, transmission, lubrification, opérateur, examen général.
  - **Une visite sur deux, en plus** : verrouillage, guidage, commandes et télécommandes, équilibrage.
  - **L'entretien comprend** les pièces de sécurité et les petites pièces usées, hors vandalisme.
  - **Livret d'entretien** : nature de l'intervention, date, heure et nom de l'intervenant.
- **Lieux de travail** : entretien et vérification **périodiques et après toute défaillance**, consignés avec la date et l'intervenant (arrêté du 21 décembre 1993, article 9). La périodicité est fixée par le dossier de maintenance, pas par l'arrêté.
- À relire sur Légifrance avant commercialisation : l'arrêté de 1990 a été lu dans une reproduction de l'INC de 2008, celui de 1993 dans une source secondaire.

## À surveiller

- **Proposition de loi sur les pannes d'ascenseur** : votée par l'Assemblée le 23 janvier 2025, sans vote du Sénat trouvé à ce jour. Elle fixerait des délais de signalement et de réparation (deux puis huit jours ouvrés). Ne rien coder avant son adoption, mais enregistrer dès maintenant les heures utiles (L1.16).
- **Facture électronique** : émission obligatoire pour les PME au 1er septembre 2027, voir `08-facturation-electronique.md`.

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
| Contrat 1 an min, clauses obligatoires | L3.7 |
| Alarme vérifiée, propriétaire alerté tous les six mois | L1.14, L2.3 |
| Contenu du carnet, signature du technicien | L2.4, L2.6 |
| Rapport annuel | L3.10 |
| Documents rendus en fin de contrat | L3.12 |
| Choix papier/électronique | Export PDF du carnet toujours disponible |

Sources : [décret 2026-166](https://securibase.com/securibase/public/fiche/36500/41108), [justice.fr, fiche ascenseur](https://www.justice.fr/fiche/ascenseur-securite-entretien-controle-technique), [article R. 134-7](https://content.preventionbtp.fr/pdf/droit_de_la_prevention/article-r134-7-du-code-de-la-construction-et-de-l-habitation.pdf), [ANIL, analyse de 2014](https://www.anil.org/documentation-experte/analyses-juridiques-jurisprudence/analyses-juridiques/analyses-juridiques-2004/securite-entretien-et-controle-technique-des-ascenseurs), [questions-réponses du ministère, 2004](https://www.ecologie.gouv.fr/sites/default/files/documents/Questions-r%C3%A9ponses%20sur%20la%20mise%20en%20s%C3%A9curit%C3%A9%20des%20ascenseurs%20existants%20-%20D%C3%A9cembre%202004.pdf), [INC, avec l'arrêté de 1990](https://www.inc-conso.fr/sites/default/files/conseil_615_t5-portes_auto_garage.pdf), [dossier du Sénat](https://www.senat.fr/dossier-legislatif/ppl24-269.html), [Schindler France](https://www.schindler.fr/), [Prévention BTP — arrêté du 21/12/1993, article 9](https://content.preventionbtp.fr/pdf/droit_de_la_prevention/article-9-de-l-arrete-du-21-decembre-1993-relatif-aux-portes-et-portails-automatiques-et-semi-automatiques-sur-les-lieux-de-travail.pdf), [FFB — maintenance des portails motorisés](https://www.ffbatiment.fr/techniques-batiment/enveloppe-du-batiment/fermetures-stores-portails/dossier-bam/maintenance-des-portails-motorises-une-exigence-reglementaire), [Travaux.com — réglementation ascenseur](https://www.travaux.com/ascenseurs/guide-des-prix/reglementation-ascenseur), [ARC — carnet d'entretien électronique](https://arc-copro.fr/documentation/refusez-le-carnet-dentretien-electronique-de-votre-ascensoriste), [IRC — maintenance des ascenseurs](https://www.informationsrapidesdelacopropriete.fr/dossiers/4300-635-la-maintenance-des-ascenseurs)
