// CLI Tangga KOL (24 Sep 2026): kelola watchlist buy ladder KOL (mis. Lord Jewawut) — PAPER, HANYA MENGUKUR.
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts tambah <chain> <ca> <simbol> <mc1,mc2,mc3> [sumber] [porsi] [catatan...]
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts daftar
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts ringkas
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts live                      status jalur LIVE TJ (src2/dagang/liveTj.ts)
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts keluar <ca> [--ya] [--langsung] [alasan...]
//       KELUAR MANUAL posisi live TJ (mis. Jewawut menulis exit). Tanpa --ya: hanya menampilkan rencana. --ya: semua level
//       tangga token ditutup + permintaan jual 100 % dicatat → dijual job live-tj (bot) pada tick berikutnya (≤ 60 dtk).
//       --langsung: jual SEKARANG dari proses CLI ini (saat bot tidak berjalan / job live-tj tidak diizinkan); memakai jalur
//       jual live yang sama (GMGN / Jupiter), kunci token mencegah bentrok dengan bot.
import { getDb, kvGetJson } from "../db/database.js";
import { bacaStateTangga, nilaiTangga, ringkasTanggaKol, validasiLevelMc, validasiPorsi, DEPS_TANGGA_ASLI, type BarisTanggaKol } from "../belajar/tanggaKol.js";
import type { Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { onNotify } from "../events.js";
import { JOB_LIVE_TJ, barisPmTj, jualTj, mintaKeluarTj, posisiTjUntukCa } from "../dagang/liveTj.js";

const CHAINS: Chain[] = ["solana", "bsc", "base", "robinhood", "arc"];
const [, , cmd, ...rest] = process.argv;

function gagal(pesan: string): never {
  console.error(`Gagal: ${pesan}`);
  process.exit(1);
}

async function tambah(): Promise<void> {
  const [chain, ca, simbol, mcStr, sumber = "lord_jewawut", porsiStr = "0.1,0.2,0.7", ...catatanArr] = rest;
  if (!chain || !ca || !simbol || !mcStr) gagal("format: tambah <chain> <ca> <simbol> <mc1,mc2,mc3> [sumber] [porsi] [catatan...]");
  if (!CHAINS.includes(chain as Chain)) gagal(`chain tidak dikenal: "${chain}" (pilihan: ${CHAINS.join(", ")})`);
  const levelMc = mcStr.split(",").map((x) => Number(x.trim()));
  const vLevel = validasiLevelMc(levelMc);
  if (!vLevel.ok) gagal(`level_mc: ${vLevel.alasan}`);
  const porsi = porsiStr.split(",").map((x) => Number(x.trim()));
  const vPorsi = validasiPorsi(porsi);
  if (!vPorsi.ok) gagal(`porsi: ${vPorsi.alasan}`);
  const catatan = catatanArr.join(" ").trim() || null;
  const now = Date.now();
  const berlakuSampai = now + 14 * 86_400_000;
  let mcAwal: number | null = null;
  try { mcAwal = await DEPS_TANGGA_ASLI.mc(chain as Chain, ca); } catch { mcAwal = null; }
  const db = getDb();
  const r = db.prepare(
    `INSERT OR IGNORE INTO tangga_kol (sumber, chain, ca, simbol, dibuat_pada, berlaku_sampai, level_mc, porsi, terisi, mc_awal, mc_terakhir, status, catatan)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'menunggu', ?)`,
  ).run(sumber, chain, ca, simbol, now, berlakuSampai, JSON.stringify(levelMc), JSON.stringify(porsi), JSON.stringify([null, null, null]), mcAwal, mcAwal, catatan);
  if (r.changes === 0) { console.log("sudah ada baris dengan sumber+chain+ca+dibuat_pada yang sama (coba lagi sesaat lagi bila memang baru)."); return; }
  console.log(`ditambahkan: id ${r.lastInsertRowid} — ${simbol} (${chain}) level ${levelMc.join(" → ")}, porsi ${porsi.join("/")}, mc_awal ${mcAwal ?? "? (gagal ambil)"}`);
}

function daftar(): void {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tangga_kol ORDER BY dibuat_pada DESC").all() as BarisTanggaKol[];
  const out = rows.map((r) => ({ ...r, nilai: nilaiTangga(bacaStateTangga(r)) }));
  console.log(JSON.stringify(out, null, 2));
}

function statusLive(): void {
  for (const b of barisPmTj()) console.log(b);
  const rows = getDb().prepare("SELECT tangga_id, level, chain, simbol, status, usd, level_mc, mc_eksekusi, alasan, live_position_id, pada FROM tangga_live ORDER BY id DESC LIMIT 30").all();
  console.log(JSON.stringify(rows, null, 2));
}

async function keluar(): Promise<void> {
  const [ca, ...sisa] = rest;
  if (!ca) gagal("format: keluar <ca> [--ya] [--langsung] [alasan...]");
  const ya = sisa.includes("--ya");
  const langsung = sisa.includes("--langsung");
  const alasan = sisa.filter((x) => !x.startsWith("--")).join(" ").trim() || "exit Jewawut (manual CLI)";
  const posisi = posisiTjUntukCa(ca);
  console.log(`Posisi live TJ terbuka untuk ${ca}: ${posisi.length ? "" : "tidak ada"}`);
  for (const lp of posisi) {
    const x = kvGetJson<{ x: number } | null>(`live_tj_x_${lp.id}`, null)?.x;
    console.log(`  #${lp.id} $${lp.symbol ?? "?"} ${lp.chain}: masuk $${lp.usd_in.toFixed(2)}${x ? ` · terakhir ${x.toFixed(2)}× rata-rata` : ""}`);
  }
  if (!ya) { console.log("\nRENCANA SAJA — tidak ada yang diubah. Tambahkan --ya untuk menutup semua level tangga token ini dan menjual 100 % posisi di atas."); return; }
  const r = mintaKeluarTj(ca, alasan);
  console.log(`Level tangga ditutup: ${r.levelDitutup}. Permintaan jual dicatat untuk ${r.posisi.length} posisi.`);
  if (!r.posisi.length) return;
  if (!langsung) {
    const hd = getConfig().hanyaData;
    if (hd.aktif && !hd.jobIzin.includes(JOB_LIVE_TJ)) console.log(`PERINGATAN: MODE HANYA DATA aktif dan "${JOB_LIVE_TJ}" tidak di hanyaData.jobIzin — bot TIDAK akan menjual. Jalankan ulang dengan --langsung.`);
    else console.log(`Bot (job ${JOB_LIVE_TJ}) menjual pada tick berikutnya (≤ 60 dtk) dan mengirim notifikasi Telegram.`);
    return;
  }
  onNotify((t) => { console.log(`[notify] ${t}`); });
  for (const lp of r.posisi) {
    const ok = await jualTj(lp, `TJ_KELUAR manual: ${alasan}`);
    console.log(`  #${lp.id}: ${ok ? "TERJUAL" : "belum terjual (lihat pesan di atas; permintaan tetap tercatat untuk bot)"}`);
  }
}

if (cmd === "tambah") await tambah();
else if (cmd === "daftar") daftar();
else if (cmd === "ringkas") console.log(ringkasTanggaKol());
else if (cmd === "live") statusLive();
else if (cmd === "keluar") await keluar();
else gagal("subperintah tidak dikenal — pakai: tambah | daftar | ringkas | live | keluar");
