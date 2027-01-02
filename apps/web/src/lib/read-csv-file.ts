/**
 * Lit un fichier CSV en texte, quel que soit son âge (spec 015, R8).
 *
 * Excel et les anciens logiciels français enregistrent en Windows-1252. Lu
 * comme de l'UTF-8, « Résidence » devient illisible — et le resterait dans le
 * parc. Un fichier Windows accentué n'est jamais de l'UTF-8 valide : l'échec du
 * décodage strict suffit à le reconnaître.
 */
export async function readCsvFile(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
