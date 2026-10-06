// UJI TOP TIER = WALLET BAGUS + KARTU CONVICTION BERIDENTITAS (3 Okt 2026). SQLite in-memory, saringan GMGN TIRUAN (DI), TANPA jaringan.
//   npx tsx src2/alat/uji-top-tier-roster.ts
// Boss: "top tier trader itu wallet bagus kalo beli yang dikirim ke sana" · "di conviction pun tidak ngawur semua masuk. banyak tulisan
// dibeli oleh xxxxx yang ga tau siapa itu. bagus atau ga? kol darimana itu. posisi juga perlu tau beli di berapa si wallet bagus dan
// floating berapa".
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { onNotifyPipa } from "../events.js";
import { topTierTick, susunKartuTopTier, type DataKartuTopTier } from "../belajar/topTier.js";
import { susunKartuConviction, susunUpdate, topikConviction, type AktifConviction, type DataKartuConviction, type HasilSaringan, type PeristiwaUpdate } from "../belajar/conviction.js";
import { _resetCachePenilai, sudahTopTier, tandaiTopTier, type PosisiWallet, type VonisHandle } from "../belajar/penilaiWalletTelegram.js";
import { normWallet, ringkasWallet, simpanKontrak, susunPenilaian, type TokenHoldings } from "../belajar/nilaiDompetChain.js";

// kontrak NILAI-POSISI-1 UNTUNG tiruan (ringkasWallet asli, fetchedAt sekarang) — wallet bagus = vonis UNTUNG per chain
let nTok = 0;
const tokTerjual = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `T${++nTok}`, symbol: `S${nTok}`, price: "1" } });
const untung = (db: Database.Database, chain: string, wallet: string) =>
  simpanKontrak(db, ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt: Date.now(), lengkapHalaman: true, token: Array.from({ length: 10 }, () => tokTerjual(100)), kejadian: new Map() }));

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, d === undefined ? "" : JSON.stringify(d)); } };
const M = 60_000;
const T = Date.UTC(2026, 9, 3, 9, 0, 0);
const W_FRANK = "7vKGfrankWalletAAAAAAAAAAAAAAAAAAAAAAAAAb6";
const W_LAIN = "LainWalletBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2";
const W_DT = "DtWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3";
const TOK1 = "Tok1AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAApump", TOK2 = "Tok2BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBpump";
const TOK3 = "Tok3CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCpump", TOK4 = "Tok4DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDpump";

const kartu: Array<{ topik: string; teks: string }> = [];
onNotifyPipa((topik, teks) => { kartu.push({ topik, teks }); });

console.log("== topTierTick: hanya beli wallet bagus yang dikirim ==");
{
  const db = new Database(":memory:"); jalankanMigrasiKe(db); _pakaiDbUntukUji(db); _resetCachePenilai();
  kvSetJson("dompet_roster", [
    { chain: "solana", wallet: W_FRANK, nama: "frankdegods", kategori: "🔁" },
    { chain: "solana", wallet: W_LAIN, nama: "pausLain", kategori: "💎" },
    { chain: "solana", wallet: W_DT, nama: "snipeDt", kategori: "⚡" },
  ]);
  // 7 Okt 2026: trader inti ★ kini selalu lolos → "trader lama tanpa roster" diuji lewat KOL backtest (kolBagus), bukan trader_inti
  kvSetJson("trader_inti", []);
  getConfig().conviction.kolBagus = [...getConfig().conviction.kolBagus, "intilama"];
  kvSetJson("trader_kelas", { frankdegods: { kelas: "A", hitRunner: 0.35, hitTp1: 0.5, n: 20 }, quanterty: { kelas: "A", hitRunner: 0.44, hitTp1: 0.6, n: 25 } });
  db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES ('frankdegods', 'solana', ?, 1, ?, ?, ?)")
    .run(W_FRANK, JSON.stringify([{ token: "x", simbol: null, alertPada: T, txPada: T, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]), T, T);
  db.prepare("INSERT INTO kol_roster (handle_x, handle_fomo, sumber, x_terkonfirmasi, status, pertama, diperbarui) VALUES ('frankdegods', 'frankdegods', 'fomoscan', 1, 'valid', ?, ?)").run(T, T);
  const al = db.prepare("INSERT INTO kol_alert (id, pada, handle, arah, chain, ca, symbol, size_usd, mcap_usd) VALUES (?, ?, ?, 'beli', 'solana', ?, 'TOK', ?, ?)");
  al.run(1, T - 3 * M, "frankdegods", TOK1, 1200, 95_000);
  al.run(2, T - 2 * M, "intilama", TOK2, 500, 50_000);
  al.run(3, T - 10 * M, "quanterty", TOK1, 800, 80_000);
  al.run(4, T - 9 * M, "siapaini", TOK1, 100, 81_000);
  al.run(5, T - 2 * M, "frankdegods", TOK4, 700, 70_000);
  db.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, handle, side, kind, token, ts, diterima_pada, usd, mcap) VALUES (77, 'solana', ?, 'anonwallet', 'buy', 'swap', ?, ?, 0, 450, 60000)").run(W_DT, TOK3, T - M);
  const bc = db.prepare("INSERT INTO buku_call (sumber, msg_id, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, teks) VALUES (?, ?, ?, 'kol', 'buy', 'solana', ?, ?, ?, '$TOK')");
  bc.run("copyfomo", 1, "frankdegods", TOK1, T - 3 * M, 95_000);
  bc.run("copyfomo", 2, "intilama", TOK2, T - 2 * M, 50_000);
  bc.run("degentape", 77, "anonwallet", TOK3, T - M, 60_000);
  bc.run("copyfomo", 5, "frankdegods", TOK4, T - 2 * M, 70_000);
  tandaiTopTier("solana", W_FRANK, TOK4, T - 5 * M); // ⭐ jalur wallet sudah mengirim beli ini
  for (const w of [W_FRANK, W_LAIN, W_DT]) untung(db, "solana", w);
  al.run(6, T - 8 * M, "pausLain", TOK1, 300, 82_000); // handle roster dengan wallet UNTUNG → KOL lain dirinci
  _resetCachePenilai();
  kvSet("toptier_kursor", "0");
  const dipanggil: string[] = [];
  const saringPalsu = async (_chain: string, ca: string): Promise<HasilSaringan> => {
    dipanggil.push(ca);
    return { lolos: true, alasan: [], label: ["global fee 1.2 SOL/$10k ✅"], mcap: 120_000, umurMenit: 40, newPair: true, symbol: "TOK", harga: 0.00012, suplai: 1e9,
      traders: [
        { address: W_FRANK, avg_cost: 0.000093, amount_cur: 10_000_000, history_bought_cost: 1200, buy_volume_cur: 1200, sell_tx_count_cur: 0, unrealized_pnl: 0.29 },
        { address: W_LAIN, avg_cost: 0.00005, amount_cur: 5_000_000, history_bought_cost: 300, sell_tx_count_cur: 1 },
        { address: W_DT, avg_cost: 0.00006, amount_cur: 7_000_000, history_bought_cost: 450, sell_tx_count_cur: 0 },
      ] };
  };
  const out = await topTierTick(T, { saring: saringPalsu });
  uji("2 kartu (handle roster + degentape wallet roster), 1 trader lama tanpa roster tidak dikirim", out.kartu === 2 && out.bukanRoster === 1, out);
  uji("trader tanpa wallet roster & beli yang sudah dikirim ⭐ TIDAK memanggil GMGN", dipanggil.length === 2 && !dipanggil.includes(TOK2) && !dipanggil.includes(TOK4), dipanggil);
  const tgl = new Date(T + 7 * 3_600_000).toISOString().slice(0, 10);
  uji("hitungan harian toptier_bukan_roster", kvGet(`toptier_bukan_roster_${tgl}`) === "1");
  uji("beli yang sudah dikirim ⭐ ditandai 'sudah ⭐'", kvGet(`toptier_frankdegods|solana|${TOK4}`) === "sudah ⭐");
  const k1 = kartu.find((k) => k.teks.includes(TOK1))?.teks ?? "";
  uji("topik topTier", kartu.every((k) => k.topik === "topTier"), kartu.map((k) => k.topik));
  uji("judul: 🏆 TOP TIER · WALLET BAGUS · $TOK · NEW PAIR", k1.includes("🏆 <b>TOP TIER · WALLET BAGUS · $TOK</b> · SOLANA · MC 120k · umur 40 mnt · NEW PAIR"), k1);
  uji("baris beli: kategori, sumber roster, $ beli, MC beli, floating", k1.includes("<b>frankdegods</b> 🔁 (leaderboard Fomo · wallet 7vKG…b6) BELI PERTAMA <b>$1,2rb</b> di MC 95k · 3 mnt lalu · via copyfomo · floating +26%"), k1);
  uji("kualitas per chain: vonis NILAI-POSISI-1 wallet itu dengan angka", k1.includes("   kualitas solana: ✅ untung di solana — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900)"), k1);
  uji("identitas: kelas A hanya KETERANGAN statistik + X terkonfirmasi", k1.includes("identitas: 🅰 statistik harga sesudah alert: kelas A (runner 35%, n20) · X @frankdegods ✔"), k1);
  uji("GMGN: MC masuk 93k, floating +29%, pegang (selisih 2% → tanpa ⚠)", k1.includes("GMGN: masuk MC 93k · floating +29% · 🟢 pegang") && !k1.includes("data beda"), k1);
  uji("wallet bagus lain di token ini (roster lain, bukan frank sendiri) + vonis per wallet", k1.includes("⭐ wallet bagus lain di token ini: 2") && k1.includes("💎 pausLain (leaderboard Fomo)") && !k1.includes("🔁 frankdegods (leaderboard Fomo):") && k1.includes("🟠 sebagian dijual (bukan keluar) · ✅ untung di solana"), k1);
  uji("KOL lain: wallet UNTUNG dirinci (pausLain); kelas A tanpa wallet bagus (quanterty) & tak dikenal hanya dihitung",
    k1.includes("• ⭐💎 pausLain — ✅ untung di solana") && !k1.includes("quanterty —") && k1.includes("❓ 2 lainnya belum terbukti di solana") && !k1.includes("siapaini"), k1);
  const k3 = kartu.find((k) => k.teks.includes(TOK3))?.teks ?? "";
  uji("degentape: wallet_chain baris itu anggota roster → kartu (⚡ snipeDt), $ beli dari dt_tape", k3.includes("<b>anonwallet</b> ⚡ (leaderboard Fomo · wallet DtWa…C3) BELI PERTAMA <b>$450</b>"), k3);
  uji("anti-dobel ⭐: wallet ditandai sesudah kartu", sudahTopTier("solana", W_FRANK, TOK1, T + M) && sudahTopTier("solana", W_DT, TOK3, T + M));
  const aktif = kvGetJson<Record<string, AktifConviction>>("conviction_aktif", {});
  uji("token didaftarkan untuk 🔔 UPDATE TRADER (topik topTier)", aktif[`solana|${TOK1}`]?.topik === "topTier" && aktif[`solana|${TOK3}`]?.topik === "topTier", Object.keys(aktif));
  const lagi = await topTierTick(T + M, { saring: saringPalsu });
  uji("tick berikutnya tanpa baris baru → tidak ada kartu dobel", lagi.kartu === 0 && kartu.length === 2, lagi);
  // 7 Okt 2026 (boss): trader inti ★ tanpa wallet ternilai → TETAP dikirim, berlabel ★ TRADER INTI
  kvSetJson("trader_inti", ["jotagezin"]);
  const TOK5 = "Tok5EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEpump";
  al.run(9, T, "jotagezin", TOK5, 2500, 90_000);
  bc.run("copyfomo", 9, "jotagezin", TOK5, T, 90_000);
  const intiOut = await topTierTick(T + 2 * M, { saring: saringPalsu });
  const k5 = kartu.find((k) => k.teks.includes(TOK5))?.teks ?? "";
  uji("trader inti ★ tanpa wallet roster → kartu ★ TRADER INTI", intiOut.kartu === 1 && k5.includes("jotagezin") && k5.includes("★ TRADER INTI"), { intiOut, k5: k5.slice(0, 300) });
}

console.log("== aturan topik conviction (murni) ==");
{
  const cfg = { minPembeliBagus: 2, traderTunggalHanyaRoster: true };
  uji("2 pembeli bagus → 💎 conviction", topikConviction({ nPembeliBagus: 2, pemicuRoster: false }, cfg) === "conviction");
  uji("1 pembeli bagus ber-wallet roster → 🏆 topTier", topikConviction({ nPembeliBagus: 1, pemicuRoster: true }, cfg) === "topTier");
  uji("1 pembeli bagus TANPA wallet roster → tidak ada kartu", topikConviction({ nPembeliBagus: 1, pemicuRoster: false }, cfg) === null);
  uji("saklar traderTunggalHanyaRoster=false → perilaku lama (topTier)", topikConviction({ nPembeliBagus: 1, pemicuRoster: false }, { ...cfg, traderTunggalHanyaRoster: false }) === "topTier");
  // temuan peninjau 3 Okt: perintah 26 Sep "Trader inti 1x beli tetap masukkan" belum dicabut boss
  uji("trader inti/kolIkut TANPA wallet roster → tetap 🏆 topTier (intiTanpaRosterTetapKirim bawaan)", topikConviction({ nPembeliBagus: 1, pemicuRoster: false, pemicuInti: true }, cfg) === "topTier");
  uji("…saklar intiTanpaRosterTetapKirim=false → tidak ada kartu", topikConviction({ nPembeliBagus: 1, pemicuRoster: false, pemicuInti: true }, { ...cfg, intiTanpaRosterTetapKirim: false }) === null);
}

console.log("== susunKartuConviction: identitas, data kita vs GMGN, pembeli tak dikenal satu baris ==");
{
  const vA: VonisHandle = { vonis: "BAGUS", ikon: "🅰", asal: ["kelas A (runner 44%, n25)"] };
  const vR: VonisHandle = { vonis: "BAGUS", ikon: "⭐🔁", asal: ["wallet bagus 🔁 (leaderboard Fomo · 7vKG…b6)", "kolIkut"] };
  const gm = (mcMasuk: number, fl: number): PosisiWallet => ({ nama: "x", kategori: "", wallet: "W", sumberRoster: "fomo", sumber: "gmgn", mcMasuk, beliUsd: 2400, nilaiKini: null, untung: null, realisasi: 0, floatingPct: fl, status: "pegang", sejak: null });
  const d: DataKartuConviction = {
    topik: "conviction", sym: "SYM", chain: "solana", ca: "CAxyz", mcKini: 412_000, umurMenit: 192, newPair: false, skor: 9, nPembeliBagus: 2,
    pemicu: ["👥 2 trader KELAS A masuk dalam 6 jam: quanterty, frank"], lolos: true, labelSaringan: ["global fee 1.5 SOL/$10k ✅"], alasanSaringan: [], barisTengah: [],
    pembeliBagus: [
      { handle: "quanterty", vonis: vA, profil: { handleX: "quanterty", handleFomo: "quanterty", xTerkonfirmasi: true, sumberRoster: "fomoscan", statusRoster: "valid", hit72: 0.4, rank30: 12, pnl30: 34_000, followers: 1 },
        feed: ["copyfomo"], posisiKita: { handle: "quanterty", nBeli: 3, usdBeli: 2400, nJual: 0, usdJual: 0, mcRataBeli: 180_000, resmi: null }, nFeed: 3, onchain: null, gmgn: gm(176_000, 134), gmgnKet: null },
      { handle: "frank", vonis: vR, profil: null, feed: ["copyfomo", "degentape"], posisiKita: { handle: "frank", nBeli: 1, usdBeli: 500, nJual: 0, usdJual: 0, mcRataBeli: 230_000, resmi: null },
        nFeed: 1, onchain: null, gmgn: gm(176_000, 134), gmgnKet: null },
      { handle: "tanpaWallet", vonis: vA, profil: null, feed: ["fomoleaderboardfeed"], posisiKita: null, nFeed: 2, onchain: null, gmgn: null, gmgnKet: "wallet belum dikenal" },
    ],
    dompet: [], nRoster: 111, walletMilik: new Map(),
    kelasB: [{ handle: "bebe", vonis: { vonis: "B", ikon: "🅱", asal: ["kelas B (runner 22%, n9)"] }, profil: null, feed: ["copyfomo"] }],
    lain: [{ handle: "abc", vonis: { vonis: "BURUK", ikon: "🗑", asal: ["rapor sampah (n12)"] } }, { handle: "def", vonis: { vonis: "TAKDIKENAL", ikon: "❓", asal: ["data kurang"] } },
      { handle: "ghi", vonis: { vonis: "TAKDIKENAL", ikon: "❓", asal: ["tak dikenal"] } }],
    kolWallet: [], barisAkhir: ["📝 thesis: x"], batasSelisihPct: 25, maksLainTampil: 6, nowMs: T,
  };
  const t = susunKartuConviction(d);
  uji("judul: N pembeli bagus/24 j (bukan jumlah semua KOL)", t.startsWith("💎 <b>CONVICTION · $SYM</b> · 2 pembeli bagus/24 j · SOLANA · MC 412k · umur 3,2 j · skor 9"), t.split("\n")[0]);
  uji("identitas pembeli bagus lengkap", t.includes("🅰 quanterty — kelas A (runner 44%, n25) · via copyfomo · X @quanterty ✔ · Fomo #12 (30 h +$34,0rb)"), t);
  uji("data kita: 3 beli $2,4rb · rata MC beli 180k → 412k (+129%) · belum ada jual", t.includes("   data kita: 3 beli $2,4rb · rata MC beli 180k → 412k (+129%) · belum ada jual teramati"), t);
  uji("GMGN: masuk MC 176k · floating +134% · realisasi $0 · pegang (selisih kecil tanpa ⚠)", t.includes("   GMGN: masuk MC 176k · floating +134% · realisasi $0 · 🟢 pegang\n"), t);
  uji("selisih data kita 230k vs GMGN 176k → [⚠ data beda 31%]", t.includes("[⚠ data beda 31%]"), t);
  uji("handle bagus tanpa wallet dikenal → 'GMGN: wallet belum dikenal'", t.includes("   GMGN: wallet belum dikenal"), t);
  uji("tanpa wallet bagus → baris ⚪ 0 dari 111 wallet bagus solana", t.includes("⚪ tidak ada wallet bagus di dalam (0 dari 111 wallet bagus solana: vonis untung per chain / pilihan boss)"), t);
  uji("vonis B (untung belum terbukti) di baris 🧾 dengan identitas", t.includes("🧾 juga beli 24 j (untung belum terbukti, tidak dihitung): 🅱 bebe — kelas B (runner 22%, n9) · via copyfomo"), t);
  uji("pembeli tak dikenal/buruk → SATU baris ❓ berlabel", t.includes("❓ 3 pembeli lain TIDAK dihitung: abc (🗑 rapor sampah (n12)), def (❓ data kurang), ghi (❓ tak dikenal)"), t);
  uji("tidak ada lagi 'dibeli oleh' orang tak dikenal sebagai baris penuh", !/\n• (abc|def|ghi)/.test(t) && !t.includes("KOL di dalam"), t);
  const tt = susunKartuConviction({ ...d, topik: "topTier", nPembeliBagus: 1, lain: [], maksLainTampil: 0 });
  uji("topik topTier: '🏆 TRADER · $SYM · 1 trader bagus'", tt.startsWith("🏆 <b>TRADER · $SYM</b> · 1 trader bagus"), tt.split("\n")[0]);
  const ti = susunKartuConviction({ ...d, topik: "topTier", nPembeliBagus: 1, keteranganTopik: "⚪ <b>tanpa wallet bagus roster</b> — tetap dikirim karena intix trader inti/kolIkut (perintah 26 Sep), menunggu keputusan boss" });
  const bi = ti.split("\n");
  uji("kartu trader inti tanpa roster: keterangan ⚪ tepat di bawah pemicu", bi[1] === d.pemicu[0] && bi[2]!.startsWith("⚪ <b>tanpa wallet bagus roster</b> — tetap dikirim karena intix"), bi.slice(0, 4));
  const dompet: PosisiWallet = { nama: "7vKG…b6", kategori: "💎", wallet: "7vKGqq", sumberRoster: "pilihan", sumber: "gmgn", mcMasuk: 95_000, beliUsd: 1100, nilaiKini: null, untung: null, realisasi: null, floatingPct: 330, status: "pegang", sejak: null };
  const td = susunKartuConviction({ ...d, dompet: [dompet], walletMilik: new Map([["7vKGqq", "frank"]]) });
  uji("blok ⭐ WALLET BAGUS DI DALAM + pemilik handle (modal, floating, status)", td.includes("⭐ <b>WALLET BAGUS DI DALAM: 1</b> · conviction SEDANG · pegang 1 · keluar 0") && td.includes("   💎 7vKG…b6 (pilihan boss): masuk MC 95k · modal $1,1rb · floating +330% · 🟢 pegang · = frank"), td);
  const bot: PosisiWallet = { ...dompet, wallet: "botW", sumber: "bot", status: "?" };
  const tb = susunKartuConviction({ ...d, dompet: [dompet, bot], walletMilik: new Map() });
  uji("status tak terbaca (bot) tidak dihitung pegang: 'pegang 1 · keluar 0 · status tak terbaca 1'", tb.includes("pegang 1 · keluar 0 · status tak terbaca 1"), tb);
  // 3 Okt 2026 (temuan peninjau): GMGN gagal = "belum diketahui", keluar penuh tidak dihitung, jual sebagian berlabel, tanpa klaim palsu
  const tg = susunKartuConviction({ ...d, takTerbaca: ["top trader GMGN: HTTP 503"], gmgnGagal: "HTTP 503 /v1/market/token_top_traders" });
  uji("GMGN gagal → '❔ saringan tidak lengkap' (bukan ✅) & '❔ wallet bagus di dalam belum diketahui' (bukan ⚪ tidak ada)",
    tg.includes("❔ <b>saringan tidak lengkap</b> — tak terbaca: top trader GMGN: HTTP 503") && !tg.includes("✅ lolos saringan") && tg.includes("❔ wallet bagus di dalam <b>belum diketahui</b>") && !tg.includes("⚪ tidak ada wallet bagus di dalam"), tg);
  const tk = susunKartuConviction({ ...d, sudahKeluar: [{ handle: "kabur", vonis: vA, alasan: "alert jual habis (bag sold all)" }],
    pembeliBagus: [{ ...d.pembeliBagus[0]!, jualSebagian: 0.7, posisiKita: { handle: "quanterty", nBeli: 3, usdBeli: 2400, nJual: 1, usdJual: 600, mcRataBeli: 180_000, resmi: null } }] });
  uji("pembeli bagus yang keluar penuh → baris '🔴 sudah keluar penuh (tidak dihitung)'", tk.includes("🔴 sudah keluar penuh (tidak dihitung): kabur — alert jual habis (bag sold all)"), tk);
  uji("jual sebagian → '🟠 jual sebagian (bukan keluar, sisa ±70%)' di baris data kita", tk.includes("🟠 jual sebagian (bukan keluar, sisa ±70%)"), tk);
  const t0 = susunKartuConviction({ ...d, topik: "topTier", nPembeliBagus: 0 });
  uji("topik topTier tanpa pembeli bagus → 'tanpa trader bagus terbukti' (bukan klaim '1 trader bagus')", t0.startsWith("🏆 <b>TRADER · $SYM</b> · tanpa trader bagus terbukti"), t0.split("\n")[0]);
  const gT: PosisiWallet = { ...dompet, wallet: "trfW", floatingPct: null, realisasi: null, transferTanpaModal: true };
  const tT = susunKartuConviction({ ...d, pembeliBagus: [{ ...d.pembeliBagus[0]!, gmgn: gT }] });
  uji("GMGN posisi transfer tanpa modal → '❔ modal transfer masuk tak diketahui (floating/realisasi tidak dihitung)'", tT.includes("❔ modal transfer masuk tak diketahui (floating/realisasi tidak dihitung)") && !tT.includes("dari transfer"), tT);
  const penU = susunPenilaian("solana", "7vKGqq", null);
  const dTT: DataKartuTopTier = { sym: "TOK", chain: "solana", ca: "CA1", mcKini: 120_000, umurMenit: 40, newPair: false, handle: "frank",
    wallet: { chain: "solana", wallet: "7vKGqq", nama: "frank", kategori: "🔁", sumber: "fomo", skor5: null, cielo: null, penilaian: { ...penU, vonis: "UNTUNG", bagus: true, label: "✅ untung" }, bagus: true, alasanBagus: "✅ untung" },
    pilihanPemilik: false, usdBeli: 1000, mcBeli: 100_000, menitLalu: 3, sumber: "copyfomo", vonis: vA, profil: null, gmgn: null, saringan: { dijalankan: true, label: [] },
    batasSelisihPct: 25, lainDompet: [], kolLainBaris: [], nKolLainTakDikenal: 0, thesis: [] };
  const kT = susunKartuTopTier({ ...dTT, saringan: { dijalankan: true, label: [], takTerbaca: ["top trader GMGN: HTTP 429"], tradersGagal: "HTTP 429" }, gmgn: null });
  uji("TOP TIER: top trader gagal → 'GMGN: ❔ belum diketahui' (bukan 'wallet tak di top 100') + saringan tidak lengkap",
    kT.includes("GMGN: ❔ belum diketahui (top trader GMGN gagal: HTTP 429)") && !kT.includes("wallet tak di top 100") && kT.includes("❔ <b>saringan tidak lengkap</b>"), kT);
  const kP = susunKartuTopTier({ ...dTT, wallet: { ...dTT.wallet!, alasanBagus: "pilihan boss", penilaian: { ...dTT.wallet!.penilaian!, bagus: false, vonis: "RUGI", label: "📉 rugi beli sendiri di solana" } } });
  uji("TOP TIER: pilihan boss bervonis RUGI → judul 'PILIHAN BOSS', bukan 'WALLET BAGUS'", kP.includes("TOP TIER · PILIHAN BOSS ·") && !kP.includes("WALLET BAGUS ·"), kP.split("\n")[0]);
  // 3 Okt 2026: wallet rugger daftar boss (kv dompet_bahaya) — baris peringatan TEPAT sesudah judul; tanpa peringatan → kartu tak berubah
  const PB = "<b>⛔ WALLET RUGGER (daftar boss) ada di token ini</b> — 97K6…zqK4 🟢 MASIH PEGANG · top holder — waspada, bukan wallet bagus";
  const cB = susunKartuConviction({ ...d, peringatanBahaya: PB }).split("\n");
  uji("CONVICTION: peringatan wallet rugger = baris ke-2 (tepat sesudah judul)", cB[0]!.startsWith("💎 <b>CONVICTION") && cB[1] === PB, cB.slice(0, 3));
  uji("CONVICTION: peringatanBahaya null → teks sama dengan tanpa field", susunKartuConviction({ ...d, peringatanBahaya: null }) === susunKartuConviction(d));
  const tB = susunKartuTopTier({ ...dTT, peringatanBahaya: PB }).split("\n");
  uji("TOP TIER: peringatan wallet rugger = baris ke-2 (tepat sesudah judul)", tB[0]!.startsWith("🏆 <b>TOP TIER") && tB[1] === PB, tB.slice(0, 3));
  uji("TOP TIER: tanpa peringatan → teks sama", susunKartuTopTier({ ...dTT, peringatanBahaya: null }) === susunKartuTopTier(dTT));
}

console.log("== susunUpdate bervonis ==");
{
  const ev: PeristiwaUpdate[] = [
    { pada: T, handle: "frank", jenis: "beli", mc: 300_000, usd: 900, teks: null },
    { pada: T + M, handle: "x1", jenis: "jual", mc: 310_000, usd: 50, teks: null },
    { pada: T + 2 * M, handle: "x2", jenis: "beli", mc: 320_000, usd: 20, teks: null },
  ];
  const vonis = (h: string) => (h === "frank" ? { tampil: true, label: "⭐🔁 wallet bagus" } : { tampil: false, label: "❓ tak dikenal" });
  const b = susunUpdate(ev, new Map([["frank", 2]]), {}, new Map(), new Map(), vonis);
  uji("pembeli bagus dirinci dengan label asal", b[0] === "➕ <b>frank ⭐🔁 wallet bagus</b> tambah posisi (beli ke-3) $900 · MC 300k", b);
  uji("sisanya satu baris '+2 pembeli lain tidak dihitung (…; beli 1, jual 1)'", b.length === 2 && b[1] === "+2 pembeli lain tidak dihitung (belum terbukti bagus di chain ini; beli 1, jual 1)", b);
  uji("hanya orang tak dikenal → tidak ada kartu update", susunUpdate(ev.slice(1), new Map(), {}, new Map(), new Map(), vonis).length === 0);
  uji("tanpa vonis → perilaku lama (3 baris)", susunUpdate(ev, new Map()).length === 3);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
