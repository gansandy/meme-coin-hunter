// Uji CHAT RINGKAS (telegram/bot.ts): kartu biasa disaring, pesan PENTING (uang nyata/laporan profit) & balasan pemilik lolos.
// npx tsx src2/alat/uji-chat-ringkas.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSet } from "../db/database.js";
import { _lolosChatUtamaUntukUji as lolos, kirimPenting } from "../telegram/bot.js";
import { notify, notifyPenting, onNotify } from "../events.js";
import { getConfig } from "../config.js";
import { _pakaiDepsTjUntukUji, tjSetelahIsi, tjTick } from "../dagang/liveTj.js";
import type { BarisTanggaKol } from "../belajar/tanggaKol.js";

let gagal = 0;
const cek = (n: string, ok: boolean) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}`); };
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);

cek("bawaan RINGKAS: kartu riset disaring", !lolos("🐺 SWING PEMENANG BELI $TOK · ROBINHOOD"));
cek("dalam kirimPenting: lolos", kirimPenting(() => lolos("🟢 LIVE TJ $TOK beli level 1")));
cek("kirimPenting async: konteks bertahan sesudah await", await kirimPenting(async () => { await new Promise((r) => setTimeout(r, 5)); return lolos("🔴 LIVE jual"); }));
cek("di luar konteks lagi: disaring", !lolos("kartu paper np_bayang"));
kvSet("chat_ringkas", "0");
cek("/kartu semua: semua lolos", lolos("kartu paper np_bayang"));
kvSet("chat_ringkas", "1");
cek("/kartu ringkas: disaring lagi", !lolos("kartu paper np_bayang"));

// Jalur notify → handler (pola onNotify di bot.ts): opsi.penting ikut sampai ke handler.
const diterima: Array<{ p: string; penting: boolean }> = [];
onNotify((p, opsi) => { diterima.push({ p, penting: !!opsi?.penting }); });
notify("kartu biasa"); notifyPenting("💸 LIVE beli");
cek("notify biasa → penting=false", diterima.some((x) => x.p === "kartu biasa" && !x.penting));
cek("notifyPenting → penting=true", diterima.some((x) => x.p === "💸 LIVE beli" && x.penting));

// Jalur job live TJ ASLI (notify TIDAK ditiru → notify modul liveTj.ts): pesan uang TJ harus sampai ke chat utama walau RINGKAS.
{
  const cfg = getConfig();
  const tlAwal = JSON.parse(JSON.stringify(cfg.tanggaLive)) as typeof cfg.tanggaLive;
  const hdAwal = JSON.parse(JSON.stringify(cfg.hanyaData)) as typeof cfg.hanyaData;
  const gAwal = { chains: [...cfg.gmgnTrade.chains], konfirmasi: cfg.gmgnTrade.konfirmasi };
  kvSet("chat_ringkas", "1");
  const tj: Array<{ p: string; lolos: boolean }> = [];
  // sama dengan handler onNotify di bot.ts: opsi.penting → kirimPenting(sendMessage) → saringan lolosChatUtama
  onNotify((p, opsi) => { if (/TJ/.test(p)) tj.push({ p, lolos: opsi?.penting ? kirimPenting(() => lolos(p)) : lolos(p) }); });
  const now = Date.now();
  cfg.tanggaLive = { ...cfg.tanggaLive, aktif: true, chains: ["solana"], eksekutorSolana: "gmgn", maksUmurIsiMenit: 30, antiKejarKali: 1.05, modalTjUsd: 10, maksTokenAktif: 2 };
  cfg.hanyaData.aktif = false;
  cfg.gmgnTrade.chains = ["solana"]; cfg.gmgnTrade.konfirmasi = false;
  _pakaiDepsTjUntukUji({
    sekarang: () => now, liveAktif: () => true, adaKunciApi: () => true, mc: async () => 1_000_000, batasLive: () => null,
    beliLive: async () => { throw new Error("uji: galat sesudah swap terkirim"); }, pulihkanJupiter: async () => 0, posisiJupiter: () => false,
  });
  const ins = d.prepare(`INSERT INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, status)
    VALUES ('conviction', 'solana', 'CaUjiRingkas1', 'RKS', ?, ?, '[1000000]', '[1]', ?, 1100000, 'sebagian')`).run(now - 60_000, now + 7 * 86_400_000, JSON.stringify([{ pada: now, mc: 1_000_000 }]));
  const row = d.prepare("SELECT * FROM tangga_kol WHERE id = ?").get(ins.lastInsertRowid) as BarisTanggaKol;
  const h = await tjSetelahIsi(row, 0);
  cek("TJ: beli live melempar sesudah swap → PERLU_CEK", h.hasil === "gagal" && (d.prepare("SELECT status FROM tangga_live WHERE tangga_id = ?").get(row.id) as { status: string }).status === "PERLU_CEK");
  cek("'🔴 LIVE TJ PERLU_CEK' dari jalur job → LOLOS chat utama (mode ringkas)", tj.some((x) => /LIVE TJ PERLU_CEK/.test(x.p) && x.lolos));
  d.prepare("INSERT INTO tangga_live (tangga_id, level, chain, ca, simbol, pada, status) VALUES (999, 0, 'solana', 'CaUjiRingkas2', 'BSI', ?, 'KLAIM')").run(now - 11 * 60_000);
  await tjTick();
  cek("TJ klaim basi 'proses berhenti di tengah beli' → LOLOS chat utama", tj.some((x) => /proses berhenti di tengah beli/.test(x.p) && x.lolos));
  cek("pembanding: teks yang sama lewat notify biasa → disaring", !lolos("🔴 LIVE TJ PERLU_CEK $RKS level 1"));
  _pakaiDepsTjUntukUji(null);
  cfg.tanggaLive = tlAwal; cfg.hanyaData = hdAwal; cfg.gmgnTrade.chains = gAwal.chains; cfg.gmgnTrade.konfirmasi = gAwal.konfirmasi;
}

// Modul uang memakai notifyPenting (alias notify) — cegah regresi impor.
import { readFileSync } from "node:fs";
for (const f of ["dagang/eksekutorLive.ts", "dagang/eksekutorJupiter.ts", "dagang/liveTj.ts", "dagang/liveCv.ts", "dagang/penjagaHarga.ts", "belajar/laporanPm.ts"]) {
  const s = readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  cek(`${f} mengimpor notifyPenting as notify`, /import \{ notifyPenting as notify \} from "\.\.\/events\.js"/.test(s));
}

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
process.exit(0);
