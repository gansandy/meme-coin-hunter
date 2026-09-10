// Uji pemindai varian M (McLaren entry) TANPA membuka posisi dan TANPA menulis DB (10 Sep 2026).
//   npx tsx src2/alat/uji-mclaren.ts --json mclaren-dump.json   → dump dari DB server readonly (src2/alat/dump-mclaren.cjs)
//   npx tsx src2/alat/uji-mclaren.ts --db data/hunter.db         → DB lokal dibuka READONLY, agregasi 4 jam di sini
//   opsi: --top 15  --skor 65  --tanpa-backtest  --semua (cetak juga kandidat yang ditolak di tahap zona)
//         --pasca (mode cadangan zona pasca-ATH, config mclaren.zonaPascaAth; hasil dilaporkan terpisah dari mode ketat)
// Keluaran: (1) kandidat teratas SAAT INI dengan angkanya + rekap alasan penolakan;
//           (2) uji balik sederhana: tiap candle 4 jam ≥ 24 jam lalu dinilai seolah "kini" (hanya data ≤ momen itu,
//               tanpa ATH GMGN agar tidak look-ahead) → sinyal lolos diikuti: naik ≥ +50% dulu vs jebol SL
//               (zona_bawah − buffer) dulu vs time stop 72 jam. Tidak memuat config: parameter = default config mclaren.
import fs from "node:fs";
import Database from "better-sqlite3";
import {
  agregasi4h, athGmgnDari, CANDLE_MS, muatSnaps, nilaiMclaren,
  type Candle4h, type ParamMclaren, type PenilaianMclaren,
} from "../belajar/mclaren.js";

const PARAM: ParamMclaren = { umurMinHari: 3, rasioAthMin: 4, mcapMinUsd: 200_000, liqMinUsd: 20_000, holderMinRasio: 0.5, sentuhanMin: 2, toleransiZonaPct: 10, hariSejakAthMin: 1, candlePraLariMin: 2, bufferSlPct: 8, zonaPascaAth: false, lebarZonaPascaPct: 40 };
const CHAINS = ["robinhood", "bsc", "solana"];
const TIME_STOP_JAM = 72;

interface TokenUji {
  id: number; chain: string; symbol: string | null; address: string; lahir: number; athGmgn: number | null;
  kini: { harga: number | null; mcap: number | null; liq: number | null; holder: number | null; vol1h: number | null; diperbarui: number | null };
  candles: Candle4h[];
}

function arg(nama: string): string | null {
  const i = process.argv.indexOf(nama);
  return i > 0 ? process.argv[i + 1] ?? null : null;
}
function wib(ms: number): string {
  return new Date(ms + 7 * 3600_000).toISOString().replace("T", " ").slice(5, 16) + " WIB";
}
const usd = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : "$" + Math.round(v).toLocaleString("en"));
const p4 = (v: number | null | undefined): string => (v === null || v === undefined ? "?" : v.toPrecision(4));

function dariJson(path: string): TokenUji[] {
  const raw = JSON.parse(fs.readFileSync(path, "utf8")) as { dibuat: number; tokens: Array<Omit<TokenUji, "candles"> & { candles: Array<Array<number | null>> }> };
  console.log(`dump dibuat ${wib(raw.dibuat)}, ${raw.tokens.length} token`);
  return raw.tokens.map((t) => ({
    ...t,
    candles: t.candles.map((c) => ({
      ts: c[0] as number, open: c[1] as number, high: c[2] as number, low: c[3] as number, close: c[4] as number, mcapMaks: c[5] ?? null, mcapAkhir: c[6] ?? null,
      liqAkhir: c[7] ?? null, holderAkhir: c[8] ?? null, holderMaks: c[9] ?? null, vol1hAkhir: c[10] ?? null, n: (c[11] as number) ?? 0,
    })),
  }));
}

function dariDb(path: string): TokenUji[] {
  const db = new Database(path, { readonly: true });
  const tanda = CHAINS.map(() => "?").join(",");
  const rows = db.prepare(
    `SELECT id, chain, symbol, address, pair_created_at, first_seen_at, price_usd, mcap_usd, liquidity_usd, holder_count, vol1h_usd, last_updated_at, gmgn_json
     FROM tokens WHERE chain IN (${tanda}) AND id IN (SELECT token_id FROM token_snapshots GROUP BY token_id HAVING COUNT(*) >= 20 AND MAX(CASE WHEN mcap_usd < 1e9 THEN mcap_usd ELSE 0 END) >= ?)`,
  ).all(...CHAINS, PARAM.mcapMinUsd * PARAM.rasioAthMin) as Array<{ id: number; chain: string; symbol: string | null; address: string; pair_created_at: number | null; first_seen_at: number; price_usd: number | null; mcap_usd: number | null; liquidity_usd: number | null; holder_count: number | null; vol1h_usd: number | null; last_updated_at: number; gmgn_json: string | null }>;
  console.log(`DB ${path} (readonly): ${rows.length} token dengan ATH rekaman ≥ ${usd(PARAM.mcapMinUsd * PARAM.rasioAthMin)}`);
  return rows.map((t) => ({
    id: t.id, chain: t.chain, symbol: t.symbol, address: t.address, lahir: t.pair_created_at ?? t.first_seen_at, athGmgn: athGmgnDari(t.gmgn_json),
    kini: { harga: t.price_usd, mcap: t.mcap_usd, liq: t.liquidity_usd, holder: t.holder_count, vol1h: t.vol1h_usd, diperbarui: t.last_updated_at },
    candles: agregasi4h(muatSnaps(db, t.id)),
  })).filter((t) => t.candles.length >= 3);
}

function nilaiKini(t: TokenUji, now: number): PenilaianMclaren {
  const akhir = t.candles[t.candles.length - 1]!;
  const segar = t.kini.harga !== null && t.kini.harga > 0 && (t.kini.diperbarui ?? 0) >= now - 24 * 3600e3;
  return nilaiMclaren(t.candles, {
    ts: now,
    harga: segar ? (t.kini.harga as number) : akhir.close,
    mcap: segar ? t.kini.mcap : akhir.mcapAkhir,
    liq: segar ? t.kini.liq : akhir.liqAkhir,
    holder: segar ? t.kini.holder : akhir.holderAkhir,
    vol1h: segar ? t.kini.vol1h : akhir.vol1hAkhir,
    umurHari: (now - t.lahir) / 86400e3,
    athGmgn: t.athGmgn,
  }, PARAM);
}

interface Sinyal { token: TokenUji; pada: number; harga: number; nilai: PenilaianMclaren; hasil: "naik50" | "jebol" | "timeStop" | "belumSelesai" | "dataHabis"; selesaiPada: number | null; returnPct: number | null; puncakPct: number }

/** Uji balik: tiap candle sebagai "kini", hanya data ≤ momen itu; sinyal lolos diikuti sampai +50% / SL / time stop. */
function ujiBalik(tokens: TokenUji[], now: number): Sinyal[] {
  const sinyal: Sinyal[] = [];
  const batas = now - 24 * 3600e3;
  for (const t of tokens) {
    const cs = t.candles;
    for (let i = PARAM.candlePraLariMin + 2; i < cs.length; i++) {
      const c = cs[i]!;
      const kiniTs = c.ts + CANDLE_MS;
      if (kiniTs > batas) break;
      const n = nilaiMclaren(cs.slice(0, i + 1), {
        ts: kiniTs, harga: c.close, mcap: c.mcapAkhir, liq: c.liqAkhir, holder: c.holderAkhir, vol1h: c.vol1hAkhir, umurHari: (kiniTs - t.lahir) / 86400e3, athGmgn: null,
      }, PARAM);
      if (!n.lolos || n.slHarga === null) continue;
      const sl = n.slHarga;
      const target = c.close * 1.5;
      const tenggat = kiniTs + TIME_STOP_JAM * 3600e3;
      let hasil: Sinyal["hasil"] = "belumSelesai";
      let selesaiPada: number | null = null;
      let returnPct: number | null = null;
      let puncak = c.close;
      let k = i + 1;
      for (; k < cs.length; k++) {
        const d = cs[k]!;
        if (d.ts >= tenggat) { hasil = "timeStop"; selesaiPada = d.ts; returnPct = (d.open / c.close - 1) * 100; break; }
        puncak = Math.max(puncak, d.high);
        if (d.low <= sl) { hasil = "jebol"; selesaiPada = d.ts; returnPct = (sl / c.close - 1) * 100; break; } // konservatif: SL dicek dulu bila satu candle menyentuh keduanya
        if (d.high >= target) { hasil = "naik50"; selesaiPada = d.ts; returnPct = 50; break; }
      }
      // Deret berhenti (snapshot token berhenti direkam) sebelum ada keputusan: bukan time stop, tandai dataHabis
      if (hasil === "belumSelesai" && k >= cs.length && (i + 1 >= cs.length || now >= tenggat)) { const akhir = cs[cs.length - 1]!; hasil = "dataHabis"; selesaiPada = i + 1 >= cs.length ? null : akhir.ts; returnPct = i + 1 >= cs.length ? null : (akhir.close / c.close - 1) * 100; }
      sinyal.push({ token: t, pada: kiniTs, harga: c.close, nilai: n, hasil, selesaiPada, returnPct, puncakPct: (puncak / c.close - 1) * 100 });
      i = Math.max(i, k); // tidak masuk lagi sebelum sinyal ini selesai
    }
  }
  return sinyal;
}

function rekap(judul: string, s: Sinyal[]): void {
  const n = (h: Sinyal["hasil"]) => s.filter((x) => x.hasil === h);
  const rata = (xs: Sinyal[]) => (xs.length ? (xs.reduce((a, x) => a + (x.returnPct ?? 0), 0) / xs.length).toFixed(1) + "%" : "-");
  const selesai = s.filter((x) => x.hasil === "naik50" || x.hasil === "jebol" || x.hasil === "timeStop");
  console.log(`  ${judul}: ${s.length} sinyal (${new Set(s.map((x) => x.token.id)).size} token) — naik ≥ +50%: ${n("naik50").length}, jebol zona bawah: ${n("jebol").length} (rata ${rata(n("jebol"))}), time stop ${TIME_STOP_JAM} jam: ${n("timeStop").length} (rata ${rata(n("timeStop"))}), belum selesai: ${n("belumSelesai").length}, data habis: ${n("dataHabis").length}` +
    (selesai.length ? ` | rata-rata return selesai ${rata(selesai)}, puncak median +${[...s].map((x) => x.puncakPct).sort((a, b) => a - b)[Math.floor(s.length / 2)]?.toFixed(0)}%` : ""));
}

function main(): void {
  const json = arg("--json");
  const dbPath = arg("--db");
  if (!json && !dbPath) { console.error("pakai --json <dump.json> atau --db <hunter.db>"); process.exit(2); }
  const top = Number(arg("--top") ?? 15);
  const skorMasuk = Number(arg("--skor") ?? 65);
  const semua = process.argv.includes("--semua");
  if (process.argv.includes("--pasca")) PARAM.zonaPascaAth = true;
  const now = Date.now();
  const tokens = json ? dariJson(json) : dariDb(dbPath!);
  console.log(`parameter: ${JSON.stringify(PARAM)} skorMasuk=${skorMasuk} chains=${CHAINS.join(",")}`);
  console.log(`mode zona: ${PARAM.zonaPascaAth ? "KETAT (pra-lari) + CADANGAN pasca-ATH" : "KETAT (pra-lari saja; --pasca untuk mode cadangan)"}\n`);

  // (1) kandidat saat ini
  const kini = tokens.map((t) => ({ t, n: nilaiKini(t, now) }));
  const alasan: Record<string, number> = {};
  for (const k of kini) if (!k.n.lolos) { const a = (k.n.alasanTolak ?? "?").replace(/[\d.,$×%()-]+/g, "#").replace(/#+/g, "#").trim(); alasan[a] = (alasan[a] ?? 0) + 1; }
  const lolos = kini.filter((k) => k.n.lolos).sort((a, b) => b.n.skor - a.n.skor);
  console.log(`KANDIDAT SAAT INI (${wib(now)}): ${lolos.length} lolos dari ${kini.length} token; ≥ skor ${skorMasuk}: ${lolos.filter((k) => k.n.skor >= skorMasuk).length}`);
  const tampil = semua ? [...lolos, ...kini.filter((k) => !k.n.lolos && k.n.zonaBawah !== null)].slice(0, top) : lolos.slice(0, top);
  for (const { t, n } of tampil) {
    const umur = (now - t.lahir) / 86400e3;
    console.log(
      `  ${String(n.skor).padStart(5)} $${(t.symbol ?? "?").padEnd(10)} ${t.chain.padEnd(9)} mcap ${usd(t.kini.mcap).padStart(12)} ATH ${usd(n.athMcap).padStart(13)} ${n.athPada ? wib(n.athPada) : "?"} dd −${(n.drawdownPct ?? 0).toFixed(0)}%` +
        ` zona ${p4(n.zonaBawah)}–${p4(n.zonaAtas)} harga ${p4(t.kini.harga)} sentuh ${n.sentuhan} jebol ${n.jebol} holder ${t.kini.holder ?? "?"}/${n.holderPuncak ?? "?"} liq ${usd(t.kini.liq)} vol1h ${usd(t.kini.vol1h)} umur ${umur.toFixed(1)}h SL ${p4(n.slHarga)}` +
        (n.lolos ? ` | zona ${n.zonaMode} ${JSON.stringify(n.komponen)}` : ` | ✗ ${n.alasanTolak}`) + `\n        ${t.address}`,
    );
  }
  console.log("\n  rekap alasan penolakan (angka diganti #):");
  for (const [a, c] of Object.entries(alasan).sort((x, y) => y[1] - x[1])) console.log(`    ${String(c).padStart(5)}  ${a}`);

  // (2) uji balik
  if (process.argv.includes("--tanpa-backtest")) return;
  const s = ujiBalik(tokens, now);
  console.log(`\nUJI BALIK (kandidat yang muncul ≥ 24 jam lalu; entry = close candle 4 jam, SL = zona_bawah −${PARAM.bufferSlPct}%, target +50%, time stop ${TIME_STOP_JAM} jam):`);
  rekap("semua lolos", s);
  if (PARAM.zonaPascaAth) { rekap("zona pra-lari (ketat)", s.filter((x) => x.nilai.zonaMode === "pra")); rekap("zona pasca-ATH (cadangan)", s.filter((x) => x.nilai.zonaMode === "pasca")); }
  rekap(`skor ≥ ${skorMasuk}`, s.filter((x) => x.nilai.skor >= skorMasuk));
  rekap(`skor < ${skorMasuk}`, s.filter((x) => x.nilai.skor < skorMasuk));
  for (const b of [[2, 2], [3, 3], [4, 99]] as const) rekap(`sentuhan ${b[0] === b[1] ? b[0] : b[0] + "+"}`, s.filter((x) => x.nilai.sentuhan >= b[0] && x.nilai.sentuhan <= b[1]));
  const urut = [...s].sort((a, b) => b.nilai.skor - a.nilai.skor).slice(0, 40);
  console.log("\n  sinyal (maks 40, skor tertinggi):");
  for (const x of urut) {
    console.log(`    ${wib(x.pada)} ${String(x.nilai.skor).padStart(5)} $${(x.token.symbol ?? "?").padEnd(10)} ${x.token.chain.padEnd(9)} harga ${p4(x.harga)} zona ${p4(x.nilai.zonaBawah)}–${p4(x.nilai.zonaAtas)} dd −${(x.nilai.drawdownPct ?? 0).toFixed(0)}% sentuh ${x.nilai.sentuhan} ${x.nilai.zonaMode} → ${x.hasil}${x.returnPct !== null ? ` ${x.returnPct >= 0 ? "+" : ""}${x.returnPct.toFixed(0)}%` : ""} (puncak +${x.puncakPct.toFixed(0)}%${x.selesaiPada ? `, ${((x.selesaiPada - x.pada) / 3600e3).toFixed(0)} jam` : ""})`);
  }
}

main();
