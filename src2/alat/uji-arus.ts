// UJI ARUS DOMPET (25 Sep 2026): fungsi murni + prosesSnapshot/arusTick/terimaKejadianStream end-to-end
// (SQLite in-memory + migrasi, TANPA jaringan).   npx tsx src2/alat/uji-arus.ts
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import {
  bandingkanSnapshot, nilaiArus, kelasWallet, kejadianBesar, perluKartu, bolehKartuJam, tingkatPantau, rencanaTingkat, pilihJadwal,
  prosesSnapshot, arusTick, terimaKejadianStream, holderDariMentah, top10TurunPct, daftarPosisiTerbuka, _resetArusUntukUji, _panggilanJendela,
  AMBANG_ARUS, JADWAL_ARUS,
  type SnapshotArus, type HolderArus, type ProfilWallet, type KejadianArus, type PasarArus, type DepsArus,
} from "../belajar/arusDompet.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000, J = 60 * M;
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };

const H = (wallet: string, jumlah: number, harga = 1, o: Partial<HolderArus> = {}): HolderArus => ({ wallet, jumlah, usd: jumlah * harga, tags: [], lp: false, ...o });
const snap = (ts: number, holders: HolderArus[], limit = 50): SnapshotArus => ({ ts, holders, limit });
const P = (o: Partial<ProfilWallet>): ProfilWallet => ({ tier: null, skorEdge: null, hitRate: null, hitRunner: null, nDinilai: null, holdMedianMenit: null, sprayIndex: null, roiMedian: null, ...o });
const cari = (k: KejadianArus[], w: string) => k.find((x) => x.wallet === w);

console.log("== bandingkanSnapshot ==");
{
  const profil = new Map<string, ProfilWallet>([["bagus", P({ tier: "A" })]]);
  const lama = snap(0, [H("bagus", 1000), H("penambah", 500), H("keluar", 300), H("tetap", 800), H("POOL", 1e6, 1, { lp: true, tags: ["lp"] })]);
  // harga naik 3× (usd berubah) — "tetap" jumlah sama
  const baru = snap(3 * M, [H("bagus", 600, 3), H("penambah", 1000, 3), H("tetap", 800, 3), H("baru", 200, 3), H("POOL", 5e5, 3, { lp: true, tags: ["lp"] })]);
  const k = bandingkanSnapshot(lama, baru, profil);
  const kb = cari(k, "bagus");
  uji("jual 40 % tas → KURANGI pct 40", kb?.jenis === "KURANGI" && Math.abs((kb.pctTas ?? 0) - 40) < 1e-9, kb);
  uji("USD jual = 400 token × harga baru 3 = $1200", Math.abs((kb?.usd ?? 0) - 1200) < 1e-6, kb?.usd);
  uji("profil tier A → kelas BAGUS", !!kb?.kelas.includes("BAGUS"), kb?.kelas);
  const kt = cari(k, "penambah");
  uji("tambah 2× → TAMBAH pct 100", kt?.jenis === "TAMBAH" && Math.abs((kt.pctTas ?? 0) - 100) < 1e-9, kt);
  const km = cari(k, "baru");
  uji("wallet baru (daftar tidak terpotong) → MASUK", km?.jenis === "MASUK" && km.pctTas === null, km);
  const kk = cari(k, "keluar");
  uji("hilang dari daftar tidak terpotong → KELUAR 100 %", kk?.jenis === "KELUAR" && kk.pctTas === 100, kk);
  uji("harga berubah tapi jumlah token tetap → BUKAN jual (tidak ada kejadian)", !cari(k, "tetap"), cari(k, "tetap"));
  uji("LP/pool diabaikan walau jumlahnya turun", !cari(k, "POOL"));
  uji("sisa ≤ 1 % → KELUAR", bandingkanSnapshot(snap(0, [H("x", 1000)]), snap(M, [H("x", 5)]), new Map())[0]?.jenis === "KELUAR");
  uji("perubahan < 5 % diabaikan", bandingkanSnapshot(snap(0, [H("x", 1000)]), snap(M, [H("x", 970)]), new Map()).length === 0);

  // daftar terpotong (limit 3): wallet hilang dengan jumlah ≤ batas daftar baru = ambigu (tergeser), dilewati
  const lamaP = snap(0, [H("a", 1000), H("b", 500), H("c", 100)], 3);
  const baruP = snap(M, [H("a", 1000), H("b", 500), H("d", 200)], 3);
  const kp = bandingkanSnapshot(lamaP, baruP, new Map());
  uji("daftar terpotong: 'c' (100 ≤ batas 200) hilang → ambigu, tidak ada kejadian", !cari(kp, "c"), kp);
  uji("daftar terpotong: 'd' 200 > batas lama 100 → MASUK", cari(kp, "d")?.jenis === "MASUK", kp);
  const kp2 = bandingkanSnapshot(snap(0, [H("a", 1000), H("b", 900), H("c", 800)], 3), snap(M, [H("b", 900), H("c", 800), H("e", 700)], 3), new Map());
  uji("daftar terpotong: 'a' 1000 hilang, batas baru 700 → KURANGI ≥ 30 % (batasBawah)", cari(kp2, "a")?.jenis === "KURANGI" && cari(kp2, "a")?.batasBawah === true && Math.abs((cari(kp2, "a")?.pctTas ?? 0) - 30) < 1e-9, kp2);

  uji("holderDariMentah: field nyata GMGN (amount_cur, usd_value, addr_type, exchange, tags, maker_token_tags, twitter_username, start_holding_at)", (() => {
    const h = holderDariMentah("bsc", { address: "0xABC", amount_cur: 10, usd_value: 5, addr_type: 0, exchange: "", tags: ["Smart_Degen"], maker_token_tags: ["sniper"], twitter_username: "x", start_holding_at: 100 });
    const lp = holderDariMentah("solana", { address: "Pool1", balance: 99, addr_type: 2, exchange: "pump_amm" });
    return h?.wallet === "0xabc" && h.jumlah === 10 && h.tags.includes("smart_degen") && h.tags.includes("sniper") && h.tags.includes("twitter") && h.pegangSejakMs === 100_000 && !h.lp && lp?.lp === true && lp.wallet === "Pool1";
  })());
}

console.log("== kelasWallet ==");
{
  uji("profil HILANG + tanpa tag + kecil → UNKNOWN (bukan BAGUS)", JSON.stringify(kelasWallet([], 100, null, 5000)) === JSON.stringify(["UNKNOWN"]));
  uji("profil hilang tapi besar → WHALE saja (bukan BAGUS)", JSON.stringify(kelasWallet([], 9000, undefined, 5000)) === JSON.stringify(["WHALE"]));
  uji("tier X walau hit_runner tinggi → BUKAN BAGUS", !kelasWallet([], 10, P({ tier: "X", hitRunner: 0.9, nDinilai: 20 }), 5000).includes("BAGUS"));
  uji("tier C tapi hit_runner 0,35 n 6 → BAGUS", kelasWallet([], 10, P({ tier: "C", hitRunner: 0.35, nDinilai: 6 }), 5000).includes("BAGUS"));
  uji("hit_runner 0,35 tapi n 3 → bukan BAGUS", !kelasWallet([], 10, P({ tier: "C", hitRunner: 0.35, nDinilai: 3 }), 5000).includes("BAGUS"));
  uji("hold_median 400 → PENAHAN; 10 → SCALPER", kelasWallet([], 1, P({ holdMedianMenit: 400 }), 5000).includes("PENAHAN") && kelasWallet([], 1, P({ holdMedianMenit: 10 }), 5000).includes("SCALPER"));
  const t = kelasWallet(["sniper", "bundler", "renowned", "smart_degen"], 1, null, 5000);
  uji("tag GMGN → SNIPER/BUNDLER/KOL/SMART", ["SNIPER", "BUNDLER", "KOL", "SMART"].every((x) => t.includes(x as never)), t);
}

console.log("== nilaiArus: tiap state ==");
{
  const kj = (wallet: string, jenis: KejadianArus["jenis"], pct: number | null, usd: number, kelas: KejadianArus["kelas"]): KejadianArus => ({ wallet, jenis, pctTas: pct, usd, kelas, jumlahLama: null, jumlahBaru: null });
  const now = 10 * J;
  const dasar: PasarArus = { nowMs: now, adaPembanding: true, snapshotKini: snap(now, [H("b1", 500), H("b2", 500), H("x", 100)]), top10TurunPct: 0, holderCountKini: 100, holderCountLalu: 100, beliTerakhirMs: now - 10 * M, pengamatanSejakMs: now - 5 * J };
  const profil = new Map<string, ProfilWallet>([["b1", P({ tier: "A" })], ["b2", P({ tier: "B" })]]);

  uji("belum ada pembanding → UNKNOWN", nilaiArus([], profil, { ...dasar, adaPembanding: false }).state === "UNKNOWN");
  const dist = nilaiArus([kj("b1", "KURANGI", 60, 750, ["BAGUS"]), kj("b2", "KURANGI", 60, 750, ["BAGUS"])], profil, dasar);
  uji("2 wallet BAGUS jual (1500 / (1500 + 1000 sisa) = 60 %) → DISTRIBUSI", dist.state === "DISTRIBUSI" && Math.abs((dist.ringkas.bagusJualPctTertimbang ?? 0) - 60) < 1e-9, dist);
  uji("hanya 1 wallet BAGUS jual besar → BUKAN DISTRIBUSI (butuh ≥ 2)", nilaiArus([kj("b1", "KELUAR", 100, 5000, ["BAGUS"])], profil, dasar).state !== "DISTRIBUSI");
  uji("top-10 non-LP turun 30 % → DISTRIBUSI", nilaiArus([], profil, { ...dasar, top10TurunPct: 30 }).state === "DISTRIBUSI");
  uji("MATI: tanpa beli 3 jam + holder turun + diamati ≥ 3 jam", nilaiArus([], profil, { ...dasar, beliTerakhirMs: now - 4 * J, holderCountKini: 90 }).state === "MATI");
  uji("bukan MATI bila baru diamati 1 jam", nilaiArus([], profil, { ...dasar, beliTerakhirMs: null, pengamatanSejakMs: now - J, holderCountKini: 90 }).state !== "MATI");
  const eks = nilaiArus([kj("w1", "MASUK", null, 6000, ["WHALE"]), kj("b1", "TAMBAH", 80, 400, ["BAGUS"])], profil, dasar);
  uji("2 wallet BAGUS/WHALE masuk/tambah ≥ 50 % & net smart > 0 → EKSPANSI", eks.state === "EKSPANSI" && eks.ringkas.whaleMasukUsd === 6000 && eks.ringkas.bagusMasukN === 2, eks);
  uji("tambah BAGUS hanya 20 % → tidak dihitung masuk → ABSORPSI", nilaiArus([kj("w1", "MASUK", null, 6000, ["WHALE"]), kj("b1", "TAMBAH", 20, 100, ["BAGUS"])], profil, dasar).state === "ABSORPSI");
  const abs = nilaiArus([kj("u", "KURANGI", 30, 50, ["UNKNOWN"])], profil, dasar);
  uji("selain itu → ABSORPSI", abs.state === "ABSORPSI" && abs.ringkas.kurangiN === 1, abs);
  uji("penahanMasihPegangPct: 1 penahan pegang, 1 keluar → 50 %", nilaiArus([kj("p2", "KELUAR", 100, 10, ["PENAHAN"])], new Map([["x", P({ holdMedianMenit: 500 })]]), dasar).ringkas.penahanMasihPegangPct === 50);
  uji("top10TurunPct: top-10 1000 → 700 = 30 %", Math.abs((top10TurunPct(snap(0, [H("a", 600), H("b", 400)]), snap(M, [H("a", 300), H("b", 400)])) ?? 0) - 30) < 1e-9);
}

console.log("== kartu: kejadianBesar / perluKartu / batas jam ==");
{
  const k = (o: Partial<KejadianArus>): KejadianArus => ({ wallet: "w", jenis: "KURANGI", pctTas: 10, usd: 10, kelas: ["UNKNOWN"], jumlahLama: null, jumlahBaru: null, ...o });
  uji("BAGUS jual 45 % → besar", kejadianBesar(k({ kelas: ["BAGUS"], pctTas: 45 })));
  uji("BAGUS jual 30 % → bukan besar", !kejadianBesar(k({ kelas: ["BAGUS"], pctTas: 30 })));
  uji("UNKNOWN jual 90 % → bukan besar", !kejadianBesar(k({ pctTas: 90 })));
  uji("WHALE masuk $6K → besar", kejadianBesar(k({ kelas: ["WHALE"], jenis: "MASUK", pctTas: null, usd: 6000 })));
  uji("state sama → tanpa kartu", !perluKartu("ABSORPSI", "ABSORPSI", false));
  uji("state berubah → kartu", perluKartu("ABSORPSI", "DISTRIBUSI", false));
  uji("UNKNOWN → ABSORPSI → tanpa kartu (bukan perubahan bermakna)", !perluKartu("UNKNOWN", "ABSORPSI", false));
  uji("state sama + kejadian besar → kartu", perluKartu("ABSORPSI", "ABSORPSI", true));
  const t0 = 100 * J;
  uji("maks 10 kartu/jam", !bolehKartuJam(Array.from({ length: 10 }, (_, i) => t0 - i * M), t0) && bolehKartuJam(Array.from({ length: 10 }, (_, i) => t0 - J - i * M), t0));
}

console.log("== tingkatPantau & penjadwalan ==");
{
  const tp = (o: Partial<Parameters<typeof tingkatPantau>[0]>) => tingkatPantau({ mcUsd: 200_000, dHarga1mPct: 0, dHarga5mPct: 0, txPerMenit: 10, txRata30m: 10, ...o });
  uji("MC $200K & Δ1m +20 % → PANAS", tp({ dHarga1mPct: 20 }).tingkat === "PANAS");
  uji("MC $200K & Δ5m −35 % → PANAS", tp({ dHarga5mPct: -35 }).tingkat === "PANAS");
  uji("MC $200K & tx 3,5× rata 30 mnt → PANAS", tp({ txPerMenit: 35 }).tingkat === "PANAS");
  uji("ekstrem tapi MC $2 jt → HANGAT (bukan PANAS)", tp({ mcUsd: 2e6, dHarga1mPct: 20 }).tingkat === "HANGAT");
  uji("MC tak diketahui & ekstrem → HANGAT", tp({ mcUsd: null, dHarga1mPct: 20 }).tingkat === "HANGAT");
  uji("Δ5m 12 % → HANGAT", tp({ dHarga5mPct: 12 }).tingkat === "HANGAT");
  uji("tenang (Δ kecil, tx normal) → DINGIN", tp({ dHarga1mPct: 1, dHarga5mPct: 2 }).tingkat === "DINGIN");
  uji("tanpa data harga/tx → HANGAT", tingkatPantau({ mcUsd: null, dHarga1mPct: null, dHarga5mPct: null, txPerMenit: null, txRata30m: null }).tingkat === "HANGAT");

  const r3 = rencanaTingkat([{ key: "a", tingkat: "PANAS", skor: 3 }, { key: "b", tingkat: "PANAS", skor: 1.2 }, { key: "c", tingkat: "PANAS", skor: 2 }]);
  uji("3 PANAS → hanya 2 skor tertinggi tetap PANAS, sisanya HANGAT", r3.get("a") === "PANAS" && r3.get("c") === "PANAS" && r3.get("b") === "HANGAT", [...r3]);
  const banyak = [{ key: "p", tingkat: "PANAS" as const, skor: 5 }, ...Array.from({ length: 12 }, (_, i) => ({ key: `h${i}`, tingkat: "HANGAT" as const, skor: i }))];
  const rb = rencanaTingkat(banyak);
  const laju = [...rb.values()].reduce((a, t) => a + 60_000 / JADWAL_ARUS.intervalMs[t], 0);
  uji("permintaan 13,5/mnt > anggaran 10 → turun sampai ≤ 10/mnt", laju <= JADWAL_ARUS.anggaranPerMenit + 1e-9, laju);
  uji("yang diturunkan HANGAT skor terendah dulu; PANAS tetap", rb.get("p") === "PANAS" && rb.get("h0") === "DINGIN" && rb.get("h11") === "HANGAT", [...rb]);

  const now = 1000 * M;
  const jd = pilihJadwal([
    { key: "dingin-lama", tingkat: "DINGIN", terakhirMs: now - 10 * M },
    { key: "hangat-belum", tingkat: "HANGAT", terakhirMs: now - 30_000 },
    { key: "panas", tingkat: "PANAS", terakhirMs: now - 45_000 },
    { key: "hangat", tingkat: "HANGAT", terakhirMs: now - 70_000 },
    { key: "baru", tingkat: "DINGIN", terakhirMs: null },
  ], now, 10);
  uji("PANAS didahulukan, lalu HANGAT, lalu DINGIN; belum jatuh tempo dilewati", jd[0] === "panas" && jd[1] === "hangat" && !jd.includes("hangat-belum") && jd.length === 4, jd);
  uji("sisa anggaran 2 → hanya 2 dipanggil", pilihJadwal([{ key: "a", tingkat: "DINGIN", terakhirMs: null }, { key: "b", tingkat: "DINGIN", terakhirMs: null }, { key: "c", tingkat: "PANAS", terakhirMs: null }], now, 2).join() === "c,a");
}

console.log("== prosesSnapshot end-to-end: kartu hanya saat state berubah ==");
{
  const db = baruDb();
  _resetArusUntukUji();
  const CA = "TokArus1111";
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('solana', ?, 'ARUS', 0, 0)").run(CA);
  const ins = db.prepare("INSERT INTO wallet_profil_snapshot (as_of, chain, wallet, tier, hit_runner, n_dinilai, hold_median_menit) VALUES (?, 'solana', ?, ?, ?, ?, ?)");
  ins.run(1, "B1", "C", 0.1, 3, 10);        // profil LAMA (tier C) …
  ins.run(2, "B1", "A", 0.4, 10, 500);      // … terbaru tier A → BAGUS (as_of terbaru yang dipakai)
  ins.run(2, "B2", "B", 0.3, 8, 50);
  const plan = db.prepare("EXPLAIN QUERY PLAN SELECT tier FROM wallet_profil_snapshot WHERE chain = ? AND wallet = ? ORDER BY as_of DESC LIMIT 1").all("solana", "B1") as Array<{ detail: string }>;
  uji("lookup profil memakai indeks (tanpa SCAN / lower())", plan.some((p) => /USING (COVERING )?INDEX idx_wps_asof/.test(p.detail)) && !plan.some((p) => /^SCAN/.test(p.detail)), plan);

  const raw = (w: string, j: number, harga = 0.001) => ({ address: w, amount_cur: j, usd_value: j * harga, addr_type: 0, exchange: "", tags: [], maker_token_tags: [] });
  const pos = { chain: "solana", ca: CA, sumber: ["uji"] };
  const t0 = 100 * J;
  const r1 = prosesSnapshot(pos, [raw("B1", 1e6), raw("B2", 1e6), raw("U1", 5e5)], t0);
  uji("snapshot pertama → UNKNOWN, tanpa kartu", r1.state === "UNKNOWN" && r1.kartu === null, r1.state);
  const r2 = prosesSnapshot(pos, [raw("B1", 1e6, 0.002), raw("B2", 1e6, 0.002), raw("U1", 5e5, 0.002)], t0 + 3 * M);
  uji("harga naik 2×, jumlah sama → 0 kejadian, ABSORPSI, tanpa kartu (UNKNOWN→ABSORPSI)", r2.kejadianBaru.length === 0 && r2.state === "ABSORPSI" && r2.kartu === null, r2);
  const r3 = prosesSnapshot(pos, [raw("B1", 4e5), raw("B2", 3e5), raw("U1", 5e5)], t0 + 6 * M);
  uji("2 wallet BAGUS jual 60 % & 70 % → DISTRIBUSI + kartu", r3.state === "DISTRIBUSI" && r3.kartu !== null && /ARUS DOMPET \$ARUS/.test(r3.kartu ?? "") && /PAPER \/ pantauan, bukan saran/.test(r3.kartu ?? ""), r3.kartu);
  uji("kartu memuat kelas & % tas", /BAGUS/.test(r3.kartu ?? "") && /KURANGI 60% tas/.test(r3.kartu ?? ""), r3.kartu);
  const r4 = prosesSnapshot(pos, [raw("B1", 4e5), raw("B2", 3e5), raw("U1", 5e5)], t0 + 9 * M);
  uji("state tetap DISTRIBUSI, tanpa kejadian besar baru → TANPA kartu", r4.state === "DISTRIBUSI" && r4.kartu === null, r4.state);
  const nState = (db.prepare("SELECT COUNT(*) n FROM arus_state WHERE ca = ?").get(CA) as { n: number }).n;
  const nKej = (db.prepare("SELECT COUNT(*) n FROM arus_kejadian WHERE ca = ?").get(CA) as { n: number }).n;
  uji("arus_state 4 baris, arus_kejadian 2 baris", nState === 4 && nKej === 2, { nState, nKej });

  // stream: B1 menjual seluruh sisa lewat trade on-chain → KELUAR (kejadian besar) → kartu walau state tetap
  const rs = terimaKejadianStream({ chain: "solana", ca: CA, ts: t0 + 10 * M, wallet: "B1", arah: "jual", jumlahToken: 4e5, usd: 400 });
  uji("terimaKejadianStream: jual seluruh tas BAGUS → KELUAR 100 %, kejadian besar → kartu", rs.kejadianBaru[0]?.jenis === "KELUAR" && rs.kejadianBaru[0]?.kelas.includes("BAGUS") && rs.kartu !== null, rs.kejadianBaru);
  const r5 = prosesSnapshot(pos, [raw("B2", 3e5), raw("U1", 5e5)], t0 + 12 * M);
  uji("stream aktif → beda snapshot TIDAK menghasilkan kejadian dobel", r5.kejadianBaru.length === 0, r5.kejadianBaru);

  const mig = fs.readFileSync(path.join(process.cwd(), "src2/db/migrations/141_arus_dompet.sql"), "utf8").replace(/--.*$/gm, "");
  uji("migrasi 141 HANYA CREATE TABLE/INDEX", !/\b(DROP|ALTER|DELETE|UPDATE|INSERT)\b/i.test(mig) && /CREATE TABLE IF NOT EXISTS arus_snapshot/.test(mig));
}

console.log("== arusTick: anggaran panggilan, PANAS didahulukan, ban dihormati ==");
{
  const db = baruDb();
  _resetArusUntukUji();
  const now = 500 * J;
  const insNp = db.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, harga_masuk) VALUES ('np_riset', ?, ?, 'aktif', 1)");
  for (let i = 0; i < 20; i++) insNp.run(`Ca${i}`, now - J);
  db.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, harga_masuk) VALUES ('np_riset', 'CaTutup', ?, 'tutup', 1)").run(now - J);
  // Ca7 PANAS: MC $100K, harga +40 % dalam 5 mnt (token_snapshots)
  const tid = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('solana', 'Ca7', 'PNS', 0, 0)").run().lastInsertRowid);
  const ts = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)");
  ts.run(tid, now - 6 * M, 1, 70_000); ts.run(tid, now - 2 * M, 1.2, 84_000); ts.run(tid, now - 20_000, 1.4, 100_000);
  uji("daftarPosisiTerbuka: 20 aktif (tutup tidak ikut)", daftarPosisiTerbuka(now, db).length === 20);

  const dipanggil: string[] = [];
  let boleh = true;
  const kartu: string[] = [];
  const deps: DepsArus = {
    ambilHolder: async (_c, ca) => { dipanggil.push(ca); return [{ address: "W1", amount_cur: 100, usd_value: 100, addr_type: 0 }, { address: "W2", amount_cur: 50, usd_value: 50, addr_type: 0 }]; },
    kirimKartu: (t) => kartu.push(t),
    bolehPanggil: () => boleh,
  };
  const h1 = await arusTick(now, deps);
  uji("tick 1: ≤ 8 posisi/tick", h1.panggilan <= JADWAL_ARUS.maksPosisiPerTick && h1.panggilan === 8, h1.panggilan);
  uji("tick 1: posisi PANAS (Ca7) dipanggil PERTAMA", dipanggil[0] === "Ca7" && h1.tingkat["solana:Ca7"] === "PANAS", { d: dipanggil[0], t: h1.tingkat["solana:Ca7"] });
  const dariTick1 = dipanggil.length;
  const h2 = await arusTick(now + 15_000, deps);
  const tick2 = dipanggil.slice(dariTick1);
  uji("tick 2 (+15 dtk): total jendela 60 dtk ≤ 10", h1.panggilan + h2.panggilan <= JADWAL_ARUS.anggaranPerMenit && _panggilanJendela(now + 15_000) <= 10, { a: h1.panggilan, b: h2.panggilan });
  const h3 = await arusTick(now + 30_000, deps);
  uji("tick 3 (+30 dtk): anggaran habis → 0 panggilan", h3.panggilan === 0, h3.panggilan);
  const sebelum = dipanggil.length;
  const h4 = await arusTick(now + 61_000, deps);
  const tick4 = dipanggil.slice(sebelum);
  uji("tick 4 (+61 dtk): jendela bergeser → panggilan lagi; PANAS (40 dtk) diulang lebih dulu; posisi tick 2 (46 dtk lalu, HANGAT 60 dtk) TIDAK diulang",
    h4.panggilan > 0 && tick4[0] === "Ca7" && tick2.length > 0 && tick4.every((c) => !tick2.includes(c)), { tick2, tick4 });
  const perCa = new Map<string, number>(); for (const c of dipanggil) perCa.set(c, (perCa.get(c) ?? 0) + 1);
  uji("tidak ada posisi dipanggil > 2× dalam 61 dtk", [...perCa.values()].every((n) => n <= 2), [...perCa]);
  boleh = false;
  const h5 = await arusTick(now + 200_000, deps);
  uji("ban/401 (bolehPanggil=false) → 0 panggilan", h5.panggilan === 0);
  boleh = true;
  _resetArusUntukUji();
  const kosong: DepsArus = { ...deps, ambilHolder: async () => [] };
  const h6 = await arusTick(now + 400_000, kosong);
  const h7 = await arusTick(now + 415_000, kosong);
  uji("hasil kosong 3× beruntun → ditahan 10 mnt (tick berikutnya 0 panggilan)", h6.panggilan === 3 && h7.panggilan === 0, { h6: h6.panggilan, h7: h7.panggilan });
  const tanpaPosisi = baruDb();
  _resetArusUntukUji();
  let terpanggil = 0;
  const h8 = await arusTick(now, { ...deps, bolehPanggil: () => { terpanggil++; return true; } });
  uji("gate: tanpa posisi terbuka → tidak melakukan apa pun", h8.posisi === 0 && h8.panggilan === 0 && terpanggil === 0);
  void tanpaPosisi;
  uji("AMBANG_ARUS v0 di satu objek", AMBANG_ARUS.versi === "v0" && AMBANG_ARUS.distribusiBagusJualPct === 40);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
