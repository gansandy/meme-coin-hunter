// Uji pemantau nama token baru Arc: pencocokan kata (murni) + satu tick nyata terhadap rantai.
import { onNotifyArc } from "../events.js";
import { arcNamaTick, cocokNamaArc, bacaStringAbi } from "../belajar/arcNama.js";
let gagal = 0;
const harap = (ok: boolean, p: string) => { console.log(`  ${ok ? "OK " : "GAGAL"} ${p}`); if (!ok) gagal++; };
const kata = ["aka", "akafun", "aka.fun"];
harap(cocokNamaArc("AKA", "Aka Token", kata) === "aka", "simbol AKA cocok");
harap(cocokNamaArc("AKAFUN", null, kata) === "akafun", "simbol AKAFUN cocok");
harap(cocokNamaArc("FUN", "aka.fun", kata) !== null, "nama aka.fun cocok");
harap(cocokNamaArc("FUN", "Aka Fun Protocol", kata) === "aka", "nama 'Aka Fun' cocok (kata utuh)");
harap(cocokNamaArc("AKATSUKI", "Akatsuki Inu", kata) === null, "AKATSUKI tidak ikut kena");
harap(cocokNamaArc("PIKA", "Pikachu", kata) === null, "PIKA tidak ikut kena");
harap(bacaStringAbi("0x0000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000541524b4553000000000000000000000000000000000000000000000000000000") === "ARKES", "decode string ABI");
onNotifyArc((p) => console.log("\n--- KARTU ---\n" + p));
if (process.argv.includes("--jaringan")) { console.log("\n== tick nyata =="); await arcNamaTick(); }
console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
