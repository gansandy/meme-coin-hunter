// VARIAN PAPER AS — ARC SNIPER (18 Sep 2026). BAYANGAN SAJA: tidak pernah menyentuh live, tidak masuk
// pt.varianGerbang, tidak mengubah gmgnTrade.varianChain.arc.
//
// Dasar: Riset N §3b — satu-satunya sel SAH (tanpa look-ahead) yang positif adalah pool V4/USDC dengan
// likuiditas awal DUA SISI berisi USDC nyata $5–20k: +$9,63/posisi atas 181 posisi, menang 88 %, dua paruh
// waktu positif (+760/+827), jam terbesar hanya 19 % dari untung. Yang bisa dibaca di rantai SEBELUM membeli
// hanya tiga hal: fee pool, alamat hook, dan likuiditas pool — persis itu yang dipakai di sini. Penyaring yang
// tampak lebih manis (ukuran beli pertama, jumlah pembeli unik, ada wallet papan) semuanya BOCOR.
//
// Batas yang dipegang jujur:
//   • Jendela nyata antara ModifyLiquidity dan swap pertama = 2,5–10 dtk pada 149 dari 178 pool sel itu.
//     Job ini berdenyut tiap 60 dtk, jadi LATENSI DETEKSI kita hampir selalu lebih besar dari jendela itu.
//     Setiap kandidat dicatat lengkap di arc_as_kandidat — termasuk yang ditolak karena "sudah ada swap" —
//     supaya penyebutnya terlihat dan pertanyaan "berapa yang bisa kita raih kalau loopnya lebih cepat"
//     bisa dijawab angka, bukan perasaan.
//   • Exit DIBEKUKAN pada baris "+10 dtk" Riset N (SL −40 / TP +200 jual 100 % / hard exit 5 mnt), bukan exit
//     terbaik in-sample sel itu. Semua exit lain diuji ULANG offline dari arc_swap (bt-arc-lahir --dariDb).
//   • Kedalaman USDC dibaca dari state SEBELUM keputusan saja: sqrtPriceX96 Initialize + ModifyLiquidity yang
//     sudah diterima (arc_pool_liq), tidak pernah dari field `liquidity` event Swap.
//   • Harga masuk paper = harga pool saat deteksi + dampak harga beli kita sendiri (x·y=k pada kedalaman NYATA)
//     + fee pool + slippage pelaksana. Dampak harga JUAL kita dicatat di kv jalur, tidak dipaksakan ke tabel
//     tokens (baris token itu dipakai modul lain; menuliskan harga "sesudah jual kita" ke sana = mengarang).
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenByAddress, listOpenPositions, upsertToken } from "../db/repos.js";
import { bukaPosisiUji, manualSell } from "../dagang/posisi.js";
import type { TradePlan } from "../dagang/strategi.js";
import { notifyArc, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { hargaDariSqrt } from "./arcRadar.js";
import { barisPeluncur, nilaiPeluncurPool, tolakPeluncurHitam } from "./arcPeluncur.js";
import {
  ARC_CHAIN_ID, FEE_DINAMIS, hargaIsiAmm, poolArc, rpcArc, uint, wordKe,
} from "./arcSwap.js";

const NOL = "0x0000000000000000000000000000000000000000";
const SLIP_PELAKSANA_PCT = 1.5;
const usdTeks = (n: number | null | undefined): string =>
  n === null || n === undefined || !Number.isFinite(n) ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}jt` : n >= 1000 ? `$${(n / 1000).toFixed(1)}k` : n >= 1 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`;

// ---------------------------------------------------------------------------------------------------------
// Pemicu (murni — diuji tanpa jaringan di src2/alat/uji-arc-swap.ts)
// ---------------------------------------------------------------------------------------------------------
export interface FaktaAs {
  poolId: string;
  usdcNyata: number;      // USDC yang benar-benar dipegang pool pada harga lahir
  kedalamanUsd: number;   // L×√P (untuk dampak harga)
  satuSisi: boolean;
  feePpm: number | null;  // fee statis dari event Initialize
  hook: string | null;
  adaSwap: boolean;       // pool sudah diperdagangkan saat kita mendeteksinya
  /** peluncur pool ini berstatus HITAM di gerbang peluncur (post-mortem NALA) — opsional agar uji lama tetap sah */
  peluncurHitam?: boolean;
  jedaMs: number;         // latensi deteksi: blok ModifyLiquidity → saat keputusan
  hargaAda: boolean;      // harga pool terbaca (sqrt lahir + desimal token) — kalau tidak, tidak ada quote
}

export interface OpsiAs {
  usdcMinUsd: number; usdcMaksUsd: number; feeMaksPct: number; maksJedaDetik: number; hookPutih: string[];
}

/** Semua syarat masuk AS. Urutan sengaja: sebab yang paling sering dulu, supaya penyebutnya mudah dibaca. */
export function pemicuAs(f: FaktaAs, o: OpsiAs): { lolos: boolean; alasan: string } {
  // Gerbang peluncur lebih dulu dari apa pun: satu launchpad memutar ratusan pool yang semuanya lolos syarat teknis.
  if (f.peluncurHitam) return { lolos: false, alasan: "peluncur hitam" };
  if (f.satuSisi) return { lolos: false, alasan: "likuiditas satu sisi" };
  if (f.adaSwap) return { lolos: false, alasan: "sudah ada swap" };
  if (f.jedaMs > o.maksJedaDetik * 1000) return { lolos: false, alasan: `latensi deteksi ${Math.round(f.jedaMs / 1000)} dtk` };
  if (f.feePpm === null) return { lolos: false, alasan: "fee pool belum diketahui" };
  if (f.feePpm === FEE_DINAMIS) return { lolos: false, alasan: "fee dinamis" };
  if (f.feePpm / 10_000 > o.feeMaksPct) return { lolos: false, alasan: `fee ${(f.feePpm / 10_000).toFixed(2)} % > ${o.feeMaksPct} %` };
  if (f.hook && f.hook !== NOL && !o.hookPutih.includes(f.hook)) return { lolos: false, alasan: "ada hook (launchpad)" };
  if (f.usdcNyata < o.usdcMinUsd) return { lolos: false, alasan: `USDC nyata ${usdTeks(f.usdcNyata)} < ${usdTeks(o.usdcMinUsd)}` };
  if (f.usdcNyata > o.usdcMaksUsd) return { lolos: false, alasan: `USDC nyata ${usdTeks(f.usdcNyata)} > ${usdTeks(o.usdcMaksUsd)}` };
  if (!f.hargaAda) return { lolos: false, alasan: "tanpa_quote" }; // state harga belum ada saat tenggat
  return { lolos: true, alasan: `dua sisi ${usdTeks(f.usdcNyata)}, fee ${((f.feePpm ?? 0) / 10_000).toFixed(2)} %, tanpa hook, belum ada swap` };
}

// ---------------------------------------------------------------------------------------------------------
// Tick
// ---------------------------------------------------------------------------------------------------------
export interface KonteksAs {
  top: number; kini: number; poolLiqBaru: Set<string>; poolSwapBaru: Set<string>; waktuBlok: (b: number) => number;
}

export interface MasukAs {
  poolId: string; token: string; blokLiq: number; blokDeteksi: number; jedaMs: number;
  usdcNyata: number; kedalamanUsd: number; feePpm: number | null; hook: string | null;
  spot: number; hargaMasuk: number; modal: number; quoteAset: string | null; chainId: number;
}

export async function asTick(k: KonteksAs): Promise<string> {
  const c = getConfig().as;
  if (!c.aktif) return "";
  const db = getDb();
  let nKandidat = 0, nLolos = 0;
  const alasanHitung = new Map<string, number>();

  for (const poolId of k.poolLiqBaru) {
    try {
      const f = faktaPool(poolId, k);
      if (!f) continue;
      // Pool yang sama tidak dinilai dua kali (kandidat disimpan dengan kunci pool+blok likuiditas pertama)
      if (db.prepare("SELECT 1 FROM arc_as_kandidat WHERE pool_id = ?").get(poolId)) continue;
      nKandidat++;
      const p = pemicuAs(f.fakta, {
        usdcMinUsd: c.usdcMinUsd, usdcMaksUsd: c.usdcMaksUsd, feeMaksPct: c.feeMaksPct,
        maksJedaDetik: c.maksJedaDetik, hookPutih: c.hookPutih.map((x) => x.toLowerCase()),
      });
      alasanHitung.set(p.alasan, (alasanHitung.get(p.alasan) ?? 0) + 1);
      let posisi: number[] = [];
      if (p.lolos) {
        const kuota = periksaKuota(c);
        if (kuota) { alasanHitung.set(kuota, (alasanHitung.get(kuota) ?? 0) + 1); }
        else { posisi = await bukaAs(f, k); nLolos++; }
      }
      db.prepare(
        `INSERT OR REPLACE INTO arc_as_kandidat (pool_id, blok_liq, pada, jeda_ms, usdc_nyata, kedalaman_usd, fee_ppm, hook, quote_aset, satu_sisi, ada_swap, lolos, alasan, posisi_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(poolId, f.blokLiq, k.kini, f.fakta.jedaMs, f.fakta.usdcNyata, f.fakta.kedalamanUsd, f.fakta.feePpm,
        f.fakta.hook, f.quoteAset, f.fakta.satuSisi ? 1 : 0, f.fakta.adaSwap ? 1 : 0,
        posisi.length ? 1 : 0, posisi.length ? p.alasan : p.alasan, posisi.length ? JSON.stringify(posisi) : null);
    } catch (err) {
      logger.warn({ err: String(err), poolId }, "arc-sniper: kandidat gagal");
    }
  }

  const nKeluar = pantauAs(k);
  const ringkas = [...alasanHitung].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([a, n]) => `${a} ${n}`).join(" · ");
  return `AS ${nKandidat} kandidat → ${nLolos} masuk${ringkas ? ` (${ringkas})` : ""}${nKeluar ? `, ${nKeluar} keluar` : ""}`;
}

interface FaktaLengkap { fakta: FaktaAs; blokLiq: number; pool: NonNullable<ReturnType<typeof poolArc>>; spot: number | null; quoteAset: string | null; tokenDec: number | null }

/** Fakta pool dari state SEBELUM keputusan: baris arc_pool (Initialize) + arc_pool_liq kumulatif terakhir. */
function faktaPool(poolId: string, k: KonteksAs): FaktaLengkap | null {
  const p = poolArc(poolId);
  if (!p || !p.token || p.usdc_sisi === null || p.usdc_dec === null || !p.sqrt0) return null;
  const liq = getDb().prepare(
    `SELECT blok, usdc_nyata u, kedalaman_usd kd, satu_sisi s FROM arc_pool_liq WHERE pool_id = ? ORDER BY blok DESC, log_index DESC LIMIT 1`,
  ).get(poolId) as { blok: number; u: number | null; kd: number | null; s: number | null } | undefined;
  if (!liq) return null;
  const blokPertama = (getDb().prepare("SELECT MIN(blok) b FROM arc_pool_liq WHERE pool_id = ?").get(poolId) as { b: number }).b;
  const adaSwap = getDb().prepare("SELECT 1 FROM arc_swap WHERE pool_id = ? LIMIT 1").get(poolId) !== undefined;
  const spot = p.token_dec !== null ? hargaDariSqrt(BigInt(p.sqrt0), p.usdc_sisi as 0 | 1, p.usdc_dec, p.token_dec) : null;
  return {
    blokLiq: blokPertama,
    pool: p,
    spot,
    quoteAset: p.quote_aset,
    tokenDec: p.token_dec,
    fakta: {
      poolId, usdcNyata: liq.u ?? 0, kedalamanUsd: liq.kd ?? 0, satuSisi: liq.s === 1,
      peluncurHitam: tolakPeluncurHitam(poolId) !== null,
      feePpm: p.fee_init, hook: p.hooks, adaSwap,
      jedaMs: Math.max(0, k.kini - k.waktuBlok(blokPertama)),
      hargaAda: true, // desimal token dibaca sekali saat membuka (1 eth_call); ketiadaannya jadi 'tanpa_quote' di sana
    },
  };
}

function periksaKuota(c: ReturnType<typeof getConfig>["as"]): string | null {
  const buka = listOpenPositions().filter((p) => (kvGet(`varian_posisi_${p.id}`) ?? "").startsWith("AS")).length;
  if (buka >= c.maksPosisi * c.modalUsd.length) return "jatah posisi penuh";
  const jam = (getDb().prepare("SELECT COUNT(*) n FROM arc_as_kandidat WHERE lolos = 1 AND pada > ?").get(Date.now() - 3600e3) as { n: number }).n;
  if (jam >= c.maksPerJam) return "jatah per jam penuh";
  return null;
}

/** Desimal token: dari arc_pool bila sudah pernah dibaca radar, kalau belum satu eth_call (murah, jarang). */
async function desimalToken(token: string, poolId: string): Promise<number | null> {
  const p = poolArc(poolId);
  if (p && p.token_dec !== null) return p.token_dec;
  try {
    const hex = await rpcArc<string>("eth_call", [{ to: token, data: "0x313ce567" }, "latest"]);
    const dec = Number(uint(wordKe(hex, 0)));
    if (!Number.isFinite(dec) || dec < 0 || dec > 36) return null;
    getDb().prepare("UPDATE arc_pool SET token_dec = ? WHERE token = ?").run(dec, token);
    return dec;
  } catch (err) {
    logger.warn({ err: String(err), token }, "arc-sniper: desimal token gagal");
    return null;
  }
}

async function bukaAs(f: FaktaLengkap, k: KonteksAs): Promise<number[]> {
  const c = getConfig().as;
  const p = f.pool;
  const dec = await desimalToken(p.token!, p.id);
  if (dec === null) {
    logger.info(`arc-sniper: ${p.id.slice(0, 10)} dilewati, tanpa_quote (desimal token tidak terbaca)`);
    return [];
  }
  const spot = hargaDariSqrt(BigInt(p.sqrt0!), p.usdc_sisi as 0 | 1, p.usdc_dec!, dec);
  if (!spot || spot <= 0) { logger.info(`arc-sniper: ${p.id.slice(0, 10)} dilewati, tanpa_quote (harga lahir tidak masuk akal)`); return []; }
  const feePct = (f.fakta.feePpm ?? 0) / 10_000;
  upsertToken({ chain: "arc", address: p.token!, symbol: p.simbol, name: p.nama, priceUsd: spot, pairAddress: p.id, source: "arc-as" });
  const token = getTokenByAddress("arc", p.token!);
  if (!token) return [];

  const dibuka: number[] = [];
  for (const modal of c.modalUsd) {
    const kode = `AS${Math.round(modal)}`;
    const hargaMasuk = hargaIsiAmm(spot, modal, f.fakta.kedalamanUsd, feePct, SLIP_PELAKSANA_PCT, 1);
    const plan: TradePlan = {
      capitalUsd: modal,
      rungs: [{ label: `UJI_${kode}`, tipe: "market", targetPrice: null, usdAmount: modal, diskonPct: 0 }],
      slPct: c.slPct, slStrukturalPrice: null,
      tps: [{ naikPct: c.tpPct, jualPorsi: 1 }],
      trailingPct: 99, expiresAtMs: Date.now() + 3600e3, hargaSaatRencana: hargaMasuk,
      catatan: [
        `Varian ${kode} (Arc Sniper, PAPER): pool V4/USDC dua sisi, USDC nyata ${usdTeks(f.fakta.usdcNyata)}, fee ${feePct.toFixed(2)} %, ` +
        `hook ${f.fakta.hook && f.fakta.hook !== NOL ? f.fakta.hook : "tidak ada"}, belum ada swap saat masuk. ` +
        `Latensi deteksi ${(f.fakta.jedaMs / 1000).toFixed(1)} dtk. Exit dibekukan Riset N baris +10 dtk: ` +
        `SL −${c.slPct} %, TP +${c.tpPct} % jual 100 %, hard exit ${c.timeStopMenit} mnt, keluar bila ada jual ≥ ${c.keluarJualLikPct} % likuiditas.`,
      ],
    };
    const pos = await bukaPosisiUji({ ...token, price_usd: spot }, plan, kode, undefined, undefined, hargaMasuk);
    if (!pos) continue;
    // minNaikPct 9999 = hard exit (pola varian SC): posisi ditutup pada time stop apa pun keadaannya
    kvSetJson(`uji_posisi_${pos.id}`, { kode, timeStopMenit: c.timeStopMenit, minNaikPct: 9999, trailingSetelahTp: 99, lantaiProfitPct: 0 });
    const masuk: MasukAs = {
      poolId: p.id, token: p.token!, blokLiq: f.blokLiq, blokDeteksi: k.top, jedaMs: f.fakta.jedaMs,
      usdcNyata: f.fakta.usdcNyata, kedalamanUsd: f.fakta.kedalamanUsd, feePpm: f.fakta.feePpm, hook: f.fakta.hook,
      spot, hargaMasuk, modal, quoteAset: f.quoteAset, chainId: ARC_CHAIN_ID,
    };
    kvSetJson(`as_masuk_${pos.id}`, masuk);
    kvSetJson(`as_jalur_${pos.id}`, [] as Array<{ pada: number; harga: number; jualBersih: number }>);
    dibuka.push(pos.id);
    logger.info(`arc-sniper: ${kode} posisi #${pos.id} $${modal} pool ${p.id.slice(0, 10)} masuk ${hargaMasuk.toPrecision(4)} (spot ${spot.toPrecision(4)})`);
  }
  if (dibuka.length) kartuMasuk(f, dibuka);
  return dibuka;
}

function kartuMasuk(f: FaktaLengkap, posisi: number[]): void {
  const c = getConfig().as;
  const p = f.pool;
  const jam = getDb().prepare("SELECT COUNT(*) n, SUM(lolos) l FROM arc_as_kandidat WHERE pada > ?").get(Date.now() - 3600e3) as { n: number; l: number | null };
  const teks =
    `🎯 ARC SNIPER (paper) $${p.simbol ?? "?"}${p.nama && p.nama !== p.simbol ? ` — ${p.nama}` : ""}\n` +
    `Pool V4/USDC baru, likuiditas DUA SISI: USDC nyata ${usdTeks(f.fakta.usdcNyata)} · kedalaman ${usdTeks(f.fakta.kedalamanUsd)} · fee ${((f.fakta.feePpm ?? 0) / 10_000).toFixed(2)} %\n` +
    `Hook ${f.fakta.hook && f.fakta.hook !== NOL ? f.fakta.hook.slice(0, 10) + "…" : "tidak ada"} · quote ${f.quoteAset === "native" ? "USDC native (18 dsl)" : "USDC ERC-20 (6 dsl)"} · chain id ${ARC_CHAIN_ID}\n` +
    `Latensi deteksi ${(f.fakta.jedaMs / 1000).toFixed(1)} dtk (blok likuiditas ${f.blokLiq}) · belum ada swap saat masuk\n` +
    `Posisi paper ${posisi.map((id) => `#${id}`).join(" & ")} modal ${c.modalUsd.map((m) => `$${m}`).join(" & ")}\n` +
    `Exit (dibekukan Riset N): SL −${c.slPct} %, TP +${c.tpPct} % jual 100 %, hard exit ${c.timeStopMenit} mnt, keluar bila jual ≥ ${c.keluarJualLikPct} % likuiditas\n` +
    `${barisPeluncur(nilaiPeluncurPool(p.id))}
` +
    `Kandidat 1 jam terakhir: ${jam.n} dinilai, ${jam.l ?? 0} masuk (penyebut lengkap di arc_as_kandidat)\n` +
    `PAPER SAJA — bot tidak membeli apa pun di Arc.\n` +
    `CA:\n\`${p.token}\``;
  notifyArc(teks);
  notifySinyal(teks);
}

// ---------------------------------------------------------------------------------------------------------
// Pantauan: umpan harga on-chain, keluar saat jual besar, kartu hasil
// ---------------------------------------------------------------------------------------------------------
function pantauAs(k: KonteksAs): number {
  const c = getConfig().as;
  const db = getDb();
  let nKeluar = 0;
  const idTerpantau = new Set<number>();

  for (const pos of listOpenPositions()) {
    const kode = kvGet(`varian_posisi_${pos.id}`) ?? "";
    if (!kode.startsWith("AS")) continue;
    idTerpantau.add(pos.id);
    const m = kvGetJson<MasukAs | null>(`as_masuk_${pos.id}`, null);
    if (!m) continue;
    const baris = db.prepare(
      `SELECT blok, log_index, pada, arah, usd, harga, sqrt, liq FROM arc_swap WHERE pool_id = ? AND pada >= ? ORDER BY blok, log_index`,
    ).all(m.poolId, pos.opened_at - 60_000) as Array<{ blok: number; log_index: number; pada: number; arah: number | null; usd: number | null; harga: number | null; sqrt: string; liq: string }>;
    if (baris.length === 0) continue;

    // Jalur harga per swap (dengan dampak jual kita sendiri) → evaluasi ulang exit offline tanpa menebak
    const jalur = baris.filter((b) => b.harga !== null).map((b) => ({
      pada: b.pada, harga: b.harga!,
      jualBersih: hargaIsiAmm(b.harga!, m.modal, kedalamanSwap(b.sqrt, b.liq, m), (m.feePpm ?? 0) / 10_000, SLIP_PELAKSANA_PCT, -1),
    }));
    if (jalur.length) kvSetJson(`as_jalur_${pos.id}`, jalur.slice(-200));

    const akhir = jalur[jalur.length - 1];
    if (akhir) upsertToken({ chain: "arc", address: m.token, priceUsd: akhir.harga, pairAddress: m.poolId, source: "arc-as" });

    // Keluar tambahan: ada JUAL yang menyerap ≥ keluarJualLikPct % kedalaman pool (likuiditas ditarik lewat pintu depan)
    const besar = baris.find((b) => b.arah === 0 && (b.usd ?? 0) >= (c.keluarJualLikPct / 100) * kedalamanSwap(b.sqrt, b.liq, m));
    if (besar && akhir) {
      if (manualSell(pos.id, 1)) {
        kvSet(`as_sebab_${pos.id}`, `jual ${usdTeks(besar.usd ?? 0)} ≥ ${c.keluarJualLikPct} % likuiditas`);
        nKeluar++;
      }
    }
  }

  // Kartu hasil untuk posisi AS yang sudah tutup dan belum dilaporkan
  for (const row of db.prepare(
    `SELECT p.id, p.realized_pnl_usd pnl, p.invested_usd inv, p.close_reason, t.symbol FROM positions p JOIN tokens t ON t.id = p.token_id
      WHERE t.chain = 'arc' AND p.status != 'OPEN' AND p.closed_at > ? ORDER BY p.closed_at`,
  ).all(k.kini - 6 * 3600e3) as Array<{ id: number; pnl: number; inv: number; close_reason: string | null; symbol: string | null }>) {
    if (idTerpantau.has(row.id)) continue;
    const kode = kvGet(`varian_posisi_${row.id}`) ?? "";
    if (!kode.startsWith("AS") || kvGet(`as_kartu_${row.id}`) !== null) continue;
    kvSet(`as_kartu_${row.id}`, String(Date.now()));
    const m = kvGetJson<MasukAs | null>(`as_masuk_${row.id}`, null);
    const sebab = kvGet(`as_sebab_${row.id}`) ?? row.close_reason ?? "?";
    const teks =
      `🎯 ARC SNIPER (paper) SELESAI ${kode} $${row.symbol ?? "?"} #${row.id}\n` +
      `Hasil ${row.pnl >= 0 ? "+" : "−"}$${Math.abs(row.pnl).toFixed(2)} atas modal $${row.inv.toFixed(2)} (${((row.pnl / Math.max(row.inv, 0.01)) * 100).toFixed(0)} %) · sebab: ${sebab}\n` +
      (m ? `USDC nyata saat masuk ${usdTeks(m.usdcNyata)} · fee ${((m.feePpm ?? 0) / 10_000).toFixed(2)} % · latensi deteksi ${(m.jedaMs / 1000).toFixed(1)} dtk\n` : "") +
      (m ? `CA:\n\`${m.token}\`` : "");
    notifyArc(teks);
    notifySinyal(teks);
  }
  return nKeluar;
}

/** Kedalaman USDC (L×√P) pada satu baris arc_swap — dipakai untuk dampak harga jual kita & ambang "jual besar". */
function kedalamanSwap(sqrt: string, liq: string, m: MasukAs): number {
  const p = poolArc(m.poolId);
  if (!p || p.usdc_sisi === null || p.usdc_dec === null) return m.kedalamanUsd;
  const s = Number(BigInt(sqrt)) / 2 ** 96;
  const L = Number(BigInt(liq));
  if (!(s > 0) || !(L > 0)) return m.kedalamanUsd;
  const v = (p.usdc_sisi === 0 ? L / s : L * s) / 10 ** p.usdc_dec;
  return Number.isFinite(v) && v > 0 ? v : m.kedalamanUsd;
}
