// UJI PENILAI WALLET & HANDLE TELEGRAM (3 Okt 2026) — src2/belajar/penilaiWalletTelegram.ts. SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-penilai-wallet-telegram.ts
// Yang diuji: normalisasi alamat EVM, roster (pilihan boss menang atas leaderboard), handle → wallet roster (fomo_wallet dipercaya saja +
// nama "@handle"), vonis handle semua cabang, identitas, posisi GMGN (MC masuk, floating, status), selisih data kita vs GMGN, gerbang early
// (lolos / tolak / Badi tanpa wallet / roster kosong), beli terekam bot, anti-dobel 🏆/⭐, profil X/Fomo.
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  _resetCachePenilai, bandingkanMc, floatingPct, handleDariNama, handleDiblokir, handleKeRoster, normDompet, pnlDompet, pnlHandleKe, posisiWalletBagus, profilHandle, putusanGerbangEarly, ringkasDompet, rosterBagus,
  sudahTopTier, suplaiDari, tambahDariBot, tandaiTopTier, teksIdentitas, teksPosisiWallet, vonisHandle, labelVonis,
  type AnggotaBagus, type KonteksPenilai, type PosisiWallet,
} from "../belajar/penilaiWalletTelegram.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, d === undefined ? "" : JSON.stringify(d)); } };
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetCachePenilai(); return d; };
const T = Date.UTC(2026, 9, 3, 7, 0, 0);
const SOL_A = "7vKGqXwYzAbCdEfGhJkLmNpQrStUvWxYzAbCdEfGhb6";
const SOL_B = "9xPilihanBossWalletAAAAAAAAAAAAAAAAAAAAAAAt1";
const EVM_A = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

console.log("== normalisasi & roster ==");
{
  baruDb();
  uji("EVM huruf kecil, Solana apa adanya", normDompet("bsc", EVM_A) === EVM_A.toLowerCase() && normDompet("solana", SOL_A) === SOL_A);
  kvSetJson("dompet_roster", [
    { chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁" },
    { chain: "solana", wallet: SOL_B, nama: "leaderboardX", kategori: "⚡" },
    { chain: "bsc", wallet: EVM_A, nama: "paus", kategori: "💎" },
  ]);
  kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: SOL_B, nama: "tully2", label: "🌱 tully2", kategori: "🌱", skor5: 4, cielo: 82 }]);
  const r = rosterBagus("solana");
  uji("roster Solana = leaderboard + pilihan + config @tullytubs", r.size === 3 && r.has(SOL_A) && r.has(SOL_B), [...r.keys()]);
  const b = r.get(SOL_B)!;
  uji("alamat ganda: pilihan boss menang (nama, kategori, sumber, skor5, cielo)", b.sumber === "pilihan" && b.nama === "tully2" && b.kategori === "🌱" && b.skor5 === 4 && b.cielo === 82, b);
  uji("roster BSC dicari dengan alamat huruf kecil", rosterBagus("bsc").get(EVM_A.toLowerCase())?.nama === "paus");
  uji("roster chain tanpa anggota = kosong", rosterBagus("robinhood").size === 0);
}

console.log("== handle → wallet roster (fomo_wallet dipercaya saja) ==");
{
  const db = baruDb();
  kvSetJson("dompet_roster", [{ chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁" }, { chain: "solana", wallet: SOL_B, nama: "@namaroster", kategori: "🌱" }]);
  const ins = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, 'solana', ?, 1, ?, ?, ?)");
  ins.run("Frank", SOL_A, JSON.stringify([{ token: "x", simbol: null, alertPada: T, txPada: T, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]), T, T);
  ins.run("lemahbro", SOL_B, JSON.stringify([{ token: "y", simbol: null, alertPada: T, txPada: T, ukuranAlert: 100, ukuranTx: 100, verifikasi: "onchain" }]), T, T);
  const m = handleKeRoster(db, "solana");
  uji("handle fomoscan (dipercaya) → wallet roster", m.get("frank")?.[0]?.wallet === SOL_A, [...m.keys()]);
  uji("handle bukti lemah TIDAK dipetakan", !m.has("lemahbro"));
  uji("nama roster '@handle' ikut dipetakan", m.get("namaroster")?.[0]?.wallet === SOL_B);
}

console.log("== nama '<handle> (Fomo)' & blokir (sama dengan walletBagus.ts / roster /cek) ==");
{
  const db = baruDb();
  const SOL_C = "BlokirWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC1", SOL_D = "BusukWalletDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD1", SOL_E = "RodotWalletEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE1";
  kvSetJson("dompet_roster", [
    { chain: "solana", wallet: SOL_A, nama: "Spicy_Trader (Fomo)", kategori: "🔁" },
    { chain: "solana", wallet: SOL_C, nama: "Rowdy (Fomo)", kategori: "⚡" },
    { chain: "solana", wallet: SOL_D, nama: "busuk (Fomo)", kategori: "⚡" },
    { chain: "solana", wallet: SOL_E, nama: "rodotfun (Fomo)", kategori: "⚡" },
    { chain: "solana", wallet: SOL_B, nama: "bukan handle … (Fomo)", kategori: "🌱" },
  ]);
  const cfg = getConfig();
  const wbLama = cfg.fomoWallet.walletBlokir, hbLama = cfg.uji.handleBlokir;
  cfg.fomoWallet.walletBlokir = [...wbLama, SOL_D];
  cfg.uji.handleBlokir = [...hbLama, "Rowdy", "rodotfun"];
  try {
    _resetCachePenilai();
    const r = rosterBagus("solana");
    uji("'<handle> (Fomo)' → handle tanpa akhiran, nama tampil tanpa ' (Fomo)'", r.get(SOL_A)?.handle === "spicy_trader" && r.get(SOL_A)?.nama === "Spicy_Trader", r.get(SOL_A));
    uji("nama bukan bentuk handle → tanpa handle", r.get(SOL_B)?.handle === null, r.get(SOL_B));
    uji("wallet milik handle uji.handleBlokir (Rowdy) dibuang dari roster", !r.has(SOL_C), [...r.keys()]);
    uji("wallet di fomoWallet.walletBlokir dibuang dari roster", !r.has(SOL_D), [...r.keys()]);
    uji("handle terblokir yang disebut di conviction.kolIkut (rodotfun) TETAP di roster", r.has(SOL_E), [...r.keys()]);
    const m = handleKeRoster(db, "solana");
    uji("handle leaderboard '(Fomo)' terpetakan TANPA baris fomo_wallet", m.get("spicy_trader")?.[0]?.wallet === SOL_A, [...m.keys()]);
    uji("handle terblokir tidak punya wallet roster", !m.has("rowdy") && !m.has("busuk"));
    uji("handleDariNama: pilihan hanya '@handle' (nama/label), leaderboard juga tanpa '@'",
      handleDariNama(["🌱 tully2", "@Tully2"], "pilihan") === "tully2" && handleDariNama(["tully2"], "pilihan") === null && handleDariNama(["frank (Fomo)"], "fomo") === "frank");
  } finally { cfg.fomoWallet.walletBlokir = wbLama; cfg.uji.handleBlokir = hbLama; _resetCachePenilai(); }
}

console.log("== vonis handle (murni) ==");
{
  const k: KonteksPenilai = {
    kelas: { quanterty: { kelas: "A", hitRunner: 0.44, hitTp1: 0.6, n: 25 }, bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 } },
    inti: new Set(["jotagezin"]), kolIkut: new Set(["rodotfun"]), blokir: new Set(["rodotfun", "rowdy"]), blokirChain: { robinhood: new Set(["picadura"]) },
    tambahan: new Set(["bosspick"]), kolBagusLama: new Set(["rugdalio"]),
    rapor: { sampahan: { label: "sampah", nDinilai: 12, teks: "", dihitung: 0, n: 12, pct2x: 5, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 },
      kilat: { label: "cepatJual", nDinilai: 8, teks: "", dihitung: 0, n: 8, pct2x: 30, medPengikut: null, medPegangMnt: null, pctCepat: 70, nJualTerukur: 6, nBelumJual: 0 },
      sedikit: { label: "kurang", nDinilai: 2, teks: "", dihitung: 0, n: 2, pct2x: null, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 } },
  };
  const ag: AnggotaBagus = { chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁", sumber: "fomo", skor5: null, cielo: null };
  const hr = new Map<string, AnggotaBagus[]>([["frank", [ag]], ["quanterty", [ag]]]);
  const v = (h: string, chain = "solana") => vonisHandle(h, chain, k, hr);
  uji("blokir → BURUK", v("Rowdy").vonis === "BURUK");
  uji("blokir per chain (picadura RH) → BURUK, chain lain tidak", v("picadura", "robinhood").vonis === "BURUK" && v("picadura", "solana").vonis === "TAKDIKENAL");
  uji("blokir tapi disebut di kolIkut (rodotfun) → BAGUS kolIkut (aturan lama conviction)", v("rodotfun").vonis === "BAGUS" && v("rodotfun").asal.includes("kolIkut"), v("rodotfun"));
  uji("wallet roster → BAGUS ⭐ + kategori, asal wallet bagus (leaderboard Fomo)", v("Frank").vonis === "BAGUS" && v("Frank").ikon === "⭐🔁" && /wallet bagus 🔁 \(leaderboard Fomo/.test(v("Frank").asal[0]!), v("Frank"));
  uji("roster + kelas A → asal memuat keduanya", v("quanterty").asal.some((x) => /kelas A \(runner 44%, n25\)/.test(x)) && v("quanterty").vonis === "BAGUS", v("quanterty"));
  uji("kelas A tanpa roster → BAGUS 🅰", (() => { const x = vonisHandle("quanterty", "solana", k, new Map()); return x.vonis === "BAGUS" && x.ikon === "🅰"; })());
  uji("trader inti F4 → BAGUS 🔹", v("jotagezin").vonis === "BAGUS" && v("jotagezin").asal[0] === "trader inti F4");
  uji("pilihan pemilik (topTier.tambahan) → BAGUS 📌", v("bosspick").vonis === "BAGUS" && v("bosspick").ikon === "📌");
  uji("kelas B → B 🅱", v("bebe").vonis === "B" && v("bebe").ikon === "🅱");
  uji("conviction.kolBagus saja → B 'KOL backtest lama' (bukan BAGUS)", v("RugDalio").vonis === "B" && /backtest lama/.test(v("RugDalio").asal[0]!));
  uji("rapor sampah → BURUK 🗑", v("sampahan").vonis === "BURUK" && v("sampahan").ikon === "🗑");
  uji("rapor cepat jual → BURUK ⚡", v("kilat").vonis === "BURUK" && v("kilat").ikon === "⚡");
  uji("rapor kurang → TAK DIKENAL 'data kurang'", v("sedikit").vonis === "TAKDIKENAL" && v("sedikit").asal[0] === "data kurang");
  uji("tidak di daftar mana pun → TAK DIKENAL ❓", v("siapaini").vonis === "TAKDIKENAL" && labelVonis(v("siapaini")) === "❓ tak dikenal");
  const t = teksIdentitas("quanterty", vonisHandle("quanterty", "solana", k, new Map()), { handleX: "quanterty", handleFomo: "quanterty", xTerkonfirmasi: true, sumberRoster: "fomoscan", statusRoster: "valid", hit72: 0.4, rank30: 12, pnl30: 34_000, followers: 5000 }, ["copyfomo", "degentape", "copyfomo"]);
  uji("teksIdentitas: ikon · asal · feed · X ✔ · Fomo rank & PnL 30 h", t === "🅰 quanterty — kelas A (runner 44%, n25) · via copyfomo+degentape · X @quanterty ✔ · Fomo #12 (30 h +$34,0rb)", t);
  uji("teksIdentitas meng-escape HTML", teksIdentitas("<b>x", v("siapaini"), null).includes("&lt;b&gt;x"));
}

console.log("== posisi wallet bagus dari baris GMGN ==");
{
  baruDb();
  const roster = new Map<string, AnggotaBagus>([
    [SOL_A, { chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁", sumber: "fomo", skor5: null, cielo: null }],
    [SOL_B, { chain: "solana", wallet: SOL_B, nama: "tully2", kategori: "🌱", sumber: "pilihan", skor5: null, cielo: null }],
    ["3rdWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", { chain: "solana", wallet: "3rdWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", nama: "keluarbro", kategori: "💎", sumber: "fomo", skor5: null, cielo: null }],
  ]);
  const suplai = 1e9, harga = 0.0004; // MC kini 400k
  const pos = posisiWalletBagus("solana", roster, [
    { address: SOL_A, avg_cost: 0.0002, amount_cur: 1000, buy_volume_cur: 1200, unrealized_pnl: 1.0, sell_tx_count_cur: 0, realized_profit: 0 },
    { address: SOL_A, usd_value: 400, profit: 999 }, // baris holder ganda → digabung, nilai trader menang
    { address: SOL_B, avg_cost: 0.0001, amount_cur: 50, buy_volume_cur: 300, sell_tx_count_cur: 2 },
    { address: "3rdWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", avg_cost: 0.0005, amount_cur: 0, buy_volume_cur: 900, sell_tx_count_cur: 3, realized_profit: -250 },
    { address: "bukanRoster", avg_cost: 1, amount_cur: 1 },
  ], suplai, harga);
  const a = pos.find((p) => p.nama === "frankdegods")!, b = pos.find((p) => p.nama === "tully2")!, c = pos.find((p) => p.nama === "keluarbro")!;
  uji("hanya wallet roster, baris ganda digabung", pos.length === 3, pos.map((p) => p.nama));
  uji("MC masuk = avg_cost × suplai (200k); floating = unrealized_pnl × 100 (+100%); pegang", a.mcMasuk === 200_000 && a.floatingPct === 100 && a.status === "pegang" && a.nilaiKini === 400, a);
  uji("tanpa unrealized_pnl: floating = harga/avg − 1 (+300%); sebagian dijual", Math.round(b.floatingPct!) === 300 && b.status === "sebagian", b);
  uji("saldo 0 + jual → keluar, floating null, realisasi terbaca", c.status === "keluar" && c.floatingPct === null && c.realisasi === -250, c);
  const tA = teksPosisiWallet(a);
  uji("teks posisi: kategori nama (sumber): MC masuk · beli · floating · status", tA === "🔁 frankdegods (leaderboard Fomo): masuk MC 200k · beli $1,2rb · floating +100% · 🟢 pegang", tA);
  uji("teks posisi keluar: realisasi + 🔴", teksPosisiWallet(c).includes("realisasi −$250") && teksPosisiWallet(c).includes("🔴 sudah keluar"), teksPosisiWallet(c));
  const r = ringkasDompet(pos);
  uji("ringkas: 🔁2 + 🌱1 masih pegang = skor 3 SEDANG, keluar 1, sebagian 1", r.skor === 3 && r.tingkat === "SEDANG" && r.nKeluar === 1 && r.nSebagian === 1 && r.nPegang === 2, r);
  uji("floatingPct(100k → 150k) = +50%", floatingPct(100_000, 150_000) === 50 && floatingPct(null, 1) === null);
  uji("bandingkanMc: beda 31% > 25% → ⚠, beda 10% → null", bandingkanMc(176_000 * 1.31, 176_000, 25) === "⚠ data beda 31%" && bandingkanMc(110, 100, 25) === null);
  uji("suplaiDari: MC/harga, cadangan circulating_supply", suplaiDari(400_000, 0.0004) === 1e9 && suplaiDari(null, null, { circulating_supply: "5" }) === 5);
}

console.log("== beli roster terekam bot (dompet_beli_alpha) ==");
{
  const db = baruDb();
  const roster = new Map<string, AnggotaBagus>([[EVM_A.toLowerCase(), { chain: "bsc", wallet: EVM_A, nama: "paus", kategori: "💎", sumber: "fomo", skor5: null, cielo: null }]]);
  db.prepare("INSERT INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES ('bsc', ?, ?, ?, 'bsc_tape', 'PILIHAN', 750)").run("0xabcdef0000000000000000000000000000000001", EVM_A.toLowerCase(), T);
  const pos = tambahDariBot(db, "bsc", "0xABCDEF0000000000000000000000000000000001", roster, []);
  uji("wallet roster di luar top 100 → sumber bot, status ❔", pos.length === 1 && pos[0]!.sumber === "bot" && pos[0]!.status === "?" && pos[0]!.beliUsd === 750, pos);
  uji("teks bot: '$750 terekam bot · tak di top 100 GMGN'", teksPosisiWallet(pos[0]!).includes("beli $750 terekam bot · tak di top 100 GMGN"), teksPosisiWallet(pos[0]!));
  uji("wallet yang sudah ada dari GMGN tidak diulang", tambahDariBot(db, "bsc", "0xabcdef0000000000000000000000000000000001", roster, [...pos]).length === 1);
}

console.log("== gerbang early ==");
{
  const p = (status: PosisiWallet["status"]): PosisiWallet => ({ nama: "w", kategori: "🌱", wallet: "W", sumberRoster: "fomo", sumber: "gmgn", mcMasuk: null, beliUsd: null, nilaiKini: null, untung: null, realisasi: null, floatingPct: null, status, sejak: null });
  const cfg = { minWallet: 1, hitungTraderUtama: false };
  const lolos = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("1 wallet bagus pegang → lolos lewat wallet", lolos.lolos && lolos.lewat === "wallet" && lolos.keterangan === null, lolos);
  const tolak = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 1 }, cfg);
  uji("tanpa wallet bagus → tolak 'tanpa wallet bagus (0 dari 111 …)'", !tolak.lolos && /^tanpa wallet bagus \(0 dari 111 wallet roster solana/.test(tolak.alasan ?? ""), tolak);
  const keluar = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("keluar")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("wallet bagus yang sudah keluar penuh tidak dihitung → tolak", !keluar.lolos && /1 sudah keluar/.test(keluar.alasan ?? ""), keluar);
  const handle = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, nHandleRoster: 1, traderUtama: 0 }, cfg);
  uji("handle ber-wallet-bagus (alert, wallet di luar top 100) → lolos", handle.lolos && handle.lewat === "wallet");
  const badi = putusanGerbangEarly({ sumber: "memebadi", chain: "solana", pos: [], nRoster: 111, traderUtama: 0 }, cfg);
  uji("pilihan Badi tanpa wallet bagus → TETAP lolos + keterangan ⚪", badi.lolos && badi.lewat === "badi" && /tidak ada wallet bagus di sini/.test(badi.keterangan ?? "") && /pilihan Badi/.test(badi.keterangan ?? ""), badi);
  const badiAda = putusanGerbangEarly({ sumber: "memebadi", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("pilihan Badi DENGAN wallet bagus → lolos lewat wallet, tanpa keterangan", badiAda.lolos && badiAda.lewat === "wallet" && badiAda.keterangan === null);
  const kosong = putusanGerbangEarly({ sumber: "copyfomo", chain: "robinhood", pos: [], nRoster: 0, traderUtama: 0 }, cfg);
  uji("roster chain kosong → tolak 'roster robinhood kosong'", !kosong.lolos && /roster robinhood kosong/.test(kosong.alasan ?? ""), kosong);
  const tu = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 1 }, { minWallet: 1, hitungTraderUtama: true });
  uji("hitungTraderUtama: kelas A/inti tanpa roster → lolos dengan keterangan", tu.lolos && tu.lewat === "traderUtama" && !!tu.keterangan, tu);
  const min2 = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, { minWallet: 2, hitungTraderUtama: false });
  uji("minWallet 2 dengan 1 wallet → tolak", !min2.lolos);
}

console.log("== anti-dobel 🏆/⭐ & profil ==");
{
  const db = baruDb();
  uji("belum ditandai → belum", !sudahTopTier("bsc", EVM_A, "0xCA", T));
  tandaiTopTier("bsc", EVM_A, "0xCA", T);
  uji("ditandai (alamat beda huruf) → sudah", sudahTopTier("bsc", EVM_A.toLowerCase(), "0xca", T + 1000));
  uji("lewat 7 hari → tidak lagi", !sudahTopTier("bsc", EVM_A, "0xCA", T + 8 * 86_400_000));
  db.prepare("INSERT INTO kol_roster (handle_x, handle_fomo, sumber, x_terkonfirmasi, status, hit72, pertama, diperbarui) VALUES ('quanterty_x', 'Quanterty', 'fomoscan', 1, 'valid', 0.4, ?, ?)").run(T, T);
  db.prepare("INSERT INTO kol_fomo (trader_id, handle, chain, followers, pnl_30d_usd, rank_30d, first_seen, last_seen) VALUES ('t1', 'Quanterty', 'solana', 1200, 34000, 12, ?, ?)").run(T, T);
  db.prepare("INSERT INTO kol_fomo (trader_id, handle, chain, followers, pnl_30d_usd, rank_30d, first_seen, last_seen) VALUES ('t2', 'quanterty', 'bsc', 900, 1000, 40, ?, ?)").run(T, T);
  const pr = profilHandle(db, ["quanterty", "QUANTERTY_X", "tidakada"]);
  const q = pr.get("quanterty");
  uji("profil lewat handle_fomo: X terkonfirmasi, rank 30 h terbaik & PnL-nya", q?.handleX === "quanterty_x" && q.xTerkonfirmasi && q.rank30 === 12 && q.pnl30 === 34_000 && q.followers === 1200, q);
  uji("profil lewat handle_x (username X dari riset)", pr.get("quanterty_x")?.handleFomo === "Quanterty" && pr.get("quanterty_x")?.statusRoster === "valid");
  uji("handle tak dikenal → tidak ada profil", !pr.has("tidakada"));
}

console.log("== veto untung nyata 30 hari (3 Okt 2026, satu vonis dengan walletBagus) ==");
{
  const k: KonteksPenilai = {
    kelas: { arugi: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 }, bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 } },
    inti: new Set(["intirugi"]), kolIkut: new Set(["ikutrugi"]), blokir: new Set(), blokirChain: {}, tambahan: new Set(["pilihrugi"]), kolBagusLama: new Set(),
    rapor: { raporbagus: { label: "bagus", nDinilai: 11, teks: "", dihitung: 0, n: 11, pct2x: 40, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 } },
  };
  const rugi = { usd: -25_800, lolos: false }, tipis = { usd: 300, lolos: false }, lolosP = { usd: 4_000, lolos: true };
  const v = (h: string, pnl?: { usd: number | null; lolos: boolean } | null, hr = new Map<string, AnggotaBagus[]>()) => vonisHandle(h, "bsc", k, hr, { pnl });
  uji("kelas A + PnL rugi → BURUK 📉 'rugi 30 hari (PnL −$25,8rb)' + kelas tetap disebut", v("ARugi", rugi).vonis === "BURUK" && v("ARugi", rugi).ikon === "📉" && v("ARugi", rugi).asal[0] === "rugi 30 hari (PnL −$25,8rb)" && v("ARugi", rugi).asal.some((x) => /kelas A/.test(x)), v("ARugi", rugi));
  uji("kelas A + untung tipis tak lolos → B 📉 'belum lolos gerbang'", v("ARugi", tipis).vonis === "B" && /belum lolos gerbang/.test(v("ARugi", tipis).asal[0]!), v("ARugi", tipis));
  uji("trader inti + rugi → BURUK (veto berlaku)", v("intiRugi", rugi).vonis === "BURUK");
  uji("kolIkut / pilihan pemilik + rugi → tetap BAGUS (pilihan eksplisit pemilik tidak diveto)", v("ikutRugi", rugi).vonis === "BAGUS" && v("pilihRugi", rugi).vonis === "BAGUS");
  const pilihan: AnggotaBagus = { chain: "bsc", wallet: EVM_A, nama: "boss", kategori: "💎", sumber: "pilihan", skor5: null, cielo: null };
  uji("handle dengan wallet PILIHAN boss + rugi → tetap BAGUS ⭐", v("bosswallet", rugi, new Map([["bosswallet", [pilihan]]])).vonis === "BAGUS");
  const lb: AnggotaBagus = { ...pilihan, sumber: "fomo" };
  uji("handle dengan wallet leaderboard + rugi → BURUK (veto)", v("lbwallet", rugi, new Map([["lbwallet", [lb]]])).vonis === "BURUK");
  uji("tanpa kelas, PnL lolos → BAGUS 💰 'untung nyata 30 hari lolos'", v("siapa", lolosP).vonis === "BAGUS" && v("siapa", lolosP).ikon === "💰" && /untung nyata 30 hari lolos \(PnL \+\$4,0rb\)/.test(v("siapa", lolosP).asal[0]!), v("siapa", lolosP));
  uji("kelas B + PnL lolos → BAGUS 💰 (kelas B tetap disebut)", v("bebe", lolosP).vonis === "BAGUS" && v("bebe", lolosP).asal.some((x) => /kelas B/.test(x)));
  uji("PnL belum dicek (null) → tidak ada veto: kelas A tetap BAGUS, kelas B tetap B", v("ARugi", null).vonis === "BAGUS" && v("bebe", null).vonis === "B");
  uji("rapor 'bagus' saja → TAK DIKENAL (bukan BAGUS)", v("raporBagus").vonis === "TAKDIKENAL");
  uji("handleDiblokir: global & per chain, kolIkut dikecualikan", handleDiblokir("x", "robinhood", { ...k, blokirChain: { robinhood: new Set(["x"]) } }) && !handleDiblokir("x", "bsc", { ...k, blokirChain: { robinhood: new Set(["x"]) } }) && !handleDiblokir("ikutRugi", "bsc", { ...k, blokir: new Set(["ikutrugi"]) }));
  uji("tanpa opsi: k.pnlHandle dipakai (gabungan wallet handle)", vonisHandle("ARugi", "bsc", { ...k, pnlHandle: (_c, h) => (h === "arugi" ? rugi : null) }, new Map()).vonis === "BURUK");

  // DB: pnlHandleKe (gabungan wallet dipercaya) & rosterBagus mengeluarkan leaderboard yang rugi, pilihan boss tidak
  const db = baruDb();
  const W1 = "0x1000000000000000000000000000000000000001", W2 = "0x2000000000000000000000000000000000000002", W3 = "0x3000000000000000000000000000000000000003", W4 = "0x4000000000000000000000000000000000000004";
  kvSetJson("dompet_roster", [{ chain: "bsc", wallet: W1, nama: "lbrugi (Fomo)", kategori: "⚡" }, { chain: "bsc", wallet: W2, nama: "lbok (Fomo)", kategori: "🔁" }]);
  kvSetJson("dompet_pilihan", [{ chain: "bsc", wallet: W3, nama: "bossrugi", kategori: "💎" }]);
  const pnl = db.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, ?, ?, ?, 40, NULL, ?, ?)");
  pnl.run(W1, -5_000, 20_000, -0.25, T, 10_000);
  pnl.run(W3, -900, 5_000, -0.18, T, 4_000);
  pnl.run(W4, 4_000, 10_000, 0.4, T, 12_000);
  const r = rosterBagus("bsc");
  uji("rosterBagus: leaderboard PnL rugi dikeluarkan, leaderboard tanpa PnL & pilihan boss rugi tetap", !r.has(W1) && r.has(W2) && r.has(W3), [...r.keys()]);
  const fwRes = (tok: string) => JSON.stringify([{ token: tok, simbol: null, alertPada: T, txPada: T, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]);
  const ins = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, 'bsc', ?, 1, ?, ?, ?)");
  ins.run("Dua", W1, fwRes("a"), T, T); ins.run("Dua", W4, fwRes("b"), T, T); ins.run("Satu", W1, fwRes("c"), T, T);
  const ph = pnlHandleKe(db, "bsc");
  uji("pnlHandleKe: handle dengan satu wallet lolos → lolos (usd dijumlah); handle hanya wallet rugi → tidak lolos", ph.get("dua")?.lolos === true && ph.get("dua")?.usd === -1_000 && ph.get("satu")?.lolos === false && ph.get("satu")?.usd === -5_000, [...ph.entries()]);
  uji("pnlDompet: baris GMGN 'kosong' (gagal) = belum dicek (null)", (() => { db.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, NULL, NULL, NULL, NULL, 'kosong', ?, NULL)").run(W2, T); return pnlDompet(db, "bsc", W2) === null; })());
  uji("pnlDompet: baris lama tanpa jual_usd (nilaiLolos selalu menolak) = belum dicek, tidak memveto", (() => { const W5 = "0x5000000000000000000000000000000000000005"; db.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, 9000, 10000, 0.9, 50, NULL, ?, NULL)").run(W5, T); return pnlDompet(db, "bsc", W5) === null; })());
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
