// UJI LAPORAN & PERLUASAN INSIDER (28 Sep 2026, perintah laptop P2): pembeli pra-pump dari tape gratis, kandidat hampir lolos,
// kartu 🧬 per wallet (MC/USD/total/rata-rata), susulan tambah/jual, wallet pilihan boss ⭐, paper bayangan, ringkasan harian.
// SQLite in-memory + migrasi, TANPA jaringan.   npx tsx src2/alat/uji-laporan-insider.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvGetJson, kvSetJson } from "../db/database.js";
import { _resetCachePenilai, sudahTopTier, tandaiTopTier } from "../belajar/penilaiWalletTelegram.js";
import { normWallet, ringkasWallet, simpanKontrak, susunPenilaian, type TokenHoldings } from "../belajar/nilaiDompetChain.js";
// 3 Okt 2026: leaderboard Fomo ikut ⭐ hanya bila wallet-nya BAGUS di chain itu (vonis UNTUNG NILAI-POSISI-1) — kontrak tiruan
let nTokK = 0;
const tokTerjualK = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `K${++nTokK}`, symbol: `K${nTokK}`, price: "1" } });
const nilaiUntung = (db: Database.Database, chain: string, wallet: string) =>
  simpanKontrak(db, ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt: Date.now(), lengkapHalaman: true, token: Array.from({ length: 10 }, () => tokTerjualK(100)), kejadian: new Map() }));
import {
  pembeliTapeTick, pembeliTick, AnggaranApi, laporanKandidat, barisKandidat, susunKartuSinyal, rataTertimbangUsd, usdRingkas, dompetSinyalTick, _resetSinyalUntukUji,
  type DepsSinyal, type TitikHarga,
} from "../belajar/bukuPraPump.js";
import {
  nilaiSatuBayangan, ringkasBayangan, paperBayangan, teksBayangan, alasanPilihan, dompetPilihan, teksRingkasHarianSekarang, bayanganTick, susunKartuPilihan,
  _pakaiLilinBayanganUntukUji, BAYANGAN_MAKS_PER_GILIRAN,
} from "../belajar/laporanInsider.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000, J = 60 * M;
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = Date.UTC(2026, 8, 25, 12, 0, 0); // 19:00 WIB
const TULLY = "BwBsoGeqN2St2vcurGBSUKXbC2WTZ73eKRcfAYhfgQtK";

function tambahToken(db: Database.Database, chain: string, ca: string, deret: TitikHarga[]): number {
  const id = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES (?, ?, ?, ?, ?)").run(chain, ca, ca.slice(0, 5), deret[0]?.ts ?? T, T).lastInsertRowid);
  const ins = db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, mcap_usd, liquidity_usd) VALUES (?, ?, ?, ?, ?)");
  for (const p of deret) ins.run(id, p.ts, p.harga, p.mc ?? p.harga * 1e9, p.liq ?? 50_000);
  return id;
}
function tambahRunner(db: Database.Database, chain: string, ca: string, tPump: number, o: { creator?: string } = {}): void {
  db.prepare(`INSERT INTO pump_runner (chain, ca, symbol, t_lahir, t_dasar, harga_dasar, t_pump_mulai, puncak_x, t_puncak, ditemukan_pada, diperbarui_pada, creator, pembeli_dicek_pada, n_pembeli)
    VALUES (?, ?, ?, ?, ?, 1, ?, 8, ?, ?, ?, ?, ?, 1)`).run(chain, ca, ca.slice(0, 5), tPump - 3 * J, tPump - J, tPump, tPump + 30 * M, tPump, tPump, o.creator ?? null, tPump + 40 * M);
}
const skor = (db: Database.Database, chain: string, wallet: string, kelas: string, o: { awal?: number; pra15?: number; funder?: string; handle?: string } = {}) =>
  db.prepare(`INSERT OR REPLACE INTO dompet_skor (chain, wallet, kelas, skor, hit_n, trial_n, n_pra15, n_awal_pra, n_bahaya, handle, funder, as_of) VALUES (?, ?, ?, 0.4, 3, 5, ?, ?, 0, ?, ?, ?)`)
    .run(chain, wallet, kelas, o.pra15 ?? 0, o.awal ?? 0, o.handle ?? null, o.funder ?? null, T)
  // 3 Okt: gerbang kualitas = vonis NILAI-POSISI-1 UNTUNG di chain itu (dulu dompet_pnl) — wallet uji dianggap untung
  && (nilaiUntung(db, chain, wallet), true);

console.log("== a) pembeli pra-pump dari tape gratis ==");
{
  const db = baruDb();
  const tP = T - 2 * J;
  tambahRunner(db, "solana", "RUN1", tP, { creator: "DEV" });
  tambahRunner(db, "robinhood", "0xrh0000000000000000000000000000000000001", tP);
  tambahRunner(db, "solana", "SEGAR", T - 10 * M); // pump baru 10 mnt lalu → tunggu 30 mnt
  // baris GMGN yang sudah ada (lebih kaya) tidak boleh ditimpa
  db.prepare(`INSERT INTO pump_pembeli (chain, ca, wallet, t_masuk, menit_relatif_pump, peran, buy_usd, profit_usd, tags, funder, bahaya, dicatat_pada)
    VALUES ('solana', 'RUN1', 'GM', ?, -20, 'PRA_PUMP', 900, 500, 'smart', 'FGM', 0, ?)`).run(tP - 20 * M, T);
  const dt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada, usd, mcap) VALUES (?, ?, ?, ?, 'swap', ?, ?, 0, ?, ?)");
  dt.run(1, "solana", "W1", "buy", "RUN1", tP - 10 * M, 100, 80_000);
  dt.run(2, "solana", "W1", "buy", "RUN1", tP - 8 * M, 60, 90_000);
  dt.run(3, "solana", "W2", "buy", "RUN1", tP + 5 * M, 70, 300_000);
  dt.run(4, "solana", "GM", "buy", "RUN1", tP - 25 * M, 10, null);
  dt.run(5, "solana", "DEV", "buy", "RUN1", tP - 30 * M, 999, null);
  dt.run(6, "solana", "W9", "sell", "RUN1", tP - 30 * M, 50, null);
  dt.run(7, "solana", "WLAMA", "buy", "RUN1", tP - 30 * J, 50, null); // di luar jendela 24 jam
  db.prepare("INSERT INTO cepat_deteksi (chain, wallet, token, tx, waktu_blok, waktu_deteksi, usd) VALUES ('solana', 'W3', 'RUN1', 'tx1', ?, ?, 40)").run(tP - 5 * M, tP - 5 * M);
  db.prepare("INSERT INTO rh_swap (blok, log_index, tx, pada, pool_id, token, arah, wallet) VALUES (1, 0, 'tx', ?, 'p', '0xrh0000000000000000000000000000000000001', 1, '0xABCDEF')").run(tP - 12 * M);
  db.prepare("INSERT INTO rh_tape (id_sumber, ts_ms, side, usd, wallet, token, chain, diterima_pada) VALUES ('a', ?, 'buy', 250, '0xKOL1', '0xRH0000000000000000000000000000000000001', 'robinhood', 0)").run(tP - 6 * M);

  const h = await pembeliTapeTick(T, db);
  const pp = (ca: string, w: string) => db.prepare("SELECT peran, buy_usd, tags, profit_usd, mc_masuk, menit_relatif_pump rel FROM pump_pembeli WHERE ca = ? AND wallet = ?").get(ca, w) as
    { peran: string; buy_usd: number | null; tags: string; profit_usd: number | null; mc_masuk: number | null; rel: number } | undefined;
  uji("2 runner diproses, runner yang pump-nya < 30 mnt ditunda", h.runner === 2, h);
  uji("W1 dt_tape: PRA_PUMP, beli pertama −10 mnt, USD dijumlah $160, MC dari tape, tag tape:dt_tape",
    pp("RUN1", "W1")?.peran === "PRA_PUMP" && pp("RUN1", "W1")?.buy_usd === 160 && pp("RUN1", "W1")?.rel === -10 && pp("RUN1", "W1")?.tags === "tape:dt_tape" && pp("RUN1", "W1")?.mc_masuk === 80_000, pp("RUN1", "W1"));
  uji("W2 masuk sesudah pump → SAAT_PUMP (tercatat, bukan bukti pra-pump)", pp("RUN1", "W2")?.peran === "SAAT_PUMP", pp("RUN1", "W2"));
  uji("baris GMGN GM tidak ditimpa (profit & tag tetap)", pp("RUN1", "GM")?.profit_usd === 500 && pp("RUN1", "GM")?.tags === "smart", pp("RUN1", "GM"));
  uji("dev (creator) dibuang, jual tidak dihitung, beli > 24 jam sebelum pump di luar jendela", !pp("RUN1", "DEV") && !pp("RUN1", "W9") && !pp("RUN1", "WLAMA"));
  uji("W3 cepat_deteksi → PRA_PUMP tag tape:cepat", pp("RUN1", "W3")?.peran === "PRA_PUMP" && pp("RUN1", "W3")?.tags === "tape:cepat", pp("RUN1", "W3"));
  const rh = "0xrh0000000000000000000000000000000000001";
  uji("Robinhood rh_swap (quote WETH, usd kosong) tercatat huruf kecil, buy_usd null (bukan bukti)", pp(rh, "0xabcdef")?.peran === "PRA_PUMP" && pp(rh, "0xabcdef")?.buy_usd === null, pp(rh, "0xabcdef"));
  uji("Robinhood rh_tape (token ber-checksum) tercatat", pp(rh, "0xkol1")?.buy_usd === 250 && pp(rh, "0xkol1")?.tags === "tape:rh_tape", pp(rh, "0xkol1"));
  uji("hitungan praPump = W1, W3, rh_swap, rh_tape (GM sudah ada)", h.praPump === 4, h);
  const h2 = await pembeliTapeTick(T + M, db);
  uji("tick berikutnya: runner yang sudah dicek tape tidak diulang", h2.runner === 0, h2);
  const h3 = await pembeliTapeTick(T + 25 * M, db);
  uji("runner SEGAR diproses sesudah 30 mnt", h3.runner === 1, h3);
}

console.log("== fokus BNB: BSC didahulukan, bsc_tape ==");
{
  const db = baruDb();
  const tP = T - 2 * J;
  db.prepare(`INSERT INTO pump_runner (chain, ca, t_lahir, t_dasar, harga_dasar, t_pump_mulai, puncak_x, t_puncak, ditemukan_pada, diperbarui_pada) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
    .run("solana", "SOLBESAR", tP - 3 * J, tP - J, tP, 50, tP + 30 * M, tP, tP);
  db.prepare(`INSERT INTO pump_runner (chain, ca, t_lahir, t_dasar, harga_dasar, t_pump_mulai, puncak_x, t_puncak, ditemukan_pada, diperbarui_pada) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`)
    .run("bsc", "0xbsc0000000000000000000000000000000000001", tP - 3 * J, tP - J, tP, 6, tP + 30 * M, tP, tP);
  const dipanggil: string[] = [];
  await pembeliTick(T, { ambilTopTraders: async (_c, ca) => { dipanggil.push(ca); return []; }, bolehPanggil: () => true }, new AnggaranApi(1), db);
  uji("anggaran 1 panggilan: runner BSC (6×) didahulukan atas Solana (50×)", dipanggil.join() === "0xbsc0000000000000000000000000000000000001", dipanggil);
  db.prepare("INSERT INTO bsc_tape (id_sumber, ts_ms, side, usd, wallet, token, mcap, diterima_pada) VALUES ('b1', ?, 'buy', 300, '0xBEEF', '0xBSC0000000000000000000000000000000000001', 40000, 0)").run(tP - 7 * M);
  await pembeliTapeTick(T, db);
  const pb = db.prepare("SELECT peran, buy_usd, tags FROM pump_pembeli WHERE chain = 'bsc' AND wallet = '0xbeef'").get() as { peran: string; buy_usd: number; tags: string } | undefined;
  uji("bsc_tape (token ber-checksum) → pembeli PRA_PUMP BSC", pb?.peran === "PRA_PUMP" && pb.buy_usd === 300 && pb.tags === "tape:bsc_tape", pb);
  const k = laporanKandidat(db);
  uji("laporan per chain: BSC di depan, runner & pembeli terhitung", k.perChain[0]?.chain === "bsc" && k.perChain[0].runner === 1 && k.perChain[0].pembeli === 1 && barisKandidat(k).includes("Per chain: BSC ALPHA 0 / INSIDER 0 (runner 1, pembeli 1)"), barisKandidat(k));
}

console.log("== a) kandidat hampir lolos ==");
{
  const db = baruDb();
  skor(db, "solana", "A1", "ALPHA", { awal: 2 });
  skor(db, "solana", "H1", "PENAHAN", { awal: 2 });
  skor(db, "solana", "H2", "BIASA", { awal: 1, pra15: 2 });
  skor(db, "solana", "B1", "BAHAYA", { awal: 3, pra15: 3 });
  skor(db, "solana", "X1", "BIASA", { awal: 1 });
  const p = db.prepare("INSERT INTO dompet_percobaan (chain, wallet, ca, t_beli, sumber, hasil, dinilai_pada) VALUES ('solana', ?, ?, 0, 'dt_tape', ?, 0)");
  ["HIT", "HIT", "HIT", "MISS"].forEach((h, i) => p.run("A1", `a${i}`, h));
  ["HIT", "MISS", "MISS", "MISS", "TUNGGU"].forEach((h, i) => p.run("H1", `h${i}`, h));
  const k = laporanKandidat(db);
  uji("hampir ALPHA = H1 saja (BAHAYA & ALPHA dikecualikan)", k.hampirAlpha === 1 && k.alpha === 1, k);
  uji("hampir INSIDER = H2 (pra15 = 2); BAHAYA dikecualikan", k.hampirInsider === 1, k);
  uji("hit rate ALPHA 3/4, hampir ALPHA 1/4 (TUNGGU tidak dihitung)", k.hitAlpha.hit === 3 && k.hitAlpha.n === 4 && k.hitHampirAlpha.hit === 1 && k.hitHampirAlpha.n === 4, k);
  uji("baris kandidat terbaca", barisKandidat(k).includes("hampir ALPHA 1 (hit 25 % (1/4))") && barisKandidat(k).includes("ALPHA 1 (hit 75 % (3/4))"), barisKandidat(k));
}

console.log("== b) kartu 🧬 per wallet ==");
{
  uji("rata-rata tertimbang USD: $100 @1 jt + $300 @3 jt → 2 jt", rataTertimbangUsd([{ usd: 100, x: 1e6 }, { usd: 300, x: 3e6 }]) === 2e6);
  uji("rata-rata tanpa pasangan → null", rataTertimbangUsd([{ usd: 100, x: null }, { usd: null, x: 5 }]) === null);
  uji("usdRingkas", usdRingkas(950) === "$950" && usdRingkas(1600) === "$1,6K" && usdRingkas(2_900_000) === "$2,90 jt" && usdRingkas(-40) === "−$40", [usdRingkas(950), usdRingkas(1600), usdRingkas(2_900_000)]);
  const teks = susunKartuSinyal({
    sym: "TOK", chain: "solana", ca: "CA1", nWallet: 2, nKlaster: 2, nowMs: T,
    beli: [{ wallet: "WALLETAAAAAAAA1", ts: T - 5 * M, kelas: "ALPHA", usd: 100 }, { wallet: "WALLETAAAAAAAA1", ts: T - 4 * M, kelas: "ALPHA", usd: 50 },
      { wallet: "WALLETBBBBBBBB2", ts: T - 3 * M, kelas: "INSIDER", usd: 300 }],
    info: new Map(),
    harga: new Map([["WALLETAAAAAAAA1", { harga: 0.001, mc: 1e6 }], ["WALLETBBBBBBBB2", { harga: 0.003, mc: 3e6 }]]),
  });
  uji("per wallet: USD dijumlah per wallet + MC saat beli", teks.includes("WALL…AAA1</code> $150 @MC $1,00 jt") && teks.includes("WALL…BBB2</code> $300 @MC $3,00 jt"), teks);
  uji("total USD semua wallet + MC & harga masuk rata-rata", teks.includes("Σ $450 dari 2 wallet · MC masuk rata-rata $1,80 jt · harga rata-rata $0,0018"), teks);
  // 3 Okt 2026 (temuan peninjau P1): tiap wallet 🧬 memuat vonis NILAI-POSISI-1 per chain; kelas/skor pra-pump = statistik
  const pen = susunPenilaian("solana", "WALLETAAAAAAAA1", null);
  const teks2 = susunKartuSinyal({
    sym: "TOK", chain: "solana", ca: "CA1", nWallet: 1, nKlaster: 1, nowMs: T,
    beli: [{ wallet: "WALLETAAAAAAAA1", ts: T - 5 * M, kelas: "ALPHA", usd: 100 }, { wallet: "WALLETBBBBBBBB2", ts: T - 3 * M, kelas: "INSIDER", usd: 300 }],
    info: new Map([["WALLETAAAAAAAA1", { kelas: "ALPHA", flags: [], skor: 0.4, hitN: 3, trialN: 5, funder: null, handle: null, penilaian: { ...pen, vonis: "UNTUNG", bagus: true, label: "✅ untung beli sendiri di solana +$1,0 rb (10 token terjual, tanpa terbaik +$900)" } }]]),
  });
  uji("🧬: label vonis per wallet + skor pra-pump ditulis STATISTIK (bukan bukti untung)",
    teks2.includes("kualitas solana: ✅ untung beli sendiri di solana +$1,0 rb") && teks2.includes("statistik pra-pump: skor 0.40 (hit 3/5, bukan bukti untung)"), teks2);
  uji("🧬: wallet tanpa penilaian → '❔ belum dinilai di solana'", teks2.includes("kualitas solana: ❔ belum dinilai di solana"), teks2);
  uji("🧬: judul jumlah menyebut 'wallet bagus … untung beli sendiri', bukan sekadar INSIDER/ALPHA", teks2.includes("1 wallet bagus tak terkait (1 wallet; untung beli sendiri di solana, kelas INSIDER/ALPHA = statistik pra-pump)"), teks2);
  uji("⭐ alasan 'bersamaan' menyebut wallet BAGUS (untung beli sendiri), bukan kelas saja", alasanPilihan({ usd: 1, minUsd: 1000, bersama: [{ wallet: "x", kelas: "ALPHA", usd: 1 }] }) === "bersamaan 1 wallet bagus (INSIDER/ALPHA, untung beli sendiri di chain ini)");
  const kp = susunKartuPilihan({ label: "lb", nama: "lbkol", sym: "TOK", chain: "solana", ca: "CA1", wallet: "W", usd: 2000, mc: null, ts: T, nowMs: T, alasan: "beli ≥ $1,0K", kelas: null, skor: null, hitN: null, trialN: null, bersama: [],
    sumber: "fomo", penilaian: { ...pen, label: "📉 rugi beli sendiri di solana", vonis: "RUGI", bagus: false }, alasanBagus: "pilihan boss (kolIkut @lbkol)" });
  uji("⭐ leaderboard lolos lewat pengecualian pemilik (vonis RUGI) → judul 'PILIHAN BOSS' + 'lolos sebagai pilihan boss (kolIkut @lbkol)'",
    kp.includes("⭐ <b>PILIHAN BOSS lbkol</b>") && !kp.includes("WALLET BAGUS") && kp.includes("lolos sebagai pilihan boss (kolIkut @lbkol)"), kp);
}

console.log("== d) paper bayangan (murni) ==");
{
  const g = { tpX: 3, moonX: 3 };
  const a = nilaiSatuBayangan({ sym: "A", terakhirX: 2, kenaTp: true, kenaMoon: true, ...g });
  uji("aturan grup 3×/3×: moonbag kena → keluar penuh $30 terealisasi; tahan 2× → $20", a.grupRealisasi === 30 && a.grupTerbuka === 0 && a.tahan === 20, a);
  const t = nilaiSatuBayangan({ sym: "T", terakhirX: 1.5, kenaTp: true, kenaMoon: false, tpX: 2, moonX: 5 });
  uji("TP saja (2×/5×): 50 % terealisasi $10, 50 % terbuka di 1,5× = $7,5", t.grupRealisasi === 10 && t.grupTerbuka === 7.5, t);
  const b = nilaiSatuBayangan({ sym: "B", terakhirX: null, kenaTp: false, kenaMoon: false, ...g });
  uji("penilaian basi → terbuka 0", b.tahan === 0 && b.grupTerbuka === 0 && b.basi, b);
  const c = nilaiSatuBayangan({ sym: "C", terakhirX: 0.5, kenaTp: false, kenaMoon: false, ...g });
  const r = ringkasBayangan([a, b, c], { tanpaHarga: 2, belumDinilai: 1, ...g });
  uji("ringkas: modal $30, grup realisasi $30 + terbuka $5, tahan $25", r.modal === 30 && r.grupRealisasi === 30 && r.grupTerbuka === 5 && r.tahan === 25 && r.basi === 1, r);
  uji("tanpa pemenang terbesar (A): grup $5, tahan $5", r.tanpaTerbesar?.symGrup === "A" && r.tanpaTerbesar.grup === 5 && r.tanpaTerbesar.tahan === 5, r.tanpaTerbesar);
  const tk = teksBayangan(r);
  uji("teks: realisasi + terbuka, tanpa pemenang terbesar, hitungan basi/belum/tanpa harga", tk.includes("realisasi $30 + terbuka $5") && tk.includes("tanpa $A") && tk.includes("belum dinilai: 1 · tanpa harga masuk: 2"), tk);
}

console.log("== e) alasan pilihan (murni) ==");
{
  uji("beli ≥ minUsd → kartu", alasanPilihan({ usd: 1600, minUsd: 1000, bersama: [] }) === "beli ≥ $1,0K");
  uji("beli kecil sendirian → tidak", alasanPilihan({ usd: 200, minUsd: 1000, bersama: [] }) === null);
  uji("beli kecil bersamaan ALPHA → kartu", alasanPilihan({ usd: 200, minUsd: 1000, bersama: [{ wallet: "x", kelas: "ALPHA", usd: 50 }] })?.startsWith("bersamaan") === true);
}

console.log("== b/c/d/e end-to-end lewat dompetSinyalTick ==");
{
  const db = baruDb();
  _resetSinyalUntukUji();
  skor(db, "solana", "ALPHAAAAAAAAAA1", "ALPHA", { awal: 2, funder: "FA" });
  skor(db, "solana", "ALPHABBBBBBBBB2", "ALPHA", { awal: 2, funder: "FB", handle: "kolb" });
  kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: "PILIHAN2XXXXXX", label: "@uji2", grupBoss: "Uji" }]);
  uji("pilihan: default config (@tullytubs) + kv", dompetPilihan(db).has(`solana|${TULLY}`) && dompetPilihan(db).get("solana|PILIHAN2XXXXXX")?.minUsd === 1000);
  const deret = (h0: number, h1: number): TitikHarga[] => [
    { ts: T - 10 * M, harga: h0 }, { ts: T + 5 * M, harga: h0 }, { ts: T + 30 * M, harga: h1 * 1.5 }, { ts: T + 60 * M, harga: h1 },
  ];
  tambahToken(db, "solana", "TOKP", deret(0.001, 0.003));
  tambahToken(db, "solana", "TOKQ", deret(0.002, 0.002));
  tambahToken(db, "solana", "TOKR", deret(0.004, 0.004));
  const kartu: string[] = [];
  const paper: string[] = [];
  const dS: DepsSinyal = { kirimKartu: (t) => kartu.push(t), catatPaper: async (_c, ca) => { paper.push(ca); return true; } };
  let idDt = 1;
  const dt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada, usd, mcap) VALUES (?, 'solana', ?, ?, 'swap', ?, ?, 0, ?, ?)");
  const cp = db.prepare("INSERT INTO cepat_deteksi (chain, wallet, token, tx, waktu_blok, waktu_deteksi, usd) VALUES ('solana', ?, ?, ?, ?, ?, ?)");

  const s0 = await dompetSinyalTick(T, dS); // kursor awal + ringkasan harian (19:00 WIB ≥ 07:00)
  uji("ringkasan harian terkirim sekali sesudah 07:00 WIB", s0.harian === 1 && kartu.filter((k) => k.includes("RINGKAS HARIAN")).length === 1, s0);
  cp.run(TULLY, "TOKZ0", "tx0", T, T, 1); // isi cepat_deteksi supaya kursor cepat punya titik awal
  await dompetSinyalTick(T + 30_000, dS);
  const n0 = kartu.length;

  dt.run(idDt++, "ALPHAAAAAAAAAA1", "buy", "TOKP", T + 1 * M, 200, null);
  dt.run(idDt++, "ALPHABBBBBBBBB2", "buy", "TOKP", T + 2 * M, 300, null);
  const s1 = await dompetSinyalTick(T + 3 * M, dS);
  const k1 = kartu[kartu.length - 1] ?? "";
  uji("sinyal 🧬: 2 ALPHA tak terkait → kartu dengan MC saat beli & total", s1.sinyal === 1 && kartu.length === n0 + 1 && k1.includes("@MC $1,00 jt") && k1.includes("Σ $500 dari 2 wallet"), { s1, k1 });

  dt.run(idDt++, "ALPHAAAAAAAAAA1", "sell", "TOKP", T + 10 * M, 150, 2_500_000);
  dt.run(idDt++, "ALPHABBBBBBBBB2", "buy", "TOKP", T + 11 * M, 100, null);
  dt.run(idDt++, "ALPHABBBBBBBBB2", "buy", "TOKQ", T + 11 * M, 100, null); // token tanpa kartu → bukan susulan
  const s2 = await dompetSinyalTick(T + 12 * M, dS);
  const k2 = kartu[kartu.length - 1] ?? "";
  uji("susulan: satu kartu per token berkartu", s2.susulan === 1 && k2.includes("SUSULAN $TOKP"), { s2, k2 });
  uji("susulan: MENJUAL $150 @MC dari tape, bersih terlihat $50", k2.includes("MENJUAL $150 @MC $2,50 jt · bersih terlihat $50"), k2);
  uji("susulan: MENAMBAH $100 + handle, bersih terlihat $400", k2.includes("@kolb MENAMBAH $100") && k2.includes("bersih terlihat $400"), k2);
  const s3 = await dompetSinyalTick(T + 13 * M, dS);
  uji("susulan tidak diulang", s3.susulan === 0, s3);

  cp.run(TULLY, "TOKQ", "tx1", T + 13 * M, T + 13 * M, 1600);
  const s4 = await dompetSinyalTick(T + 14 * M, dS);
  const k4 = kartu[kartu.length - 1] ?? "";
  uji("⭐ pilihan boss: @tullytubs beli $1,6K → kartu", s4.pilihan === 1 && k4.includes("PILIHAN BOSS @tullytubs") && k4.includes("beli ≥ $1,0K") && k4.includes("$1,6K @MC $2,00 jt"), { s4, k4 });
  const s5 = await dompetSinyalTick(T + 15 * M, dS);
  uji("⭐ tidak diulang untuk wallet+token yang sama", s5.pilihan === 0, s5);

  dt.run(idDt++, "PILIHAN2XXXXXX", "buy", "TOKR", T + 16 * M, 200, null);
  const s6 = await dompetSinyalTick(T + 17 * M, dS);
  uji("⭐ pilihan beli $200 sendirian → tidak ada kartu", s6.pilihan === 0 && s6.sinyal === 0, s6);
  dt.run(idDt++, "ALPHAAAAAAAAAA1", "buy", "TOKR", T + 20 * M, 80, null);
  const s7 = await dompetSinyalTick(T + 21 * M, dS);
  const k7 = kartu[kartu.length - 1] ?? "";
  uji("⭐ pilihan + ALPHA lain ≤ 60 mnt → kartu 'bersamaan', tanpa sinyal 🧬 (pilihan bukan ALPHA)", s7.pilihan === 1 && s7.sinyal === 0 && k7.includes("@uji2") && k7.includes("bersamaan 1 wallet"), { s7, k7 });

  // bayangan: TOKP ber-snapshot (gratis); TOKS tanpa snapshot → lilin GMGN (tiruan); harga masuk TOKS dari uji_kertas
  db.prepare("INSERT INTO dompet_sinyal (chain, ca, ts, n_wallet, n_klaster, kartu, paper) VALUES ('solana', 'TOKS', ?, 2, 2, 1, 1)").run(T + 5 * M);
  db.prepare("INSERT INTO uji_kertas (grup, chain, ca, pada, harga_masuk, tp_modal_x, moonbag_x, status, alasan_status) VALUES ('dompet_alpha', 'solana', 'TOKS', ?, 0.5, 3, 3, 'tidak_terisi', 'slot penuh (10/10)')").run(T + 5 * M);
  db.prepare("INSERT INTO dompet_sinyal (chain, ca, ts, n_wallet, n_klaster, kartu, paper) VALUES ('solana', 'TOKNOL', ?, 2, 2, 1, 1)").run(T + 6 * M);
  const panggil: string[] = [];
  _pakaiLilinBayanganUntukUji(async (_c, ca, dari, sampai) => { panggil.push(ca); return [{ ts: Math.round((dari + J) / 1000), high: 2.0, close: 1.6 }, { ts: Math.round(Math.min(sampai, dari + 2 * J) / 1000), high: 1.7, close: 0.25 }]; });
  const TB = T + 13 * J; // > 12 jam: TOKP (sudah dinilai tick sinyal di T+9 mnt) jatuh tempo lagi
  const b1 = await bayanganTick(db, TB, true);
  uji(`bayangan: ≤ ${BAYANGAN_MAKS_PER_GILIRAN} baris per giliran; TOKP dari snapshot (tanpa GMGN), TOKS lewat lilin GMGN`, b1 === 2 && panggil.join() === "TOKS", { b1, panggil });
  const bb = (ca: string) => db.prepare("SELECT * FROM dompet_bayangan WHERE ca = ?").get(ca) as Record<string, number | string | null>;
  uji("bayangan TOKP: masuk dari snapshot 0,001; puncak 4,5× → kena TP & moonbag 3× → selesai", bb("TOKP").sumber_masuk === "snapshot" && bb("TOKP").kena_moon === 1 && bb("TOKP").selesai === 1, bb("TOKP"));
  uji("bayangan TOKS: masuk uji_kertas 0,5, puncak 4× → moonbag, sumber lilin gmgn", bb("TOKS").sumber_masuk === "uji_kertas" && bb("TOKS").kena_moon === 1 && bb("TOKS").sumber_lilin === "gmgn", bb("TOKS"));
  uji("bayangan TOKNOL tanpa harga masuk → tercatat, tidak dinilai", bb("TOKNOL").harga_masuk === null && bb("TOKNOL").dinilai_sampai !== null, bb("TOKNOL"));
  const b2 = await bayanganTick(db, TB + M);
  uji("giliran berikutnya < 5 mnt → tidak jalan", b2 === 0, b2);
  const pb = paperBayangan(db, TB);
  uji("paper bayangan: 2 sinyal ternilai (aturan grup 3×/3× = $30 + $30), 1 tanpa harga", pb.n === 2 && pb.grupRealisasi === 60 && pb.tanpaHarga === 1, pb);
  uji("paper bayangan tahan: TOKP kini 3× = $30, TOKS kini 0,5× = $5", Math.abs(pb.tahan - 35) < 1e-9, pb);
  _pakaiLilinBayanganUntukUji(async () => null);
  const pbBasi = paperBayangan(db, TB + 30 * J);
  uji("baris selesai tetap dinilai (tidak basi) walau lama", pbBasi.basi === 0 && pbBasi.n === 2, pbBasi);

  const harian = teksRingkasHarianSekarang(T + 61 * M, db);
  uji("ringkasan harian: wallet dengan jual terekam → jual terlihat & token tanpa jual dinilai", harian.includes("ALPH…AAA1") && harian.includes("jual terlihat $150 di 1 token") && harian.includes("token tanpa jual: modal $80"), harian);
  uji("ringkasan harian: wallet tanpa jual terekam → untung/rugi TIDAK ditebak", /ALPH…BBB2.*untung\/rugi tak diketahui/.test(harian), harian);
  uji("ringkasan harian: wallet pilihan bertanda ⭐ dan paper bayangan", harian.includes("PILIHAN⭐") && harian.includes("Paper bayangan (SEMUA 2 sinyal"), harian);
  const s8 = await dompetSinyalTick(T + 62 * M, dS);
  uji("ringkasan harian tidak diulang di hari yang sama", s8.harian === 0, s8);
  const besok = T + 12 * J + 30 * M; // 07:30 WIB esok
  const s9 = await dompetSinyalTick(besok, dS);
  uji("ringkasan harian hari berikutnya sesudah 07:00 WIB", s9.harian === 1, s9);
}

console.log("== 3 Okt: ⭐ ke topik TOP TIER, roster leaderboard ikut, saringan & anti-dobel ==");
{
  const db = baruDb();
  _resetSinyalUntukUji(); _resetCachePenilai();
  const RW = "RosterWalletXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX1";
  kvSetJson("dompet_roster", [{ chain: "solana", wallet: RW, nama: "frankdegods", kategori: "🔁" }]);
  kvSetJson("dompet_pilihan", []);
  uji("leaderboard BELUM dinilai → tidak ikut ⭐ (bukan wallet bagus)", !dompetPilihan(db).has(`solana|${RW}`));
  nilaiUntung(db, "solana", RW);
  _resetCachePenilai();
  const p = dompetPilihan(db).get(`solana|${RW}`);
  uji("dompetPilihan memuat roster leaderboard (sumber fomo, minUsd bawaan)", p?.sumber === "fomo" && p.kategori === "🔁" && p.minUsd === 1000, p);
  for (const ca of ["TOKT", "TOKU", "TOKV", "TOKW"]) tambahToken(db, "solana", ca, [{ ts: T - 10 * M, harga: 0.001 }, { ts: T + 5 * M, harga: 0.001 }]);
  const biasa: string[] = [], tt: string[] = [];
  let hasilSaring: "lolos" | "tolak" = "tolak";
  const dS: DepsSinyal = {
    kirimKartu: (t) => biasa.push(t), catatPaper: async () => false, kirimTopTier: (t) => tt.push(t),
    saringPilihan: async () => ({ lolos: hasilSaring === "lolos", alasan: hasilSaring === "lolos" ? [] : ["bundler 70%"], label: [], mcap: 1_500_000, umurMenit: 186, newPair: false, traders: [], symbol: "X", harga: 0.0015, suplai: 1e9 }),
  };
  await dompetSinyalTick(T, dS); // kursor awal semua tape
  const dt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada, usd, mcap) VALUES (?, 'solana', ?, 'buy', 'swap', ?, ?, 0, ?, NULL)");
  dt.run(501, RW, "TOKU", T + 1 * M, 1500);
  const s1 = await dompetSinyalTick(T + 2 * M, dS);
  uji("beli roster leaderboard terekam di dompet_beli_alpha (kelas PILIHAN)", (db.prepare("SELECT kelas FROM dompet_beli_alpha WHERE wallet = ? AND ca = 'TOKU'").get(RW) as { kelas: string } | undefined)?.kelas === "PILIHAN");
  const tgl = new Date(T + 2 * M + 7 * J).toISOString().slice(0, 10);
  uji("saringan menolak → tanpa kartu ⭐, dihitung dompet_pilihan_tolak_<tgl>", s1.pilihan === 0 && tt.length === 0 && kvGetJson<number>(`dompet_pilihan_tolak_${tgl}`, 0) === 1, { s1, tt });
  hasilSaring = "lolos";
  dt.run(502, RW, "TOKT", T + 3 * M, 1500);
  const s2 = await dompetSinyalTick(T + 4 * M, dS);
  const k = tt[tt.length - 1] ?? "";
  uji("⭐ dikirim lewat kirimTopTier (topik 🏆), bukan kirimKartu (conviction)", s2.pilihan === 1 && tt.length === 1 && !biasa.some((b) => b.includes("WALLET BAGUS frankdegods")), { s2, tt, biasa: biasa.length });
  uji("judul roster: 🏆 TOP TIER · ⭐ WALLET BAGUS frankdegods 🔁 (leaderboard Fomo)", k.includes("🏆 TOP TIER · ⭐ <b>WALLET BAGUS frankdegods</b> 🔁 (leaderboard Fomo) BELI <b>$TOKT</b>"), k);
  uji("MC kini + floating + saringan + umur", k.includes("MC kini $1,50 jt · floating +50% · ✅ lolos saringan · umur 3,1 j"), k);
  uji("kartu ⭐ menulis vonis kualitas per chain", k.includes("kualitas solana: ✅ untung di solana — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900)"), k);
  uji("ditandai anti-dobel untuk jalur handle 🏆", sudahTopTier("solana", RW, "TOKT", T + 5 * M));
  tandaiTopTier("solana", RW, "TOKW", T + 5 * M); // jalur handle (topTier.ts) sudah mengirim beli ini
  dt.run(503, RW, "TOKW", T + 6 * M, 1500);
  const s3 = await dompetSinyalTick(T + 7 * M, dS);
  uji("beli yang sudah dikirim jalur handle 🏆 → tidak dikirim lagi sebagai ⭐", s3.pilihan === 0 && tt.length === 1, s3);
  const dKartu: DepsSinyal = { kirimKartu: (t) => biasa.push(t), catatPaper: async () => false };
  dt.run(504, RW, "TOKV", T + 8 * M, 1500);
  const nB = biasa.length;
  const s4 = await dompetSinyalTick(T + 9 * M, dKartu);
  uji("deps tanpa kirimTopTier/saringPilihan → jatuh ke kirimKartu, tanpa saringan (uji offline lama)", s4.pilihan === 1 && biasa.length === nB + 1 && biasa[biasa.length - 1]!.includes("WALLET BAGUS frankdegods"), s4);
}

console.log("== 3 Okt (temuan peninjau): pilihan boss didahulukan, kuota roster terpisah, saringan GMGN dibatasi per tick, blokir ==");
{
  const db = baruDb();
  _resetSinyalUntukUji(); _resetCachePenilai();
  const R = ["RosterSatuAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1", "RosterDuaBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2", "RosterTigaCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3"];
  const BLOK = "RosterRowdyDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD4";
  kvSetJson("dompet_roster", [...R.map((w, i) => ({ chain: "solana", wallet: w, nama: `lb${i} (Fomo)`, kategori: "⚡" })), { chain: "solana", wallet: BLOK, nama: "Rowdy (Fomo)", kategori: "⚡" }]);
  kvSetJson("dompet_pilihan", []);
  for (const w of [...R, BLOK]) nilaiUntung(db, "solana", w);
  const { getConfig } = await import("../config.js");
  const cfgP = getConfig().dompetPilihan, cfgU = getConfig().uji;
  const lama = { r: cfgP.maksKartuRosterPerJam, s: cfgP.maksSaringPerTick, h: cfgU.handleBlokir };
  cfgP.maksKartuRosterPerJam = 2; cfgP.maksSaringPerTick = 2; cfgU.handleBlokir = [...lama.h, "Rowdy"];
  try {
    _resetCachePenilai();
    const pil = dompetPilihan(db);
    uji("nama leaderboard tanpa ' (Fomo)'; wallet handle terblokir (Rowdy) tidak ikut", pil.get(`solana|${R[0]}`)?.label === "lb0" && !pil.has(`solana|${BLOK}`), [...pil.values()].map((p) => p.label));
    for (const ca of ["TA1", "TA2", "TA3", "TP1"]) tambahToken(db, "solana", ca, [{ ts: T - 10 * M, harga: 0.001 }, { ts: T + 5 * M, harga: 0.001 }]);
    const tt: string[] = [];
    let nPanggil = 0;
    const dS: DepsSinyal = {
      kirimKartu: () => {}, catatPaper: async () => false, kirimTopTier: (t) => tt.push(t),
      saringPilihan: async () => { nPanggil++; return { lolos: true, alasan: [], label: [], mcap: 1_000_000, umurMenit: 60, newPair: false, traders: [], symbol: "X", harga: 0.001, suplai: 1e9 }; },
    };
    await dompetSinyalTick(T, dS); // kursor awal semua tape
    const dt = db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, side, kind, token, ts, diterima_pada, usd, mcap) VALUES (?, 'solana', ?, 'buy', 'swap', ?, ?, 0, ?, NULL)");
    dt.run(601, R[0], "TA1", T + 1 * M, 1500);
    dt.run(602, R[1], "TA2", T + 2 * M, 1500);
    dt.run(603, R[2], "TA3", T + 3 * M, 1500);
    dt.run(604, TULLY, "TP1", T + 4 * M, 1500); // pilihan boss (config @tullytubs) — beli PALING AKHIR
    const s1 = await dompetSinyalTick(T + 5 * M, dS);
    uji("pilihan boss dikirim lebih dulu walau belinya paling akhir", tt[0]?.includes("PILIHAN BOSS @tullytubs") === true, tt.map((x) => x.split("\n")[0]));
    uji("saringan GMGN maks 2 per tick: pilihan + 1 leaderboard, sisanya menunggu", s1.pilihan === 2 && nPanggil === 2 && tt.filter((x) => x.includes("WALLET BAGUS lb0")).length === 1, { s1, nPanggil, n: tt.length });
    const s2 = await dompetSinyalTick(T + 6 * M, dS);
    uji("tick berikutnya: leaderboard ke-2 dikirim, ke-3 tertahan kuota roster 2/jam (terpisah dari kuota pilihan)", s2.pilihan === 1 && nPanggil === 3 && tt.some((x) => x.includes("WALLET BAGUS lb1")), { s2, nPanggil });
    const s3 = await dompetSinyalTick(T + 7 * M, dS);
    uji("kuota roster penuh → tanpa kartu & tanpa panggilan saringan sia-sia", s3.pilihan === 0 && nPanggil === 3, { s3, nPanggil });
  } finally { cfgP.maksKartuRosterPerJam = lama.r; cfgP.maksSaringPerTick = lama.s; cfgU.handleBlokir = lama.h; _resetCachePenilai(); }
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
