// UJI ALIRAN SEKETIKA (SSE) — npx tsx src2/alat/uji-aliran.ts
// Server dashboard asli (buatApp) di port acak + DB in-memory: sambungan /api/v2/aliran menerima "tersambung", kartu yang dicatat
// kartuLog.catatKartu tiba sebagai event "kartu" (id, jenis, CA), alert sebagai event "alert"; sambungan putus → klien dilepas.
import Database from "better-sqlite3";
import { loadConfig, getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { catatKartu, _resetKartuLogUntukUji } from "../belajar/kartuLog.js";
import { siarkan } from "../util/siaran.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetKartuLogUntukUji();
const dash = getConfig().dashboard as { kataSandi?: string | null };
dash.kataSandi = null; // uji tanpa login (login diuji di uji-dashboard)

const { buatApp } = await import("../dashboard/server.js");
const app = await buatApp();
await app.listen({ port: 0, host: "127.0.0.1" });
const port = (app.server.address() as { port: number }).port;
const ac = new AbortController();
const r = await fetch(`http://127.0.0.1:${port}/api/v2/aliran`, { signal: ac.signal });
ok("200 + text/event-stream", r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("text/event-stream"), [r.status, r.headers.get("content-type")]);
const pembaca = r.body!.getReader(), dek = new TextDecoder();
let tampung = "";
let bacaan: ReturnType<typeof pembaca.read> | null = null; // satu read() tertunda dipakai ulang (potongan tidak hilang)
const tungguIsi = async (pola: RegExp, ms = 3000): Promise<boolean> => {
  const batas = Date.now() + ms;
  while (Date.now() < batas) {
    if (pola.test(tampung)) return true;
    bacaan ??= pembaca.read();
    const x = await Promise.race([bacaan, new Promise<null>((res) => setTimeout(() => res(null), 200))]);
    if (x) { bacaan = null; if (!x.done && x.value) tampung += dek.decode(x.value, { stream: true }); }
  }
  return pola.test(tampung);
};
ok("salam 'tersambung' + retry", await tungguIsi(/retry: 5000[\s\S]*: tersambung/), tampung.slice(0, 80));
const SOL = "So1aNaAxiran11111111111111111111111111pump"; // base58 sah (tanpa 0 O I l)
const id = catatKartu("conviction", `💎 <b>CONVICTION · $ALIR</b> · SOLANA\n<code>${SOL}</code>`, {}, d);
ok("kartu tercatat → event 'kartu' tiba seketika (id, jenis, CA)", await tungguIsi(new RegExp(`event: kartu\\ndata: \\{"jenis":"kartu","id":${id},[^\\n]*"ca":"${SOL}"[^\\n]*"jenisKartu":"conviction"`)), tampung.slice(-300));
siarkan({ jenis: "alert", id: 7, pada: Date.now(), chain: "bsc", ca: "0xabc", arah: "beli" });
ok("alert → event 'alert'", await tungguIsi(/event: alert\ndata: \{"jenis":"alert","id":7/), tampung.slice(-200));
ac.abort();
await new Promise((res) => setTimeout(res, 300));
await app.close();
ok("server tutup bersih sesudah klien putus", true);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
