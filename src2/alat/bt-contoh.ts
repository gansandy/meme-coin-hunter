// CONTOH pemakaian lib-bt (17 Sep 2026) — sekaligus uji kewarasan: mengulang hasil "rugdalio Solana" lewat pustaka bersama.
//   BT_DB=<path bt-data.db> npx tsx src2/alat/bt-contoh.ts [--kini <ms>] [--modal 40]
import { loadAlerts, ujiKeluarga, ringkasEv, type TitikMasuk } from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const KINI = arg("kini", Date.now()), HARI = 14, MODAL = arg("modal", 40), JEDA = 45_000;

const alerts = loadAlerts(["solana", "robinhood"], HARI, KINI);
console.log(`alert beli ${alerts.length}`);
// Keluarga contoh: alert beli per handle → titik masuk = waktu alert (bot masuk JEDA kemudian)
const perHandle = new Map<string, TitikMasuk[]>();
for (const a of alerts) { const k = `${a.chain} @${a.handle.toLowerCase()}`; perHandle.set(k, [...(perHandle.get(k) ?? []), { chain: a.chain, tokenId: a.tokenId, waktu: a.pada, label: a.symbol ?? undefined }]); }
const hasil: Array<{ nama: string; r: ReturnType<typeof ujiKeluarga>[number] }> = [];
for (const [nama, titik] of perHandle) {
  if (titik.length < 30) continue;
  const r = ujiKeluarga(titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: HARI })[0]!;
  hasil.push({ nama, r });
}
hasil.sort((a, b) => b.r.ev.tanpaTerbaik - a.r.ev.tanpaTerbaik);
for (const h of hasil.slice(0, 12)) console.log(ringkasEv(h.nama, h.r));
console.log(`lolos: ${hasil.filter((h) => h.r.ev.lolos).map((h) => h.nama).join(", ") || "tidak ada"}`);
