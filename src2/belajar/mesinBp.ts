// ============================================================================
// MESIN BP ("Badi Plan") — MENGIKUTI CALL GRUP MEMEBADI DENGAN LIMIT TIRUAN (18 Sep 2026).
//
// Perintah pemilik: "ikuti saran dia gunakan saldo yang ada per posisi 20 dolar test. ikuti tp dan SL
// yang dikasi dan ambil di yang scenario B yang agak dalam" + "solana sudah kuisi saldo".
// Koreksi lingkup malam harinya: satuan sinyalnya adalah CALL PEMILIK GRUP di "CA grade A" beserta
// kalimat instruksinya — bukan kartu bot "TRADING PLAN", dan bukan alert BADI ALPHA.
//
// ── ALUR SATU SINYAL ────────────────────────────────────────────────────────────────────────────────
//   pemilik grup menempel CA di "CA grade A"      → CALL TERTUNDA (kv `bp_call_<ca>`)
//   kalimat instruksinya menyusul 1–40 menit      → "Entry Area 28k-30k" / "Cari dip" + "50/80 % dari ath"
//                                                   / "reclaim 260k" / "Gas" / "Pantau"
//   kartu bot TRADING PLAN untuk CA yang sama     → dipakai sebagai PELENGKAP zona/TP/SL
//   zona ketemu → baris `badi_plan` status ANTRE  → kartu 📋 BP ANTRE
//   harga masuk zona → posisi PAPER $20 varian BP → kartu 🟢 BP MASUK → dicerminkan live bila saklar hidup
//
// ── TIGA VARIAN, SENGAJA DIPISAH ────────────────────────────────────────────────────────────────────
//   BP   zona TERDALAM dari rencana/instruksi   → satu-satunya yang boleh naik LIVE
//   BPa  zona TERDANGKAL (pembanding A vs B)    → PAPER saja, selamanya
//   BPg  call "Gas" TANPA zona                  → PAPER saja. Sengaja tidak pernah live: "Gas" berarti
//        pemilik grup SUDAH beli lebih dulu [General/2691, 17 Sep], jadi harga yang dia laporkan bukan
//        harga yang tersedia bagi penerima sinyal — market-buy di situ membeli kenaikannya sendiri.
// BPa & BPg tidak pernah dimasukkan ke `gmgnTrade.varianChain`, dan `pasang-badi-plan.cjs` hanya pernah
// memasang "BP".
//
// ── YANG SENGAJA TIDAK DITAMBAHKAN ──────────────────────────────────────────────────────────────────
// Tidak ada saringan strategi kita sendiri (skor rug, daftar hijau, umur token, anti-kejar konfluensi)
// di jalur ini — kalau ditambahkan, sinyal mereka tidak akan pernah tereksekusi dan uji pemilik tidak
// menjawab apa pun. Yang tetap berlaku hanyalah PENGAMAN BENCANA di eksekutor live yang sudah ada
// (honeypot/pajak segar, likuiditas minimum, rute & gas, maks posisi, rem harian) ditambah rem BP
// sendiri di bawah. Perbedaan ini disebut apa adanya di kartu.
//
// Job `bp` (interval `badiPlan.intervalDetik`, baku 15 dtk) hanya menyentuh rencana berstatus ANTRE dan
// mengambil harga LEWAT SATU panggilan DexScreener untuk semua token sekaligus; `hargaIndependen`
// (penjaga harga) baru dipanggil pada detik pengisian. Tidak ada kueri `lower(kolom)` tanpa indeks.
//
// Diuji: `src2/alat/uji-badi-plan.ts`. Pra-registrasi ambang: `docs/riset/RANCANGAN-BP.md` (BP_PLAN).
// ============================================================================
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvDel, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress, getTokenById, listOpenPositions, updatePositionSl, upsertToken, type PositionRow, type TokenRow } from "../db/repos.js";
import { bukaPosisiUji } from "../dagang/posisi.js";
import { fetchPairsForTokens } from "../collectors/dexscreener.js";
import { fetchKlineOpen } from "../collectors/gmgnOpen.js";
import { hargaIndependen } from "../dagang/penjagaHarga.js";
import { impulsTerakhir, konfluensiFib, levelFibonacci } from "../keputusan/support.js";
import type { TradePlan } from "../dagang/strategi.js";
import type { Chain } from "../collectors/types.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { formatJakarta } from "../util/time.js";
import { versiEfektif } from "../keputusan/aturanVersi.js";
import {
  BAWAAN_GRUP, bacaCallGradeA, bacaInstruksiPemilik, deteksiPembatalanBadi, gabungInstruksi,
  lengkapiPorsi, parsePlanBadiSemua, porsiAwalKeSisa, VERSI_PARSER_BP,
  type InstruksiPemilik, type PlanBadi, type SkenarioPlan,
} from "./badiPlan.js";

/**
 * UJI SAJA (PM-01b/PM-02, injeksi kegagalan): ganti implementasi `bukaPosisiUji` yang dipakai `isiRencana`,
 * mis. mensimulasikan "efek sudah terjadi (posisi tercatat) lalu melempar" tanpa jaringan sungguhan.
 * `null` = pakai `bukaPosisiUji` asli dari `dagang/posisi.ts`. Jangan dipanggil dari bot.
 */
let bukaPosisiUjiPakai: typeof bukaPosisiUji | null = null;
export function pakaiBukaPosisiUntukUji(fn: typeof bukaPosisiUji | null): void { bukaPosisiUjiPakai = fn; }

export const KODE_BP = "BP";
export const KODE_BPA = "BPa";
export const KODE_BPG = "BPg";
/** Varian yang BOLEH dicerminkan live. BPa & BPg tidak pernah, apa pun isi config. */
export const VARIAN_LIVE_BP = [KODE_BP];

const MENIT = 60_000;

// ---------------------------------------------------------------------------
// 1. BENTUK BARIS
// ---------------------------------------------------------------------------

export interface BarisPlan {
  id: number;
  ca: string; chain: string; token_id: number | null; ticker: string | null;
  varian: string; basis: string; supply: number | null;
  skenario_kode: string | null; skenario_nama: string | null;
  jenis_skenario: string | null; konfirmasi_close: number | null; sl_berbasis_close: number; konfluensi_fib: string | null;
  zona_bawah: number; zona_atas: number; zona_tunggal: number;
  harga_bawah: number; harga_atas: number;
  sl_level: number | null; sl_harga: number | null;
  tp_json: string; sumber_tp_sl: string; invalidasi: number | null;
  status: string; alasan: string | null; position_id: number | null;
  pada_pesan: number; pada_antre: number; instruksi: string | null;
  harga_pemicu: number | null; harga_isi: number | null; mc_isi: number | null; pada_isi: number | null;
  /** saat klaim ANTRE->MENGISI (migrasi 100). null untuk baris lama dari sebelum migrasi itu. */
  pada_klaim: number | null;
}

/**
 * Satu TP di `badi_plan.tp_json`. `porsiJual` = porsi terhadap SISA saat TP terpicu (semantik mesin posisi).
 * BP-2 (19 Sep 2026): bila rencana mereka MENULIS porsi ("Sell 30%"), `porsiAwal` menyimpan angka mereka (pecahan kuantitas
 * AWAL) dan `porsiJual` adalah konversinya. Meta rencana disimpan di elemen PERTAMA (tanpa migrasi kolom):
 * `runnerBeSetelahTp` ("trail SL ke breakeven after TP2" → 2), `runnerPorsi`, `softSlLevel` (LABEL — tidak dieksekusi).
 */
export interface TpBaris {
  level: number; harga: number; porsiJual: number;
  porsiAwal?: number | null;
  runnerBeSetelahTp?: number | null; runnerPorsi?: number | null; softSlLevel?: number | null;
}

export interface PorsiRencana { porsiAwal: number[]; runnerPorsi: number | null; runnerBeSetelahTp: number | null; softSl: number | null }

/** Porsi yang DITULIS rencana untuk sebuah skenario kartu; null bila rencana tidak menulisnya (→ perilaku BP-1 "porsi bawaan"). */
export function porsiDariSkenario(sk: SkenarioPlan | null | undefined): PorsiRencana | null {
  if (!sk || sk.tp.length === 0) return null;
  const p = sk.tp.map((t) => t.porsiAwal ?? null);
  if (p.some((x) => x === null || !(x > 0))) return null;
  return { porsiAwal: p as number[], runnerPorsi: sk.runnerPorsi ?? null, runnerBeSetelahTp: sk.runnerBeSetelahTp ?? null, softSl: sk.softSl ?? null };
}

/**
 * Bangun baris TP. Rencana memuat porsi (dan jumlahnya cocok dengan jumlah TP) → dipakai PERSIS sebagai persen kuantitas AWAL
 * (30/30/25 → dari-sisa 0,30/0,4286/0,625; sisa 15 % = runner). Tidak memuat → `lengkapiPorsi` (perilaku BP-1).
 */
export function susunTpBaris(level: number[], hargaDari: (lvl: number) => number, porsi: PorsiRencana | null): TpBaris[] {
  if (porsi && porsi.porsiAwal.length === level.length && level.length > 0) {
    const dariSisa = porsiAwalKeSisa(porsi.porsiAwal);
    return level.map((lvl, i) => ({
      level: lvl, harga: hargaDari(lvl), porsiJual: dariSisa[i]!, porsiAwal: porsi.porsiAwal[i]!,
      ...(i === 0 ? { runnerBeSetelahTp: porsi.runnerBeSetelahTp, runnerPorsi: porsi.runnerPorsi, softSlLevel: porsi.softSl } : {}),
    }));
  }
  return lengkapiPorsi(level.map(() => ({ mc: null, harga: null, porsiJual: null })))
    .map((t, i) => ({ level: level[i]!, harga: hargaDari(level[i]!), porsiJual: t.porsiJual ?? 0 }));
}

/** true = porsi di `tp_json` berasal dari rencana mereka (bukan pembagian rata bawaan). */
export const porsiDariRencana = (tp: TpBaris[]): boolean => tp.length > 0 && tp.every((t) => typeof t.porsiAwal === "number" && t.porsiAwal > 0);

/** Teks TP untuk kartu: porsi rencana ditulis sebagai persen kuantitas AWAL + runner; porsi bawaan ditandai. */
export function teksTpKartu(tp: TpBaris[], uang: (n: number) => string): string {
  if (tp.length === 0) return "";
  if (porsiDariRencana(tp)) {
    const sisa = Math.max(0, 1 - tp.reduce((a, t) => a + (t.porsiAwal ?? 0), 0));
    const be = tp[0]!.runnerBeSetelahTp;
    return `TP ${tp.map((t, i) => `TP${i + 1} ${uang(t.level)} jual ${Math.round((t.porsiAwal ?? 0) * 100)}%`).join(" · ")} · runner ${Math.round(sisa * 100)}%${be ? ` (SL → breakeven sesudah TP${be})` : ""} — porsi DARI RENCANA mereka (persen kuantitas awal)`;
  }
  return `TP ${tp.map((t, i) => `TP${i + 1} ${uang(t.level)} jual ${Math.round(t.porsiJual * 100)}%`).join(" · ")} — porsi bawaan (rencana tidak menulis porsi; persen dari sisa)`;
}

const db = (): Database.Database => getDb();

function peristiwa(planId: number, jenis: string, o: { harga?: number | null; mc?: number | null; catatan?: string | null } = {}): void {
  db().prepare("INSERT INTO badi_plan_peristiwa (plan_id, pada, jenis, harga, mc, catatan) VALUES (?, ?, ?, ?, ?, ?)")
    .run(planId, Date.now(), jenis, o.harga ?? null, o.mc ?? null, o.catatan ?? null);
}

function ubahStatus(id: number, status: string, alasan: string | null): void {
  db().prepare("UPDATE badi_plan SET status = ?, alasan = ? WHERE id = ?").run(status, alasan, id);
}

// ---------------------------------------------------------------------------
// 2. CALL TERTUNDA (CA sudah ditempel, kalimat instruksinya belum lengkap)
// ---------------------------------------------------------------------------

interface CallTertunda {
  ca: string; ticker: string | null; msgId: number;
  padaPesan: number; padaTerima: number; kanal: string | null; pengirim: string | null;
  /** kalimat instruksi pemilik apa adanya, urut waktu. */
  kalimat: string[];
  /** true = baris badi_plan sudah dibuat untuk call ini (instruksi berikutnya = pembaruan). */
  sudahAntre: boolean;
}

const kunciCall = (ca: string) => `bp_call_${ca.toLowerCase()}`;

function bacaCallTertunda(ca: string): CallTertunda | null {
  return kvGetJson<CallTertunda | null>(kunciCall(ca), null);
}

/** Call tertunda paling baru yang masih di dalam jendela instruksi — untuk kalimat TANPA CA ("Entry Area 28k-30k"). */
function callTerbaru(now: number): CallTertunda | null {
  const jendela = getConfig().badiPlan.jendelaInstruksiMenit * MENIT;
  let terbaik: CallTertunda | null = null;
  // PM-01b (19 Sep 2026): `LIKE 'bp_call_%'` memindai SELURUH tabel kv (471 ms terukur di produksi) —
  // SQLite tidak memakai indeks PK untuk LIKE di sini walau prefiksnya tetap (lihat EXPLAIN QUERY PLAN:
  // "SCAN kv"). Rentang literal jadi SEARCH ber-indeks (key>? AND key<?) — terukur ~0 ms untuk kv besar.
  // "`" = karakter tepat setelah "_" di ASCII, jadi batas atasnya persis "semua string berawalan bp_call_".
  // CATATAN SEMANTIK: LIKE memaknai "_" sebagai wildcard SATU KARAKTER (bukan literal), jadi versi lama
  // secara teknis juga cocok dengan "bp_callX…" untuk X apa pun — satu-satunya penulis kunci ini
  // (kunciCall di atas) SELALU memakai garis bawah literal, jadi hasilnya identik untuk data nyata.
  // Rentang ini juga LEBIH BENAR: tidak lagi bisa kebobolan mencocokkan kunci lain yang kebetulan berpola sama.
  for (const r of db().prepare("SELECT key FROM kv WHERE key >= 'bp_call_' AND key < 'bp_call`'").all() as Array<{ key: string }>) {
    const c = kvGetJson<CallTertunda | null>(r.key, null);
    if (!c) continue;
    if (now - c.padaPesan > jendela) { kvDel(r.key); continue; }
    if (!terbaik || c.padaPesan > terbaik.padaPesan) terbaik = c;
  }
  return terbaik;
}

/** Kartu TRADING PLAN bot disimpan sebentar supaya call untuk CA yang sama bisa memakainya. */
const kunciKartu = (ca: string) => `bp_kartu_${ca.toLowerCase()}`;
const KUNCI_PLAN_TANPA_CA = "bp_plan_tanpa_ca";

// ---------------------------------------------------------------------------
// 3. MASUKAN: satu pesan MEMEBADI
// ---------------------------------------------------------------------------

export interface PesanBp {
  padaPesan: number; padaTerima: number; msgId: number;
  kanal: string | null; pengirim: string | null; teks: string;
}

/**
 * Titik masuk tunggal, dipanggil `prosesPesanBadi()` untuk SETIAP pesan MEMEBADI yang baru tercatat.
 * Tidak pernah melempar: kegagalan di sini tidak boleh menjatuhkan pembaca grup.
 */
export async function prosesPesanBp(p: PesanBp): Promise<void> {
  const cfg = getConfig().badiPlan;
  if (!cfg.aktif) return;
  try {
    // (a) kartu TRADING PLAN dari bot → simpan sebagai pelengkap zona/TP/SL untuk CA-nya.
    const kartu = parsePlanBadiSemua(p.teks, p.kanal, p.pengirim);
    for (const pl of kartu.plan) {
      if (!pl.ca) {
        // Rencana TANPA CA dari pemilik grup (kasus XP 18 Sep: rencana ditulis 17:04, CA baru ditempel 17:06).
        // Disimpan sebentar; call grade A berikutnya dalam 20 menit mewarisinya sebagai kartu rencananya.
        if (cfg.pemilikGrup.some((x) => x.toLowerCase() === (p.pengirim ?? "").toLowerCase())) {
          kvSetJson(KUNCI_PLAN_TANPA_CA, { plan: pl, pada: p.padaPesan });
          logger.info(`BP: rencana tanpa CA (${pl.ticker ?? "?"}) disimpan, menunggu CA ≤ 20 mnt`);
        }
        continue;
      }
      kvSetJson(kunciKartu(pl.ca), { plan: pl, pada: p.padaPesan });
      // Rencana untuk CA yang SUDAH antre tanpa TP/SL dari rencana → lengkapi sekarang.
      lengkapiDariKartu(pl, p);
    }

    // (b) pembatalan oleh pemilik grup.
    const batal = deteksiPembatalanBadi(p.teks, { pengirim: p.pengirim, pemilikGrup: cfg.pemilikGrup });
    if (batal.batal) { batalkanUntuk(batal.ca, batal.ticker, batal.alasan ?? "dibatalkan pemilik grup"); return; }

    // (c) CALL grade A: CA ditempel pemilik grup di kanal call.
    const call = bacaCallGradeA(p.teks, { kanal: p.kanal, pengirim: p.pengirim, pemilikGrup: cfg.pemilikGrup, kanalCall: cfg.kanalCall });
    for (const ca of call.ca) {
      // Warisi rencana tanpa CA yang ditulis pemilik grup ≤ 20 menit SEBELUM CA ini (hanya bila satu CA).
      const yatim = kvGetJson<{ plan: PlanBadi; pada: number } | null>(KUNCI_PLAN_TANPA_CA, null);
      if (yatim && call.ca.length === 1 && p.padaPesan >= yatim.pada && p.padaPesan - yatim.pada <= 20 * MENIT) {
        kvSetJson(kunciKartu(ca), { plan: { ...yatim.plan, ca }, pada: yatim.pada });
        kvDel(KUNCI_PLAN_TANPA_CA);
        logger.info(`BP: rencana ${yatim.plan.ticker ?? "?"} ditautkan ke CA ${ca.slice(0, 8)}…`);
      }
      kvSetJson(kunciCall(ca), {
        ca, ticker: null, msgId: p.msgId, padaPesan: p.padaPesan, padaTerima: p.padaTerima,
        kanal: p.kanal, pengirim: p.pengirim, kalimat: [], sudahAntre: false,
      } satisfies CallTertunda);
      logger.info(`BP: call grade A ${ca.slice(0, 8)}… dicatat (menunggu kalimat instruksi ≤ ${cfg.jendelaInstruksiMenit} mnt)`);
      await cobaAntre(ca, p);
    }
    if (call.ca.length > 0) return;

    // (d) kalimat instruksi pemilik grup (biasanya TANPA CA, menyusul call terakhir).
    const kanal = (p.kanal ?? "").toLowerCase();
    const diKanalCall = cfg.kanalCall.some((k) => kanal === k.toLowerCase()) || cfg.kanalInstruksi.some((k) => kanal === k.toLowerCase());
    if (!diKanalCall) return;
    if (!cfg.pemilikGrup.some((x) => x.toLowerCase() === (p.pengirim ?? "").toLowerCase())) return;
    const ins = bacaInstruksiPemilik(p.teks);
    if (!ins.ada) return;
    const target = bacaCallGradeA(p.teks, { kanal: p.kanal, pengirim: p.pengirim, pemilikGrup: cfg.pemilikGrup, kanalCall: cfg.kanalCall }).ca[0]
      ?? callTerbaru(p.padaPesan)?.ca ?? null;
    if (!target) return;
    const c = bacaCallTertunda(target);
    if (!c) return;
    c.kalimat.push(p.teks.slice(0, 400));
    kvSetJson(kunciCall(target), c);
    await cobaAntre(target, p);
  } catch (err) {
    logger.warn({ err: String(err) }, "BP: proses pesan gagal");
  }
}

// ---------------------------------------------------------------------------
// 4. DARI CALL + INSTRUKSI + KARTU  →  ZONA
// ---------------------------------------------------------------------------

export interface ZonaTerpilih {
  varian: string;
  kode: string | null; nama: string | null;
  bawah: number; atas: number; tunggal: boolean;
  jenis: "support" | "breakout" | "lain";
  konfirmasiClose: number | null;
  slBerbasisClose: boolean;
  slLevel: number | null;
  tp: number[];
  sumberTpSl: "plan" | "bawaan_grup";
  basis: "mc" | "harga";
  supply: number | null;
  invalidasi: number | null;
  asal: string;
  /** BP-2: porsi yang ditulis rencana untuk TP di atas (hanya bila `tp` berasal dari kartu yang sama); null/undefined = porsi bawaan. */
  porsi?: PorsiRencana | null;
}

/**
 * Tentukan zona yang akan diantre dari apa yang TERSEDIA, dengan urutan kewenangan:
 *   1. zona yang ditulis PEMILIK GRUP sendiri ("Entry Area 28k-30k") — dia yang memutuskan di grup itu.
 *   2. "masuk di 38k" (pembaruan sepihak, mis. LCAT [/3296]) — level tunggal.
 *   3. kartu TRADING PLAN bot untuk CA yang sama → skenario TERDALAM (BP) & TERDANGKAL (BPa).
 *   4. "reclaim 260k dan bertahan" → level tunggal (masuk hanya setelah harga kembali DI ATAS level).
 * Aturan dip 50–80 % dari ATH tidak dipakai membuat zona sendiri di sini: tanpa ATH as-of yang
 * tersimpan sebelum keputusan, angkanya akan jadi look-ahead. Ia DICATAT di `instruksi` saja.
 */
export function pilihZona(
  ins: InstruksiPemilik,
  kartu: PlanBadi | null,
): ZonaTerpilih[] {
  const out: ZonaTerpilih[] = [];
  const tpKartu = (s: SkenarioPlan | null): number[] => (s?.tp ?? []).map((t) => (t.mc ?? t.harga)!).filter((v) => v > 0);

  if (ins.zona) {
    out.push({
      varian: KODE_BP, kode: ins.rencanaHuruf, nama: "zona pemilik grup",
      bawah: ins.zona.bawah, atas: ins.zona.atas, tunggal: ins.zona.tunggal,
      jenis: "support", konfirmasiClose: kartu?.dalam?.konfirmasiCloseDiAtas ?? null,
      slBerbasisClose: kartu?.dalam?.slBerbasisClose ?? false,
      slLevel: ins.sl ?? kartu?.dalam?.sl?.mc ?? kartu?.dalam?.sl?.harga ?? null,
      tp: ins.tp.length > 0 ? ins.tp : tpKartu(kartu?.dalam ?? null),
      porsi: ins.tp.length > 0 ? null : porsiDariSkenario(kartu?.dalam),
      sumberTpSl: (ins.tp.length > 0 && ins.sl !== null) || (kartu && kartu.sumberTpSl === "plan") ? "plan" : "bawaan_grup",
      basis: kartu?.basis ?? "mc", supply: kartu?.supply ?? null, invalidasi: kartu?.invalidasi ?? null,
      asal: "instruksi pemilik grup",
    });
  } else if (ins.masukDi !== null) {
    out.push({
      varian: KODE_BP, kode: ins.rencanaHuruf, nama: "level masuk pemilik grup",
      bawah: ins.masukDi, atas: ins.masukDi, tunggal: true,
      jenis: "lain", konfirmasiClose: null, slBerbasisClose: false,
      slLevel: ins.sl ?? kartu?.dalam?.sl?.mc ?? kartu?.dalam?.sl?.harga ?? null,
      tp: ins.tp.length > 0 ? ins.tp : tpKartu(kartu?.dalam ?? null),
      porsi: ins.tp.length > 0 ? null : porsiDariSkenario(kartu?.dalam),
      sumberTpSl: ins.tp.length > 0 && ins.sl !== null ? "plan" : kartu?.sumberTpSl ?? "bawaan_grup",
      basis: kartu?.basis ?? "mc", supply: kartu?.supply ?? null, invalidasi: kartu?.invalidasi ?? null,
      asal: "instruksi pemilik grup (masuk di)",
    });
  } else if (kartu?.dalam) {
    // "scenario B yang agak dalam" = zona TERDALAM menurut ANGKA, bukan menurut huruf (lihat badiPlan.ts).
    out.push({
      varian: KODE_BP, kode: kartu.dalam.kode, nama: kartu.dalam.nama,
      bawah: kartu.dalam.mcBawah, atas: kartu.dalam.mcAtas, tunggal: kartu.dalam.tunggal,
      jenis: kartu.dalam.jenis, konfirmasiClose: kartu.dalam.konfirmasiCloseDiAtas, slBerbasisClose: kartu.dalam.slBerbasisClose,
      slLevel: kartu.dalam.sl?.mc ?? kartu.dalam.sl?.harga ?? null,
      tp: tpKartu(kartu.dalam), porsi: porsiDariSkenario(kartu.dalam), sumberTpSl: kartu.sumberTpSl,
      basis: kartu.basis, supply: kartu.supply, invalidasi: kartu.invalidasi,
      asal: `kartu TRADING PLAN, skenario "${kartu.dalam.kode}" jenis ${kartu.dalam.jenis} (zona terdalam)`,
    });
    if (kartu.dangkal) {
      out.push({
        varian: KODE_BPA, kode: kartu.dangkal.kode, nama: kartu.dangkal.nama,
        bawah: kartu.dangkal.mcBawah, atas: kartu.dangkal.mcAtas, tunggal: kartu.dangkal.tunggal,
        jenis: kartu.dangkal.jenis, konfirmasiClose: kartu.dangkal.konfirmasiCloseDiAtas, slBerbasisClose: kartu.dangkal.slBerbasisClose,
        slLevel: kartu.dangkal.sl?.mc ?? kartu.dangkal.sl?.harga ?? null,
        tp: tpKartu(kartu.dangkal), porsi: porsiDariSkenario(kartu.dangkal), sumberTpSl: kartu.sumberTpSl,
        basis: kartu.basis, supply: kartu.supply, invalidasi: kartu.invalidasi,
        asal: `kartu TRADING PLAN, skenario "${kartu.dangkal.kode}" jenis ${kartu.dangkal.jenis} (zona terdangkal, PAPER saja)`,
      });
    }
  } else if (ins.reclaimLevel !== null) {
    out.push({
      varian: KODE_BP, kode: null, nama: "syarat reclaim pemilik grup",
      bawah: ins.reclaimLevel, atas: ins.reclaimLevel, tunggal: true,
      jenis: "breakout", konfirmasiClose: ins.reclaimLevel, slBerbasisClose: false,
      slLevel: ins.sl, tp: ins.tp, sumberTpSl: "bawaan_grup",
      basis: "mc", supply: null, invalidasi: null,
      asal: "instruksi pemilik grup (reclaim)",
    });
  } else if (ins.gas) {
    // "Gas" = dia SUDAH beli. Paper saja, tanpa zona: BPg masuk di harga sekarang.
    out.push({
      varian: KODE_BPG, kode: null, nama: "Gas tanpa zona",
      bawah: 0, atas: Number.POSITIVE_INFINITY, tunggal: false,
      jenis: "lain", konfirmasiClose: null, slBerbasisClose: false,
      slLevel: null, tp: [], sumberTpSl: "bawaan_grup",
      basis: "mc", supply: null, invalidasi: null,
      asal: "pemilik grup menulis \"Gas\" tanpa zona — PAPER saja, tidak pernah live",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 5. PENDAFTARAN KE `badi_plan`
// ---------------------------------------------------------------------------

async function tokenUntuk(ca: string, chain: Chain): Promise<TokenRow | null> {
  const ada = getTokenByAddress(chain, ca);
  if (ada) return ada;
  try {
    const pairs = await fetchPairsForTokens(chain, [ca]);
    if (pairs[0]) return upsertToken({ ...pairs[0], source: undefined });
  } catch (err) {
    logger.debug({ err: String(err) }, "BP: fetch pair token baru gagal");
  }
  return null;
}

/** Supply untuk mengubah level MC → harga: yang MEREKA sebut lebih dulu, lalu mcap/price baris token kita. */
function supplyUntuk(z: ZonaTerpilih, token: TokenRow | null): { supply: number | null; sumber: string } {
  if (z.supply && z.supply > 0) return { supply: z.supply, sumber: "teks_rencana" };
  if (token?.mcap_usd && token.price_usd && token.price_usd > 0) return { supply: token.mcap_usd / token.price_usd, sumber: "tokens.mcap/price" };
  return { supply: null, sumber: "tidak diketahui" };
}

/**
 * Buat (atau perbarui) baris ANTRE untuk satu call. Idempoten lewat UNIQUE(msg_id, ca, varian).
 * Rencana BARU untuk token yang sama menggantikan rencana ANTRE lama (status `ganti`).
 */
async function cobaAntre(ca: string, p: PesanBp): Promise<void> {
  const cfg = getConfig().badiPlan;
  const c = bacaCallTertunda(ca);
  if (!c) return;
  const ins = gabungInstruksi(c.kalimat.map((k) => bacaInstruksiPemilik(k)));
  if (ins.skip) { batalkanUntuk([ca], null, "pemilik grup membatalkan"); kvDel(kunciCall(ca)); return; }
  const kartuSim = kvGetJson<{ plan: PlanBadi; pada: number } | null>(kunciKartu(ca), null);
  const kartu = kartuSim && p.padaPesan - kartuSim.pada <= cfg.umurKartuJam * 3_600_000 ? kartuSim.plan : null;
  const zona = pilihZona(ins, kartu);
  if (zona.length === 0) return; // belum ada zona — tunggu kalimat berikutnya

  const chain = (cfg.chain as Chain);
  const token = await tokenUntuk(ca, chain);
  // Zona TERSIRAT ("Cari dip 40-50" → $40k–$50k): hanya sah bila masuk akal terhadap MC saat ini — di BAWAH harga
  // (ini dip) dan tidak absurd (≥ 10 % MC). MC tak diketahui / tak wajar → tidak diantre, dicatat, tunggu kalimat lain.
  if (ins.zonaTersirat && ins.zona) {
    const mcKini = token?.mcap_usd ?? null;
    if (!mcKini || !(ins.zona.atas < mcKini * 1.05 && ins.zona.atas >= mcKini * 0.1)) {
      logger.warn(`BP: zona tersirat $${ins.zona.bawah}–$${ins.zona.atas} TIDAK diantre (MC kini ${mcKini ?? "tak diketahui"} — di luar kewajaran)`);
      return;
    }
  }
  const versi = versiEfektif("BP_PLAN");

  for (const z of zona) {
    if (z.varian === KODE_BPG && !cfg.gasTanpaZonaPaper) continue;
    const { supply, sumber: sumberSupply } = supplyUntuk(z, token);
    // Level MC tidak bisa dipakai tanpa supply. "Tidak tahu" TIDAK PERNAH dibaca sebagai lolos:
    // barisnya tetap dibuat sebagai DITOLAK supaya penyebutnya utuh.
    const perluSupply = z.basis === "mc" && z.varian !== KODE_BPG;
    const hargaBawah = !perluSupply ? z.bawah : supply ? z.bawah / supply : 0;
    const hargaAtas = !perluSupply ? z.atas : supply ? z.atas / supply : 0;
    const slHarga = z.slLevel === null ? null : !perluSupply ? z.slLevel : supply ? z.slLevel / supply : null;
    const tp: TpBaris[] = susunTpBaris(z.tp, (lvl) => (perluSupply ? (supply ? lvl / supply : 0) : lvl), z.porsi ?? null);

    let status = "ANTRE";
    let alasan: string | null = null;
    if (!token) { status = "DITOLAK"; alasan = "token tidak ditemukan di DexScreener/DB — tidak bisa dipantau"; }
    else if (perluSupply && !supply) { status = "DITOLAK"; alasan = "level rencana berbasis MC tetapi pasokan (supply) tidak diketahui — konversi MC→harga tidak sah"; }

    // BPg ("Gas" tanpa zona) memakai batas atas tak hingga — SQLite tidak menyimpan Infinity, jadi
    // dipetakan ke angka besar yang aman untuk perbandingan harga.
    const batas = (v: number): number => (Number.isFinite(v) ? v : Number.MAX_SAFE_INTEGER);
    const fib = labelFibZona(token, hargaBawah, hargaAtas);
    const r = db().prepare(
      `INSERT OR IGNORE INTO badi_plan (pada_pesan, pada_terima, pada_antre, latensi_ms, msg_id, kanal, pengirim,
         sumber, ca, chain, token_id, ticker, varian, basis, supply, sumber_supply, skenario_kode, skenario_nama,
         jenis_skenario, konfirmasi_close, sl_berbasis_close, konfluensi_fib,
         zona_bawah, zona_atas, zona_tunggal, harga_bawah, harga_atas, sl_level, sl_harga, tp_json, sumber_tp_sl,
         invalidasi, instruksi, status, alasan, versi_aturan, versi_parser)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'call_grade_a', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      c.padaPesan, c.padaTerima, Date.now(), Date.now() - c.padaPesan, c.msgId, c.kanal, c.pengirim,
      ca, chain, token?.id ?? null, kartu?.ticker ?? token?.symbol ?? null, z.varian, z.basis, supply, sumberSupply,
      z.kode, z.nama, z.jenis, z.konfirmasiClose, z.slBerbasisClose ? 1 : 0, fib,
      z.bawah, batas(z.atas), z.tunggal ? 1 : 0, hargaBawah, batas(hargaAtas),
      z.slLevel, slHarga, JSON.stringify(tp), z.sumberTpSl, z.invalidasi,
      c.kalimat.join(" | ").slice(0, 600), status, alasan, versi, VERSI_PARSER_BP,
    );
    if (r.changes === 0) continue; // sudah ada (idempoten)
    const id = Number(r.lastInsertRowid);
    peristiwa(id, status === "ANTRE" ? "antre" : "tolak", { catatan: alasan ?? z.asal });
    if (status !== "ANTRE") { logger.info(`BP DITOLAK ${ca.slice(0, 8)}… (${z.varian}): ${alasan}`); continue; }

    // Rencana ANTRE lama untuk token yang sama pada varian yang sama → digantikan.
    for (const lama of db().prepare("SELECT id FROM badi_plan WHERE ca = ? AND varian = ? AND status = 'ANTRE' AND id <> ?").all(ca, z.varian, id) as Array<{ id: number }>) {
      ubahStatus(lama.id, "BATAL", `digantikan rencana baru #${id}`);
      peristiwa(lama.id, "ganti", { catatan: `digantikan #${id}` });
    }
    kirimKartuAntre(db().prepare("SELECT * FROM badi_plan WHERE id = ?").get(id) as BarisPlan, z);
  }
  c.sudahAntre = true;
  kvSetJson(kunciCall(ca), c);
}

/** Kartu bot TRADING PLAN menyusul SESUDAH rencana antre → lengkapi TP/SL yang tadinya bawaan grup. */
function lengkapiDariKartu(pl: PlanBadi, p: PesanBp): void {
  if (!pl.ca || !pl.dalam) return;
  const baris = db().prepare("SELECT * FROM badi_plan WHERE ca = ? AND varian = ? AND status = 'ANTRE'").get(pl.ca, KODE_BP) as BarisPlan | undefined;
  if (!baris || baris.sumber_tp_sl === "plan" || pl.sumberTpSl !== "plan") return;
  const supply = baris.supply;
  if (baris.basis === "mc" && !supply) return;
  const bagi = (v: number): number => (baris.basis === "mc" && supply ? v / supply : v);
  const slLevel = pl.dalam.sl?.mc ?? pl.dalam.sl?.harga ?? null;
  const tpLevel = pl.dalam.tp.map((t) => (t.mc ?? t.harga)!).filter((v) => v > 0);
  const porsiKartu = tpLevel.length === pl.dalam.tp.length ? porsiDariSkenario(pl.dalam) : null;
  const tp: TpBaris[] = susunTpBaris(tpLevel, bagi, porsiKartu);
  db().prepare("UPDATE badi_plan SET sl_level = ?, sl_harga = ?, tp_json = ?, sumber_tp_sl = 'plan' WHERE id = ?")
    .run(slLevel, slLevel === null ? null : bagi(slLevel), JSON.stringify(tp), baris.id);
  peristiwa(baris.id, "ganti", { catatan: `TP/SL dilengkapi kartu TRADING PLAN msg ${p.msgId}` });
  logger.info(`BP #${baris.id}: TP/SL dilengkapi dari kartu TRADING PLAN (sebelumnya bawaan grup)`);
}

function batalkanUntuk(ca: string[], ticker: string | null, alasan: string): void {
  const baris: BarisPlan[] = [];
  for (const c of ca) baris.push(...(db().prepare("SELECT * FROM badi_plan WHERE ca = ? AND status = 'ANTRE'").all(c) as BarisPlan[]));
  if (baris.length === 0 && ticker) baris.push(...(db().prepare("SELECT * FROM badi_plan WHERE ticker = ? AND status = 'ANTRE'").all(ticker) as BarisPlan[]));
  for (const b of baris) {
    ubahStatus(b.id, "BATAL", alasan);
    peristiwa(b.id, "batal", { catatan: alasan });
    const t = `⚪ BP BATAL: $${b.ticker ?? "?"} (${b.varian}) — ${alasan}\n<code>${b.ca}</code>`;
    notify(t); notifySinyal(t);
  }
}

// ---------------------------------------------------------------------------
// 6. PEMANTAU (job `bp`)
// ---------------------------------------------------------------------------

/**
 * LABEL fib untuk zona rencana. Murni label: `support.ts` sengaja TIDAK memasukkan fib ke skor/ambang
 * mana pun (eksperimen TS/KAWANAN7/DIPLIQ yang sudah beku memakai skor itu). Kalau bar tidak cukup,
 * hasilnya null — dan tidak ada yang berubah.
 */
function labelFibZona(token: TokenRow | null, hargaBawah: number, hargaAtas: number): string | null {
  const cfg = getConfig().badiPlan;
  if (!token || !(hargaBawah > 0) || !cfg.fibLabel) return null;
  try {
    const now = Date.now();
    const bar = db().prepare(
      "SELECT ts, price_usd harga FROM token_snapshots WHERE token_id = ? AND ts >= ? AND ts <= ? AND price_usd > 0 ORDER BY ts",
    ).all(token.id, now - cfg.fibJendelaJam * 3_600_000, now) as Array<{ ts: number; harga: number }>;
    const imp = impulsTerakhir(bar, now);
    if (!imp) return null;
    return konfluensiFib(hargaBawah, Number.isFinite(hargaAtas) ? hargaAtas : hargaBawah, levelFibonacci(imp.low, imp.high), cfg.fibTolPct);
  } catch { return null; }
}

const TF_MENIT: Record<string, number> = { "1m": 1, "5m": 5, "15m": 15, "1h": 60 };

/**
 * Syarat konfirmasi MEREKA ("candle 15m close tetap di atas $27K") diperiksa pada candle yang SUDAH
 * TUTUP. Nilai balik: true = terpenuhi · false = belum · null = tidak bisa diverifikasi (candle kosong).
 * `null` sengaja TIDAK memblokir: ini syarat mereka, bukan gerbang kita — memblokir pada data hilang
 * akan membuat sinyal mereka tidak pernah tereksekusi. Kartu menyebut bahwa syaratnya tak terverifikasi.
 */
async function konfirmasiCandle(b: BarisPlan): Promise<boolean | null> {
  const cfg = getConfig().badiPlan;
  if (b.konfirmasi_close === null || !cfg.konfirmasiCandle) return true;
  const level = b.basis === "mc" ? (b.supply ? b.konfirmasi_close / b.supply : null) : b.konfirmasi_close;
  if (level === null) return null;
  try {
    const tfMs = (TF_MENIT[cfg.tfKonfirmasi] ?? 15) * 60_000;
    const candles = await fetchKlineOpen(b.chain as Chain, b.ca, cfg.tfKonfirmasi as never, 4, 0);
    const tutup = candles.filter((c) => c.ts * 1000 + tfMs <= Date.now() && c.close > 0);
    const t = tutup[tutup.length - 1];
    return t ? t.close >= level : null;
  } catch { return null; }
}

const fmt = (n: number): string => (n >= 1000 ? `$${Math.round(n / 1000)}k` : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toPrecision(3)}`);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function kirimKartuAntre(b: BarisPlan, z: ZonaTerpilih): void {
  const tp = JSON.parse(b.tp_json) as TpBaris[];
  const baris = [
    `📋 <b>BP ANTRE</b> — $${esc(b.ticker ?? "?")} (${b.varian}${b.varian === KODE_BP ? "" : ", paper saja"})`,
    `Zona ${b.zona_tunggal ? `${fmt(b.zona_bawah)} (level tunggal)` : `${fmt(b.zona_bawah)}–${fmt(b.zona_atas)}`}${b.basis === "mc" ? " MC" : ""} · asal: ${esc(z.asal)}`,
    tp.length ? teksTpKartu(tp, fmt) : "TP: belum ada di rencana",
    b.sl_level !== null ? `SL ${fmt(b.sl_level)}${tp[0]?.softSlLevel ? ` (Hard SL; Soft SL mereka ${fmt(tp[0].softSlLevel)} = label, tidak dieksekusi)` : ""}` : `SL: belum ada di rencana`,
    b.sumber_tp_sl === "bawaan_grup"
      ? `⚠️ TP/SL <b>BUKAN dari rencana mereka</b> — dipakai kebiasaan grup (TP +${BAWAAN_GRUP.tpKaliPct} % jual ${Math.round(BAWAAN_GRUP.tpPorsi * 100)} %, moonbag ${Math.round(BAWAAN_GRUP.moonbagPorsi * 100)} %, CL −${BAWAAN_GRUP.slPct} %).`
      : `TP/SL dari rencana mereka apa adanya.`,
    b.konfirmasi_close !== null ? `Syarat mereka: candle ${getConfig().badiPlan.tfKonfirmasi} close di atas ${fmt(b.konfirmasi_close)}` : "",
    b.konfluensi_fib ? `📐 Zona berimpit ${esc(b.konfluensi_fib)} (label saja, tidak mengubah keputusan)` : "",
    b.instruksi ? `Instruksi: ${esc(b.instruksi.slice(0, 200))}` : "",
    `<code>${esc(b.ca)}</code>`,
  ].filter(Boolean);
  const t = baris.join("\n");
  notify(t); notifySinyal(t);
}

const antre = (): BarisPlan[] => db().prepare("SELECT * FROM badi_plan WHERE status = 'ANTRE' ORDER BY pada_antre").all() as BarisPlan[];

export const posisiBp = (): PositionRow[] =>
  listOpenPositions().filter((p) => {
    const v = kvGet(`varian_posisi_${p.id}`) ?? "";
    return v === KODE_BP || v === KODE_BPA || v === KODE_BPG;
  });

/** Rem BP: rugi live kumulatif / harian melewati batas → `badiPlan.live` dimatikan otomatis. */
export function remBp(now = Date.now()): string | null {
  const cfg = getConfig().badiPlan;
  if (!cfg.live) return null;
  const d = db();
  const total = (d.prepare("SELECT COALESCE(SUM(pnl_usd), 0) pnl FROM live_positions WHERE varian = ? AND status = 'CLOSED'").get(KODE_BP) as { pnl: number }).pnl;
  const harian = (d.prepare("SELECT COALESCE(SUM(pnl_usd), 0) pnl FROM live_positions WHERE varian = ? AND status = 'CLOSED' AND closed_at >= ?").get(KODE_BP, now - 86_400_000) as { pnl: number }).pnl;
  const kena = total <= -cfg.remRugiTotalUsd ? `rugi live BP kumulatif $${(-total).toFixed(2)} ≥ $${cfg.remRugiTotalUsd}`
    : harian <= -cfg.remRugiHarianUsd ? `rugi live BP 24 jam $${(-harian).toFixed(2)} ≥ $${cfg.remRugiHarianUsd}` : null;
  if (!kena) return null;
  matikanLiveBp(kena);
  return kena;
}

/** Matikan saklar live BP (config) — pola yang sama dengan `hentikanLive`. */
export function matikanLiveBp(alasan: string): void {
  const c = getConfig();
  if (!c.badiPlan.live) return;
  c.badiPlan.live = false;
  // import dinamis dihindari: saveConfig sudah dipakai modul lain di proses yang sama
  void import("../config.js").then((m) => m.saveConfig(c));
  const t = `⛔ <b>REM BP</b>: ${esc(alasan)}. Saklar <code>badiPlan.live</code> DIMATIKAN otomatis; paper tetap jalan. Nyalakan lagi hanya setelah ditinjau.`;
  notify(t); notifySinyal(t);
  logger.warn(`BP: live dimatikan — ${alasan}`);
}

/**
 * Tick pemantau. Ringan dengan sengaja: hanya rencana ANTRE, satu panggilan DexScreener untuk semua
 * tokennya sekaligus, dan `hargaIndependen` baru dipakai pada detik pengisian.
 */
export async function bpTick(): Promise<void> {
  const cfg = getConfig().badiPlan;
  if (!cfg.aktif) return;
  const now = Date.now();
  // Pemulihan restart (PM-02): baris MENGISI yatim (proses lama berhenti sebelum menutup status) —
  // direkonsiliasi di sini, bukan startup terpisah, supaya tertangkap ≤ 1 interval `bp` sesudah proses baru mulai.
  pulihkanMengisiBasi(now);
  const semua = antre();
  if (semua.length === 0) return;

  // kedaluwarsa dulu (tanpa jaringan)
  const hidup: BarisPlan[] = [];
  for (const b of semua) {
    if (now - b.pada_pesan > cfg.kedaluwarsaJam * 3_600_000) {
      ubahStatus(b.id, "KEDALUWARSA", `lewat ${cfg.kedaluwarsaJam} jam tanpa tersentuh`);
      peristiwa(b.id, "kedaluwarsa", {});
      const t = `⚪ BP KEDALUWARSA: $${esc(b.ticker ?? "?")} (${b.varian}) — zona tidak tersentuh dalam ${cfg.kedaluwarsaJam} jam.\n<code>${esc(b.ca)}</code>`;
      notify(t); notifySinyal(t);
    } else hidup.push(b);
  }
  if (hidup.length === 0) return;
  remBp(now);

  const dipantau = hidup.slice(0, cfg.maksPantau);
  const alamat = [...new Set(dipantau.map((b) => b.ca))];
  const harga = new Map<string, number>();
  try {
    for (const pair of await fetchPairsForTokens(cfg.chain as Chain, alamat)) {
      const t = upsertToken({ ...pair, source: undefined });
      if (t.price_usd && t.price_usd > 0) harga.set(t.address.toLowerCase(), t.price_usd);
    }
  } catch (err) {
    logger.debug({ err: String(err) }, "BP: ambil harga gagal");
    return;
  }

  for (const b of dipantau) {
    const h = harga.get(b.ca.toLowerCase());
    if (h === undefined) continue;
    const mc = b.supply ? h * b.supply : null;
    try { await periksaSatu(b, h, mc, now); } catch (err) { logger.warn({ err: String(err), plan: b.id }, "BP: periksa rencana gagal"); }
  }
}

/** Satu rencana ANTRE terhadap satu harga. Semua keputusan ber-timestamp lewat `badi_plan_peristiwa`. */
async function periksaSatu(b: BarisPlan, h: number, mc: number | null, now: number): Promise<void> {
  const cfg = getConfig().badiPlan;

  // (a) SL rencana tertembus SEBELUM terisi → rencana batal, jangan tangkap pisau jatuh.
  if (b.sl_harga !== null && h < b.sl_harga) {
    ubahStatus(b.id, "BATAL", `harga ${h.toPrecision(3)} di bawah SL rencana ${b.sl_harga.toPrecision(3)} sebelum sempat terisi`);
    peristiwa(b.id, "batal", { harga: h, mc, catatan: "SL rencana tertembus sebelum isi" });
    const t = `⚪ BP BATAL: $${esc(b.ticker ?? "?")} (${b.varian}) — turun ke bawah SL rencana ${fmt(b.sl_level ?? b.sl_harga)} sebelum zona terisi.\n<code>${esc(b.ca)}</code>`;
    notify(t); notifySinyal(t);
    return;
  }
  // (b) menembus BAWAH zona tanpa pernah terisi (gap) → jangan dikejar, tetap antre menunggu harga kembali.
  if (h < b.harga_bawah) {
    const sudah = kvGet(`bp_gap_${b.id}`);
    if (!sudah) { kvSet(`bp_gap_${b.id}`, String(now)); peristiwa(b.id, "gap_bawah", { harga: h, mc, catatan: "harga menembus bawah zona tanpa terisi" }); }
    return;
  }
  // (c) di atas zona → belum waktunya.
  if (h > b.harga_atas) return;

  // (d) di DALAM zona. BPg (Gas tanpa zona) memakai harga apa adanya.
  peristiwa(b.id, "sentuh_zona", { harga: h, mc });

  // LAST LOOK sebelum membuka: umpan DexScreener bisa rusak (penjaga harga). Hanya di detik pengisian.
  const token = b.token_id ? getTokenById(b.token_id) : null;
  if (!token) { ubahStatus(b.id, "DITOLAK", "baris token hilang"); peristiwa(b.id, "tolak", { catatan: "baris token hilang" }); return; }
  const src = await hargaIndependen(token);
  if (src && src.harga > 0 && Math.abs(Math.log(src.harga / h)) >= Math.log(cfg.tolakBedaHargaKali)) {
    peristiwa(b.id, "gap_bawah", { harga: h, catatan: `last look ${src.nama} ${src.harga.toPrecision(3)} vs umpan ${h.toPrecision(3)} — isi ditunda` });
    logger.info(`BP #${b.id}: isi ditunda, ${src.nama} ${src.harga.toPrecision(3)} bertentangan dengan umpan ${h.toPrecision(3)}`);
    return;
  }
  const hargaPemicu = src && src.harga > 0 ? src.harga : h;
  if (b.varian !== KODE_BPG && hargaPemicu > b.harga_atas * (1 + cfg.toleransiZonaPct / 100)) return;

  // Satu posisi per token (lintas varian BP*): rencana lain untuk token yang sama menunggu.
  if (posisiBp().some((p) => p.token_id === token.id)) return;
  const terbukaVarian = posisiBp().filter((p) => (kvGet(`varian_posisi_${p.id}`) ?? "") === b.varian).length;
  if (terbukaVarian >= cfg.maksPosisi) return;

  // Syarat konfirmasi MEREKA ("candle 15m close di atas $X") — bukan gerbang tambahan kita.
  const kf = await konfirmasiCandle(b);
  if (kf === false) {
    peristiwa(b.id, "sentuh_zona", { harga: hargaPemicu, mc, catatan: `syarat mereka belum terpenuhi: candle ${cfg.tfKonfirmasi} belum tutup di atas ${fmt(b.konfirmasi_close ?? 0)}` });
    return;
  }
  await isiRencana(b, token, hargaPemicu, mc, kf === null);
}

// ---------------------------------------------------------------------------
// 7. PENGISIAN
// ---------------------------------------------------------------------------

/**
 * Rencana dagang untuk posisi BP. TP & SL rencana MEREKA (level absolut) diubah menjadi persen terhadap
 * `hargaPemicu` supaya pemantau posisi baku dan order cadangan GMGN memakai angka yang sama; sesudah
 * posisi terbuka, `sl_price` ditimpa dengan HARGA SL RENCANA yang sebenarnya, jadi SL paper persis di
 * level mereka. Selisih pemicu vs isi tercatat (`harga_pemicu` & `harga_isi`) supaya bisa diaudit.
 * TIDAK ada time-stop buatan kita (perintah pemilik): `uji_posisi_<id>` tidak diisi — KECUALI (BP-2) rencana menulis
 * "SL ke breakeven sesudah TP<n>": `isiRencana` mengisinya HANYA untuk trailingSetelahTp/lantai impas, dengan time-stop dimatikan.
 */
export function rencanaBp(b: BarisPlan, hargaPemicu: number, modal: number, kini: number): TradePlan {
  const cfg = getConfig().badiPlan;
  const tp = JSON.parse(b.tp_json) as TpBaris[];
  const pakaiBawaan = tp.length === 0 || b.sl_harga === null;
  const tps = tp.length > 0
    ? tp.map((t) => ({ naikPct: Math.max(1, (t.harga / hargaPemicu - 1) * 100), jualPorsi: t.porsiJual }))
    : [{ naikPct: BAWAAN_GRUP.tpKaliPct, jualPorsi: BAWAAN_GRUP.tpPorsi }];
  const slPct = b.sl_harga !== null
    ? Math.min(95, Math.max(1, (1 - b.sl_harga / hargaPemicu) * 100))
    : BAWAAN_GRUP.slPct;
  return {
    capitalUsd: modal,
    rungs: [{ label: `UJI_${b.varian}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
    slPct,
    slStrukturalPrice: b.sl_harga,
    tps,
    // Moonbag: rencana mereka tidak pernah mengatur sisa sesudah TP terakhir. Trailing di sini ANGKA KAMI
    // (badiPlan.trailingMoonbagPct), bukan angka mereka — disebut apa adanya di kartu & RANCANGAN-BP.md.
    trailingPct: cfg.trailingMoonbagPct > 0 ? cfg.trailingMoonbagPct : null,
    expiresAtMs: kini + cfg.kedaluwarsaJam * 3_600_000,
    hargaSaatRencana: hargaPemicu,
    catatan: [
      `Varian ${b.varian} (BP "Badi Plan", perintah pemilik 18 Sep 2026): mengikuti call grup MEMEBADI. ` +
      `Zona ${b.zona_tunggal ? fmt(b.zona_bawah) : `${fmt(b.zona_bawah)}–${fmt(b.zona_atas)}`}${b.basis === "mc" ? " MC" : ""} ` +
      `(skenario "${b.skenario_kode ?? "-"}" ${b.skenario_nama ?? ""}). ` +
      (pakaiBawaan
        ? `TP/SL BUKAN dari rencana mereka — kebiasaan grup TP +${BAWAAN_GRUP.tpKaliPct} % jual ${Math.round(BAWAAN_GRUP.tpPorsi * 100)} %, moonbag ${Math.round(BAWAAN_GRUP.moonbagPorsi * 100)} %, CL −${BAWAAN_GRUP.slPct} %.`
        : `TP/SL dari rencana mereka apa adanya (SL ${fmt(b.sl_level ?? 0)}, TP ${tp.map((t) => fmt(t.level)).join("/")}). ` +
          (porsiDariRencana(tp)
            ? `Porsi DARI RENCANA (BP-2, persen kuantitas awal): ${tp.map((t) => Math.round((t.porsiAwal ?? 0) * 100)).join("/")} %, runner ${Math.round(Math.max(0, 1 - tp.reduce((a, t) => a + (t.porsiAwal ?? 0), 0)) * 100)} %${tp[0]?.runnerBeSetelahTp ? `, SL runner → breakeven sesudah TP${tp[0].runnerBeSetelahTp}` : ""}.`
            : `Porsi bawaan (rencana tidak menulis porsi).`)) +
      ` Tanpa time-stop buatan kita. ${b.varian === KODE_BP ? "Boleh dicerminkan live bila saklar badiPlan.live + gmgnTrade hidup." : "PAPER saja, tidak pernah live."}`,
    ],
  };
}

/**
 * Cari posisi paper yang MUNGKIN sudah terbuka untuk rencana ini walau `isiRencana` tidak sempat
 * mengonfirmasinya (exception sesudah efek, atau proses berhenti di tengah). Cocok bila: token & varian
 * (kolom `varian_posisi_<id>`) sama DENGAN baris rencana, posisi dibuka pada/sesudah `sejak` (saat klaim),
 * dan posisi itu belum ditautkan ke rencana badi_plan MANA PUN (satu posisi hanya boleh jadi hasil SATU
 * rencana — mencegah rekonsiliasi menautkan posisi yang sebenarnya milik call lain untuk token yang sama).
 */
function cariPosisiRekonsiliasi(b: BarisPlan, sejak: number): PositionRow[] {
  if (!b.token_id) return [];
  const dipakai = new Set(
    (db().prepare("SELECT position_id FROM badi_plan WHERE position_id IS NOT NULL AND id <> ?").all(b.id) as Array<{ position_id: number }>)
      .map((r) => r.position_id),
  );
  return (db().prepare("SELECT * FROM positions WHERE token_id = ? AND opened_at >= ? ORDER BY opened_at").all(b.token_id, sejak) as PositionRow[])
    .filter((p) => (kvGet(`varian_posisi_${p.id}`) ?? "") === b.varian && !dipakai.has(p.id));
}

/**
 * Status baris sesudah klaim TIDAK BISA dipastikan (bukaPosisiUji melempar, atau baris MENGISI ditemukan
 * yatim saat start/tick berikutnya). `!pos` bukan bukti "belum terjadi apa-apa" — REKONSILIASI dulu:
 *   • tepat satu posisi kandidat ditemukan → tautkan, tandai TERISI, JANGAN antre ulang (mencegah beli ganda
 *     seperti insiden DOG 18 Sep — pengisian yang sebenarnya sudah berhasil tidak boleh dicoba lagi).
 *   • nol atau lebih dari satu kandidat (ambigu) → status baru `PERLU_CEK`, TIDAK diantre ulang otomatis,
 *     kartu peringatan ke pemilik untuk tinjauan manual.
 * Semua tulisan dijaga `WHERE status = 'MENGISI'` supaya pemanggil LAMA yang selesai belakangan (sesudah
 * pemanggil/rekonsiliasi lain sudah memutuskan) tidak bisa menimpa keputusan yang lebih baru.
 */
export function rekonsiliasiSetelahKlaim(b: BarisPlan, sejak: number, alasan: string): void {
  const kandidat = cariPosisiRekonsiliasi(b, sejak);
  if (kandidat.length === 1) {
    const pos = kandidat[0]!;
    const hargaIsi = pos.avg_entry_price && pos.avg_entry_price > 0 ? pos.avg_entry_price : null;
    const mcIsi = b.supply && hargaIsi ? hargaIsi * b.supply : null;
    const r = db().prepare(
      "UPDATE badi_plan SET status = 'TERISI', position_id = ?, harga_isi = COALESCE(harga_isi, ?), mc_isi = COALESCE(mc_isi, ?), pada_isi = ? WHERE id = ? AND status = 'MENGISI'",
    ).run(pos.id, hargaIsi, mcIsi, Date.now(), b.id);
    if (r.changes === 0) return; // sudah diputuskan pemanggil/rekonsiliasi lain — jangan menimpa
    peristiwa(b.id, "rekonsiliasi", { harga: hargaIsi, mc: mcIsi, catatan: `${alasan} — posisi #${pos.id} ditemukan & ditautkan (tidak diantre ulang)` });
    logger.warn(`BP #${b.id}: rekonsiliasi menautkan posisi #${pos.id} (${alasan})`);
    const t = `⚠️ <b>BP REKONSILIASI</b>: $${esc(b.ticker ?? "?")} (${b.varian}) — kesalahan saat mengisi (${esc(alasan.slice(0, 160))}), tetapi posisi #${pos.id} SUDAH terbuka. Ditautkan, TIDAK dibeli ulang.\n<code>${esc(b.ca)}</code>`;
    notify(t); notifySinyal(t);
    return;
  }
  const detail = kandidat.length > 1
    ? `${alasan} — ${kandidat.length} posisi kandidat ditemukan (ambigu: ${kandidat.map((p) => p.id).join(",")})`
    : `${alasan} — tidak ditemukan posisi cocok`;
  const r = db().prepare("UPDATE badi_plan SET status = 'PERLU_CEK', alasan = ? WHERE id = ? AND status = 'MENGISI'").run(detail, b.id);
  if (r.changes === 0) return; // sudah diputuskan pemanggil/rekonsiliasi lain
  peristiwa(b.id, "perlu_cek", { catatan: detail });
  logger.error(`BP #${b.id}: PERLU_CEK — ${detail}`);
  const t = `🔴 <b>BP PERLU_CEK</b>: $${esc(b.ticker ?? "?")} (${b.varian}) — status tak bisa dipastikan (${esc(alasan.slice(0, 160))}). TIDAK diantre ulang otomatis — tinjau manual sebelum melanjutkan.\n<code>${esc(b.ca)}</code>`;
  notify(t); notifySinyal(t);
}

/**
 * Baris MENGISI yang lebih tua dari `MENGISI_BASI_MENIT` menit dianggap yatim: proses yang mengklaimnya
 * kemungkinan berhenti (restart/crash) sebelum sempat mengonfirmasi hasil. Direkonsiliasi dengan cara yang
 * SAMA seperti kegagalan di tengah `isiRencana` — bukan otomatis dikembalikan ke ANTRE (itulah pola bug DOG).
 * Dipanggil dari `bpTick` sendiri (bukan hook startup terpisah) supaya baris yatim tertangkap dalam satu
 * interval `badiPlan.intervalDetik` sesudah proses baru mulai, tanpa perlu menyentuh index.ts.
 */
const MENGISI_BASI_MENIT = 3;
export function pulihkanMengisiBasi(now: number): void {
  const basi = db().prepare(
    "SELECT * FROM badi_plan WHERE status = 'MENGISI' AND ? - COALESCE(pada_klaim, pada_antre) > ?",
  ).all(now, MENGISI_BASI_MENIT * MENIT) as BarisPlan[];
  for (const b of basi) {
    rekonsiliasiSetelahKlaim(b, b.pada_klaim ?? b.pada_antre, `baris MENGISI basi >${MENGISI_BASI_MENIT} mnt (proses lama kemungkinan berhenti sebelum menutup status)`);
  }
}

export async function isiRencana(b: BarisPlan, token: TokenRow, hargaPemicu: number, mc: number | null, syaratTakTerverifikasi = false): Promise<void> {
  const cfg = getConfig().badiPlan;
  // KLAIM ATOMIK (insiden 18 Sep 23:25 WIB): watchdog melepas tick "bp" yang menggantung 135 dtk, tick baru jalan,
  // lalu KEDUANYA mengisi rencana DOG yang sama → dua posisi (#5043 & #5044). Hanya satu pemanggil yang boleh
  // memindahkan ANTRE → MENGISI; yang kalah berhenti di sini, sebelum ada efek samping (posisi paper / cermin live).
  const tsKlaim = Date.now();
  const klaim = db().prepare("UPDATE badi_plan SET status = 'MENGISI', pada_klaim = ? WHERE id = ? AND status = 'ANTRE'").run(tsKlaim, b.id);
  if (klaim.changes !== 1) { logger.warn(`BP #${b.id}: pengisian ganda dicegah (rencana sudah diklaim tick lain)`); return; }
  const buka = bukaPosisiUjiPakai ?? bukaPosisiUji;
  let pos: Awaited<ReturnType<typeof bukaPosisiUji>> = null;
  let gagal: unknown = null;
  try {
    pos = await buka(token, rencanaBp(b, hargaPemicu, cfg.modalUsd, Date.now()), b.varian);
  } catch (err) {
    gagal = err;
  }
  if (!pos) {
    if (!gagal) {
      // bukaPosisiUji MENOLAK BERSIH (mengembalikan null, tidak melempar) — tidak ada efek samping (tidak ada
      // posisi/kv ditulis), aman dikembalikan ke ANTRE supaya rencana bisa dicoba lagi tick berikutnya.
      db().prepare("UPDATE badi_plan SET status = 'ANTRE' WHERE id = ? AND status = 'MENGISI'").run(b.id);
      peristiwa(b.id, "tolak", { harga: hargaPemicu, mc, catatan: "bukaPosisiUji menolak (harga tidak segar / penjaga harga / pajak)" });
      return;
    }
    // MELEMPAR sesudah klaim: `!pos` di sini BUKAN bukti "belum terjadi apa-apa" — bukaPosisiUji menulis
    // posisi (insertPosition) & tag varian SEGERA di awal bukaPosisi(), sebelum langkah-langkah sesudahnya
    // (jejak fidelitas dsb.) yang bisa saja melempar. Rekonsiliasi dulu — jangan antre ulang buta.
    logger.warn({ err: String(gagal) }, `BP #${b.id}: bukaPosisiUji melempar sesudah klaim — mengecek apakah posisi sudah terbentuk sebelum memutuskan`);
    rekonsiliasiSetelahKlaim(b, tsKlaim, `bukaPosisiUji melempar sesudah klaim: ${String(gagal)}`);
    return;
  }
  // SL paper persis di level rencana mereka (bukan hasil pembulatan persen terhadap harga pemicu).
  if (b.sl_harga !== null && b.sl_harga > 0) updatePositionSl(pos.id, b.sl_harga);
  // BP-2: rencana menulis "trail SL ke breakeven after TP<n>" → trailing + lantai IMPAS baru aktif sesudah TP ke-n (sebelum itu
  // hanya Hard SL, persis rencana mereka). TANPA time-stop: timeStopMenit tak terhingga & minNaikPct −∞ (perintah pemilik BP-1 tetap).
  const beSetelah = (JSON.parse(b.tp_json) as TpBaris[])[0]?.runnerBeSetelahTp ?? null;
  if (beSetelah !== null && beSetelah > 0) kvSetJson(`uji_posisi_${pos.id}`, { kode: b.varian, timeStopMenit: 1e9, minNaikPct: -1e9, trailingSetelahTp: beSetelah, lantaiProfitPct: 0 });
  const hargaIsi = pos.avg_entry_price && pos.avg_entry_price > 0 ? pos.avg_entry_price : hargaPemicu;
  const mcIsi = b.supply ? hargaIsi * b.supply : null;
  // Dijaga `AND status = 'MENGISI'` seperti tulisan lain sesudah klaim: pemanggil ini pemilik sah klaim
  // (baris ini sendiri yang lolos UPDATE atomik di atas), tapi bila sebuah rekonsiliasi basi (>3 mnt) entah
  // bagaimana sempat menyusul lebih dulu (kelambatan ekstrem), tulisan itu tidak boleh ditimpa dua kali.
  const tulisTerisi = db().prepare("UPDATE badi_plan SET status = 'TERISI', position_id = ?, harga_pemicu = ?, harga_isi = ?, mc_isi = ?, pada_isi = ? WHERE id = ? AND status = 'MENGISI'")
    .run(pos.id, hargaPemicu, hargaIsi, mcIsi, Date.now(), b.id);
  if (tulisTerisi.changes === 0) { logger.warn(`BP #${b.id}: sudah diputuskan rekonsiliasi lain sebelum sempat menutup TERISI (posisi #${pos.id} tetap terbuka, tidak dibeli ulang)`); return; }
  peristiwa(b.id, "isi", { harga: hargaIsi, mc: mcIsi, catatan: `posisi paper #${pos.id}` });

  const tp = JSON.parse(b.tp_json) as TpBaris[];
  const slip = ((hargaIsi / hargaPemicu - 1) * 100);
  const live = cfg.live && b.varian === KODE_BP;
  const t = [
    `🟢 <b>BP MASUK</b> — $${esc(token.symbol ?? b.ticker ?? "?")} (${b.varian}, ${live ? "paper + LIVE" : "PAPER"})`,
    `Isi ${hargaIsi.toPrecision(4)}${mcIsi ? ` · MC ${fmt(mcIsi)}` : ""} · pemicu ${hargaPemicu.toPrecision(4)} (selisih ${slip >= 0 ? "+" : ""}${slip.toFixed(1)} %)`,
    `Zona rencana ${b.zona_tunggal ? fmt(b.zona_bawah) : `${fmt(b.zona_bawah)}–${fmt(b.zona_atas)}`}${b.basis === "mc" ? " MC" : ""} · modal $${cfg.modalUsd}`,
    tp.length ? teksTpKartu(tp, fmt) : "",
    b.sl_level !== null ? `SL ${fmt(b.sl_level)}${tp[0]?.softSlLevel ? ` (Hard SL; Soft SL mereka ${fmt(tp[0].softSlLevel)} = label, tidak dieksekusi)` : ""}` : `SL −${BAWAAN_GRUP.slPct} % (kebiasaan grup)`,
    b.sumber_tp_sl === "bawaan_grup" ? `⚠️ TP/SL <b>bukan dari rencana mereka</b> — kebiasaan grup.` : "",
    syaratTakTerverifikasi ? `⚠️ Syarat candle ${cfg.tfKonfirmasi} rencana mereka TIDAK bisa diverifikasi (data candle kosong) — tetap masuk, dicatat apa adanya.` : "",
    b.sl_berbasis_close ? `ℹ️ Stop rencana mereka berbasis CLOSE candle; SL paper kita berbasis SENTUHAN → kita keluar lebih cepat daripada rencana.` : "",
    b.konfluensi_fib ? `📐 Zona berimpit ${esc(b.konfluensi_fib)} (label saja).` : "",
    b.varian === KODE_BPG ? `⚠️ Call "Gas" tanpa zona: pemilik grup sudah beli lebih dulu, jadi ini PAPER saja — tidak pernah dibeli live.` : "",
    `<code>${esc(b.ca)}</code>`,
  ].filter(Boolean).join("\n");
  notify(t); notifySinyal(t);
  logger.info(`BP #${b.id} TERISI: ${b.varian} $${token.symbol ?? "?"} @ ${hargaIsi.toPrecision(4)} (posisi #${pos.id})`);
}

// ---------------------------------------------------------------------------
// 7b. PERBARUI PORSI RENCANA ANTRE (BP-2) — dipakai alat `src2/alat/bp-perbarui-porsi.ts`
// ---------------------------------------------------------------------------

/**
 * Ganti porsi TP sebuah rencana yang MASIH ANTRE dengan porsi rencana mereka (persen kuantitas AWAL, mis. [30, 30, 25]) dan,
 * bila diminta, "SL runner → breakeven sesudah TP<n>". HANYA baris ANTRE: MENGISI/TERISI/BATAL/… DITOLAK (posisi yang sudah
 * terbuka tidak pernah diubah). Level TP & SL tidak disentuh. UPDATE dijaga `AND status = 'ANTRE'` (aman terhadap tick yang
 * sedang mengklaim). Jumlah porsi wajib sama dengan jumlah TP di baris; total ≤ 100 %.
 */
export function perbaruiPorsiAntre(id: number, porsiPersen: number[], runnerBeSetelahTp: number | null, kering = false): { ok: boolean; pesan: string } {
  const b = db().prepare("SELECT * FROM badi_plan WHERE id = ?").get(id) as BarisPlan | undefined;
  if (!b) return { ok: false, pesan: `rencana #${id} tidak ditemukan` };
  if (b.status !== "ANTRE") return { ok: false, pesan: `rencana #${id} berstatus ${b.status} — hanya baris ANTRE yang boleh diubah (posisi terbuka/terisi TIDAK disentuh)` };
  let tp: TpBaris[];
  try { tp = JSON.parse(b.tp_json) as TpBaris[]; } catch { return { ok: false, pesan: `tp_json rencana #${id} tidak terbaca` }; }
  if (!Array.isArray(tp) || tp.length === 0) return { ok: false, pesan: `rencana #${id} tidak punya TP — porsi tidak bisa dipasang` };
  if (porsiPersen.length !== tp.length) return { ok: false, pesan: `jumlah porsi (${porsiPersen.length}) ≠ jumlah TP di rencana (${tp.length})` };
  if (porsiPersen.some((p) => !Number.isFinite(p) || p <= 0)) return { ok: false, pesan: "porsi wajib angka positif (persen kuantitas awal)" };
  const total = porsiPersen.reduce((a, p) => a + p, 0);
  if (total > 100 + 1e-9) return { ok: false, pesan: `total porsi ${total} % > 100 %` };
  if (runnerBeSetelahTp !== null && (!Number.isInteger(runnerBeSetelahTp) || runnerBeSetelahTp < 1 || runnerBeSetelahTp > tp.length)) return { ok: false, pesan: `--runner-be-setelah wajib 1..${tp.length}` };
  const baru = susunTpBaris(tp.map((t) => t.level), (lvl) => tp.find((t) => t.level === lvl)!.harga, {
    porsiAwal: porsiPersen.map((p) => p / 100), runnerPorsi: Number((1 - total / 100).toFixed(4)),
    runnerBeSetelahTp, softSl: tp[0]?.softSlLevel ?? null,
  });
  const ringkas = (x: TpBaris[]): string => x.map((t, i) => `TP${i + 1} ${fmt(t.level)} dari-sisa ${(t.porsiJual * 100).toFixed(1)} %${typeof t.porsiAwal === "number" ? ` (awal ${Math.round(t.porsiAwal * 100)} %)` : ""}`).join(" · ");
  const pesan = `#${id} $${b.ticker ?? "?"} ${b.varian}: ${ringkas(tp)}  →  ${ringkas(baru)} · runner ${(100 - total).toFixed(0)} %${runnerBeSetelahTp ? ` · SL → breakeven sesudah TP${runnerBeSetelahTp}` : ""}`;
  if (kering) return { ok: true, pesan: `[kering] ${pesan}` };
  const r = db().prepare("UPDATE badi_plan SET tp_json = ? WHERE id = ? AND status = 'ANTRE'").run(JSON.stringify(baru), id);
  if (r.changes !== 1) return { ok: false, pesan: `rencana #${id} berubah status saat diperbarui — TIDAK diubah` };
  peristiwa(id, "ganti", { catatan: `porsi TP diperbarui ke rencana mereka (BP-2): ${porsiPersen.join("/")} % kuantitas awal${runnerBeSetelahTp ? `, BE sesudah TP${runnerBeSetelahTp}` : ""}` });
  return { ok: true, pesan };
}

// ---------------------------------------------------------------------------
// 8. /bp
// ---------------------------------------------------------------------------

export function teksBp(): string {
  const cfg = getConfig().badiPlan;
  const d = db();
  const baris: string[] = [];
  baris.push(`📋 <b>BP — Badi Plan</b> ${cfg.aktif ? "aktif" : "MATI"} · live <b>${cfg.live ? "🟢 HIDUP" : "🔴 mati"}</b> · $${cfg.modalUsd}/posisi · maks ${cfg.maksPosisi} · kedaluwarsa ${cfg.kedaluwarsaJam} j`);
  const st = d.prepare("SELECT status, varian, COUNT(*) n FROM badi_plan GROUP BY status, varian").all() as Array<{ status: string; varian: string; n: number }>;
  baris.push(st.length ? `Rencana: ${st.map((s) => `${s.varian}/${s.status} ${s.n}`).join(" · ")}` : "Belum ada rencana tercatat.");

  const antreList = d.prepare("SELECT * FROM badi_plan WHERE status = 'ANTRE' ORDER BY pada_antre DESC LIMIT 8").all() as BarisPlan[];
  if (antreList.length) {
    baris.push("\n<b>ANTRE</b>");
    for (const b of antreList) {
      baris.push(`• ${b.varian} $${esc(b.ticker ?? "?")} zona ${b.zona_tunggal ? fmt(b.zona_bawah) : `${fmt(b.zona_bawah)}–${fmt(b.zona_atas)}`}${b.basis === "mc" ? " MC" : ""}, SL ${b.sl_level !== null ? fmt(b.sl_level) : "—"}${b.sumber_tp_sl === "bawaan_grup" ? " (TP/SL bawaan grup)" : ""} · ${formatJakarta(b.pada_pesan)}`);
      baris.push(`  <code>${esc(b.ca)}</code>`);
    }
  }
  const terisi = d.prepare("SELECT * FROM badi_plan WHERE status = 'TERISI' ORDER BY pada_isi DESC LIMIT 8").all() as BarisPlan[];
  if (terisi.length) {
    baris.push("\n<b>TERISI</b>");
    for (const b of terisi) {
      const pos = b.position_id ? (d.prepare("SELECT status, avg_entry_price, realized_pnl_usd FROM positions WHERE id = ?").get(b.position_id) as { status: string; avg_entry_price: number | null; realized_pnl_usd: number | null } | undefined) : undefined;
      baris.push(`• ${b.varian} $${esc(b.ticker ?? "?")} isi ${b.harga_isi?.toPrecision(4) ?? "?"}${b.mc_isi ? ` (MC ${fmt(b.mc_isi)})` : ""} · paper #${b.position_id} ${pos?.status ?? "?"} PnL ${pos?.realized_pnl_usd != null ? `$${pos.realized_pnl_usd.toFixed(2)}` : "—"}`);
    }
  }
  // paper vs live dipisah dengan sengaja — PnL paper tidak boleh dibaca sebagai hasil uang nyata
  const lp = d.prepare("SELECT status, COUNT(*) n, COALESCE(SUM(pnl_usd), 0) pnl FROM live_positions WHERE varian IN ('BP') GROUP BY status").all() as Array<{ status: string; n: number; pnl: number }>;
  baris.push(`\n<b>LIVE (uang nyata)</b>: ${lp.length ? lp.map((x) => `${x.status} ${x.n} (PnL $${x.pnl.toFixed(2)})`).join(" · ") : "belum ada posisi live"}`);
  baris.push(`Rem: total −$${cfg.remRugiTotalUsd} / harian −$${cfg.remRugiHarianUsd}. Saklar live dipasang pemilik sendiri: <code>node scripts/pasang-badi-plan.cjs --live=ya</code>, dimatikan dengan <code>--live=tidak</code>.`);
  return baris.join("\n").slice(0, 3900);
}
