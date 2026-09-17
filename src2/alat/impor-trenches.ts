import path from "node:path";
import Database from "better-sqlite3";
import { DATA_DIR } from "../config.js";
import { SITUS, ambilTapeTrenches, ambilTraderTrenches, petaHandleWallet, type SitusTrenches, type TrenchesTraderRow } from "../collectors/trenchesTape.js";

// IMPOR IDENTITAS handle→alamat EVM dari circletrenches.com (Arc) & bsctrenches.com (BSC) ke `fomo_wallet`
// (17 Sep 2026, docs/riset/trenches-arc-bsc.md, keputusan direktur).
//
// Riset menemukan 147 alamat & 147 handle IDENTIK di kedua situs — alamat EVM seorang KOL fomo.family sama di
// Arc dan BSC. Irisan dengan `arc_trader` kita = 0, jadi kelas A/B & Elit Global buta terhadap KOL fomo di Arc;
// satu tarikan menambal dua chain.
//
// ATURAN YANG DIPEGANG:
//   • bukti ditulis dengan verifikasi "trenches" — SENGAJA BUKAN "fomoscan"/"rhtrenches". Di db/fomoWallet.ts
//     hanya dua nilai itu yang berarti "dipercaya" dan boleh memicu FW/FF; "trenches" tidak masuk daftar, jadi
//     baris ini INFO/identitas saja dan TIDAK PERNAH menjadi gerbang beli.
//   • baris yang sudah punya bukti fomoscan/rhtrenches TIDAK ditimpa (hanya dicatat sebagai cocok/beda).
//   • alamat baru untuk handle yang sama = baris baru (UNIQUE handle,chain,wallet), bukan menimpa.
//   • label situs (planted/spoofed/gifted/…), funding dan payer disimpan terpisah di tabel kv sebagai INFO:
//     kv `trenches_info_<chain>_<wallet>` = {state, active, net_pnl, win_rate, fills, followers, funding, payer, flags}.
//
// Sopan santun: 2 permintaan /api/traders + 2 permintaan /api/tape, jeda ≥ 2 dtk, retry 3× (getJson).
//
// Jalankan (server):  cd /opt/memehunter && npx tsx src2/alat/impor-trenches.ts --tulis
// Tanpa --tulis = uji kering (tidak menulis apa pun).

const JEDA_MS = 2500;
const tidur = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (h: unknown): string => String(h ?? "").replace(/^@/, "").trim().toLowerCase();

interface BarisFw { id: number; handle: string; chain: string; wallet: string; bukti: string | null }

interface HasilChain {
  chain: string;
  trader: number;
  handleUnik: number;
  baru: number;          // baris fomo_wallet baru (handle+chain+wallet belum ada)
  sudahAda: number;      // pasangan handle+alamat sudah persis ada di chain ini
  cocokResmi: number;    // handle punya bukti fomoscan/rhtrenches di chain mana pun, alamatnya SAMA
  bedaResmi: Array<{ handle: string; resmi: string; trenches: string }>;
  handleBaru: string[];  // handle yang sebelumnya tidak punya baris fomo_wallet sama sekali
}

async function tarik(s: SitusTrenches): Promise<{ trader: TrenchesTraderRow[]; info: Map<string, { funding: string | null; payer: string | null; flags: string[] }> }> {
  const trader = await ambilTraderTrenches(s);
  await tidur(JEDA_MS);
  const info = new Map<string, { funding: string | null; payer: string | null; flags: string[] }>();
  try {
    for (const r of await ambilTapeTrenches(s, 500)) {
      const w = typeof r.wallet === "string" ? r.wallet.toLowerCase() : "";
      if (!w) continue;
      const lama = info.get(w) ?? { funding: null, payer: null, flags: [] };
      if (r.funding && !lama.funding) lama.funding = r.funding;
      if (r.payer && !lama.payer) lama.payer = String(r.payer).toLowerCase();
      for (const f of Array.isArray(r.flags) ? r.flags : []) if (!lama.flags.includes(f)) lama.flags.push(f);
      info.set(w, lama);
    }
  } catch (err) {
    console.log(`  (tape ${s.nama} gagal, label/funding dilewati: ${String(err)})`);
  }
  return { trader, info };
}

function imporSatuChain(
  db: Database.Database, s: SitusTrenches, trader: TrenchesTraderRow[],
  info: Map<string, { funding: string | null; payer: string | null; flags: string[] }>, tulis: boolean,
): HasilChain {
  const now = Date.now();
  const peta = petaHandleWallet(trader);
  const h: HasilChain = { chain: s.chain, trader: trader.length, handleUnik: new Set(peta.map((p) => norm(p.handle))).size, baru: 0, sudahAda: 0, cocokResmi: 0, bedaResmi: [], handleBaru: [] };

  // semua baris fomo_wallet EVM yang ada, per handle (chain apa pun — alamat EVM KOL sama lintas chain)
  const semua = db.prepare("SELECT id, handle, chain, wallet, bukti FROM fomo_wallet WHERE wallet LIKE '0x%'").all() as BarisFw[];
  const perHandle = new Map<string, BarisFw[]>();
  for (const r of semua) {
    const k = norm(r.handle);
    if (!perHandle.has(k)) perHandle.set(k, []);
    perHandle.get(k)!.push(r);
  }

  const ins = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
  const kv = db.prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");

  const jalan = db.transaction(() => {
    for (const p of peta) {
      const k = norm(p.handle);
      const lama = perHandle.get(k) ?? [];
      const resmi = lama.filter((r) => /"verifikasi":"(fomoscan|rhtrenches)"/.test(r.bukti ?? ""));
      if (resmi.length) {
        if (resmi.some((r) => r.wallet.toLowerCase() === p.wallet)) h.cocokResmi++;
        else h.bedaResmi.push({ handle: p.handle, resmi: resmi[0]!.wallet.toLowerCase(), trenches: p.wallet });
      } else if (!lama.length) {
        h.handleBaru.push(p.handle);
      }
      const adaDiChain = lama.some((r) => r.chain === s.chain && r.wallet.toLowerCase() === p.wallet);
      if (adaDiChain) {
        h.sudahAda++;
      } else {
        h.baru++;
        if (tulis) {
          const bukti = [{
            token: "-", simbol: null, alertPada: now, txPada: now, ukuranAlert: 0, ukuranTx: 0,
            verifikasi: "trenches", sumber: s.nama, followers: p.row.followers ?? null,
          }];
          ins.run(p.handle, s.chain, p.wallet, JSON.stringify(bukti), now, now);
        }
      }
      if (tulis) {
        const i = info.get(p.wallet);
        kv.run(`trenches_info_${s.chain}_${p.wallet}`, JSON.stringify({
          handle: p.handle, followers: p.row.followers ?? null, state: p.row.state ?? null, active: p.row.active ?? null,
          net_pnl: p.row.net_pnl ?? null, win_rate: p.row.win_rate ?? null, fills: p.row.fills ?? null,
          funding: i?.funding ?? null, payer: i?.payer ?? null, flags: i?.flags ?? [],
          sumber: s.nama, pada: now,
        }));
      }
    }
  });
  jalan();
  return h;
}

async function main(): Promise<void> {
  const tulis = process.argv.includes("--tulis");
  const dbPath = process.env.HUNTER_DB ?? path.join(DATA_DIR, "hunter.db");
  console.log(`IMPOR TRENCHES → fomo_wallet  (${tulis ? "TULIS" : "uji kering"})  db=${dbPath}`);

  const hasil: HasilChain[] = [];
  const alamatPerSitus = new Map<string, Set<string>>();
  const handlePerSitus = new Map<string, Set<string>>();
  const db = new Database(dbPath, { readonly: !tulis });
  try {
    for (const s of [SITUS.arc, SITUS.bsc]) {
      const { trader, info } = await tarik(s);
      const peta = petaHandleWallet(trader);
      alamatPerSitus.set(s.chain, new Set(peta.map((p) => p.wallet)));
      handlePerSitus.set(s.chain, new Set(peta.map((p) => norm(p.handle))));
      hasil.push(imporSatuChain(db, s, trader, info, tulis));
      await tidur(JEDA_MS);
    }

    // ── laporan ──
    for (const h of hasil) {
      console.log(`\n[${h.chain}] trader ${h.trader} · handle unik ${h.handleUnik} · baris fomo_wallet BARU ${h.baru} · sudah ada ${h.sudahAda}`);
      console.log(`  konsistensi vs fomoscan/rhtrenches: SAMA ${h.cocokResmi} · BEDA ${h.bedaResmi.length}`);
      for (const b of h.bedaResmi.slice(0, 10)) console.log(`    beda @${b.handle}: resmi ${b.resmi} vs trenches ${b.trenches}`);
      console.log(`  handle yang sebelumnya NOL baris fomo_wallet: ${h.handleBaru.length}${h.handleBaru.length ? ` (${h.handleBaru.slice(0, 15).join(", ")}${h.handleBaru.length > 15 ? ", …" : ""})` : ""}`);
    }
    const a = alamatPerSitus.get("arc") ?? new Set<string>();
    const b = alamatPerSitus.get("bsc") ?? new Set<string>();
    console.log(`\nIrisan alamat arc∩bsc: ${[...a].filter((x) => b.has(x)).length} dari ${a.size}/${b.size} (riset: harus 147/147)`);

    // Elit Global / handle inti yang kini punya alamat Arc
    const elit = new Set<string>();
    try {
      for (const r of db.prepare("SELECT handle FROM sumber_china WHERE jenis = 'alliance'").all() as Array<{ handle: string }>) elit.add(norm(r.handle));
    } catch { /* tabel belum ada */ }
    let inti = new Set<string>();
    try {
      const v = (db.prepare("SELECT value v FROM kv WHERE key = 'trader_inti'").get() as { v: string } | undefined)?.v;
      if (v) for (const x of JSON.parse(v) as string[]) inti.add(norm(x));
    } catch { inti = new Set(); }
    // setelah --tulis: dibaca dari DB; uji kering: dari daftar handle situs Arc
    const punyaArc = tulis
      ? new Set((db.prepare("SELECT DISTINCT handle FROM fomo_wallet WHERE chain = 'arc'").all() as Array<{ handle: string }>).map((r) => norm(r.handle)))
      : (handlePerSitus.get("arc") ?? new Set<string>());
    const elitArc = [...elit].filter((x) => punyaArc.has(x));
    const intiArc = [...inti].filter((x) => punyaArc.has(x));
    console.log(`Elit Global (sumber_china alliance): ${elit.size} handle, kini punya alamat Arc: ${elitArc.length}${elitArc.length ? ` (${elitArc.slice(0, 15).join(", ")})` : ""}`);
    console.log(`Handle inti (kv trader_inti): ${inti.size}, kini punya alamat Arc: ${intiArc.length}`);
    if (!tulis) console.log("\n(uji kering — jalankan lagi dengan --tulis untuk menyimpan)");
  } finally {
    db.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
