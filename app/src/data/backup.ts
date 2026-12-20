/** Backup file: loaded only when someone clicks Export backup, to keep it out of the first-load bundle. */
import { pendingPhotos } from "./media";
import { snapshot, today } from "./store";
import { saveBlob } from "../routes/quotation/pdf-lazy";

/** Downloads everything this tab holds, including edits the device could not save and photos not yet uploaded. */
export function exportBackup() {
  saveBlob(new Blob([JSON.stringify({ at: new Date().toISOString(), data: snapshot(), photos: pendingPhotos() })], { type: "application/json" }), `emerald-backup-${today()}.json`);
}
