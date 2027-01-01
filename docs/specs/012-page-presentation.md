# 012 — Page de présentation publique

> Lot **L1.11** (`../03-application/09-decoupage-execution-opus.md`) · Périmètre : `apps/web`, service statique de `apps/api`.
> **Imbrications déclarées : L0.5 (PWA), L0.6 (Docker).**

## Contexte

Le produit va être présenté à des entreprises de maintenance. Il faut une page à montrer et à envoyer, qui dise en quelques secondes à qui il s'adresse et ce qui marche déjà. Messages : `../01-business/05-go-to-market.md`.

## Règles

1. Adresse : `/presentation/`. La racine reste le back-office (ADR-003).
2. Page statique : ni React, ni cookie, ni appel à un service tiers. Polices servies par nous.
3. Elle n'affirme que ce qui existe. Ce qui n'est pas livré figure sous « En préparation ».
4. Ni prix (grille encore à valider), ni témoignage, ni nom de client.
5. L'application installée ne la met pas en cache et ne la masque pas.
6. L'adresse de contact vient de `CONTACT_EMAIL` au build. Absente, le bouton mène à la connexion.
7. Lisible à 360 px. Animations coupées si l'utilisateur les a réduites.

## Critères d'acceptation

- [ ] E2E : lecture puis connexion, accès avec le service worker actif, pas de défilement horizontal à 360 px.
- [ ] `/presentation` redirige vers `/presentation/`.

## Hors scope

- Mentions légales, nom de domaine, mesure d'audience : à décider avant la mise en ligne publique.
- Formulaire de contact.

## Choix non couverts par les docs

| Sujet | Choix | Pourquoi |
|---|---|---|
| Emplacement | Deuxième document de `apps/web` | Une seule image à déployer pour présenter. Se sort facilement le jour où un domaine public existe |
| Style | Propre à la page, hors shadcn | C'est une vitrine, pas un écran de travail |
