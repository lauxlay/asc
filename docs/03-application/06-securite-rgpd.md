# Sécurité & RGPD

> Statut : draft

## Multi-tenant

- Isolation par RLS PostgreSQL (`tenant_id`), testée par des tests d'intégration dédiés (tentatives cross-tenant).
- Rôles : admin, dispatcher, technicien, comptable + rôles portail (client lecture, client demandeur).
- Le client final (syndic) est propriétaire de SES données de carnet : export complet garanti même en cas de résiliation (argument commercial vs carnets verrouillés — cf. position ARC).

## RGPD

| Donnée | Base légale | Points d'attention |
|---|---|---|
| Géolocalisation techniciens | Intérêt légitime / contrat de travail | Capturée uniquement au start/stop d'intervention, pas de tracking continu. Information des salariés, consultation CSE si applicable |
| Téléphone, point de départ, habilitations et absences des techniciens | Exécution du contrat de travail | Dépôt ou commune plutôt que domicile ; aucune absence motivée. Sur la page de l'équipe seulement, jamais au planning. Aujourd'hui visibles de tout utilisateur connecté : à limiter avec les droits (L1.15) |
| Adresses envoyées au service de cartes | Intérêt légitime | La voie, le code postal et la ville, sans nom, contact ni code d'accès. Destinataire : l'IGN, qui ne dit pas ce qu'il garde des requêtes ([ADR-004](decisions/004-carte-et-adresses-ign.md)). Le fond de carte lui montre aussi la zone regardée et l'adresse IP du poste. Coupé par `GEOCODER_URL` vide pour les adresses |
| Signalements usagers (QR cabine) | Intérêt légitime | Minimisation : pas de compte requis, téléphone optionnel |
| Contacts clients | Exécution du contrat | Durées de conservation définies |
| Codes d'accès des immeubles | Exécution du contrat | Jamais dans la recherche, ni dans un message d'import. Aujourd'hui visibles de tout utilisateur connecté : à limiter avec les droits (L1.15) |
| Journal des imports | Intérêt légitime | Auteur, nom du fichier et empreintes. Seule valeur gardée : celle d'avant, pour les champs qu'un réimport a mis à jour. Elle est effacée à l'annulation, ou à la suppression du client, du contact ou de l'immeuble. Une personne de l'équipe se désactive sans se supprimer : sa valeur d'avant reste jusqu'à l'annulation. **Aucune durée maximale à ce jour** : à fixer |
| Photos d'intervention | Exécution du contrat | Consigne : pas de personnes identifiables |

- Hébergement UE exclusivement ; sous-traitants listés (DPA) ; registre des traitements dès le départ.
- Droit à l'effacement vs carnet append-only : pseudonymisation des données personnelles, conservation des faits techniques (obligation légale de traçabilité prime).

## Sécurité applicative

- MFA proposé (imposé pour admins), sessions courtes API, secrets en vault.
- Sauvegardes chiffrées, PITR PostgreSQL, test de restauration trimestriel.
- Journal d'audit des actions sensibles (suppression, export, changement de droits).
- Cible à 18 mois : certification / questionnaire sécurité type ISO 27001-light pour répondre aux AO des gros syndics.

## Valeur probante du carnet

- `logbook_entry` : append-only + hash chaîné + horodatage serveur.
- Export PDF avec empreinte de vérification — le carnet doit être opposable en cas de litige ou de sinistre.
