// CLI Tangga KOL (24 Sep 2026): kelola watchlist buy ladder KOL (mis. Lord Jewawut) — PAPER, HANYA MENGUKUR.
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts tambah <chain> <ca> <simbol> <mc1[,mc2[,mc3]]> [sumber] [porsi] [catatan...]
//       1–3 level MC MENURUN (level yang ditulis manusianya). Porsi bawaan = 10/20/70 untuk 3 level. 1–2 level tanpa porsi:
//       30/70 · 100 = ASUMSI peneliti (belajar/tanggaKol.ts porsiDca, BUKAN dari pemilik) — tulis porsi manusianya bila ada.
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts daftar
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts ringkas
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts live                      status jalur LIVE TJ (src2/dagang/liveTj.ts)
//   LOG_LEVEL=error npx tsx src2/alat/tangga-kol.ts keluar <ca> [--ya] [--langsung] [alasan...]
//       KELUAR MANUAL posisi live TJ (mis. Jewawut menulis exit). Tanpa --ya: hanya menampilkan rencana. --ya: semua level
//       tangga token ditutup + permintaan jual 100 % dicatat → dijual job live-tj (bot) pada tick berikutnya (≤ 60 dtk).
//       --langsung: jual SEKARANG dari proses CLI ini (saat bot tidak berjalan / job live-tj tidak diizinkan); memakai jalur
//       jual live yang sama (GMGN / Jupiter), kunci token mencegah bentrok dengan bot.
import { getDb, kvGetJson } from "../db/database.js";
import { bacaStateTangga, nilaiTangga, porsiDca, ringkasTanggaKol, tambahTanggaKol, validasiLevelMc, validasiPorsi, type BarisTanggaKol } from "../belajar/tanggaKol.js";
import { DEPS_LEVEL_SR_ASLI, MIN_LILIN_SR, labelSr, lilinTutup, resolusiMs } from "../belajar/levelSupport.js";
import { zonaSr } from "../belajar/zonaSr.js";
import type { Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { onNotify } from "../events.js";
import { JOB_LIVE_TJ, barisPmTj, jualTj, kirimRencanaTj, mintaKeluarTj, posisiTjUntukCa } from "../dagang/liveTj.js";

const CHAINS: Chain[] = ["solana", "bsc", "base", "robinhood", "arc"];
const [, , cmd, ...rest] = process.argv;

function gagal(pesan: string): never {
  console.error(`Gagal: ${pesan}`);
  process.exit(1);
}

async function tambah(): Promise<void> {
  const [chain, ca, simbol, mcStr, sumber = "lord_jewawut", porsiStr, ...catatanArr] = rest;
  if (!chain || !ca || !simbol || !mcStr) gagal("format: tambah <chain> <ca> <simbol> <mc1[,mc2[,mc3]]> [sumber] [porsi] [catatan...]");
  if (!CHAINS.includes(chain as Chain)) gagal(`chain tidak dikenal: "${chain}" (pilihan: ${CHAINS.join(", ")})`);
  const levelMc = mcStr.split(",").map((x) => Number(x.trim()));
  const vLevel = validasiLevelMc(levelMc);
  if (!vLevel.ok) gagal(`level_mc: ${vLevel.alasan}`);
  const porsi = porsiStr ? porsiStr.split(",").map((x) => Number(x.trim())) : porsiDca(levelMc.length);
  const vPorsi = validasiPorsi(porsi, levelMc.length);
  if (!vPorsi.ok) gagal(`porsi: ${vPorsi.alasan}`);
  const catatan = catatanArr.join(" ").trim() || null;
  const now = Date.now();
  // harga & MC dari SATU pembacaan GMGN (levelSupport.ts hargaMc) — dipakai mc_awal DAN (di bawah) konversi resistance harga → MC,
  // konversi yang sama dipakai level tangga zona support (bukan dua panggilan terpisah yang bisa berbeda pembacaan).
  let hm: { harga: number; mc: number } | null = null;
  try { hm = await DEPS_LEVEL_SR_ASLI.hargaMc(chain as Chain, ca); } catch { hm = null; }
  const mcAwal = hm?.mc ?? null;
  // tambahTanggaKol (sama dengan hook conviction buatTanggaConviction) — satu titik penyisipan tangga_kol, bukan INSERT langsung.
  const ok = tambahTanggaKol({ sumber, chain, ca, simbol, levelMc, porsi, mcAwal, berlakuHari: 14, catatan, nowMs: now });
  if (!ok) { console.log("sudah ada baris tangga AKTIF (menunggu/sebagian) sumber+chain+ca yang sama, atau data tidak sah."); return; }
  console.log(`ditambahkan: ${simbol} (${chain}) level ${levelMc.join(" → ")}, porsi ${porsi.join("/")}, mc_awal ${mcAwal ?? "? (gagal ambil)"}`);
  if (!porsiStr && levelMc.length < 3) console.log(`⚠ porsi ${porsi.join("/")} untuk ${levelMc.length} level = ASUMSI peneliti (bukan dari pemilik) — ganti dengan porsi yang ditulis manusianya bila ada.`);
  // KARTU 🪜 RENCANA (25 Sep malam, perintah pemilik: "support di berapa ... dan rencana jual di resisten berapa"): resistance
  // dihitung dari lilin (resolusiSr) yang sama; lilin tak tersedia/gagal → resistance [] (dijelaskan jujur di kartu, bukan disembunyikan).
  if (hm) {
    const resolusi = getConfig().tanggaLive.resolusiSr;
    let semuaZona: ReturnType<typeof zonaSr> | undefined;
    let nLilin = 0;
    try {
      const lebar = resolusiMs(resolusi);
      const dari = now - getConfig().tanggaLive.lookbackLilinSr * lebar;
      const candles = await DEPS_LEVEL_SR_ASLI.lilinSr(chain as Chain, ca, resolusi, dari, now);
      const lilin = lilinTutup(candles, now, dari, lebar);
      nLilin = lilin.length;
      if (lilin.length >= MIN_LILIN_SR) semuaZona = zonaSr(lilin, lilin.length - 1);
    } catch { semuaZona = undefined; }
    await kirimRencanaTj({
      chain, ca, sym: simbol, harga: hm.harga, mcKini: hm.mc, alasan: `tangga manual (${sumber})${catatan ? ` — ${catatan}` : ""}`,
      levelMc, porsi, berlakuHari: 14, nLilin, semuaZona, tf: labelSr(resolusi),
    });
  } else {
    console.log("⚠ harga/MC GMGN tak terbaca — kartu RENCANA tidak dikirim (level tetap tersimpan).");
  }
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
