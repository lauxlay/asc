# Modèle de données

> Statut : draft

## Glossaire FR → EN (à figer avant la première migration)

| Métier (FR) | Code (EN) |
|---|---|
| Société de maintenance | `company` (tenant) |
| Client (syndic, copro, particulier) | `customer` |
| Immeuble / site | `site` |
| Appareil (ascenseur ou portail) | `unit` |
| Type d'équipement | `equipment_type` : `elevator` (ascenseur), `gate` (portail, porte de garage automatique) |
| Contrat d'entretien | `contract` |
| Visite périodique | `maintenance_visit` |
| Dépannage | `breakdown` |
| Ordre de travail | `work_order` |
| Tournée | `route` |
| Carnet d'entretien | `logbook` / `logbook_entry` |
| Contrôle quinquennal | `statutory_inspection` |
| Point de contrôle | `checklist_item` |
| Personne de l'équipe | `team_member` : le `user`, avec sa fiche |
| Secteur | `sector` |
| Technicien habituel | `usual_technician` |
| Habilitation | `qualification` |

## Entités principales

```
company (tenant)
 ├── user (rôles : admin, dispatcher, technician, accountant)
 ├── sector (codes postaux)
 ├── customer ── contact
 │    └── site ── unit ── document, qr_code
 ├── contract (type: minimal|extended, unit_ids, échéancier)
 ├── work_order (type: visit|breakdown|repair|works|inspection,
 │               status, priority, unit_id, assignee, scheduled_at,
 │               due_on, completed_on)
 │    ├── checklist_result
 │    ├── photo, part_used, time_entry
 │    ├── signature
 │    └── report (PDF)
 ├── logbook_entry (append-only, source: work_order|manual|inspection)
 ├── compliance_deadline (unit_id, kind: visit_6w|visit_6m|inspection_5y|contract,
 │                        due_at, status)
 ├── quote ── invoice ── payment
 └── portal_access (customer_id, user léger côté client)
```

## Règles clés

- `tenant_id` sur toutes les tables + RLS PostgreSQL.
- `customer`, `site` et `unit` portent `origin_refs`, leurs numéros dans l'ancien logiciel ; `site.access_info` garde codes, clés et consignes (spec 015).
- `user` sans mot de passe : personne reprise d'un fichier, au planning mais sans compte. `is_field_worker` décide qui a une ligne au planning, quel que soit le rôle (spec 020).
- `sector` : le secteur d'un immeuble se déduit de son code postal, il n'est jamais stocké sur l'immeuble (spec 020).
- `import_run` : un import, son auteur, son fichier et ce qu'il a changé. Il garde l'empreinte de chaque champ, pas sa valeur, sauf la valeur **d'avant** des champs qu'il a mis à jour. Ces empreintes disent, au réimport, qui a changé quoi. Une fois annulé, il ne garde que ses nombres (specs 017 et 018).
- `placement` : position d'un immeuble, ou d'un portail qui a la sienne. Elle garde l'adresse pour laquelle elle a été trouvée : si l'adresse change, la position est périmée (spec 019).
- `logbook_entry` : INSERT only (trigger interdisant UPDATE/DELETE), hash chaîné optionnel pour valeur probante.
- `compliance_deadline` recalculée par job à chaque clôture de `work_order` de type visite/inspection. En Phase 0, elle est calculée à chaque lecture, depuis `work_order.completed_on` et `unit.last_visit_before_takeover_on` (spec 014).
- `work_order` porte un `offline_id` (UUID client) pour la déduplication à la sync mobile.
- Checklists en JSONB versionné (`checklist_template_version`) : une visite reste lisible même si le modèle de checklist évolue.
- Soft delete partout sauf logbook ; `created_at`/`updated_at` systématiques.

## Volumétrie cible (dimensionnement)

500 tenants × 1 000 appareils × 9 visites/an ≈ 4,5 M work_orders/an + photos (~5/OT). PostgreSQL + S3 tiennent largement ; prévoir partitionnement par année sur `work_order` et `logbook_entry` au-delà.
