import type { Contact, Id } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import type { ImportIssue } from "./cells.js";

/**
 * Contacts d'un import, sans doublon (spec 015, R6).
 *
 * Le même nom, chez le même client et pour le même immeuble, est une seule
 * personne. Ses coordonnées se complètent d'une ligne à l'autre ; elles ne
 * s'écrasent jamais.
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

export class ContactCollector {
  readonly #planned = new Map<string, PlannedContact>();
  readonly #existing = new Map<string, Contact>();
  readonly #kept = new Set<Id>();

  constructor(existing: readonly Contact[]) {
    for (const contact of existing) {
      const key = contactKeyOf(contact.customerId, contact.siteId, contact.name);
      if (!this.#existing.has(key)) {
        this.#existing.set(key, contact);
      }
    }
  }

  /** Nombre de contacts déjà enregistrés, laissés tels quels. */
  get keptCount(): number {
    return this.#kept.size;
  }

  contacts(): readonly PlannedContact[] {
    return [...this.#planned.values()];
  }

  add(
    owner: ContactOwner,
    details: Pick<PlannedContact, "name" | "role" | "email" | "phone">,
    lineNumber: number,
  ): { readonly issue?: ImportIssue; readonly notice?: ImportIssue } {
    const known = this.#knownContact(owner, details.name);
    if (known !== undefined) {
      this.#kept.add(known.id);
      return contradicts(known, details)
        ? {
            notice: {
              lineNumber,
              message: `« ${details.name} » est déjà enregistré avec d'autres coordonnées : elles sont gardées`,
            },
          }
        : {};
    }

    const key = contactKeyOf(owner.customerKey, owner.siteKey, details.name);
    const planned = this.#planned.get(key);
    if (planned === undefined) {
      this.#planned.set(key, {
        customerKey: owner.customerKey,
        siteKey: owner.siteKey,
        ...details,
      });
      return {};
    }
    if (contradicts(planned, details)) {
      return {
        issue: {
          lineNumber,
          message: `« ${details.name} » a deux téléphones ou deux e-mails différents dans le fichier`,
        },
      };
    }
    this.#planned.set(key, {
      ...planned,
      email: planned.email ?? details.email,
      phone: planned.phone ?? details.phone,
    });
    return {};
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
    differs(known.phone, written.phone, (phone) => phone.replace(/\D/g, ""))
  );
}

/** Une valeur absente d'un côté complète l'autre : elle ne la contredit pas. */
function differs(
  left: string | null,
  right: string | null,
  normalize: (value: string) => string,
): boolean {
  return left !== null && right !== null && normalize(left) !== normalize(right);
}
