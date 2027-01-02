import { toCsv } from "@asc/domain";
import type { CellObject, WorkBook } from "xlsx";

/** Une feuille lisible ; un fichier CSV n'en a qu'une. */
export interface ImportSheet {
  readonly name: string;
  readonly csv: string;
}

/** Début d'un classeur `.xlsx`, qui est une archive ZIP. */
const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04];
/** Début d'un ancien `.xls`, ou d'un classeur protégé par mot de passe. */
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0];

/**
 * Lit un fichier d'import en texte CSV, feuille par feuille (spec 016, R8).
 *
 * Le contenu décide, pas l'extension : des logiciels anciens nomment `.xls` ce
 * qui est un CSV. Tout se passe dans le navigateur, le serveur ne reçoit que du
 * texte.
 */
export async function readImportFile(file: File): Promise<readonly ImportSheet[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (startsWith(bytes, ZIP_SIGNATURE) || startsWith(bytes, OLE_SIGNATURE)) {
    return readWorkbook(bytes);
  }
  const text = decodeText(bytes);
  if (text.trimStart().startsWith("<")) {
    throw new Error(
      "Ce fichier est une page web enregistrée sous un autre nom. Ouvrez-le dans Excel, puis enregistrez-le en .xlsx",
    );
  }
  return [{ name: file.name, csv: text }];
}

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

/**
 * Excel et les anciens logiciels français enregistrent en Windows-1252 (spec
 * 015, R8). Un fichier Windows accentué n'est jamais de l'UTF-8 valide : l'échec
 * du décodage strict suffit à le reconnaître.
 */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function readWorkbook(bytes: Uint8Array): Promise<readonly ImportSheet[]> {
  // Chargée seulement à l'ouverture d'un classeur : elle est lourde, et presque
  // personne n'importe deux fois.
  const { read, SSF } = await import("xlsx");
  let workbook: WorkBook;
  try {
    workbook = read(bytes, { dense: true, cellNF: true });
  } catch (cause) {
    throw new Error(
      String(cause).includes("password")
        ? "Ce classeur est protégé par un mot de passe : retirez-le dans Excel, puis réessayez"
        : "Ce classeur est illisible : ouvrez-le dans Excel, puis enregistrez-le en .xlsx",
      { cause },
    );
  }

  const date1904 = workbook.Workbook?.WBProps?.date1904 === true;
  const textOf = (cell: CellObject | undefined): string => {
    // Une formule en erreur (« #N/A ») ne vaut rien : c'est une case vide.
    if (cell === undefined || cell.v === undefined || cell.t === "e") {
      return "";
    }
    if (typeof cell.v !== "number") {
      return cell.t === "s" ? String(cell.v) : (cell.w ?? String(cell.v));
    }
    const format = String(cell.z ?? "General");
    if (SSF.is_date(format) && cell.v >= 1) {
      const date = SSF.parse_date_code(cell.v, { date1904 });
      // Jamais l'affichage : Excel y montre `3/12/09` pour le 12 mars 2009.
      return date === null ? "" : isoDayOf(date);
    }
    // « 01000 » et « 06 12 … » viennent du format, il faut donc l'affichage ;
    // mais il abrège les longs numéros et sépare les milliers.
    return keepsEveryDigit(format) ? (cell.w ?? String(cell.v)) : String(cell.v);
  };

  const sheets = workbook.SheetNames.flatMap((name) => {
    // `Array.from` : les lignes et les cases vides sont des trous. Les garder
    // donne aux messages les numéros de ligne d'Excel.
    const rows = Array.from(workbook.Sheets[name]?.["!data"] ?? [], (row) =>
      Array.from(row ?? [], textOf),
    );
    return rows.some((row) => row.some((text) => text.trim() !== ""))
      ? [{ name, csv: toCsv(rows) }]
      : [];
  });
  if (sheets.length === 0) {
    throw new Error("Ce classeur est vide");
  }
  return sheets;
}

/** Format fait de chiffres et de texte fixe, sans décimale ni milliers. */
function keepsEveryDigit(format: string): boolean {
  const withoutLiterals = format.replaceAll(/"[^"]*"|\\./g, "");
  return /^[0#\s-]+$/.test(withoutLiterals);
}

function isoDayOf({ y, m, d }: { y: number; m: number; d: number }): string {
  const pad = (value: number, length: number) => String(value).padStart(length, "0");
  return `${pad(y, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
}
