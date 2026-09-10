// Uji lokal pembaca alpha TANPA API dan TANPA DB produksi: DB sementara (migrasi penuh), pesan
// dm_pantau sintetis, hasil ekstraksi tiruan → simpanHasilBatch → nilaiCallerTick → laporan.
// Juga menguji pembaca jawaban model terhadap jawaban rusak (string ca, tanpa "i", pagar markdown).
//   npx tsx src2/alat/uji-pembaca-alpha.ts
// Dengan API sungguhan (kunci HANYA dari env, tidak disimpan): NVIDIA_API_KEY=... npx tsx src2/alat/uji-pembaca-alpha.ts --api
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { loadConfig } from "../config.js";
import { bacaJawabanBatch, ekstrakBatch, type PesanMasuk } from "../belajar/pembacaAlphaInti.js";
import { ambilPesanBaru, laporanCaller, laporanNarasi, nilaiCallerTick, resolusiCaTerpotong, simpanHasilBatch } from "../belajar/pembacaAlpha.js";

loadConfig();
const migrasiDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../db/migrations");
const tmp = path.join(os.tmpdir(), `uji-pembaca-alpha-${Date.now()}.db`);
const db = new Database(tmp);
for (const f of fs.readdirSync(migrasiDir).filter((x) => x.endsWith(".sql")).sort()) {
  for (const stmt of fs.readFileSync(path.join(migrasiDir, f), "utf8").split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean)) db.prepare(stmt).run();
}
let gagal = 0;
function cek(nama: string, kondisi: boolean, info?: unknown): void {
  console.log(`${kondisi ? "OK " : "GAGAL"} ${nama}${info !== undefined ? " — " + JSON.stringify(info) : ""}`);
  if (!kondisi) gagal++;
}

// ---- 1. pembaca jawaban ----
const pesanUji: PesanMasuk[] = [
  { id: 1, pada: Date.now(), chat: "fomomulti", pengirim: "fomomulti", teks: "3 wallets purchased #SEC\nToken: 3fg9yuLWE8HqENSmb668ZjsCWXfosFKLFjfXLK4Upump\n#solana", caRegex: ["3fg9yuLWE8HqENSmb668ZjsCWXfosFKLFjfXLK4Upump"] },
  { id: 2, pada: Date.now(), chat: "topfomoalerts", pengirim: "topfomoalerts", teks: "🚨 FOMO TOP BUY · ROBINHOOD\n🏆 #4 · Salem (@Salem1299534) · 30D\n🪙 $DEMOTHREE · 0xcc3dc6…9a1e18\n🟢 BUY: $20.4K", caRegex: [] },
];
{
  const jw = '```json\n[{"i":1,"ca":"3fg9yuLWE8HqENSmb668ZjsCWXfosFKLFjfXLK4Upump","simbol":"#SEC","chain":"sol","narasi":"x","tema":"Alert Beli","jenis":"call","caller":"@a","callers":["a","b"],"sentimen":"positif"},{"ca":["0xcc3dc69a1e18"],"simbol":"DEMOTHREE","chain":"robinhood","narasi":"y","jenis":"apa","caller":null,"callers":["Salem1299534"],"sentimen":"bullish"}]\n```';
  const r = bacaJawabanBatch(jw, pesanUji);
  cek("jawaban dengan pagar markdown terbaca", r.jsonSahih && r.items.length === 2, { n: r.items.length });
  cek("ca string tunggal diterima", r.items[0]?.ca[0] === "3fg9yuLWE8HqENSmb668ZjsCWXfosFKLFjfXLK4Upump");
  cek("simbol tanpa #, chain sol→solana, caller tanpa @", r.items[0]?.simbol === "SEC" && r.items[0]?.chain === "solana" && r.items[0]?.caller === "a", r.items[0]);
  cek("objek tanpa i dipetakan lewat urutan", r.items[1]?.id === 2);
  cek("ca karangan (gabungan potongan) ditolak, CA terpotong tercatat", r.items[1]?.ca.length === 0 && r.items[1]?.caTerpotong[0]?.awal === "0xcc3dc6");
  cek("jenis tak dikenal → chatter, sentimen tak dikenal → netral", r.items[1]?.jenis === "chatter" && r.items[1]?.sentimen === "netral");
  const rusak = bacaJawabanBatch('Tentu! Ini hasilnya: [{"i":1,"ca":[],"narasi":"a","jenis":"call","callers":[]}, {"i":2,"ca":[],"narasi":"b" ', pesanUji);
  cek("array rusak → objek utuh diambil satu per satu, tidak dianggap sahih", !rusak.jsonSahih && rusak.items.length === 1, { n: rusak.items.length });
  const kosong = bacaJawabanBatch("Maaf, saya tidak bisa.", pesanUji);
  cek("bukan JSON → kosong", !kosong.jsonSahih && kosong.items.length === 0);
}

// ---- 2. DB: token, snapshot, dm_pantau sintetis ----
const T0 = Date.now() - 3 * 3_600_000; // 3 jam lalu
const insTok = db.prepare("INSERT INTO tokens (chain, address, symbol, name, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?, ?)");
function tambahToken(chain: string, address: string, symbol: string): number {
  const r = insTok.run(chain, address, symbol, symbol, T0 - 3_600_000, T0);
  return Number(r.lastInsertRowid);
}
const idLari = tambahToken("solana", "3fg9yuLWE8HqENSmb668ZjsCWXfosFKLFjfXLK4Upump", "SEC");
const idDiam = tambahToken("robinhood", "0xcc3dc6000000000000000000000000000000009a1e18", "DEMOTHREE");
const idDua = tambahToken("robinhood", "0xcc3dc6111111111111111111111111111111119a1e18", "LAIN");
const insSnap = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd) VALUES (?, ?, ?)");
for (let m = -20; m <= 90; m += 1) {
  insSnap.run(idLari, T0 + m * 60_000, m <= 0 ? 1.0 : m <= 30 ? 1 + m * 0.1 : 4 - (m - 30) * 0.05); // puncak 4.0 di menit 30
  insSnap.run(idDiam, T0 + m * 60_000, 2.0 + (m % 3) * 0.01);
}
const insDm = db.prepare("INSERT INTO dm_pantau (pada, dari, chat_id, msg_id, teks, ca_json) VALUES (?, ?, ?, ?, ?, ?)");
insDm.run(T0 - 8 * 3_600_000, "fomomulti/fomomulti", "-1", 1, "pesan lama sekali", "[]"); // di luar mundurJamAwal
insDm.run(T0, "fomomulti/fomomulti", "-1", 2, pesanUji[0]!.teks, JSON.stringify(pesanUji[0]!.caRegex));
insDm.run(T0 + 60_000, "topfomoalerts/topfomoalerts", "-2", 3, pesanUji[1]!.teks, "[]");
insDm.run(T0 + 120_000, "topfomoalerts/topfomoalerts", "-2", 4, "🚨 FOMO TOP SELL · ROBINHOOD\n🏆 #22 · Rowdy (@Rowdy) · 30D\n🪙 $MILKERS · 0x18f923…67e8cf\n🔴 SELL: $159", "[]");
// GHOST: CA lengkap tapi token belum pernah masuk tabel tokens → caller_ca 'belum ada'
insDm.run(T0 + 180_000, "topfomoalerts/topfomoalerts", "-2", 5, "🚨 FOMO TOP BUY · ROBINHOOD\n🏆 #9 · Zed (@zed) · 30D\n🪙 $GHOST · 0xabcdef0000000000000000000000000000123456\n🟢 BUY: $500", JSON.stringify(["0xabcdef0000000000000000000000000000123456"]));
insDm.run(T0 + 240_000, "copyfomo_bot", "-3", 6, "alert copyfomo — tidak boleh terbaca", "[]");

const fm = ambilPesanBaru(db, "fomomulti", 40, 6);
const tf = ambilPesanBaru(db, "topfomoalerts", 40, 6);
cek("ambil pesan baru per chat (mundur 6 jam, pesan 8 jam lalu dilewati)", fm.length === 1 && tf.length === 3, { fm: fm.length, tf: tf.length });
cek("resolusi CA terpotong ambigu tanpa simbol → null", resolusiCaTerpotong(db, { awal: "0xcc3dc6", akhir: "9a1e18" }, "robinhood", null) === null);
cek("resolusi CA terpotong dengan simbol pemutus", resolusiCaTerpotong(db, { awal: "0xcc3dc6", akhir: "9a1e18" }, "robinhood", "demothree")?.address === "0xcc3dc6000000000000000000000000000000009a1e18");

// Hasil ekstraksi tiruan (seolah dari model)
const hasilFm = bacaJawabanBatch(JSON.stringify([{ i: 1, ca: pesanUji[0]!.caRegex, simbol: "SEC", chain: "solana", narasi: "3 wallet Fomo membeli SEC.", tema: "alert beli wallet fomo", jenis: "call", caller: "mickeymantled", callers: ["mickeymantled", "KyleBands1"], sentimen: "positif" }]), fm);
const hasilTf = bacaJawabanBatch(JSON.stringify([
  { i: 1, ca: [], simbol: "DEMOTHREE", chain: "robinhood", narasi: "Salem beli DEMOTHREE $20K.", tema: "alert beli trader robinhood", jenis: "call", caller: "Salem1299534", callers: ["Salem1299534"], sentimen: "positif" },
  { i: 2, ca: [], simbol: "MILKERS", chain: "robinhood", narasi: "Rowdy jual MILKERS.", tema: "alert jual trader robinhood", jenis: "call", caller: "Rowdy", callers: ["Rowdy"], sentimen: "negatif" },
  { i: 3, ca: [], simbol: "GHOST", chain: "robinhood", narasi: "Zed beli GHOST $500.", tema: "alert beli trader robinhood", jenis: "call", caller: "zed", callers: ["zed"], sentimen: "positif" },
]), tf);
const s1 = simpanHasilBatch(db, "fomomulti", fm, hasilFm.items, "uji", false);
const s2 = simpanHasilBatch(db, "topfomoalerts", tf, hasilTf.items, "uji", false);
cek("simpan fomomulti: 1 CA, 2 pasangan caller-CA", s1.nCa === 1 && s1.nCallerCa === 2, s1);
cek("simpan topfomoalerts: CA terpotong DEMOTHREE terselesaikan, SELL tidak masuk caller_ca, GHOST tak dikenal tetap dicatat", s2.nResolusi === 1 && s2.nCa === 2 && s2.nCallerCa === 2, s2);
const nPesan = (db.prepare("SELECT COUNT(*) n FROM narasi_pesan").get() as { n: number }).n;
cek("narasi_pesan 4 baris", nPesan === 4, nPesan);
const statusAwal = db.prepare("SELECT caller, status, token_id FROM caller_ca ORDER BY caller").all() as Array<{ caller: string; status: string; token_id: number | null }>;
cek("status awal: menunggu (token ada) / belum ada (GHOST)", statusAwal.every((r) => (r.caller === "zed" ? r.status === "belum ada" : r.status === "menunggu")), statusAwal);

// ---- 3. penilaian lari ----
const n = nilaiCallerTick(db);
cek("nilai lari: 3 pasangan selesai, 1 belum ada", n.dinilai === 3 && n.belumAda === 1, n);
const cc = db.prepare("SELECT caller, ca, lari, status FROM caller_ca ORDER BY caller").all() as Array<{ caller: string; ca: string; lari: number | null; status: string }>;
const mm = cc.find((r) => r.caller === "mickeymantled");
cek("SEC lari 4× (puncak 4.0 / post 1.0)", mm?.status === "selesai" && Math.abs((mm.lari ?? 0) - 4) < 1e-9, mm);
const sal = cc.find((r) => r.caller === "Salem1299534");
cek("DEMOTHREE tidak lari (~1.01×)", sal?.status === "selesai" && (sal.lari ?? 9) < 1.05, sal);
const st = db.prepare("SELECT caller, n_ca, n_dinilai, n_lari, n_belum_ada, hit_rate FROM caller_stat ORDER BY caller").all();
cek("caller_stat terisi 4 caller", (st as unknown[]).length === 4, st);
console.log("\n" + laporanCaller(1, db));
console.log("\n" + laporanNarasi(6, db));
cek("kursor maju: tidak ada pesan baru", ambilPesanBaru(db, "fomomulti", 40, 6).length === 0 && ambilPesanBaru(db, "topfomoalerts", 40, 6).length === 0);
void idDua;

// ---- 4. (opsional) API sungguhan dengan kunci dari env ----
(async () => {
  if (process.argv.includes("--api")) {
    const key = process.env.NVIDIA_API_KEY ?? "";
    if (!key) console.log("NVIDIA_API_KEY kosong — uji API dilewati");
    else {
      const r = await ekstrakBatch(key, process.env.MODEL ?? "nvidia/nemotron-3-super-120b-a12b", pesanUji, { timeoutMs: 120_000 });
      console.log("API:", JSON.stringify({ gagal: r.gagal, alasan: r.alasan, items: r.items }, null, 1).slice(0, 1500));
    }
  }
  db.close();
  fs.rmSync(tmp, { force: true });
  console.log(gagal === 0 ? "\nSEMUA UJI LOLOS" : `\n${gagal} UJI GAGAL`);
  process.exit(gagal === 0 ? 0 : 1);
})();
