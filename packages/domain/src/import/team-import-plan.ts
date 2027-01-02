import { type IsoDate, isAfter } from "../date/iso-date.js";
import type { Id, Qualification, Sector, TeamMember, Weekday } from "../entities.js";
import { normalizeSearchText } from "../sites/site-search.js";
import { personKeyOf } from "../team/person-names.js";
import { readWorkingDays, workingDaysLabel } from "../team/working-days.js";
import { cellOf, type ImportIssue, readDate, readPhone } from "./cells.js";
import type { CsvRow, CsvTable } from "./csv.js";
import {
  type ComparedField,
  type ComparisonContext,
  type ComparisonResult,
  ImportComparison,
  NO_COMPARISON,
  NOTHING_COMPARED,
} from "./import-comparison.js";
import {
  duplicatedTeamColumns,
  REQUIRED_TEAM_IMPORT_FIELDS,
  type TeamColumnMapping,
} from "./team-mapping.js";

/**
 * Plan d'import de l'équipe (spec 020, R6). Fonction pure, comme les autres
 * plans : l'écran d'analyse et l'exécution partagent la même vérité.
 */

/** Secteur à créer. `key` tient lieu d'identifiant dans les `sectorIds` du plan. */
export interface PlannedSector {
  readonly key: string;
  readonly name: string;
  readonly postalCodes: readonly string[];
}

/** Ce que le fichier dit d'une personne ; `sectorIds` peut citer un secteur à créer. */
export type PlannedMember = Pick<
  TeamMember,
  | "name"
  | "email"
  | "phone"
  | "sectorIds"
  | "workingDays"
  | "startingPoint"
  | "qualifications"
  | "originRefs"
>;

export interface TeamImportPlan {
  readonly created: readonly PlannedMember[];
  /** Personnes déjà là, avec leurs nouvelles valeurs. */
  readonly updated: readonly TeamMember[];
  readonly reusedCount: number;
  readonly sectors: readonly PlannedSector[];
  readonly comparison: ComparisonResult;
  /** Vide = exécutable. Sinon rien ne doit être écrit. */
  readonly issues: readonly ImportIssue[];
  /** À savoir, sans bloquer. */
  readonly notices: readonly ImportIssue[];
}

const SEVERAL = /\s*[,;|\r\n]+\s*/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POSTAL_CODE = /^\d{5}$/;

export function buildTeamImportPlan(
  table: CsvTable,
  mapping: TeamColumnMapping,
  team: readonly TeamMember[],
  sectors: readonly Sector[],
  comparisonContext: ComparisonContext = NO_COMPARISON,
): TeamImportPlan {
  const issues: ImportIssue[] = [];
  const notices: ImportIssue[] = [];
  if (REQUIRED_TEAM_IMPORT_FIELDS.some((field) => mapping[field] === null)) {
    issues.push({ lineNumber: null, message: "Colonne obligatoire non affectée : nom" });
  }
  for (const column of duplicatedTeamColumns(mapping)) {
    issues.push({
      lineNumber: null,
      message: `La colonne « ${table.headers[column] ?? column} » est affectée à plusieurs champs`,
    });
  }
  if (table.rows.length === 0) {
    issues.push({ lineNumber: null, message: "Le fichier ne contient aucune ligne de données" });
  }
  if (issues.length > 0) {
    return {
      created: [],
      updated: [],
      reusedCount: 0,
      sectors: [],
      comparison: NOTHING_COMPARED,
      issues,
      notices,
    };
  }

  const sectorBook = new SectorBook(sectors);
  const people = new People(team);
  for (const row of table.rows) {
    const line = readLine(row, mapping, sectorBook);
    if (line.issues.length > 0) {
      issues.push(...line.issues.map((message) => ({ lineNumber: row.lineNumber, message })));
      continue;
    }
    const person = people.find(line);
    if (person === null) {
      issues.push({
        lineNumber: row.lineNumber,
        message: `Plusieurs personnes s'appellent « ${line.name} » : ajoutez leur matricule`,
      });
      continue;
    }
    people.add(person, line, row.lineNumber);
  }

  const comparison = new ImportComparison(comparisonContext);
  const created: PlannedMember[] = [];
  const updated: TeamMember[] = [];
  const citedIds = new Set<Id>();
  for (const person of people.cited()) {
    if (person.existing === null) {
      const planned = plannedMemberOf(person);
      issues.push(...planned.issues);
      created.push(planned.member);
      continue;
    }
    citedIds.add(person.existing.id);
    if (!person.existing.active) {
      notices.push({
        lineNumber: person.lineNumber,
        message: `« ${person.existing.name} » est désactivé chez vous, et le reste`,
      });
    }
    const changed = comparedMember(person.existing, person, comparison, sectorBook, notices);
    if (changed !== null) {
      updated.push(changed);
    }
  }

  issues.push(...sharedEmails(team, updated, created));
  comparison.noteMissing("team", team, citedIds, ({ name }) => name);
  issues.push(...comparison.openQuestions());
  const usedSectorIds = new Set([...created, ...updated].flatMap(({ sectorIds }) => sectorIds));
  return {
    created,
    updated,
    reusedCount: citedIds.size,
    // Un secteur que personne ne prend n'est pas créé.
    sectors: sectorBook.planned().filter(({ key }) => usedSectorIds.has(key)),
    comparison: comparison.result(),
    issues,
    notices,
  };
}

/** Une ligne lue ; une valeur absente ne dit rien. */
interface Line {
  readonly name: string;
  readonly originRef: string;
  readonly email: string;
  readonly phone: string | null;
  readonly sectorIds: readonly Id[];
  readonly workingDays: readonly Weekday[];
  readonly startingPoint: string;
  readonly qualifications: readonly Qualification[];
  readonly issues: readonly string[];
}

function readLine(row: CsvRow, mapping: TeamColumnMapping, sectors: SectorBook): Line {
  const issues: string[] = [];
  const name = [cellOf(row, mapping.memberFirstName), cellOf(row, mapping.memberName)]
    .filter((part) => part !== "")
    .join(" ");
  if (cellOf(row, mapping.memberName) === "") {
    issues.push("Le champ « nom » est vide");
  }
  const email = cellOf(row, mapping.memberEmail);
  if (email !== "" && !EMAIL.test(email)) {
    issues.push(`E-mail invalide : « ${email} »`);
  }
  const daysCell = cellOf(row, mapping.workingDays);
  const workingDays = readWorkingDays(daysCell);
  if (workingDays === undefined) {
    issues.push(
      `Jours travaillés illisibles : « ${daysCell} » (attendu : « lundi au vendredi », ou « lundi, mardi »)`,
    );
  }
  const endCell = cellOf(row, mapping.qualificationExpiresOn);
  const expiresOn = readDate(endCell);
  if (expiresOn === undefined) {
    issues.push(`Date de fin d'habilitation invalide : « ${endCell} »`);
  }
  const names = partsOf(cellOf(row, mapping.qualification));
  if (names.length === 0 && endCell !== "") {
    issues.push("Une date de fin est donnée sans habilitation");
  }
  return {
    name,
    originRef: cellOf(row, mapping.memberOriginRef),
    email,
    phone: readPhone(cellOf(row, mapping.memberPhone)),
    sectorIds: partsOf(cellOf(row, mapping.sector)).map((written) => sectors.idOf(written)),
    workingDays: workingDays ?? [],
    startingPoint: cellOf(row, mapping.startingPoint),
    qualifications: names.map((qualification) => ({
      name: qualification,
      expiresOn: expiresOn ?? null,
    })),
    issues,
  };
}

function partsOf(cell: string): readonly string[] {
  return cell.split(SEVERAL).filter((part) => part !== "");
}

/** Secteurs connus, et ceux que le fichier ajoute (R6.4). */
class SectorBook {
  readonly #idByName = new Map<string, Id>();
  readonly #nameById = new Map<Id, string>();
  readonly #taken: ReadonlySet<string>;
  readonly #planned = new Map<string, PlannedSector>();

  constructor(sectors: readonly Sector[]) {
    this.#taken = new Set(sectors.flatMap(({ postalCodes }) => postalCodes));
    // Le nom d'aujourd'hui passe avant celui d'un autre secteur autrefois.
    for (const { id, originRefs } of sectors) {
      for (const ref of originRefs) {
        this.#idByName.set(normalizeSearchText(ref), id);
      }
    }
    for (const { id, name } of sectors) {
      this.#idByName.set(normalizeSearchText(name), id);
      this.#nameById.set(id, name);
    }
  }

  idOf(written: string): Id {
    const name = normalizeSearchText(written);
    const known = this.#idByName.get(name);
    if (known !== undefined) {
      return known;
    }
    const key = `new:${name}`;
    if (!this.#planned.has(key)) {
      const isFreePostalCode = POSTAL_CODE.test(written) && !this.#taken.has(written);
      this.#planned.set(key, {
        key,
        name: written,
        postalCodes: isFreePostalCode ? [written] : [],
      });
    }
    return key;
  }

  namesOf(ids: readonly Id[]): string | null {
    const names = ids.map((id) => this.#nameById.get(id) ?? this.#planned.get(id)?.name ?? "?");
    return names.length === 0 ? null : names.join(", ");
  }

  planned(): readonly PlannedSector[] {
    return [...this.#planned.values()];
  }
}

/** Une personne, et tout ce que les lignes en disent. */
interface Person {
  readonly existing: TeamMember | null;
  readonly name: string;
  readonly refs: string[];
  readonly lines: Line[];
  lineNumber: number;
}

/** Reconnaît une personne : matricule, sinon e-mail, sinon nom (R6.5). */
class People {
  readonly #index = new Map<string, Set<Person>>();
  readonly #cited = new Set<Person>();

  constructor(team: readonly TeamMember[]) {
    for (const existing of team) {
      const person: Person = {
        existing,
        name: existing.name,
        refs: [...existing.originRefs],
        lines: [],
        lineNumber: 0,
      };
      this.#note(person, existing.name, existing.email ?? "", existing.originRefs);
    }
  }

  /** `null` = plusieurs personnes possibles. */
  find({ name, originRef, email }: Line): Person | null {
    const sameRef = this.#at("ref", normalizeSearchText(originRef));
    if (sameRef.length > 0) {
      return sameRef.length === 1 ? (sameRef[0] ?? null) : null;
    }
    // Deux matricules différents font deux personnes, même de même nom.
    const isFree = ({ refs }: Person) => originRef === "" || refs.length === 0;
    for (const found of [
      this.#at("email", normalizeSearchText(email)),
      this.#at("name", personKeyOf(name)),
    ]) {
      const [only, ...others] = found.filter(isFree);
      if (only !== undefined) {
        return others.length === 0 ? only : null;
      }
    }
    return { existing: null, name, refs: [], lines: [], lineNumber: 0 };
  }

  add(person: Person, line: Line, lineNumber: number): void {
    if (!this.#cited.has(person)) {
      this.#cited.add(person);
      person.lineNumber = lineNumber;
    }
    person.lines.push(line);
    if (line.originRef !== "" && !hasRef(person.refs, line.originRef)) {
      person.refs.push(line.originRef);
    }
    this.#note(person, line.name, line.email, person.refs);
  }

  cited(): readonly Person[] {
    return [...this.#cited];
  }

  #note(person: Person, name: string, email: string, refs: readonly string[]): void {
    const keys = [
      `name:${personKeyOf(name)}`,
      ...(email === "" ? [] : [`email:${normalizeSearchText(email)}`]),
      ...refs.map((ref) => `ref:${normalizeSearchText(ref)}`),
    ];
    for (const key of keys) {
      this.#index.set(key, (this.#index.get(key) ?? new Set()).add(person));
    }
  }

  #at(kind: "ref" | "email" | "name", value: string): readonly Person[] {
    return value === "" ? [] : [...(this.#index.get(`${kind}:${value}`) ?? [])];
  }
}

function hasRef(refs: readonly string[], ref: string): boolean {
  const wanted = normalizeSearchText(ref);
  return refs.some((known) => normalizeSearchText(known) === wanted);
}

const digitsOf = (phone: string): string => phone.replace(/\D/g, "");

function plannedMemberOf({ name, refs, lines, lineNumber }: Person): {
  readonly member: PlannedMember;
  readonly issues: readonly ImportIssue[];
} {
  const issues: ImportIssue[] = [];
  const only = (
    label: string,
    values: readonly string[],
    normalize: (value: string) => string = normalizeSearchText,
  ): string | null => {
    const written = values.filter((value) => value !== "");
    if (new Set(written.map(normalize)).size > 1) {
      issues.push({ lineNumber, message: `« ${name} » a deux ${label} dans le fichier` });
    }
    return written[0] ?? null;
  };
  const days = lines.map(({ workingDays }) => workingDays).filter((list) => list.length > 0);
  only("listes de jours travaillés différentes", days.map(String));
  return {
    member: {
      name,
      email: only(
        "e-mails différents",
        lines.map(({ email }) => email),
      ),
      phone: only(
        "téléphones différents",
        lines.flatMap(({ phone }) => phone ?? []),
        digitsOf,
      ),
      sectorIds: sectorIdsOf(lines),
      workingDays: days[0] ?? [],
      startingPoint: only(
        "points de départ différents",
        lines.map(({ startingPoint }) => startingPoint),
      ),
      qualifications: qualificationsOf(lines),
      originRefs: refs,
    },
    issues,
  };
}

function sectorIdsOf(lines: readonly Line[]): readonly Id[] {
  return [...new Set(lines.flatMap(({ sectorIds }) => sectorIds))].sort();
}

/** La même habilitation deux fois : un renouvellement, la date la plus lointaine vaut. */
function qualificationsOf(lines: readonly Line[]): readonly Qualification[] {
  const byName = new Map<string, Qualification>();
  for (const qualification of lines.flatMap(({ qualifications }) => qualifications)) {
    const key = normalizeSearchText(qualification.name);
    const known = byName.get(key);
    byName.set(key, {
      name: known?.name ?? qualification.name,
      expiresOn: latest(known?.expiresOn ?? null, qualification.expiresOn),
    });
  }
  return [...byName.values()].sort((left, right) => left.name.localeCompare(right.name));
}

function latest(left: IsoDate | null, right: IsoDate | null): IsoDate | null {
  return left === null || (right !== null && isAfter(right, left)) ? right : left;
}

/** Personne déjà là : `null` si rien ne change (spec 018). */
function comparedMember(
  known: TeamMember,
  { lines, lineNumber, refs }: Person,
  comparison: ImportComparison,
  sectors: SectorBook,
  notices: ImportIssue[],
): TeamMember | null {
  const resolve = <Field extends keyof PlannedMember>(
    property: Field,
    field: ComparedField,
    values: readonly TeamMember[Field][],
    textOf: (value: TeamMember[Field]) => string | null,
    normalize?: (value: string) => string,
  ): Partial<TeamMember> =>
    comparison.resolve<TeamMember>(
      known,
      values.map((value) => ({ [property]: value })),
      {
        subject: known.name,
        field,
        lineNumber,
        ...(normalize === undefined ? {} : { normalize }),
      },
      (shown) => {
        const value = shown[property];
        return value === undefined ? null : textOf(value as TeamMember[Field]);
      },
    );

  const emails = lines.map(({ email }) => email).filter((email) => email !== "");
  const [email] = emails;
  const accountEmail = known.hasAccount ? normalizeSearchText(known.email ?? "") : null;
  if (
    accountEmail !== null &&
    email !== undefined &&
    !emails.some((written) => normalizeSearchText(written) === accountEmail)
  ) {
    notices.push({
      lineNumber,
      message: `« ${known.name} » se connecte avec ${known.email} : cet e-mail est gardé, pas ${email}`,
    });
  }
  const sectorIds = sectorIdsOf(lines);
  const qualifications = qualificationsOf(lines);
  const text = (value: string | null) => value;
  const changes: Partial<TeamMember> = {
    ...resolve(
      "name",
      "memberName",
      lines.map(({ name }) => name),
      text,
      personKeyOf,
    ),
    ...(known.hasAccount ? {} : resolve("email", "memberEmail", emails, text)),
    ...resolve(
      "phone",
      "memberPhone",
      lines.flatMap(({ phone }) => phone ?? []),
      text,
      digitsOf,
    ),
    ...resolve("sectorIds", "sectors", sectorIds.length === 0 ? [] : [sectorIds], (ids) =>
      sectors.namesOf(ids),
    ),
    ...resolve(
      "workingDays",
      "workingDays",
      lines.map(({ workingDays }) => workingDays).filter((days) => days.length > 0),
      workingDaysLabel,
    ),
    ...resolve(
      "startingPoint",
      "startingPoint",
      lines.map(({ startingPoint }) => startingPoint).filter((value) => value !== ""),
      text,
    ),
    ...resolve(
      "qualifications",
      "qualifications",
      qualifications.length === 0 ? [] : [qualifications],
      qualificationsText,
    ),
    ...(refs.length > known.originRefs.length ? { originRefs: refs } : {}),
  };
  return Object.keys(changes).length === 0 ? null : { ...known, ...changes };
}

/** « B2V, H1V (31/12/2027) » */
function qualificationsText(qualifications: readonly Qualification[]): string | null {
  return qualifications.length === 0
    ? null
    : qualifications
        .map(({ name, expiresOn }) =>
          expiresOn === null ? name : `${name} (${expiresOn.split("-").reverse().join("/")})`,
        )
        .join(", ");
}

/** Un e-mail désigne une seule personne : c'est lui qui ouvrira son compte. */
function sharedEmails(
  team: readonly TeamMember[],
  updated: readonly TeamMember[],
  created: readonly PlannedMember[],
): readonly ImportIssue[] {
  const updatedById = new Map(updated.map((member) => [member.id, member]));
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const { email } of [
    ...team.map((member) => updatedById.get(member.id) ?? member),
    ...created,
  ]) {
    if (email !== null) {
      const key = normalizeSearchText(email);
      if (seen.has(key)) {
        shared.add(key);
      }
      seen.add(key);
    }
  }
  return [...shared].map((email) => ({
    lineNumber: null,
    message: `L'e-mail ${email} est donné à deux personnes`,
  }));
}
