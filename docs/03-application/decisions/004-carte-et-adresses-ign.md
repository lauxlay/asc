# ADR-004 — Carte et adresses : les services de l'IGN

> Statut : validé | Date : 2027-01-02 | Décideurs : le propriétaire du produit

## Contexte

La carte des appareils (L1.19) a besoin de deux services : un fond de carte, et un service qui donne la position d'une adresse. C'est la première fois que le produit envoie des données à l'extérieur.

## Décision

**Les services publics de l'IGN (Géoplateforme)** : le géocodage pour les adresses, les tuiles vectorielles « Plan IGN » pour le fond. L'affichage passe par la bibliothèque libre MapLibre GL (licence BSD).

## Options considérées

1. **IGN** — gratuit, sans compte ni clé, usage commercial prévu par les conditions. 50 requêtes par seconde pour les adresses ; 1 000 adresses envoyées en un fichier reviennent en une seconde (essai du 02/01/2027). Objectif de disponibilité de 99,5 % par an, sans compensation. France seulement.
2. **Google Maps** — monde entier, payant à l'usage. Ses conditions générales limitent à 30 jours la conservation des positions et interdisent de les montrer sur une autre carte. La version européenne n'a pas été lue.
3. **Aucun service d'adresses** — rien ne sort, mais tout se place à la main.

## Ce qui sort, et ce qui ne sort pas

| Qui appelle | Ce qui part | Ce qui ne part jamais |
|---|---|---|
| Notre serveur, pour les adresses | Numéro et voie, code postal, ville | Nom de l'immeuble ou du client, contact, code d'accès, identifiant interne |
| Le navigateur, pour le fond de carte | La zone regardée, et l'adresse IP du poste comme pour tout site | Les appareils, leur état, les noms : ils sont dessinés sur place |

Un client particulier peut habiter l'adresse envoyée : elle compte alors comme une donnée personnelle. Les pages de l'IGN ne disent pas ce qui est gardé des requêtes.

## Conséquences

- Le service d'adresses est derrière une interface (`Geocoder`) : en changer ne touche qu'un fichier. `GEOCODER_URL` vide coupe tout envoi, et les immeubles se placent à la main.
- Service en panne : le reste de l'application fonctionne, et les immeubles attendent.
- La source est affichée sur la carte, comme le demande la Licence Ouverte.
- Le calcul des tournées (L2.13) n'est pas décidé ici.

Sources : [conditions](https://cartes.gouv.fr/cgu/), [limites](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/limites-d-usage/), [géocodage](https://cartes.gouv.fr/aide/fr/guides-utilisateur/utiliser-les-services-de-la-geoplateforme/geocodage/), [conditions de Google](https://cloud.google.com/maps-platform/terms/maps-service-terms)
