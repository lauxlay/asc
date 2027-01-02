/**
 * Bibliothèque de carte, dans son propre fichier au build : un mégaoctet que
 * seuls les écrans avec une carte téléchargent.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import * as library from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

library.setWorkerUrl(workerUrl);

export { library };
