# Backlog priorisé & planning de développement

> Statut : draft — remplace la priorisation implicite de `02-features-mvp.md` et `03-roadmap.md` (qui restent la vue « quoi », ce doc est la vue « quand »).
>
> **Mis à jour le 01/01/2027.** L'ordre et le détail des lots sont dans `../03-application/09-decoupage-execution-opus.md`, qui fait foi.

## Changements de priorité du 01/01/2027

| Sujet | Avant | Maintenant | Pourquoi |
|---|---|---|---|
| Visite faite → conformité à jour | Phase 2 | **P0**, L1.13 | Le tableau ment sans cela |
| Reprise des clients et contrats | P1, fin de phase 3 | **P0**, L1.17, L1.18 | Aucun client ne démarre sans |
| Reprise de l'équipe et des habitudes | Absent | **P0**, L1.20 | Sans elle, planning à refaire de mémoire |
| Carte des appareils, tournée sur la carte | P2 | **P0**, L1.19, L1.21 | Demande du propriétaire, gain immédiat |
| Tournées optimisées | P3 | **P1**, L2.13 | Attend les durées mesurées par le mobile |
| Historique, bascule, export complet | P1 ou absent | **P0 du premier client**, L2.11, L2.12, L3.6 | Voir `11-reprise-de-l-existant.md` |
| Téléalarme 2G/3G | Absent | **P0**, L1.14 | Obligation depuis avril 2026 |
| Droits par rôle | Absent | **P0**, L1.15 | Coût qui augmente à chaque lot |
| Étapes et causes de panne | P1, à instruire | **P0**, L1.16, L2.8 | Attendu par les clients des grands groupes |
| Astreinte | P3 | **P1**, L2.9 | Service dû 24 h/24, Progilift l'a |
| Prix et révision des contrats | Absent | **P1**, L3.7 | Clause obligatoire |
| Rapport annuel | P2, export AG | **P1**, L3.10 | Document obligatoire |
| Contrôle quinquennal suivi | Absent | **P1**, L3.9 | Parcours UC5 sans lot |
| Base de données | Absent | **P1**, L3.13 | Prévu par l'ADR-001 |

## Priorités (du plus au moins important)

### P0 — Vital : sans ça, aucun client ne peut travailler

| # | Feature | Justification |
|---|---|---|
| 1 | Parc : fiches appareils + sites + contacts | Tout repose dessus |
| 2 | Contrats (minimal/étendu) + **moteur d'échéances** (visite ≤ 6 sem., quinquennal) | Cœur réglementaire = raison d'achat |
| 3 | Ordres de travail (visite, dépannage, réparation) + statuts | Unité de travail de base |
| 4 | Planning : génération auto des visites + affectation technicien | Remplace l'Excel du dispatcher |
| 5 | Mobile technicien **offline-first** : tournée, checklist, photos, signature | Le terrain n'adoptera rien d'autre |
| 6 | Rapport PDF auto + **carnet d'entretien** append-only | Livrable légal de chaque visite |
| 7 | Import parc CSV | Sans migration, pas d'onboarding |

### P1 — Vendable : transforme l'outil en produit qu'on achète

8. Tableau de bord conformité (visites dues/faites/en retard, alertes).
9. Devis (depuis intervention) → facture → export compta ; facturation des contrats.
10. Triage des signalements : critique vs « à la prochaine visite » (inspiration KONE).
11. Notifications email/push (technicien, back-office).
12. Assistant migration Progilift (import enrichi : contrats + historique).

### P2 — Différenciant : ce qui fait gagner contre Progilift/Praxedo

13. **Portail client syndic/copro** : parc, visites, pannes, carnet consultable.
14. Preuve de passage (géoloc + horodatage + photos) visible client.
15. Demande d'intervention en ligne + suivi statut.
16. Score santé/conformité par appareil + export rapport AG.
17. Licences allégées technicien / admin sur tablette.

### P3 — Scale : efficacité et écosystème

18. *(Optimisation de tournées : avancée en P1, L2.13.)*
19. API publique + webhooks.
20. Connecteurs compta (Pennylane, Sage) + paiement SEPA (GoCardless/Stripe).
21. QR code cabine : signalement usager.
22. Base de connaissance pannes (inspiration TKE Virtual Coach).
23. Rapport « moderniser ou réparer » (inspiration KONE asset management).

### Parking (décision datée, pas de dev)

- Facturation électronique : n'est plus au parking. Décision à prendre début 2027 (registre A7), lot L3.2.

### P4 — Backlog long terme

24. Ingestion télésurveillance/IoT tiers. 25. Supervision syndic multi-prestataires. 26. Extension portes automatiques/escalators. 27. i18n / export BE-CH. 28. Marketplace pièces.

## Planning de développement

> Durées d'origine, **non révisées** depuis l'ajout des lots du 01/01/2027.

> Hypothèse : 1 dev à plein temps (ajuster si équipe). Stockage sans BDD (ADR-001).

| Phase | Durée | Contenu | Jalon de sortie |
|---|---|---|---|
| **Phase 0 — Fondations** | 3–4 sem. | Monorepo, CI, conventions, squelette API + repositories JSON, auth basique, modèle de données codé (`packages/domain`) | `pnpm dev` lance API+web ; 1er OT créé en API ; tests verts en CI |
| **Phase 1 — Back-office P0** | 6–8 sem. | Parc, contrats, moteur d'échéances, planning, OT (features 1–4, 7) | Démo : import d'un parc réel, planning annuel généré |
| **Phase 2 — Terrain P0** | 6–8 sem. | App mobile offline, checklists, rapport PDF, carnet (features 5–6) | Recette « mode avion : 5 visites, sync OK » ; 1er design partner en prod |
| **Phase 3 — Vendable P1** | 6 sem. | Conformité, devis/facturation, triage, notifications, migration Progilift (8–12) | 3 design partners facturent via l'outil |
| **Phase 4 — Portail P2** | 6–8 sem. | Portail client, preuve de passage, score, demandes en ligne (13–17) | 1er syndic actif ; argument de vente n°1 démontrable |
| **Phase 5 — Scale P3** | continu | 18–23 par ordre de traction commerciale | 20 clients payants |

Total jusqu'à fin Phase 4 : **~7–9 mois** solo. Chaque phase se termine par une release utilisable — jamais plus de 8 semaines sans mise en prod chez un utilisateur réel.

## Règles de gestion du backlog

- Une feature n'entre en développement qu'avec : persona cible + pain point référencé (`01-pain-points-opportunites.md`) + critère de démo.
- Toute demande client design partner passe par ce backlog (pas de dev « en direct »).
- Re-priorisation à chaque fin de phase, pas en cours de phase.
