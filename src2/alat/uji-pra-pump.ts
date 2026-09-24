// UJI BUKU BESAR PRA-PUMP + PENILAIAN DOMPET BELAJAR (25 Sep 2026): fungsi murni + praPumpTick/dompetSinyalTick end-to-end
// (SQLite in-memory + migrasi, GMGN di-mock, TANPA jaringan).   npx tsx src2/alat/uji-pra-pump.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import {
  deteksiRunner, peranPembeli, nilaiPembeli, skorBeta, priorDariPop, tentukanKelas, labelPercobaan, hitungTakTerkait, evaluasiSinyal,
  nilaiKejujuran, AnggaranApi, pembeliTick, praPumpTick, dompetSinyalTick, kelasDompet, walletCepatDompet, kejujuranKol,
  barisHarianPraPump, ringkasPraPump, AMBANG_PRA_PUMP, type TitikHarga, type DepsPraPump, type DepsSinyal,
} from "../belajar/bukuPraPump.js";
import { kelasWallet, muatProfil, type ProfilWallet } from "../belajar/arusDompet.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000, J = 60 * M, HR = 24 * J;
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = Date.UTC(2026, 8, 25, 12, 0, 0);

/** Deret runner: harga 1 datar, pump mulai di tPump (1,6 → 3 → 6 → 8 puncak), lalu bertahan 6. Snapshot tiap 5 mnt. */
function deretRunner(dari: number, sampai: number, tPump: number): TitikHarga[] {
  const out: TitikHarga[] = [];
  for (let t = dari; t <= sampai; t += 5 * M) {
    const k = (t - tPump) / (5 * M);
    const h = k <= 0 ? 1 : k === 1 ? 1.6 : k === 2 ? 3 : k === 3 ? 6 : k === 4 ? 8 : 6;
    out.push({ ts: t, harga: h, mc: h * 1e6 });
  }
  return out;
}
function tambahToken(db: Database.Database, chain: string, ca: string, deret: TitikHarga[], o: { lahir?: number; creator?: string; updated?: number } = {}): number {
  const id = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, pair_created_at, gmgn_json) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(chain, ca, ca.slice(0, 5), deret[0]?.ts ?? T, o.updated ?? T, o.lahir ?? null, o.creator ? JSON.stringify({ dev: { creator_address: o.creator } }) : null).lastInsertRowid);
  const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd) VALUES (?, ?, ?, ?)");
  for (const p of deret) ins.run(id, p.ts, p.harga, p.mc ?? p.harga * 1e6);
  return id;
}

console.log("== deteksiRunner ==");
{
  const tPump = T - 10 * J;
  const r = deteksiRunner(deretRunner(T - 20 * J, T - 2 * J, tPump));
  uji("runner 8× terdeteksi, dasar 1, puncak 8", !!r && Math.abs(r.puncakX - 8) < 1e-9 && r.hargaDasar === 1, r);
  uji("menit pump mulai = awal jendela ≤ 15 mnt tempat naik ≥ 50 % (tepat)", r?.tPumpMulai === tPump && r.pumpPresisi === "tepat", r && { t: r.tPumpMulai - tPump, p: r.pumpPresisi });
  uji("t puncak = snapshot harga 8", r?.tPuncak === tPump + 20 * M, r?.tPuncak);
  const datar = deretRunner(T - 20 * J, T - 2 * J, tPump).map((p) => ({ ...p, harga: Math.min(p.harga, 3) }));
  uji("naik 3× saja → bukan runner", deteksiRunner(datar) === null);
  const spike = Array.from({ length: 40 }, (_, i) => ({ ts: T - 40 * 5 * M + i * 5 * M, harga: i === 20 ? 9 : 1 }));
  uji("satu lonjakan 9× (umpan rusak) tanpa konfirmasi ≥ 2 snapshot ≥ 4× → bukan runner", deteksiRunner(spike) === null);
  const sampah = deretRunner(T - 20 * J, T - 2 * J, tPump).map((p) => (p.harga > 1 ? { ...p, harga: p.harga * 1e5, liq: 0 } : { ...p, liq: 20_000 }));
  uji("puncak dengan likuiditas $0 (pool kosong/umpan rusak) → bukan runner", deteksiRunner(sampah) === null, deteksiRunner(sampah));
  const jarang = [{ ts: T - 10 * J, harga: 1 }, { ts: T - 9 * J, harga: 1 }, { ts: T - 8 * J, harga: 5 }, { ts: T - 7 * J, harga: 7 }];
  const rj = deteksiRunner(jarang);
  uji("snapshot jarang (jam-an) → pump mulai 'kasar' = snapshot terakhir sebelum sentuh 1,5×", rj?.pumpPresisi === "kasar" && rj.tPumpMulai === T - 9 * J, rj);
}

console.log("== peran & nilaiPembeli ==");
{
  const w = { tLahir: T - 100 * M, tPumpMulai: T, tPuncak: T + 60 * M };
  uji("masuk 10 mnt sebelum pump → PRA_PUMP", peranPembeli(T - 10 * M, w) === "PRA_PUMP");
  uji("masuk 1 mnt sebelum pump → SAAT_PUMP", peranPembeli(T - 1 * M, w) === "SAAT_PUMP");
  uji("masuk 95 mnt sebelum pump & ≤ 10 mnt sejak lahir → AWAL", peranPembeli(T - 95 * M, w) === "AWAL");
  uji("masuk 80 mnt sebelum pump (bukan awal) → DINI", peranPembeli(T - 80 * M, w) === "DINI");
  uji("masuk sesudah puncak → TELAT", peranPembeli(T + 90 * M, w) === "TELAT");
  const s = (o: Record<string, unknown>) => ({ address: "W1", addr_type: 0, exchange: "", start_holding_at: (T - 10 * M) / 1000, history_bought_cost: 100, ...o });
  uji("pool (addr_type 2) dibuang", !nilaiPembeli(s({ addr_type: 2 }), "solana", w, 1e6, null).ok);
  uji("dev (alamat = creator) dibuang", !nilaiPembeli(s({ address: "DEV" }), "solana", w, 1e6, "DEV").ok);
  uji("sniper murni (tidak jual cepat) dibuang", (() => { const h = nilaiPembeli(s({ tags: ["sniper"] }), "solana", w, 1e6, null); return !h.ok && h.alasan === "sniper_bundler_murni"; })());
  const dump = nilaiPembeli(s({ tags: ["sniper"], end_holding_at: (T + 5 * M) / 1000, sell_amount_percentage: 1, amount_cur: 0 }), "solana", w, 1e6, null);
  uji("sniper yang jual 100 % ≤ 15 mnt ke pump → dicatat bahaya", dump.ok && dump.p.bahaya && dump.p.soldPct === 100, dump);
  const dl = nilaiPembeli(s({ native_transfer: { from_address: "DEV" } }), "solana", w, 1e6, "DEV");
  uji("didanai creator → bahaya dev-linked", dl.ok && dl.p.bahaya && (dl.p.alasanBahaya ?? "").includes("dev-linked"), dl);
  const ok = nilaiPembeli(s({ address: "0xABCdef", avg_cost: 0.002 }), "bsc", w, 1e6, null);
  uji("EVM huruf kecil, menit relatif −10, mc_masuk = avg_cost × supply", ok.ok && ok.p.wallet === "0xabcdef" && ok.p.menitRelatif === -10 && ok.p.mcMasuk === 2000, ok);
}

console.log("== skorBeta + peluruhan, kelas ==");
{
  const prior = priorDariPop(0.1);
  const baru = skorBeta([0, 1, 2].map((i) => ({ ts: T - i * J, hit: true })), T, prior);
  const lama = skorBeta([0, 1, 2].map((i) => ({ ts: T - 60 * HR - i * J, hit: true })), T, prior);
  uji("3 hit baru → skor 0,40", Math.abs(baru.mean - 3.6 / 9) < 1e-3, baru.mean);
  uji("3 hit 60 hari lalu → bukti melemah (skor mendekati prior 0,1)", lama.mean < 0.15 && lama.mean > 0.1 && lama.nEff < 0.3, lama);
  const f = (beta: ReturnType<typeof skorBeta>, o: Partial<Parameters<typeof tentukanKelas>[0]> = {}) => tentukanKelas({ beta, nPra15: 3, nAwalPra: 3, nBahaya: 0, devLinked: false, buyUsdMedian: 100, holdMedianMenit: 120, handle: null, ...o }, 0.1);
  uji("3 runner ≤ 15 mnt pra-pump + skor 0,40 → INSIDER", f(baru).kelas === "INSIDER", f(baru));
  const spray = skorBeta([...[0, 1, 2].map((i) => ({ ts: T - i * J, hit: true })), ...Array.from({ length: 20 }, (_, i) => ({ ts: T - 2 * HR - i * J, hit: false }))], T, prior);
  uji("pola sama tapi 20 token mati di penyebut → BUKAN INSIDER/ALPHA", !["INSIDER", "ALPHA"].includes(f(spray).kelas), f(spray));
  uji("bukti lama saja → tidak INSIDER lagi", f(lama).kelas !== "INSIDER", f(lama));
  uji("2 runner AWAL/PRA + 2/2 hit → ALPHA", tentukanKelas({ beta: skorBeta([{ ts: T, hit: true }, { ts: T, hit: true }], T, prior), nPra15: 1, nAwalPra: 2, nBahaya: 0, devLinked: false, buyUsdMedian: null, holdMedianMenit: null, handle: null }, 0.1).kelas === "ALPHA");
  uji("jual cepat ke pump 2 runner → BAHAYA mengalahkan INSIDER", f(baru, { nBahaya: 2 }).kelas === "BAHAYA");
  uji("KOL/PAUS/PENAHAN jadi flag", (() => { const k = f(spray, { handle: "abc", buyUsdMedian: 9000, holdMedianMenit: 500 }); return k.kelas === "KOL" && k.flags.includes("PAUS") && k.flags.includes("PENAHAN"); })());
}

console.log("== labelPercobaan, klaster, kejujuran ==");
{
  const datar = [{ ts: T - 5 * M, harga: 1 }, { ts: T + J, harga: 1.2 }, { ts: T + 20 * J, harga: 0.5 }];
  uji("token datar 24 jam → MISS", labelPercobaan(T, datar, T + 2 * HR, null).hasil === "MISS");
  uji("token datar tapi belum 24 jam → TUNGGU", labelPercobaan(T, datar, T + 2 * J, null).hasil === "TUNGGU");
  const naik = [{ ts: T - 5 * M, harga: 1 }, { ts: T + J, harga: 5 }, { ts: T + 2 * J, harga: 6 }];
  uji("naik 6× dengan 2 snapshot ≥ 4× → HIT", labelPercobaan(T, naik, T + 3 * J, null).hasil === "HIT");
  uji("tanpa harga beli → TAK_TERNILAI", labelPercobaan(T, [], T + 2 * HR, null).hasil === "TAK_TERNILAI");
  uji("runner diketahui & beli sebelum pump → HIT", labelPercobaan(T - 30 * M, [], T + 2 * HR, { tPumpMulai: T, puncakX: 8 }).hasil === "HIT");
  const funder = new Map<string, string | null>([["A", "F"], ["B", "F"], ["C", null], ["D", "C"]]);
  uji("klaster dana: A,B satu funder; D didanai C → 2 wallet tak terkait", hitungTakTerkait(["A", "B", "C", "D"], funder) === 2);
  uji("sinyal: 2 wallet satu klaster → tidak lolos", !evaluasiSinyal([{ wallet: "A", ts: T, kelas: "INSIDER" }, { wallet: "B", ts: T, kelas: "ALPHA" }], funder, T + M).lolos);
  uji("sinyal: 2 wallet tak terkait dalam 60 mnt → lolos", evaluasiSinyal([{ wallet: "A", ts: T, kelas: "INSIDER" }, { wallet: "C", ts: T + 30 * M, kelas: "ALPHA" }], funder, T + 40 * M).lolos);
  uji("sinyal: beli di luar 60 mnt tidak dihitung", !evaluasiSinyal([{ wallet: "A", ts: T - 2 * J, kelas: "INSIDER" }, { wallet: "C", ts: T, kelas: "ALPHA" }], funder, T + M).lolos);
  uji("kejujuran: jual 20 mnt sesudah posting saat pengikut beli → merah", nilaiKejujuran({ tPosting: T, jual: [T + 20 * M], pengikutN: 2 }).merah);
  uji("kejujuran: jual 3 jam sesudah posting → bukan merah", !nilaiKejujuran({ tPosting: T, jual: [T + 3 * J], pengikutN: 2 }).merah);
  uji("kejujuran: jual cepat tapi tak ada pengikut → bukan merah", !nilaiKejujuran({ tPosting: T, jual: [T + 5 * M], pengikutN: 0 }).merah);
}

console.log("== anggaran API per tick ==");
{
  const db = baruDb();
  for (let i = 0; i < 5; i++) {
    const tP = T - 10 * J;
    tambahToken(db, "solana", `RUN${i}`, deretRunner(T - 20 * J, T - 2 * J, tP));
  }
  let panggil = 0;
  const deps: DepsPraPump = { ambilTopTraders: async () => { panggil++; return [{ address: "X", addr_type: 0, start_holding_at: (T - 11 * J) / 1000 }]; }, bolehPanggil: () => true };
  const { deteksiRunnerTick } = await import("../belajar/bukuPraPump.js");
  await deteksiRunnerTick(T, db);
  const h = await pembeliTick(T, deps, new AnggaranApi(2), db);
  uji("anggaran 2 → hanya 2 panggilan walau 5 runner menunggu", panggil === 2 && h.panggilan === 2, { panggil, h });
  panggil = 0;
  await pembeliTick(T, { ...deps, bolehPanggil: () => false }, new AnggaranApi(10), db);
  uji("GMGN di-ban/ditahan → 0 panggilan", panggil === 0);
  const kosong: DepsPraPump = { ambilTopTraders: async () => { panggil++; return []; }, bolehPanggil: () => true };
  panggil = 0;
  await pembeliTick(T, kosong, new AnggaranApi(10), db);
  uji(`hasil kosong ${AMBANG_PRA_PUMP.kosongBeruntunMaks}× beruntun → berhenti tick`, panggil === AMBANG_PRA_PUMP.kosongBeruntunMaks, panggil);
  const db2 = baruDb();
  for (let i = 0; i < 12; i++) tambahToken(db2, "solana", `R${i}`, deretRunner(T - 20 * J, T - 2 * J, T - 10 * J));
  panggil = 0;
  const r = await praPumpTick(T, { ambilTopTraders: async () => { panggil++; return [{ address: "Y", addr_type: 0, start_holding_at: (T - 11 * J) / 1000 }]; }, bolehPanggil: () => true });
  uji(`praPumpTick 12 runner baru → panggilan ≤ ${AMBANG_PRA_PUMP.maksPanggilanPerTick} (maks ${AMBANG_PRA_PUMP.maksRunnerPerTick} runner/tick)`, panggil <= AMBANG_PRA_PUMP.maksPanggilanPerTick && panggil === AMBANG_PRA_PUMP.maksRunnerPerTick && r?.runner.runnerBaru === 12, { panggil, r: r?.runner });
}

console.log("== end-to-end: runner → pembeli → penyebut → kelas → riwayat ==");
{
  const db = baruDb();
  const runner = ["RA", "RB", "RC"];
  const tPump: Record<string, number> = { RA: T - 12 * J, RB: T - 9 * J, RC: T - 6 * J };
  for (const ca of runner) tambahToken(db, "solana", ca, deretRunner(T - 23 * J, T - 1 * J, tPump[ca]!), { lahir: T - 40 * J, creator: "DEVW" });
  const detik = (ms: number) => ms / 1000;
  const traders = (ca: string): Array<Record<string, unknown>> => {
    const p = tPump[ca]!;
    const rows: Array<Record<string, unknown>> = [
      { address: "INS", addr_type: 0, start_holding_at: detik(p - 10 * M), history_bought_cost: 500, amount_cur: 10, native_transfer: { from_address: "FUNDX" } },
      { address: "INS2", addr_type: 0, start_holding_at: detik(p - 12 * M), history_bought_cost: 400, amount_cur: 10 },
      { address: "INS3", addr_type: 0, start_holding_at: detik(p - 9 * M), history_bought_cost: 300, amount_cur: 10, native_transfer: { from_address: "FUNDX" } },
      { address: "SPRAY", addr_type: 0, start_holding_at: detik(p - 8 * M), history_bought_cost: 200, amount_cur: 10 },
      { address: "DEVW", addr_type: 0, start_holding_at: detik(p - 300 * M), history_bought_cost: 1 },
      { address: "POOLX", addr_type: 2, exchange: "pump_amm", start_holding_at: detik(p - 300 * M) },
      { address: "SNIP", addr_type: 0, tags: ["sniper"], start_holding_at: detik(p - 30 * M), amount_cur: 5 },
      { address: "LATE", addr_type: 0, start_holding_at: detik(p + 10 * M), history_bought_cost: 50, amount_cur: 1 },
      { address: "FUNDED", addr_type: 0, start_holding_at: detik(p - 20 * M), native_transfer: { from_address: "DEVW" }, amount_cur: 3 },
    ];
    if (ca !== "RC") rows.push({ address: "DUMP", addr_type: 0, tags: ["bundler"], start_holding_at: detik(p - 20 * M), end_holding_at: detik(p + 5 * M), sell_amount_percentage: 1, amount_cur: 0 });
    return rows;
  };
  // SPRAY membeli 20 token mati (dt_tape) 2–4 hari lalu — penyebut
  let idDt = 1;
  const insDt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada, usd) VALUES (?, 'solana', ?, 'buy', 'swap', ?, ?, ?, 50)");
  for (let i = 0; i < 20; i++) {
    const tb = T - 2 * HR - i * 3 * J;
    tambahToken(db, "solana", `MATI${i}`, [{ ts: tb - 5 * M, harga: 1 }, { ts: tb + J, harga: 1.1 }, { ts: tb + 20 * J, harga: 0.3 }], { updated: tb + 20 * J });
    insDt.run(idDt++, "SPRAY", `MATI${i}`, tb, tb);
  }
  let panggil = 0;
  const deps: DepsPraPump = { ambilTopTraders: async (_c, ca) => { panggil++; return traders(ca); }, bolehPanggil: () => true };
  const h1 = await praPumpTick(T, deps);
  uji("3 runner baru terdeteksi dari token_snapshots", h1?.runner.runnerBaru === 3, h1?.runner);
  uji("3 panggilan GMGN (1/runner)", panggil === 3, panggil);
  const peran = db.prepare("SELECT wallet, peran, bahaya FROM pump_pembeli WHERE ca = 'RA'").all() as Array<{ wallet: string; peran: string; bahaya: number }>;
  const pw = (w: string) => peran.find((x) => x.wallet === w);
  uji("dev, pool, sniper murni dibuang", !pw("DEVW") && !pw("POOLX") && !pw("SNIP"), peran);
  uji("INS → PRA_PUMP, LATE → SAAT_PUMP", pw("INS")?.peran === "PRA_PUMP" && pw("LATE")?.peran === "SAAT_PUMP", peran);
  uji("DUMP (bundler jual ke pump) dicatat bahaya", pw("DUMP")?.bahaya === 1 && pw("FUNDED")?.bahaya === 1, peran);
  const pc = db.prepare("SELECT hasil, COUNT(*) n FROM dompet_percobaan WHERE wallet = 'SPRAY' GROUP BY hasil").all() as Array<{ hasil: string; n: number }>;
  uji("penyebut SPRAY: 3 HIT (runner) + 20 MISS (token mati dari dt_tape)", pc.find((x) => x.hasil === "HIT")?.n === 3 && pc.find((x) => x.hasil === "MISS")?.n === 20, pc);
  const k = (w: string) => kelasDompet("solana", w, db);
  uji("INS → INSIDER", k("INS")?.kelas === "INSIDER", k("INS"));
  uji("SPRAY (sering beli token mati) → BUKAN INSIDER/ALPHA", !!k("SPRAY") && !["INSIDER", "ALPHA"].includes(k("SPRAY")!.kelas), k("SPRAY"));
  uji("DUMP → BAHAYA (jual cepat ke pump 2 runner)", k("DUMP")?.kelas === "BAHAYA", k("DUMP"));
  uji("FUNDED (didanai creator) → BAHAYA", k("FUNDED")?.kelas === "BAHAYA", k("FUNDED"));
  uji("riwayat awal tercatat (arah baru)", (db.prepare("SELECT COUNT(*) n FROM dompet_skor_riwayat WHERE wallet = 'INS' AND arah = 'baru'").get() as { n: number }).n === 1);

  // arusDompet memakai kelas belajar
  const pInsider: ProfilWallet = { tier: null, skorEdge: null, hitRate: null, hitRunner: null, nDinilai: null, holdMedianMenit: null, sprayIndex: null, roiMedian: null, kelasBelajar: "INSIDER" };
  uji("arus: kelas belajar INSIDER → BAGUS + INSIDER", (() => { const kk = kelasWallet([], 100, pInsider, 5000); return kk.includes("BAGUS") && kk.includes("INSIDER"); })());
  uji("arus: tier A tapi BAHAYA → tidak BAGUS", !kelasWallet([], 100, { ...pInsider, tier: "A", kelasBelajar: "BAHAYA" }, 5000).includes("BAGUS"));
  const prof = muatProfil(db, "solana", ["INS", "DUMP", "TIDAKADA"]);
  uji("arus: muatProfil memuat kelas belajar dari dompet_skor", prof.get("INS")?.kelasBelajar === "INSIDER" && prof.get("DUMP")?.kelasBelajar === "BAHAYA" && !prof.has("TIDAKADA"), [...prof.entries()]);
  uji("jalur cepat: wallet INSIDER/ALPHA Solana ditambahkan (handle dompet:…)", walletCepatDompet(15, db).some((x) => x.wallet === "INS" && x.handle === "dompet:INSIDER"));

  // SINYAL: INS + INS3 satu klaster dana (FUNDX) → tidak lolos; INS2 menyusul → lolos
  const kartu: string[] = [];
  const paper: string[] = [];
  const dS: DepsSinyal = { kirimKartu: (t) => kartu.push(t), catatPaper: async (_c, ca) => { paper.push(ca); return true; } };
  await dompetSinyalTick(T, dS); // kursor awal
  insDt.run(idDt++, "INS", "TOKZ", T + 1 * M, T + 1 * M);
  insDt.run(idDt++, "INS3", "TOKZ", T + 2 * M, T + 2 * M);
  const s1 = await dompetSinyalTick(T + 3 * M, dS);
  uji("sinyal: 2 wallet satu klaster dana → dihitung satu, tidak ada kartu", s1.beliAlpha === 2 && s1.sinyal === 0 && kartu.length === 0, s1);
  insDt.run(idDt++, "INS2", "TOKZ", T + 20 * M, T + 20 * M);
  const s2 = await dompetSinyalTick(T + 21 * M, dS);
  uji("sinyal: wallet tak terkait ke-2 dalam 60 mnt → kartu + paper dompet_alpha", s2.sinyal === 1 && kartu.length === 1 && paper[0] === "TOKZ" && kartu[0]!.includes("DOMPET ALPHA"), { s2, kartu });
  insDt.run(idDt++, "SPRAY", "TOKZ", T + 22 * M, T + 22 * M);
  const s3 = await dompetSinyalTick(T + 23 * M, dS);
  uji("sinyal sekali per token; wallet non-alpha diabaikan", s3.sinyal === 0 && s3.beliAlpha === 0 && kartu.length === 1, s3);

  // BELAJAR: INS ternyata juga membeli 30 token mati → skor turun, kelas DITURUNKAN dengan alasan
  for (let i = 0; i < 30; i++) {
    const tb = T - 2 * HR - i * 2 * J;
    tambahToken(db, "solana", `BUSUK${i}`, [{ ts: tb - 5 * M, harga: 1 }, { ts: tb + J, harga: 0.8 }, { ts: tb + 20 * J, harga: 0.2 }], { updated: tb + 20 * J });
    insDt.run(idDt++, "INS", `BUSUK${i}`, tb, tb);
  }
  const T2 = T + AMBANG_PRA_PUMP.segarkanPercobaanMs + M;
  await praPumpTick(T2, deps);
  const riw = db.prepare("SELECT kelas_lama, kelas, arah, alasan FROM dompet_skor_riwayat WHERE wallet = 'INS' ORDER BY as_of DESC LIMIT 1").get() as { kelas_lama: string; kelas: string; arah: string; alasan: string } | undefined;
  uji("penemuan baru (penyebut) → INS diturunkan dari INSIDER, riwayat mencatat alasan", k("INS")?.kelas !== "INSIDER" && riw?.kelas_lama === "INSIDER" && riw.arah === "turun" && riw.alasan.includes("diturunkan"), { k: k("INS"), riw });
  uji("laporan harian satu baris", barisHarianPraPump(T2, db).includes("runner baru 3") && barisHarianPraPump(T2, db).includes("turun"), barisHarianPraPump(T2, db));
  uji("ringkasan /ujikertas", ringkasPraPump(T2, db).includes("BUKU PRA-PUMP"));
}

console.log("== kejujuran KOL ==");
{
  const db = baruDb();
  const tp = T - 5 * J;
  db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, first_seen, last_seen) VALUES ('jahat', 'solana', 'WJ', 0, 0), ('baik', 'solana', 'WB', 0, 0)").run();
  const ka = db.prepare("INSERT INTO kol_alert (pada, handle, arah, chain, ca) VALUES (?, ?, ?, 'solana', ?)");
  ka.run(tp, "jahat", "beli", "TOKJ"); ka.run(tp + 20 * M, "jahat", "jual", "TOKJ");
  ka.run(tp, "baik", "beli", "TOKB"); ka.run(tp + 3 * J, "baik", "jual", "TOKB");
  ka.run(tp, "tanpawallet", "beli", "TOKN");
  const dt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada) VALUES (?, 'solana', ?, ?, 'swap', ?, ?, 0)");
  dt.run(1, "WJ", "buy", "TOKJ", tp - 2 * M);             // beli sebelum posting = normal
  dt.run(2, "PENGIKUT1", "buy", "TOKJ", tp + 5 * M);
  dt.run(3, "PENGIKUT2", "buy", "TOKB", tp + 5 * M);
  const { kejujuranTick } = await import("../belajar/bukuPraPump.js");
  const h = await kejujuranTick(T, db);
  const rows = db.prepare("SELECT handle, merah, menit_jual, pengikut_beli_n, t_beli_pertama FROM kol_kejujuran ORDER BY handle").all() as Array<{ handle: string; merah: number; menit_jual: number | null; pengikut_beli_n: number; t_beli_pertama: number | null }>;
  const r = (x: string) => rows.find((y) => y.handle === x);
  uji("jahat: jual 20 mnt sesudah posting saat pengikut beli → merah", r("jahat")?.merah === 1 && r("jahat")?.menit_jual === 20 && r("jahat")?.pengikut_beli_n === 1, rows);
  uji("jahat: beli sebelum posting tercatat (normal)", r("jahat")?.t_beli_pertama === tp - 2 * M, rows);
  uji("baik: jual 3 jam kemudian → tidak merah", r("baik")?.merah === 0, rows);
  uji("handle tanpa wallet terpetakan dilewati", !r("tanpawallet"), rows);
  uji("skor kejujuran & riwayat per handle", (kejujuranKol("jahat", db)?.skor ?? 1) < (kejujuranKol("baik", db)?.skor ?? 0) && h.handle === 2, { j: kejujuranKol("jahat", db), b: kejujuranKol("baik", db), h });
  const h2 = await kejujuranTick(T + J, db);
  uji("kursor: tick berikutnya tidak menilai ulang", h2.posting === 0, h2);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
