import { normalizeSearchText } from "../sites/site-search.js";

/**
 * Correspondance entre les colonnes d'un fichier et des champs, commune aux
 * imports (spec 004 R2, spec 015 R1).
 */

/** Pour chaque champ, l'index de la colonne qui l'alimente, ou `null`. */
export type FieldMapping<Field extends string> = Readonly<Record<Field, number | null>>;

/** Noms de colonne reconnus par champ, du plus précis au plus vague. */
export type FieldSynonyms<Field extends string> = Readonly<Record<Field, readonly string[]>>;

/**
 * Devine la correspondance. Une colonne prise n'est plus proposée ; les champs
 * sont traités dans l'ordre donné, ce qui rend le résultat déterministe.
 */
export function suggestFieldMapping<Field extends string>(
  headers: readonly string[],
  fields: readonly Field[],
  synonyms: FieldSynonyms<Field>,
): FieldMapping<Field> {
  const normalized = headers.map((header) => normalizeSearchText(header));
  const taken = new Set<number>();

  const entries = fields.map((field): readonly [Field, number | null] => {
    for (const synonym of synonyms[field]) {
      const wanted = normalizeSearchText(synonym);
      const index = normalized.findIndex(
        (header, position) => !taken.has(position) && header === wanted,
      );
      if (index !== -1) {
        taken.add(index);
        return [field, index];
      }
    }
    return [field, null];
  });
  return Object.fromEntries(entries) as Record<Field, number | null>;
}

/** Colonnes affectées à plus d'un champ. */
export function columnsUsedTwice<Field extends string>(
  mapping: FieldMapping<Field>,
  fields: readonly Field[],
): readonly number[] {
  const seen = new Set<number>();
  const duplicated = new Set<number>();
  for (const field of fields) {
    const column = mapping[field];
    if (column === null) {
      continue;
    }
    if (seen.has(column)) {
      duplicated.add(column);
    }
    seen.add(column);
  }
  return [...duplicated].sort((left, right) => left - right);
}
