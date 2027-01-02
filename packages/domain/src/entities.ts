import type { IsoDate } from "./date/iso-date.js";

/**
 * Entités du domaine — glossaire FR→EN figé
 * (`docs/03-application/03-modele-donnees.md`).
 *
 * Types purs, sans dépendance framework. `tenantId` est présent dès le jour 1
 * sur chaque enregistrement (ADR-001), même avec un seul tenant.
 */

/** Identifiant applicatif (UUID généré par l'app, jamais un auto-increment — ADR-001). */
export type Id = string;

/** Rôles applicatifs (`docs/03-application/03-modele-donnees.md`). */
export const USER_ROLES = ["admin", "dispatcher", "technician", "accountant"] as const;

export type UserRole = (typeof USER_ROLES)[number];

/**
 * Utilisateur de la société de maintenance.
 *
 * Le domaine connaît l'identité et le rôle, jamais les identifiants secrets :
 * le mot de passe haché est un détail de la couche de persistance.
 */
export interface User {
  readonly id: Id;
  readonly tenantId: Id;
  /** `null` = personne reprise d'un fichier, sans compte ouvert (spec 020, R2). */
  readonly email: string | null;
  /** Nom affiché — en tête de colonne du planning. Un email n'est pas un nom. */
  readonly name: string;
  readonly role: UserRole;
  /**
   * `false` = compte désactivé : ne peut plus se connecter, ne reçoit plus
   * d'affectation (spec 008, R1.3). Il n'y a pas de suppression : un
   * utilisateur est référencé par des OT passés, et un planning d'il y a trois
   * mois doit rester lisible.
   */
  readonly active: boolean;
}

/** Jour de la semaine, 1 = lundi … 7 = dimanche, comme `dayOfWeek`. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** Habilitation ou compétence. `expiresOn` à `null` = sans date connue. */
export interface Qualification {
  readonly name: string;
  readonly expiresOn: IsoDate | null;
}

/**
 * Fiche d'équipe d'un utilisateur (spec 020, R1).
 *
 * Seulement ce qui sert au planning : ni adresse personnelle, ni paie, ni santé.
 */
export interface TeamMember extends User {
  /** `false` = n'a pas de mot de passe, et ne peut pas se connecter. */
  readonly hasAccount: boolean;
  /** A une ligne au planning et reçoit des OT, quel que soit son rôle. */
  readonly isFieldWorker: boolean;
  readonly phone: string | null;
  /** Triés, pour que deux listes égales aient la même empreinte d'import. */
  readonly sectorIds: readonly Id[];
  /** Vide = non renseigné, jamais « ne travaille pas ». */
  readonly workingDays: readonly Weekday[];
  /** Un dépôt ou une commune, jamais un domicile. */
  readonly startingPoint: string | null;
  readonly qualifications: readonly Qualification[];
  /** Matricules dans l'ancien logiciel (spec 015). */
  readonly originRefs: readonly string[];
}

/** Secteur : les immeubles de ses codes postaux (spec 020, R3). */
export interface Sector {
  readonly id: Id;
  readonly tenantId: Id;
  readonly name: string;
  readonly postalCodes: readonly string[];
  /** Noms dans l'ancien logiciel : un secteur renommé chez nous reste reconnu. */
  readonly originRefs: readonly string[];
}

/**
 * Types de client (`docs/03-application/03-modele-donnees.md`).
 *
 * `managing_agent` = syndic · `condominium` = copropriété ·
 * `business` = professionnel (entreprise, hôtel, commerce propriétaire de son
 * immeuble) · `individual` = particulier.
 *
 * `business` et non `company` : `company` désigne déjà le tenant — la société
 * de maintenance elle-même — dans le glossaire figé.
 */
export const CUSTOMER_TYPES = ["managing_agent", "condominium", "business", "individual"] as const;

export type CustomerType = (typeof CUSTOMER_TYPES)[number];

/** Client donneur d'ordre : syndic, copropriété ou particulier. */
export interface Customer {
  readonly id: Id;
  readonly tenantId: Id;
  readonly name: string;
  readonly type: CustomerType;
  /**
   * Références de cette fiche dans l'ancien logiciel (spec 015). Plusieurs
   * quand deux anciennes fiches n'en font plus qu'une ; vide si saisie ici.
   */
  readonly originRefs: readonly string[];
}

/**
 * Interlocuteur chez un client.
 *
 * `siteId` renseigné = contact d'un immeuble précis, le gardien typiquement ;
 * `null` = interlocuteur du client en général (spec 003, R2).
 */
export interface Contact {
  readonly id: Id;
  readonly tenantId: Id;
  readonly customerId: Id;
  readonly siteId: Id | null;
  readonly name: string;
  /** Texte libre : « Gardien », « Gestionnaire »… (spec 003, R2.3). */
  readonly role: string;
  readonly email: string | null;
  readonly phone: string | null;
}

/**
 * Immeuble accueillant un ou plusieurs appareils.
 *
 * `customerId` est nullable : un immeuble peut être saisi avant que son syndic
 * ne soit connu, et le parc importé avant les clients (spec 003, R1).
 */
export interface Site {
  readonly id: Id;
  readonly tenantId: Id;
  /** Client donneur d'ordre, `null` tant qu'il n'est pas rattaché. */
  readonly customerId: Id | null;
  /** Nom d'usage de l'immeuble : « Résidence Les Tilleuls ». */
  readonly name: string;
  /** Numéro et voie. */
  readonly addressLine: string;
  readonly postalCode: string;
  readonly city: string;
  /** Codes d'accès, clés, consignes d'arrivée. Jamais cherchable (spec 015, R9). */
  readonly accessInfo: string | null;
  /** Celui qui vient d'habitude (spec 020, R4). `null` = non renseigné. */
  readonly usualTechnicianId: Id | null;
  /** Références dans l'ancien logiciel (spec 015). */
  readonly originRefs: readonly string[];
}

/**
 * Types d'équipement entretenus (spec 011).
 *
 * `gate` = portail ou porte de garage automatique. Ce que le type change —
 * cadence, contrôle, criticités — vit dans `equipment/maintenance-rules.ts`.
 */
export const EQUIPMENT_TYPES = ["elevator", "gate"] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

/** Appareil : ascenseur ou portail. */
export interface Unit {
  readonly id: Id;
  readonly tenantId: Id;
  /** Référence vérifiée vers un `Site` du même tenant (spec 002, R1). */
  readonly siteId: Id;
  readonly equipmentType: EquipmentType;
  /** Repère de l'appareil dans son immeuble : « Ascenseur A ». Non unique. */
  readonly reference: string;
  /** Mise en service. Point de départ du quinquennal à défaut de contrôle connu. */
  readonly commissionedOn: IsoDate | null;
  /** Dernier contrôle technique quinquennal réalisé. */
  readonly lastStatutoryInspectionOn: IsoDate | null;
  /**
   * Dernière visite d'entretien faite **avant** l'arrivée dans le logiciel
   * (spec 014, R2). Sans elle, un parc repris paraîtrait en retard. `null` =
   * inconnue.
   */
  readonly lastVisitBeforeTakeoverOn: IsoDate | null;
  /** Références dans l'ancien logiciel (spec 015). */
  readonly originRefs: readonly string[];
}

/**
 * Contrat d'entretien.
 *
 * `minimal` / `extended` : contrats types de l'arrêté du 7 novembre 2012
 * (`docs/02-produit/05-conformite-reglementaire.md`). Le type ne joue que sur
 * les pièces incluses, jamais sur les échéances.
 */
export interface Contract {
  readonly id: Id;
  readonly tenantId: Id;
  /** Numéro de contrat : « CT-2026-014 ». Non unique, comme les repères d'appareils. */
  readonly reference: string;
  readonly type: ContractType;
  readonly unitIds: readonly Id[];
  readonly startsOn: IsoDate;
  /** `null` = en cours (tacite reconduction). */
  readonly endsOn: IsoDate | null;
}

/** Contrats types de l'arrêté du 7 novembre 2012. */
export const CONTRACT_TYPES = ["minimal", "extended"] as const;

export type ContractType = (typeof CONTRACT_TYPES)[number];

/**
 * Types d'ordre de travail (spec 007, R2).
 *
 * Le modèle de données prévoit aussi `works` et `inspection` : ils arriveront
 * avec les features qui les produisent (devis→travaux en L3.1, contrôle
 * technique en L2.6). Les déclarer vides maintenant serait spéculatif.
 */
export const WORK_ORDER_TYPES = ["visit", "breakdown", "repair"] as const;

export type WorkOrderType = (typeof WORK_ORDER_TYPES)[number];

/**
 * Statuts d'un ordre de travail. `done` et `cancelled` sont terminaux (R3.2).
 *
 * `assigned` (spec 008, R4) est le seul statut que le client ne choisit
 * jamais : il est la **conséquence** de l'affectation au planning, posée et
 * retirée par elle. Voir `work-orders/assignment.ts`.
 */
export const WORK_ORDER_STATUSES = ["new", "assigned", "in_progress", "done", "cancelled"] as const;

export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

/**
 * Criticité. `entrapment` — personne bloquée en cabine — est le P0 du produit,
 * la seule criticité qui porte la couleur d'alerte
 * (`docs/02-produit/07-principes-ux.md`, règle 4).
 */
export const WORK_ORDER_PRIORITIES = ["entrapment", "urgent", "normal"] as const;

export type WorkOrderPriority = (typeof WORK_ORDER_PRIORITIES)[number];

/**
 * Réponses au script de désincarcération (spec 007, R3).
 *
 * Chaque réponse est indépendamment facultative. `null` signifie « pas encore
 * demandé » et se distingue de `false` qui signifie « demandé, la réponse est
 * non » : un dispatcher qui n'a pas eu le temps de poser la question ne doit
 * pas apparaître comme ayant constaté l'absence d'urgence médicale.
 */
export interface EntrapmentDetails {
  readonly medicalEmergency: boolean | null;
  readonly peopleCount: number | null;
  readonly betweenFloors: boolean | null;
}

/** Ordre de travail : l'unité de production de l'ascensoriste. */
export interface WorkOrder {
  readonly id: Id;
  readonly tenantId: Id;
  /** Numéro lisible « OT-2026-00042 » : un UUID ne se cite pas au téléphone. */
  readonly reference: string;
  readonly type: WorkOrderType;
  readonly status: WorkOrderStatus;
  readonly priority: WorkOrderPriority;
  readonly unitId: Id;
  /** Ce que dit l'appelant, en une ligne. */
  readonly summary: string;
  /** Contact sur place et consigne d'accès, pré-rempli depuis l'immeuble. */
  readonly onSiteContact: string | null;
  /** OT dont celui-ci prend la suite — « rouvrir » sans rouvrir (spec 007, R5). */
  readonly followUpOf: Id | null;
  /**
   * Nombre de signalements reçus pour cet incident (spec 007, R2).
   *
   * Vaut 1 à la création. Cinq signalements en deux heures ne décrivent pas la
   * même urgence qu'un seul : c'est un signal de pression pour le dispatcher.
   */
  readonly reportCount: number;
  /**
   * Instant du **premier** signalement, et non jour calendaire.
   *
   * Ce n'est pas une entorse à la règle des jours (spec 001, R6) : celle-ci
   * concerne le calcul d'échéances. Un délai de désincarcération se mesure en
   * minutes.
   */
  readonly reportedAt: string;
  /** Instant du dernier signalement rattaché. Égal à `reportedAt` au départ. */
  readonly lastReportedAt: string;
  /** Renseigné uniquement quand `priority` vaut `entrapment`. */
  readonly entrapment: EntrapmentDetails | null;
  /**
   * Utilisateur à qui l'OT est confié, et jour d'intervention prévu.
   *
   * Les deux vont **toujours ensemble** (spec 008, R2) : un OT est planifié —
   * les deux renseignés — ou ne l'est pas — les deux à `null`. Un technicien
   * sans date serait du travail sans échéance, une date sans technicien du
   * travail que personne ne voit ; les deux disparaîtraient du planning.
   */
  readonly assignee: Id | null;
  /** Jour, pas instant : le dispatcher répartit des journées (spec 008, R3). */
  readonly scheduledOn: IsoDate | null;
  /**
   * Date **limite réglementaire**, portée par les visites générées (spec 009).
   *
   * À ne pas confondre avec `scheduledOn` : l'un dit quand il *faut* que ce
   * soit fait, l'autre quand on a *prévu* de le faire. Une visite générée a une
   * échéance dès sa naissance et aucun technicien — ce que `scheduledOn` seul
   * ne saurait pas représenter sans casser la règle « planifié = les deux ».
   *
   * `null` sur une panne : rien ne la rendait obligatoire à une date donnée.
   */
  readonly dueOn: IsoDate | null;
  /**
   * Jour où la visite a **réellement** eu lieu (spec 014, R1). C'est lui qui
   * remet la conformité à jour.
   *
   * Toujours `null` hors d'une visite clôturée : un dépannage ne compte jamais
   * comme une visite d'entretien.
   */
  readonly completedOn: IsoDate | null;
}

/** Visite périodique. `completedOn` à `null` = planifiée, pas encore réalisée. */
export interface MaintenanceVisit {
  readonly id: Id;
  readonly tenantId: Id;
  readonly unitId: Id;
  readonly completedOn: IsoDate | null;
}
