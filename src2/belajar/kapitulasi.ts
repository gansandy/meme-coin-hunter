// ============================================================================
// VARIAN MK — KAPITULASI / "McLAREN ENTRY" (17 Sep 2026, riset docs/riset/hasil-g.md keluarga G).
//
// User: "masuk di dasar range terkuat yang bakal memantul" — dan selama uji berjalan, SETIAP token yang berpotensi
// harus segera sampai ke penerima sinyal (notifySinyal) supaya bisa ditradingkan manual.
//
// Bukti (riset G, 14 hari, fee nyata, tanpa look-ahead): satu-satunya daerah yang membayar adalah KAPITULASI —
// token umur ≥ 24 j, MC ≥ $1 jt, atensi BERTAHAN (≥ 3 handle KOL berbeda tersebar ≥ 2 hari), holder tidak turun &
// likuiditas ≥ 0,7× 24 jam lalu, harga ≤ 0,60 × tinggi 6 jam TAPI sudah ≥ terendah 30 mnt × 1,03 (tanda memantul),
// $40 sekali tanpa tangga, exit SL−50 / TP+50 jual 100 % / trailing 30 / time stop 3 hari:
//   n 35 (22 token), menang 51 %, +$120,6, tanpa posisi terbaik +$104,5, 20/20 kontrol beli acak kalah (−$156,7).
// TAPI: paruh 2 tanpa-terbaik −$5,8 dan 2 token = 74 % net → GAGAL uji pecah-waktu. Gradien koreksi tetap rapi:
// 20 % −$541 → 30 % −$86 → 40 % +$108 → 50 % +$61. Yang membayar bukan "dip" biasa, tetapi kapitulasi ≥ 40 %/6 j.
// Karena itu MK = PAPER + KARTU SINYAL saja; live hanya lewat gerbang otomatis pt.varianGerbang bila papernya cukup.
//
// Perbedaan sadar dari riset (dicatat di kartu & catatan posisi):
//   • SL dibatasi pt.slMaksPct (35 %) — riset memakai −50 %; user: "sekali entry gagal mati kau" pada modal $40.
//   • trailing baru aktif di strategi.trailingAktifSetelahPct (30 %), riset memakai +20 %; lantai = impas.
// Pemindai DB murni (tokens + token_snapshots + kol_alert), tanpa RPC; harga masuk disegarkan bukaPosisiUji.
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getTokenById, listOpenPositions } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { hitungUkuranPosisi } from "../dagang/sizing.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";

export const KODE_MK = "MK";
const KV_MK = "mk_sudah_";                 // + tokenId → waktu kartu MK terakhir untuk token itu
export const DEDUP_MK_MS = 3 * 86400e3;    // satu kartu/posisi per token per 3 hari (riset G: 1 sinyal/token/24 j, kita lebih longgar)
const JENDELA_ALERT_MS = 14 * 86400e3;     // jendela alert yang dihitung untuk syarat atensi (sama dengan ekspor riset)
const LIQ_RASIO_24J = 0.7;                 // likuiditas(t) ≥ 0,7 × likuiditas(t−24 j) — "sehat" versi longgar riset G
const BERTAHAN_RASIO = 1.03;               // harga ≥ terendah 30 mnt × 1,03 (tanda sudah memantul, bukan pisau jatuh)
const LO_MENIT = 30;
const HI_JAM = 6;
const SNAP_BASI_MENIT = 20;                // snapshot terakhir lebih tua dari ini = data tidak layak dipakai
const REF24_TOLERANSI_JAM = 6;             // pembanding 24 jam lalu boleh 24–30 jam lalu

export interface FaktaMk {
  tokenId: number; chain: string; symbol: string; address: string;
  harga: number; hi6: number; koreksiPct: number; lo30: number; naikDariLo30Pct: number;
  mcUsd: number; umurJam: number; holder: number; holder24: number; liq: number; liq24: number; liqRasio: number;
  nAlert: number; nHandle: number; sebarHari: number; snapUmurMenit: number;
}
export interface HasilPeriksaMk { ok: boolean; alasan: string | null; fakta: FaktaMk | null }
export interface OpsiMk {
  mcMinUsd: number; koreksiPct: number; umurMinJam: number; minHandle: number; minHariAtensi: number;
}

const opsiDariConfig = (): OpsiMk => {
  const m = getConfig().mk;
  return { mcMinUsd: m.mcMinUsd, koreksiPct: m.koreksiPct, umurMinJam: m.umurMinJam, minHandle: m.minHandle, minHariAtensi: m.minHariAtensi };
};

interface BarisTok { id: number; chain: string; symbol: string | null; address: string; pca: number | null }

/**
 * Token dengan ATENSI BERTAHAN di satu chain: ≥ minHandle handle KOL berbeda dan rentang alert pertama→terakhir
 * ≥ minHariAtensi hari, di dalam jendela 14 hari terakhir. Satu query agregat (indeks idx_kol_alert_lower_ca).
 */
export function kandidatAtensi(db: Database.Database, chain: string, kini: number, opsi: OpsiMk): Array<BarisTok & { nAlert: number; nHandle: number; sebarMs: number }> {
  const rows = db.prepare(
    `SELECT lower(a.ca) ca, COUNT(*) n, COUNT(DISTINCT lower(a.handle)) nh, MIN(a.pada) t0, MAX(a.pada) t1
       FROM kol_alert a
      WHERE a.arah = 'beli' AND a.chain = ? AND a.pada > ? AND a.pada <= ?
      GROUP BY lower(a.ca)
     HAVING nh >= ? AND (t1 - t0) >= ?`,
  ).all(chain, kini - JENDELA_ALERT_MS, kini, opsi.minHandle, Math.round(opsi.minHariAtensi * 86400e3)) as Array<{ ca: string; n: number; nh: number; t0: number; t1: number }>;
  const qTok = db.prepare("SELECT id, chain, symbol, address, pair_created_at pca FROM tokens WHERE chain = ? AND lower(address) = ? LIMIT 1");
  const out: Array<BarisTok & { nAlert: number; nHandle: number; sebarMs: number }> = [];
  for (const r of rows) {
    const t = qTok.get(chain, r.ca) as BarisTok | undefined;
    if (t) out.push({ ...t, nAlert: r.n, nHandle: r.nh, sebarMs: r.t1 - r.t0 });
  }
  return out;
}

/**
 * Keputusan masuk MK untuk SATU token, hanya dari data ≤ `kini` (tanpa look-ahead). Tanpa jaringan dan tanpa membuka
 * posisi, jadi bisa diuji dengan DB in-memory (src2/alat/uji-mk.ts).
 */
export function periksaMk(db: Database.Database, tok: BarisTok & { nAlert: number; nHandle: number; sebarMs: number }, kini: number, opsi: OpsiMk): HasilPeriksaMk {
  const kosong = { fakta: null };
  const terkini = db.prepare(
    "SELECT ts, price_usd p, mcap_usd mc, liquidity_usd liq, holder_count hold FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1",
  ).get(tok.id, kini) as { ts: number; p: number; mc: number | null; liq: number | null; hold: number | null } | undefined;
  if (!terkini) return { ok: false, alasan: "tidak ada snapshot harga", ...kosong };
  const snapUmurMenit = (kini - terkini.ts) / 60e3;
  if (snapUmurMenit > SNAP_BASI_MENIT) return { ok: false, alasan: `snapshot terakhir ${Math.round(snapUmurMenit)} mnt lalu (basi)`, ...kosong };
  const t = terkini.ts, p = terkini.p;
  if (!(tok.pca && tok.pca > 0)) return { ok: false, alasan: "umur pool tidak diketahui (pair_created_at kosong)", ...kosong };
  const umurJam = (t - tok.pca) / 3600e3;
  if (umurJam < opsi.umurMinJam) return { ok: false, alasan: `umur ${umurJam.toFixed(1)} j < ${opsi.umurMinJam} j`, ...kosong };
  const mcUsd = terkini.mc ?? 0;
  if (!(mcUsd >= opsi.mcMinUsd)) return { ok: false, alasan: `MC $${Math.round(mcUsd).toLocaleString("en-US")} < $${Math.round(opsi.mcMinUsd).toLocaleString("en-US")}`, ...kosong };

  const hi = db.prepare("SELECT MAX(price_usd) v, COUNT(*) n FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0")
    .get(tok.id, t - HI_JAM * 3600e3, t) as { v: number | null; n: number };
  if (!hi.v || hi.n < 5) return { ok: false, alasan: `jalur harga ${HI_JAM} jam terlalu tipis (${hi.n} titik)`, ...kosong };
  const koreksi = (1 - p / hi.v) * 100;
  if (!(p <= hi.v * (1 - opsi.koreksiPct / 100))) return { ok: false, alasan: `koreksi hanya ${koreksi.toFixed(1)} % dari tinggi ${HI_JAM} j (butuh ≥ ${opsi.koreksiPct} %)`, ...kosong };

  const lo = db.prepare("SELECT MIN(price_usd) v, COUNT(*) n FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0")
    .get(tok.id, t - LO_MENIT * 60e3, t) as { v: number | null; n: number };
  if (!lo.v || lo.n < 2) return { ok: false, alasan: `jalur harga ${LO_MENIT} mnt terlalu tipis (${lo.n} titik)`, ...kosong };
  const naikDariLo30Pct = (p / lo.v - 1) * 100;
  if (!(p >= lo.v * BERTAHAN_RASIO)) return { ok: false, alasan: `belum ada tanda memantul: harga hanya +${naikDariLo30Pct.toFixed(1)} % dari terendah ${LO_MENIT} mnt (butuh +${((BERTAHAN_RASIO - 1) * 100).toFixed(0)} %)`, ...kosong };

  const ref = db.prepare(
    "SELECT ts, liquidity_usd liq, holder_count hold FROM token_snapshots WHERE token_id = ? AND ts BETWEEN ? AND ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1",
  ).get(tok.id, t - (24 + REF24_TOLERANSI_JAM) * 3600e3, t - 24 * 3600e3) as { ts: number; liq: number | null; hold: number | null } | undefined;
  if (!ref) return { ok: false, alasan: "tidak ada snapshot pembanding 24 jam lalu", ...kosong };
  const holder = terkini.hold ?? 0, holder24 = ref.hold ?? 0, liq = terkini.liq ?? 0, liq24 = ref.liq ?? 0;
  if (!(holder > 0 && holder24 > 0 && liq > 0 && liq24 > 0)) return { ok: false, alasan: "holder/likuiditas tidak terekam lengkap", ...kosong };
  if (!(holder >= holder24)) return { ok: false, alasan: `holder turun ${holder24} → ${holder} dalam 24 j`, ...kosong };
  if (!(liq >= liq24 * LIQ_RASIO_24J)) return { ok: false, alasan: `likuiditas ${(liq / liq24).toFixed(2)}× dari 24 j lalu (< ${LIQ_RASIO_24J})`, ...kosong };

  return {
    ok: true, alasan: null,
    fakta: {
      tokenId: tok.id, chain: tok.chain, symbol: tok.symbol ?? String(tok.id), address: tok.address,
      harga: p, hi6: hi.v, koreksiPct: koreksi, lo30: lo.v, naikDariLo30Pct,
      mcUsd, umurJam, holder, holder24, liq, liq24, liqRasio: liq / liq24,
      nAlert: tok.nAlert, nHandle: tok.nHandle, sebarHari: tok.sebarMs / 86400e3, snapUmurMenit,
    },
  };
}

/** Dedup per token: true (dan menandai kv) bila token ini belum dikirim/dibuka dalam `dedupMs` terakhir. */
export function bolehKirimMk(db: Database.Database, tokenId: number, kini: number, dedupMs = DEDUP_MK_MS): boolean {
  const key = KV_MK + tokenId;
  const lama = Number((db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined)?.value ?? 0);
  if (lama > 0 && kini - lama < dedupMs) return false;
  db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(kini));
  return true;
}

const uang = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(0)}k` : `$${n.toFixed(0)}`);
const umurTeks = (jam: number) => (jam >= 48 ? `${(jam / 24).toFixed(1)} hari` : `${jam.toFixed(1)} jam`);

/** Kartu sinyal MK (notify + notifySinyal). `posisi` = teks baris posisi paper (atau alasan tidak dibuka). */
export function kartuMk(f: FaktaMk, posisi: string, exitTeks: string): string {
  return (
    `🏁 KANDIDAT KAPITULASI $${f.symbol} (${f.chain}): harga −${f.koreksiPct.toFixed(0)} % dari tinggi ${HI_JAM} j ` +
    `(${f.hi6.toPrecision(4)} → ${f.harga.toPrecision(4)}), sudah +${f.naikDariLo30Pct.toFixed(1)} % dari terendah ${LO_MENIT} mnt.\n` +
    `MC ${uang(f.mcUsd)} · umur ${umurTeks(f.umurJam)} · holder ${f.holder} (24 j lalu ${f.holder24}) · liq ${uang(f.liq)} (${f.liqRasio.toFixed(2)}× 24 j)\n` +
    `Alert KOL ${f.nAlert} dari ${f.nHandle} handle, tersebar ${f.sebarHari.toFixed(1)} hari (atensi bertahan).\n` +
    `${posisi}\n${exitTeks}\n` +
    `⚠️ Bukti masih tipis (riset G n 35): +$120,6 & 20/20 kontrol acak kalah, TAPI paruh 2 negatif dan 2 token = 74 % net. Ukuran kecil.\n` +
    `CA:\n\`${f.address}\``
  );
}

let jalan = false;
/**
 * Job 5 menit: pindai token ber-atensi di mk.chains, kirim kartu untuk yang memenuhi syarat kapitulasi,
 * dan buka posisi paper MK (maks mk.maksPosisiChain per chain). Dedup 3 hari per token.
 */
export async function kapitulasiTick(): Promise<void> {
  const cfg = getConfig();
  const m = cfg.mk;
  if (!m.aktif || jalan) return;
  jalan = true;
  try {
    const db = getDb();
    const opsi = opsiDariConfig();
    const kini = Date.now();
    for (const chain of m.chains) {
      const kandidat = kandidatAtensi(db, chain, kini, opsi);
      let diperiksa = 0, lolos = 0;
      for (const tok of kandidat) {
        const key = KV_MK + tok.id;
        const lama = Number(kvGet(key) ?? 0);
        if (lama > 0 && kini - lama < DEDUP_MK_MS) continue; // dedup murah dulu, sebelum baca snapshot
        diperiksa++;
        const hasil = periksaMk(db, tok, kini, opsi);
        if (!hasil.ok || !hasil.fakta) {
          if (hasil.alasan) logger.debug(`MK lewat $${tok.symbol ?? tok.id} (${chain}): ${hasil.alasan}`);
          continue;
        }
        lolos++;
        kvSet(key, String(kini)); // ditandai walau posisi batal: kartunya sudah dikirim
        const f = hasil.fakta;
        const token = getTokenById(tok.id);
        // SL riset G = −50 %, tetapi pt.slMaksPct (35 %) membatasi semua varian kita pada modal $40.
        const slDipakai = Math.min(m.exit.sl, cfg.pt.slMaksPct);
        const slCatatan = slDipakai < m.exit.sl ? ` (riset G memakai −${m.exit.sl} %, dibatasi pt.slMaksPct)` : "";
        const exitTeks =
          `Exit: SL −${slDipakai} %${slCatatan}, TP +${m.exit.tp1} % jual ${Math.round(m.exit.porsi * 100)} %, ` +
          `sisa trailing ${m.exit.trail} % dari puncak, time stop ${(m.exit.ts / 1440).toFixed(0)} hari bila < +10 %.`;
        const terbuka = listOpenPositions().filter((p) => kvGet(`varian_posisi_${p.id}`) === KODE_MK && getTokenById(p.token_id)?.chain === chain).length;
        let barisPosisi: string;
        if (!token || !((token.price_usd ?? 0) > 0)) {
          barisPosisi = "Posisi paper MK TIDAK dibuka: harga token tidak tersedia — kartu ini sinyal manual saja.";
        } else if (terbuka >= m.maksPosisiChain) {
          barisPosisi = `Posisi paper MK TIDAK dibuka: sudah ${terbuka} posisi MK terbuka di ${chain} (batas ${m.maksPosisiChain}) — kartu ini sinyal manual saja.`;
        } else {
          const modal = Math.round(hitungUkuranPosisi().usd * 100) / 100;
          const plan: TradePlan = {
            capitalUsd: modal,
            rungs: [{ label: "UJI_MK", tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
            slPct: slDipakai, slStrukturalPrice: null,
            tps: [{ naikPct: m.exit.tp1, jualPorsi: m.exit.porsi }],
            trailingPct: m.exit.trail, expiresAtMs: kini + 3600e3, hargaSaatRencana: token.price_usd ?? 0,
            catatan: [
              `Varian MK (kapitulasi/McLaren, ${chain}): koreksi −${f.koreksiPct.toFixed(0)} % dari tinggi ${HI_JAM} j, ` +
              `MC ${uang(f.mcUsd)}, umur ${umurTeks(f.umurJam)}, holder ${f.holder24}→${f.holder}, liq ${f.liqRasio.toFixed(2)}× 24 j, ` +
              `alert ${f.nAlert}/${f.nHandle} handle tersebar ${f.sebarHari.toFixed(1)} hari. ${exitTeks} ` +
              `Riset G belum lolos uji pecah-waktu (n 35, paruh 2 −$5,8).`,
            ],
          };
          const pos = await bukaPosisiUji(token, plan, KODE_MK);
          barisPosisi = pos
            ? `Posisi paper MK #${pos.id} $${modal} dibuka (uji berjalan, bukan perintah beli).`
            : "Posisi paper MK gagal dibuka (harga tidak segar/ditolak penjaga) — kartu ini sinyal manual saja.";
          if (pos) {
            kvSet(`uji_posisi_${pos.id}`, JSON.stringify({ kode: KODE_MK, timeStopMenit: m.exit.ts, minNaikPct: 10, trailingSetelahTp: 0, lantaiProfitPct: 0 }));
            logger.info(`MK: posisi #${pos.id} $${f.symbol} ${chain} (koreksi ${f.koreksiPct.toFixed(0)} %, MC ${uang(f.mcUsd)})`);
          }
        }
        const teks = kartuMk(f, barisPosisi, exitTeks);
        notify(teks); notifySinyal(teks);
      }
      logger.debug(`MK ${chain}: ${kandidat.length} token ber-atensi, ${diperiksa} diperiksa, ${lolos} kandidat kapitulasi`);
    }
  } catch (err) {
    logger.warn({ err: String(err) }, "kapitulasi (MK) gagal");
  } finally {
    jalan = false;
  }
}
