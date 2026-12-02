/** Nexcal · new skin. The standalone Nexcal app (FDM + resin quote) shown full-bleed in the Nexcal tab.
 *  Its settings are Emerald's own: the skin reads and writes nexcalSig / nexresSig instead of its private localStorage. */
import skinRaw from "./nexcal-skin.html?raw";
import { nexcalSig, nexresSig } from "../data/pricing";

const LOAD_OLD = `function load(){let s={};try{s=JSON.parse(localStorage.getItem(KEY)||"{}")||{}}catch(e){}`;
const SAVE_OLD = `function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}`;
if (!skinRaw.includes(LOAD_OLD) || !skinRaw.includes(SAVE_OLD)) throw new Error("Nexcal skin settings hooks changed");
const skin = skinRaw
  .replace(LOAD_OLD, `function load(){let s={};try{s=parent.__nexcalLoad()||{}}catch(e){}`)
  .replace(SAVE_OLD, `function save(){try{parent.__nexcalSave(S)}catch(e){}}`);

const w = window as any;
w.__nexcalLoad = () => ({ fdm: nexcalSig.value, res: nexresSig.value });
w.__nexcalSave = (S: { fdm: object; res: object }) => {
  nexcalSig.value = { ...nexcalSig.value, ...S.fdm };
  nexresSig.value = { ...nexresSig.value, ...S.res };
};

const doc = (tab: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body><script>location.hash="${tab}"<\/script>${skin}</body></html>`;

function Skin({ tab }: { tab: "fdm" | "resin" }) {
  return <iframe title="Nexcal" srcDoc={doc(tab)} class="block w-full h-full border-0 bg-canvas" />;
}
export const NexcalFdm = () => <Skin tab="fdm" />;
export const NexcalResin = () => <Skin tab="resin" />;
