import type { Contact, Id } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import type { ImportIssue } from "./cells.js";
import type { ComparedField, ImportComparison } from "./import-comparison.js";

/**
 * Contacts d'un import, sans doublon (spec 015, R6).
 *
 * Le même nom, chez le même client et pour le même immeuble, est une seule
 * personne. Ses coordonnées se complètent d'une ligne à l'autre. Celles d'un
 * contact déjà enregistré se comparent (spec 018).
 */

export interface PlannedContact {
  readonly customerKey: string;
  /** Clé d'adresse de l'immeuble, ou `null` pour un contact du client. */
  readonly siteKey: string | null;
  readonly name: string;
  readonly role: string;
  readonly email: string | null;
  readonly phone: string | null;
}

/** Ce qu'il faut savoir d'un immeuble pour reconnaître son gardien. */
export interface ContactOwner {
  readonly customerKey: string;
  readonly customerId: Id | null;
  readonly siteKey: string | null;
  readonly siteId: Id | null;
}

/** Ce que le fichier dit d'un contact ; `null` = rien. */
export interface WrittenContact {
  readonly name: string;
  /** Rôle donné à un nouveau contact. */
  readonly role: string;
  /** Rôle lu dans le fichier, seul comparé à l'existant. */
  readonly writtenRole: string | null;
  readonly email: string | null;
  readonly phone: string | null;
}

/** Contact déjà enregistré, et tout ce que les lignes en disent. */
interface KnownContact {
  readonly contact: Contact;
  readonly lineNumber: number;
  readonly mentions: WrittenContact[];
}

export class ContactCollector {
  readonly #planned = new Map<string, PlannedContact>();
  readonly #existing = new Map<string, Contact>();
  readonly #known = new Map<Id, KnownContact>();

  constructor(existing: readonly Contact[]) {
    for (const contact of existing) {
      const key = contactKeyOf(contact.customerId, contact.siteId, contact.name);
      if (!this.#existing.has(key)) {
        this.#existing.set(key, contact);
      }
    }
  }

  /** Contacts déjà enregistrés que le fichier cite. */
  get knownIds(): ReadonlySet<Id> {
    return new Set(this.#known.keys());
  }

  /** Compare les contacts déjà enregistrés ; rend ceux qui changent. */
  compared(
    comparison: ImportComparison,
    subjectOf: (contact: Contact) => string,
  ): readonly Contact[] {
    return [...this.#known.values()].flatMap(({ contact, lineNumber, mentions }) => {
      const resolve = (
        field: ComparedField,
        property: "role" | "email" | "phone",
        values: readonly (string | null)[],
        normalize?: (value: string) => string,
      ): Partial<Contact> =>
        comparison.resolve<Contact>(
          contact,
          values.flatMap((value) => (value === null ? [] : [{ [property]: value }])),
          {
            subject: subjectOf(contact),
            field,
            lineNumber,
            ...(normalize === undefined ? {} : { normalize }),
          },
          (shown) => shown[property] ?? null,
        );
      const changes = {
        ...resolve(
          "contactRole",
          "role",
          mentions.map(({ writtenRole }) => writtenRole),
        ),
        ...resolve(
          "contactEmail",
          "email",
          mentions.map(({ email }) => email),
        ),
        ...resolve(
          "contactPhone",
          "phone",
          mentions.map(({ phone }) => phone),
          digitsOf,
        ),
      };
      return Object.keys(changes).length === 0 ? [] : [{ ...contact, ...changes }];
    });
  }

  contacts(): readonly PlannedContact[] {
    return [...this.#planned.values()];
  }

  /** @returns le problème de la ligne, s'il y en a un */
  add(owner: ContactOwner, written: WrittenContact, lineNumber: number): ImportIssue | null {
    const known = this.#knownContact(owner, written.name);
    if (known !== undefined) {
      const entry = this.#known.get(known.id) ?? { contact: known, lineNumber, mentions: [] };
      entry.mentions.push(written);
      this.#known.set(known.id, entry);
      return null;
    }
    const { writtenRole: _role, ...details } = written;

    const key = contactKeyOf(owner.customerKey, owner.siteKey, details.name);
    const planned = this.#planned.get(key);
    if (planned === undefined) {
      this.#planned.set(key, {
        customerKey: owner.customerKey,
        siteKey: owner.siteKey,
        ...details,
      });
      return null;
    }
    if (contradicts(planned, details)) {
      return {
        lineNumber,
        message: `« ${details.name} » a deux téléphones ou deux e-mails différents dans le fichier`,
      };
    }
    this.#planned.set(key, {
      ...planned,
      email: planned.email ?? details.email,
      phone: planned.phone ?? details.phone,
    });
    return null;
  }

  #knownContact({ customerId, siteKey, siteId }: ContactOwner, name: string): Contact | undefined {
    // Client ou immeuble à créer : il ne peut pas avoir de contact enregistré.
    if (customerId === null || (siteKey !== null && siteId === null)) {
      return undefined;
    }
    return this.#existing.get(contactKeyOf(customerId, siteId, name));
  }
}

function contactKeyOf(customer: string, site: string | null, name: string): string {
  return JSON.stringify([customer, site, normalizeSearchText(name)]);
}

interface Coordinates {
  readonly email: string | null;
  readonly phone: string | null;
}

function contradicts(known: Coordinates, written: Coordinates): boolean {
  return (
    differs(known.email, written.email, normalizeSearchText) ||
    differs(known.phone, written.phone, digitsOf)
  );
}

const digitsOf = (phone: string): string => phone.replace(/\D/g, "");

/** Une valeur absente d'un côté complète l'autre : elle ne la contredit pas. */
function differs(
  left: string | null,
  right: string | null,
  normalize: (value: string) => string,
): boolean {
  return left !== null && right !== null && normalize(left) !== normalize(right);
}
