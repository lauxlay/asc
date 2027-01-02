import type { Customer, CustomerType, Id } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { areCloseNames, type NameSignature, nameSignatureOf } from "./customer-names.js";

/**
 * Reconnaître les clients d'un fichier (spec 015, R3).
 *
 * Même référence : c'est lui. Même nom : c'est lui. Nom proche : on demande.
 * La règle sert aux deux imports, pour qu'un même client ne soit pas reconnu
 * ici et dupliqué là.
 */

/** Réponse de l'utilisateur à un nom proche. */
export type CustomerDecision =
  | { readonly kind: "create" }
  /** C'est ce client, déjà enregistré. */
  | { readonly kind: "existing"; readonly customerId: Id }
  /** C'est cet autre client du même fichier. */
  | { readonly kind: "planned"; readonly key: string };

/** Réponses par clé de rapprochement (`CustomerMatch.key`). */
export type CustomerDecisions = Readonly<Record<string, CustomerDecision>>;

export interface CustomerCandidate {
  readonly decision: CustomerDecision;
  readonly name: string;
}

/** Une question posée à l'utilisateur, avec sa réponse s'il l'a donnée. */
export interface CustomerMatch {
  readonly key: string;
  readonly name: string;
  readonly originRef: string | null;
  readonly lineNumber: number;
  readonly candidates: readonly CustomerCandidate[];
  readonly decision: CustomerDecision | null;
}

/** Client du plan : réutilisé (`existingId`) ou à créer. */
export interface PlannedCustomer {
  readonly key: string;
  readonly existingId: Id | null;
  readonly name: string;
  /** `null` tant que ni le fichier ni l'utilisateur ne l'a donné. */
  readonly type: CustomerType | null;
  readonly originRefs: readonly string[];
  /** `true` si un client déjà enregistré gagne une référence ou change de valeur. */
  readonly changed: boolean;
}

export interface CustomerMention {
  readonly originRef: string;
  readonly name: string;
  readonly lineNumber: number;
}

export type CustomerResolution =
  | { readonly status: "resolved"; readonly key: string; readonly nameDiffers: string | null }
  /** Une question attend sa réponse. */
  | { readonly status: "pending" }
  /** Référence inconnue, et aucun nom pour créer le client. */
  | { readonly status: "unknown" };

interface Entry {
  readonly key: string;
  readonly existingId: Id | null;
  readonly name: string;
  readonly signature: NameSignature;
  type: CustomerType | null;
  originRefs: readonly string[];
  changed: boolean;
}

const MAX_CANDIDATES = 5;

export class CustomerMatcher {
  readonly #entries = new Map<string, Entry>();
  readonly #keyByRef = new Map<string, string>();
  readonly #keysByName = new Map<string, string[]>();
  /** Clients réellement cités par le fichier. */
  readonly #used = new Set<string>();
  readonly #matches = new Map<string, CustomerMatch>();
  /** Nom associé à chaque référence, même s'il n'apparaît que plus loin. */
  readonly #nameByRef = new Map<string, string>();
  readonly #decisions: CustomerDecisions;

  constructor(
    existing: readonly Customer[],
    decisions: CustomerDecisions,
    mentions: readonly Omit<CustomerMention, "lineNumber">[],
  ) {
    this.#decisions = decisions;
    for (const customer of existing) {
      this.#add({
        key: existingCustomerKey(customer.id),
        existingId: customer.id,
        name: customer.name,
        signature: nameSignatureOf(customer.name),
        type: customer.type,
        originRefs: customer.originRefs,
        changed: false,
      });
    }
    for (const { originRef, name } of mentions) {
      const ref = normalizeSearchText(originRef);
      if (ref !== "" && name !== "" && !this.#nameByRef.has(ref)) {
        this.#nameByRef.set(ref, name);
      }
    }
  }

  resolve(mention: CustomerMention): CustomerResolution {
    const ref = normalizeSearchText(mention.originRef);

    const knownKey = ref === "" ? undefined : this.#keyByRef.get(ref);
    if (knownKey !== undefined) {
      // Rapproché par l'utilisateur : il sait déjà que les noms diffèrent.
      return this.#resolved(knownKey, this.#matches.has(`ref:${ref}`) ? "" : mention.name);
    }

    const name = mention.name === "" ? (this.#nameByRef.get(ref) ?? "") : mention.name;
    if (name === "") {
      return { status: "unknown" };
    }

    const sameName = this.#entriesNamed(name);
    const [only] = sameName;
    if (
      only !== undefined &&
      sameName.length === 1 &&
      (ref === "" || only.originRefs.length === 0)
    ) {
      this.#learnRef(only, mention.originRef);
      return this.#resolved(only.key, "");
    }

    const key = ref === "" ? `nom:${normalizeSearchText(name)}` : `ref:${ref}`;
    const asked = this.#matches.get(key);
    const candidates = asked?.candidates ?? this.#candidatesFor(name, sameName);
    if (candidates.length === 0) {
      return this.#create(key, name, mention.originRef);
    }

    const decision = this.#decisionFor(key, candidates);
    if (asked === undefined) {
      this.#matches.set(key, {
        key,
        name,
        originRef: mention.originRef === "" ? null : mention.originRef,
        lineNumber: mention.lineNumber,
        candidates,
        decision,
      });
    }
    if (decision === null) {
      return { status: "pending" };
    }
    if (decision.kind === "create") {
      return this.#entries.has(key)
        ? this.#resolved(key, "")
        : this.#create(key, name, mention.originRef);
    }
    const target = this.#entries.get(
      decision.kind === "existing" ? existingCustomerKey(decision.customerId) : decision.key,
    );
    if (target === undefined) {
      return { status: "pending" };
    }
    this.#learnRef(target, mention.originRef);
    return this.#resolved(target.key, "");
  }

  /** Client déjà enregistré, pris en compte même si le fichier ne le nomme pas. */
  use(customerId: Id): string | null {
    const key = existingCustomerKey(customerId);
    if (!this.#entries.has(key)) {
      return null;
    }
    this.#used.add(key);
    return key;
  }

  /** Type lu dans le fichier. `false` s'il contredit une ligne précédente. */
  setType(key: string, type: CustomerType): boolean {
    const entry = this.#entries.get(key);
    // Un client déjà enregistré garde son type (R5.4).
    if (entry === undefined || entry.existingId !== null) {
      return true;
    }
    if (entry.type !== null) {
      return entry.type === type;
    }
    entry.type = type;
    return true;
  }

  nameOf(key: string): string {
    return this.#entries.get(key)?.name ?? "";
  }

  existingIdOf(key: string): Id | null {
    return this.#entries.get(key)?.existingId ?? null;
  }

  /** Clients cités, avec le type par défaut choisi par l'utilisateur (R5.2). */
  customers(defaultType: CustomerType | null): readonly PlannedCustomer[] {
    return [...this.#entries.values()]
      .filter((entry) => this.#used.has(entry.key))
      .map(({ key, existingId, name, type, originRefs, changed }) => ({
        key,
        existingId,
        name,
        type: type ?? defaultType,
        originRefs,
        changed,
      }));
  }

  /** Clients à créer dont le fichier ne dit pas le type. */
  untypedCount(): number {
    return [...this.#entries.values()].filter(
      (entry) => this.#used.has(entry.key) && entry.type === null,
    ).length;
  }

  matches(): readonly CustomerMatch[] {
    return [...this.#matches.values()];
  }

  #add(entry: Entry): void {
    this.#entries.set(entry.key, entry);
    const name = normalizeSearchText(entry.name);
    this.#keysByName.set(name, [...(this.#keysByName.get(name) ?? []), entry.key]);
    for (const originRef of entry.originRefs) {
      this.#keyByRef.set(normalizeSearchText(originRef), entry.key);
    }
  }

  #create(key: string, name: string, originRef: string): CustomerResolution {
    this.#add({
      key,
      existingId: null,
      name,
      signature: nameSignatureOf(name),
      type: null,
      originRefs: originRef === "" ? [] : [originRef],
      changed: false,
    });
    return this.#resolved(key, "");
  }

  /** Une référence déjà connue ailleurs n'arrive jamais ici : `resolve` l'a trouvée. */
  #learnRef(entry: Entry, originRef: string): void {
    if (originRef === "") {
      return;
    }
    entry.originRefs = [...entry.originRefs, originRef];
    entry.changed = entry.existingId !== null;
    this.#keyByRef.set(normalizeSearchText(originRef), entry.key);
  }

  #resolved(key: string, writtenName: string): CustomerResolution {
    this.#used.add(key);
    const known = this.nameOf(key);
    const differs =
      writtenName !== "" && normalizeSearchText(writtenName) !== normalizeSearchText(known);
    return { status: "resolved", key, nameDiffers: differs ? known : null };
  }

  #entriesNamed(name: string): readonly Entry[] {
    return (this.#keysByName.get(normalizeSearchText(name)) ?? []).flatMap((key) => {
      const entry = this.#entries.get(key);
      return entry === undefined ? [] : [entry];
    });
  }

  /** Homonymes d'abord, puis noms proches. */
  #candidatesFor(name: string, sameName: readonly Entry[]): readonly CustomerCandidate[] {
    const signature = nameSignatureOf(name);
    const close = [...this.#entries.values()].filter(
      (entry) => !sameName.includes(entry) && areCloseNames(signature, entry.signature),
    );
    return [...sameName, ...close].slice(0, MAX_CANDIDATES).map((entry) => ({
      name: entry.name,
      decision:
        entry.existingId === null
          ? { kind: "planned", key: entry.key }
          : { kind: "existing", customerId: entry.existingId },
    }));
  }

  /**
   * Une réponse ne vaut que si elle vise un client **proposé** : périmée, ou
   * forgée pour viser le client d'un autre tenant, elle est ignorée (R10).
   */
  #decisionFor(key: string, candidates: readonly CustomerCandidate[]): CustomerDecision | null {
    const decision = Object.hasOwn(this.#decisions, key) ? this.#decisions[key] : undefined;
    if (decision === undefined) {
      return null;
    }
    const offered =
      decision.kind === "create" ||
      candidates.some(({ decision: candidate }) => isSameDecision(candidate, decision));
    return offered ? decision : null;
  }
}

function existingCustomerKey(customerId: Id): string {
  return `client:${customerId}`;
}

function isSameDecision(left: CustomerDecision, right: CustomerDecision): boolean {
  if (left.kind === "existing") {
    return right.kind === "existing" && right.customerId === left.customerId;
  }
  if (left.kind === "planned") {
    return right.kind === "planned" && right.key === left.key;
  }
  return right.kind === "create";
}
