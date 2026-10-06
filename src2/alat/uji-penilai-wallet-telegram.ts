// UJI PENILAI WALLET & HANDLE TELEGRAM (3 Okt 2026) — src2/belajar/penilaiWalletTelegram.ts. SQLite in-memory, TANPA jaringan.
//   npx tsx src2/alat/uji-penilai-wallet-telegram.ts
// Yang diuji: SATU sumber kualitas (penilaian NILAI-POSISI-1 per chain: bagus = UNTUNG segar; pilihan boss / kolIkut / topTier.tambahan =
// pengecualian dengan vonis tetap tampil; hasil satu chain tidak diwariskan), kandidat & roster (pilihan boss menang atas leaderboard,
// wallet KOL fomo_wallet "dipercaya"; "cocok" tidak), blokir, handle → wallet, vonis handle semua cabang (kelas A/B, inti, rapor =
// keterangan statistik), identitas, posisi SATU penerapan (modal history_bought_cost, floating hanya bila pegang, status 4 nilai, debu),
// kesamaan dengan /cek (dompetDiToken.cocokkanRoster), gerbang early, beli terekam bot, anti-dobel 🏆/⭐, profil X/Fomo, PnL 30 hari
// GMGN bukan lagi veto.
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { normWallet, ringkasWallet, simpanKontrak, susunPenilaian, type KontrakBukti, type TokenHoldings } from "../belajar/nilaiDompetChain.js";
import { cocokkanRoster, type AnggotaRoster } from "../belajar/dompetDiToken.js";
import {
  _resetCachePenilai, bandingkanMc, floatingPct, handleDariNama, handleDiblokir, handleKeDompet, handleKeRoster, normDompet, posisiDompetDiToken, posisiWalletBagus, profilHandle,
  putusanGerbangEarly, ringkasDompet, rosterBagus, rosterKandidat, sudahTopTier, suplaiDari, tambahDariBot, tandaiTopTier, teksIdentitas, teksPosisiWallet, vonisHandle, labelVonis,
  type AnggotaBagus, type KonteksPenilai, type PosisiWallet,
} from "../belajar/penilaiWalletTelegram.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, d === undefined ? "" : JSON.stringify(d)); } };
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetCachePenilai(); return d; };
const T = Date.UTC(2026, 9, 3, 7, 0, 0);
const SOL_A = "7vKGqXwYzAbCdEfGhJkLmNpQrStUvWxYzAbCdEfGhb6";
const SOL_B = "9xPilihanBossWalletAAAAAAAAAAAAAAAAAAAAAAAt1";
const EVM_A = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

// ---- kontrak NILAI-POSISI-1 tiruan (lewat ringkasWallet asli) ----
let nTok = 0;
const tokTerjual = (untung: number): TokenHoldings => ({
  history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + untung),
  history_total_sells: 1, balance: "0", realized_profit: String(untung), token: { token_address: `TOK${++nTok}`, symbol: `S${nTok}`, price: "1" },
});
const kontrak = (chain: string, wallet: string, untung: number[], fetchedAt = Date.now()): KontrakBukti =>
  ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt, lengkapHalaman: true, token: untung.map(tokTerjual), kejadian: new Map() });
const UNTUNG = Array.from({ length: 10 }, () => 100), RUGI = Array.from({ length: 10 }, () => -100), SATU = [5000, ...Array.from({ length: 9 }, () => -100)];
const simpan = (db: Database.Database, chain: string, wallet: string, untung: number[], fetchedAt = Date.now()) => simpanKontrak(db, kontrak(chain, wallet, untung, fetchedAt));
const pen = (chain: string, wallet: string, untung: number[] | null, kedaluwarsa = false) =>
  susunPenilaian(chain, wallet, untung ? { kontrak: kontrak(chain, wallet, untung), umurMs: kedaluwarsa ? 3 * 86_400_000 : 0, kedaluwarsa, gagalTerakhir: null, gagalPada: null } : null);

console.log("== kandidat & roster (bagus = vonis UNTUNG per chain / pilihan boss) ==");
{
  const db = baruDb();
  uji("EVM huruf kecil, Solana apa adanya", normDompet("bsc", EVM_A) === EVM_A.toLowerCase() && normDompet("solana", SOL_A) === SOL_A);
  kvSetJson("dompet_roster", [
    { chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁" },
    { chain: "solana", wallet: SOL_B, nama: "leaderboardX", kategori: "⚡" },
    { chain: "bsc", wallet: EVM_A, nama: "paus", kategori: "💎" },
    { chain: "robinhood", wallet: EVM_A, nama: "paus", kategori: "💎" },
  ]);
  kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: SOL_B, nama: "tully2", label: "🌱 tully2", kategori: "🌱", skor5: 4, cielo: 82, grupBoss: "Uji" }]);
  simpan(db, "solana", SOL_A, UNTUNG);
  simpan(db, "bsc", EVM_A, UNTUNG);
  _resetCachePenilai();
  const k = rosterKandidat("solana");
  const r = rosterBagus("solana");
  uji("kandidat Solana = leaderboard + pilihan + config @tullytubs (3), semuanya membawa penilaian", k.size === 3 && [...k.values()].every((a) => !!a.penilaian), [...k.keys()]);
  uji("roster bagus Solana: SOL_A (UNTUNG) + pilihan boss (tully2, @tullytubs) — pilihan tetap lolos walau belum dinilai", r.size === 3 && r.get(SOL_A)?.alasanBagus?.startsWith("untung di solana — nilai posisi") === true && r.get(SOL_B)?.alasanBagus === "pilihan boss", [...r.values()].map((a) => [a.nama, a.alasanBagus]));
  const b = r.get(SOL_B)!;
  uji("alamat ganda: pilihan boss menang (nama, kategori, sumber, skor5, cielo); vonis tetap ditampilkan (belum dinilai)", b.sumber === "pilihan" && b.nama === "tully2" && b.kategori === "🌱" && b.skor5 === 4 && b.cielo === 82 && b.penilaian?.vonis === "BELUM_DINILAI", b);
  uji("roster BSC dicari dengan alamat huruf kecil, bagus karena UNTUNG di bsc", rosterBagus("bsc").get(EVM_A.toLowerCase())?.nama === "paus");
  uji("PER CHAIN: alamat sama di robinhood (belum dinilai di robinhood) BUKAN bagus walau UNTUNG di bsc", rosterBagus("robinhood").size === 0 && rosterKandidat("robinhood").get(EVM_A.toLowerCase())?.penilaian?.label === "❔ belum dinilai di robinhood", rosterKandidat("robinhood").get(EVM_A.toLowerCase()));
  simpan(db, "solana", SOL_A, UNTUNG, Date.now() - 3 * 86_400_000);
  _resetCachePenilai();
  uji("vonis UNTUNG kedaluwarsa (> 48 jam) → keluar dari roster bagus, tetap kandidat dengan ⌛", !rosterBagus("solana").has(SOL_A) && rosterKandidat("solana").get(SOL_A)?.penilaian?.ikon === "⌛");
  simpan(db, "solana", SOL_A, RUGI);
  _resetCachePenilai();
  uji("leaderboard RUGI → bukan bagus, alasanBagus null, label 📉", !rosterBagus("solana").has(SOL_A) && rosterKandidat("solana").get(SOL_A)?.alasanBagus === null && /^📉 rugi/.test(rosterKandidat("solana").get(SOL_A)?.penilaian?.label ?? ""));
}

console.log("== wallet KOL fomo_wallet & handle → wallet ==");
{
  const db = baruDb();
  const SOL_K = "KolOnlyWalletKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK1";
  kvSetJson("dompet_roster", [{ chain: "solana", wallet: SOL_A, nama: "frankdegods", kategori: "🔁" }, { chain: "solana", wallet: SOL_B, nama: "@namaroster", kategori: "🌱" }]);
  const ins = db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, 'solana', ?, 1, ?, ?, ?)");
  const resmi = (t: string) => JSON.stringify([{ token: t, simbol: null, alertPada: T, txPada: T, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]);
  ins.run("Frank", SOL_A, resmi("x"), T, T);
  ins.run("lemahbro", SOL_B, JSON.stringify([{ token: "y", simbol: null, alertPada: T, txPada: T, ukuranAlert: 100, ukuranTx: 100, verifikasi: "onchain" }]), T, T);
  ins.run("KolOnly", SOL_K, resmi("z"), T, T);
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('solana', 'TokCocok', 'COC', 0, 0)").run();
  ins.run("cocokbro", "CocokWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC1", JSON.stringify([1, 2, 3].map((i) => ({ token: "TokCocok", simbol: "COC", alertPada: T + i * 1000 + 60_000, txPada: T + i * 1000, ukuranAlert: 100, ukuranTx: 100 }))), T, T);
  simpan(db, "solana", SOL_A, UNTUNG);
  simpan(db, "solana", SOL_K, UNTUNG);
  _resetCachePenilai();
  const k = rosterKandidat("solana");
  uji("wallet KOL fomo_wallet dipercaya di luar kv → kandidat sumber 'kol', nama = handle, bagus karena UNTUNG", k.get(SOL_K)?.sumber === "kol" && k.get(SOL_K)?.nama === "KolOnly" && rosterBagus("solana").has(SOL_K), k.get(SOL_K));
  uji("tingkat 'cocok' (3 bukti cocok-ukuran saja) TIDAK jadi kandidat", ![...k.values()].some((a) => a.handle === "cocokbro"), [...k.values()].map((a) => a.handle));
  const m = handleKeRoster(db, "solana");
  uji("handle fomoscan (dipercaya) dengan wallet UNTUNG → wallet bagus", m.get("frank")?.[0]?.wallet === SOL_A && m.get("kolonly")?.[0]?.wallet === SOL_K, [...m.keys()]);
  uji("handle bukti lemah TIDAK dipetakan", !m.has("lemahbro") && !handleKeDompet(db, "solana").has("lemahbro"));
  uji("nama roster '@handle' dipetakan di handleKeDompet (belum dinilai) tetapi BUKAN wallet bagus", handleKeDompet(db, "solana").get("namaroster")?.[0]?.wallet === SOL_B && !m.has("namaroster"));
}

console.log("== nama '<handle> (Fomo)', blokir & pengecualian pemilik ==");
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
  simpan(db, "solana", SOL_E, RUGI);
  const cfg = getConfig();
  const wbLama = cfg.fomoWallet.walletBlokir, hbLama = cfg.uji.handleBlokir, ikutLama = cfg.conviction.kolIkut;
  cfg.fomoWallet.walletBlokir = [...wbLama, SOL_D];
  cfg.uji.handleBlokir = [...hbLama, "Rowdy", "rodotfun"];
  cfg.conviction.kolIkut = [...new Set([...ikutLama, "rodotfun"])];
  try {
    _resetCachePenilai();
    const r = rosterKandidat("solana");
    uji("'<handle> (Fomo)' → handle tanpa akhiran, nama tampil tanpa ' (Fomo)'", r.get(SOL_A)?.handle === "spicy_trader" && r.get(SOL_A)?.nama === "Spicy_Trader", r.get(SOL_A));
    uji("nama bukan bentuk handle → tanpa handle", r.get(SOL_B)?.handle === null, r.get(SOL_B));
    uji("wallet milik handle uji.handleBlokir (Rowdy) dibuang", !r.has(SOL_C), [...r.keys()]);
    uji("wallet di fomoWallet.walletBlokir dibuang", !r.has(SOL_D), [...r.keys()]);
    const e = r.get(SOL_E);
    uji("handle kolIkut (rodotfun, juga diblokir) → TETAP ada, lolos 'pilihan boss (kolIkut @rodotfun)', vonis RUGI tetap ditampilkan",
      !!e && e.bagus === true && e.alasanBagus === "pilihan boss (kolIkut @rodotfun)" && e.penilaian?.vonis === "RUGI" && rosterBagus("solana").has(SOL_E), e);
    const m = handleKeDompet(db, "solana");
    uji("handle leaderboard '(Fomo)' terpetakan TANPA baris fomo_wallet", m.get("spicy_trader")?.[0]?.wallet === SOL_A, [...m.keys()]);
    uji("handle terblokir tidak punya wallet", !m.has("rowdy") && !m.has("busuk"));
    uji("handleDariNama: pilihan hanya '@handle' (nama/label), leaderboard juga tanpa '@'",
      handleDariNama(["🌱 tully2", "@Tully2"], "pilihan") === "tully2" && handleDariNama(["tully2"], "pilihan") === null && handleDariNama(["frank (Fomo)"], "fomo") === "frank");
  } finally { cfg.fomoWallet.walletBlokir = wbLama; cfg.uji.handleBlokir = hbLama; cfg.conviction.kolIkut = ikutLama; _resetCachePenilai(); }
}

console.log("== vonis handle per chain (murni) ==");
{
  const k: KonteksPenilai = {
    kelas: { quanterty: { kelas: "A", hitRunner: 0.44, hitTp1: 0.6, n: 25 }, bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 } },
    inti: new Set(["jotagezin"]), kolIkut: new Set(["rodotfun"]), blokir: new Set(["rodotfun", "rowdy"]), blokirChain: { robinhood: new Set(["picadura"]) },
    tambahan: new Set(["bosspick"]), kolBagusLama: new Set(["rugdalio"]),
    rapor: { sampahan: { label: "sampah", nDinilai: 12, teks: "", dihitung: 0, n: 12, pct2x: 5, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 },
      kilat: { label: "cepatJual", nDinilai: 8, teks: "", dihitung: 0, n: 8, pct2x: 30, medPengikut: null, medPegangMnt: null, pctCepat: 70, nJualTerukur: 6, nBelumJual: 0 } },
  };
  const ag = (wallet: string, untung: number[] | null, o: Partial<AnggotaBagus> = {}, chain = "solana", kedaluwarsa = false): AnggotaBagus => {
    const p = pen(chain, wallet, untung, kedaluwarsa);
    return { chain, wallet, nama: "x", kategori: "🔁", sumber: "fomo", skor5: null, cielo: null, penilaian: p, bagus: p.bagus, ...o };
  };
  const aU = ag(SOL_A, UNTUNG);
  const hr = new Map<string, AnggotaBagus[]>([["frank", [aU]], ["quanterty", [aU]]]);
  const v = (h: string, chain = "solana", dompet?: AnggotaBagus[]) => vonisHandle(h, chain, k, hr, dompet ? { dompet } : {});
  uji("blokir → BURUK 🚫", v("Rowdy").vonis === "BURUK" && v("Rowdy").ikon === "🚫");
  uji("blokir per chain (picadura RH) → BURUK, chain lain tidak", v("picadura", "robinhood").vonis === "BURUK" && v("picadura", "solana").vonis === "TAKDIKENAL");
  const rod = v("rodotfun");
  uji("blokir tapi kolIkut (rodotfun) → BAGUS 'pilihan boss (kolIkut)' + vonis ditampilkan (belum dinilai)", rod.vonis === "BAGUS" && rod.asal[0] === "pilihan boss (kolIkut)" && /belum dinilai di solana/.test(rod.asal[1] ?? ""), rod);
  const fr = v("Frank");
  uji("wallet UNTUNG di chain ini → BAGUS ⭐🔁, kualitas = '✅ untung di solana — nilai posisi …, terealisasi 40 h +$1,0 rb (…) · wallet 7vKG…b6'",
    fr.vonis === "BAGUS" && fr.ikon === "⭐🔁" && fr.asal[0] === "✅ untung di solana — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900) · wallet 7vKG…b6" && fr.penilaian?.vonis === "UNTUNG", fr);
  const q = v("quanterty");
  uji("UNTUNG + kelas A → BAGUS karena wallet; kelas A hanya KETERANGAN statistik", q.vonis === "BAGUS" && q.keterangan?.[0] === "🅰 statistik harga sesudah alert: kelas A (runner 44%, n25)" && q.asal.includes(q.keterangan[0]!), q);
  const qTanpa = vonisHandle("quanterty", "solana", k, new Map());
  uji("kelas A TANPA wallet bagus → TIDAK BAGUS: ❔ 'belum dinilai di solana (wallet solana belum dikenal)' + keterangan kelas A", qTanpa.vonis === "TAKDIKENAL" && qTanpa.ikon === "❔" && qTanpa.asal[0] === "❔ belum dinilai di solana: wallet solana belum dikenal" && /kelas A/.test(qTanpa.asal[1] ?? ""), qTanpa);
  uji("trader inti F4 tanpa wallet → TIDAK BAGUS, keterangan '🔹 trader inti F4 (statistik)'", v("jotagezin").vonis === "TAKDIKENAL" && v("jotagezin").keterangan?.includes("🔹 trader inti F4 (statistik)") === true);
  uji("topTier.tambahan → BAGUS 📌 'pilihan boss (topTier.tambahan)'", v("bosspick").vonis === "BAGUS" && v("bosspick").ikon === "📌" && v("bosspick").asal[0] === "pilihan boss (topTier.tambahan)");
  uji("kelas B / KOL backtest lama / rapor sampah / cepat jual tanpa wallet → TAK DIKENAL, statistik jadi keterangan",
    v("bebe").vonis === "TAKDIKENAL" && /🅱 statistik/.test(v("bebe").asal[1] ?? "") && v("RugDalio").vonis === "TAKDIKENAL" && /backtest lama/.test(v("RugDalio").asal[1] ?? "")
    && v("sampahan").vonis === "TAKDIKENAL" && /rapor alert sampah \(n12\)/.test(v("sampahan").asal[1] ?? "") && /cepat jual/.test(v("kilat").asal[1] ?? ""));
  uji("wallet RUGI → BURUK 📉 (rugi beli sendiri)", (() => { const x = v("rugiguy", "solana", [ag("WRugi", RUGI)]); return x.vonis === "BURUK" && x.ikon === "📉" && /rugi di solana — nilai posisi/.test(x.asal[0]!); })());
  uji("wallet UNTUNG_1_TOKEN → B 🎯", (() => { const x = v("satuguy", "solana", [ag("WSatu", SATU)]); return x.vonis === "B" && x.ikon === "🎯"; })());
  uji("wallet UNTUNG kedaluwarsa → TAK DIKENAL ⌛ (bukan bagus)", (() => { const x = v("lamaguy", "solana", [ag("WLama", UNTUNG, {}, "solana", true)]); return x.vonis === "TAKDIKENAL" && x.ikon === "⌛"; })());
  uji("wallet acuan = penilaian terkuat (RUGI + UNTUNG_1_TOKEN → B)", v("duaguy", "solana", [ag("W1", RUGI), ag("W2", SATU)]).vonis === "B");
  const kChain: KonteksPenilai = { ...k, dompetHandle: (chain, h) => (h === "multichain" ? (chain === "solana" ? [ag("SolMulti", UNTUNG)] : [ag("0xmulti", null, {}, "robinhood")]) : []) };
  const vs = vonisHandle("multichain", "solana", kChain, new Map()), vr = vonisHandle("multichain", "robinhood", kChain, new Map());
  uji("PER CHAIN: UNTUNG di solana → BAGUS di solana, di robinhood '❔ belum dinilai di robinhood' (tidak diwariskan)",
    vs.vonis === "BAGUS" && vr.vonis === "TAKDIKENAL" && /^❔ belum dinilai di robinhood/.test(vr.asal[0]!), { vs: vs.asal, vr: vr.asal });
  const pil = ag(EVM_A, RUGI, { sumber: "pilihan", bagus: true }, "bsc");
  const vp = vonisHandle("bosswallet", "bsc", k, new Map([["bosswallet", [pil]]]));
  uji("wallet pilihan boss RUGI → BAGUS 'pilihan boss (wallet …)', vonis 📉 rugi tetap ditulis", vp.vonis === "BAGUS" && /^pilihan boss \(wallet 0xAb…01\)/.test(vp.asal[0]!) && /📉 rugi/.test(vp.asal[1] ?? ""), vp.asal);
  uji("tidak dikenal mana pun → TAK DIKENAL, labelVonis = '❔ belum dinilai di solana (…)'", labelVonis(v("siapaini")) === "❔ belum dinilai di solana: wallet solana belum dikenal", labelVonis(v("siapaini")));
  const t = teksIdentitas("quanterty", q, { handleX: "quanterty", handleFomo: "quanterty", xTerkonfirmasi: true, sumberRoster: "fomoscan", statusRoster: "valid", hit72: 0.4, rank30: 12, pnl30: 34_000, followers: 5000 }, ["copyfomo", "degentape", "copyfomo"]);
  uji("teksIdentitas: identitas (KOL dari mana) · kualitas per chain dengan angka · statistik · feed · X ✔ · Fomo",
    t === "⭐🔁 quanterty — ✅ untung di solana — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900) · wallet 7vKG…b6 · 🅰 statistik harga sesudah alert: kelas A (runner 44%, n25) · via copyfomo+degentape · X @quanterty ✔ · Fomo #12 (30 h +$34,0rb)", t);
  uji("teksIdentitas meng-escape HTML", teksIdentitas("<b>x", v("siapaini"), null).includes("&lt;b&gt;x"));
}

console.log("== posisi SATU penerapan (Telegram & /cek) ==");
{
  baruDb();
  const pU = pen("solana", SOL_A, UNTUNG);
  const W3 = "3rdWalletCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC", W4 = "DebuWalletDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD4", W5 = "SenWalletEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE5", W6 = "TakTahuWalletFFFFFFFFFFFFFFFFFFFFFFFFFFFFF6";
  const anggota = (wallet: string, nama: string, kategori: string, sumber: AnggotaBagus["sumber"], penilaian?: AnggotaBagus["penilaian"]): AnggotaBagus => ({ chain: "solana", wallet, nama, kategori, sumber, skor5: null, cielo: null, penilaian });
  const roster = new Map<string, AnggotaBagus>([
    [SOL_A, anggota(SOL_A, "frankdegods", "🔁", "fomo", pU)], [SOL_B, anggota(SOL_B, "tully2", "🌱", "pilihan")], [W3, anggota(W3, "keluarbro", "💎", "fomo")],
    [W4, anggota(W4, "debubro", "⚡", "kol")], [W5, anggota(W5, "senbro", "⚡", "kol")], [W6, anggota(W6, "taktahu", "💎", "fomo")],
  ]);
  const suplai = 1e9, harga = 0.0004; // MC kini 400k
  const baris: Array<Record<string, unknown>> = [
    { address: SOL_A, avg_cost: 0.0002, amount_cur: 1000, history_bought_cost: 1200, buy_volume_cur: 5000, unrealized_pnl: 1.0, sell_tx_count_cur: 0, realized_profit: 0 },
    { address: SOL_A, usd_value: 400, profit: 999 }, // baris holder ganda → digabung, nilai trader menang
    { address: SOL_B, avg_cost: 0.0001, amount_cur: 5_000_000, history_bought_cost: 300, sell_tx_count_cur: 2, unrealized_profit: 150 },
    { address: W3, avg_cost: 0.0005, amount_cur: 0, history_bought_cost: 900, sell_tx_count_cur: 3, realized_profit: -250 },
    { address: W4, avg_cost: 0.0002, amount_cur: 5, history_bought_amount: 1000, history_bought_cost: 200, unrealized_profit: 3 },
    { address: W5, avg_cost: 0.0002, amount_cur: 1500, usd_value: 0.6, history_bought_amount: 100000, history_bought_cost: 20 },
    { address: W6, avg_cost: 0.0002, history_bought_cost: 700, unrealized_pnl: 0.5 },
    { address: "bukanRoster", avg_cost: 1, amount_cur: 1 },
  ];
  const pos = posisiWalletBagus("solana", roster, baris, suplai, harga);
  const cari = (n: string) => pos.find((p) => p.nama === n)!;
  const a = cari("frankdegods"), b = cari("tully2"), c = cari("keluarbro");
  uji("hanya wallet roster, baris ganda digabung", pos.length === 6, pos.map((p) => p.nama));
  uji("modal = history_bought_cost $1.200 (BUKAN buy_volume_cur $5.000); MC masuk 200k; floating +100% (unrealized_pnl); pegang; penilaian ikut",
    a.beliUsd === 1200 && a.modalUsd === 1200 && a.mcMasuk === 200_000 && a.floatingPct === 100 && a.status === "pegang" && a.nilaiKini === 400 && a.penilaian?.vonis === "UNTUNG", a);
  uji("tanpa unrealized_pnl: floating = harga/avg − 1 (+300%) + floating $ (unrealized_profit); sebagian dijual", Math.round(b.floatingPct!) === 300 && b.floatingUsd === 150 && b.status === "sebagian", b);
  uji("saldo 0 + jual → keluar, floating null, realisasi terbaca", c.status === "keluar" && c.floatingPct === null && c.floatingUsd === null && c.realisasi === -250, c);
  uji("debu: sisa 5 dari 1.000 unit dibeli (≤ 1 %) → keluar", cari("debubro").status === "keluar" && cari("debubro").floatingPct === null, cari("debubro"));
  uji("debu: nilai sisa $0,60 (< $1) → keluar", cari("senbro").status === "keluar", cari("senbro"));
  uji("saldo tak terbaca → status '?', floating null (bukan dianggap pegang)", cari("taktahu").status === "?" && cari("taktahu").floatingPct === null, cari("taktahu"));
  const tA = teksPosisiWallet(a);
  uji("teks posisi: kategori nama (sumber): MC masuk · modal · floating · status · vonis per chain",
    tA === "🔁 frankdegods (leaderboard Fomo): masuk MC 200k · modal $1,2rb · floating +100% · 🟢 pegang · ✅ untung di solana — nilai posisi $0, untung belum dijual +$0, terealisasi 40 h +$1,0 rb (tanpa token terbaik +$900)", tA);
  uji("teks posisi sebagian: 'sebagian dijual (bukan keluar)' + floating $", teksPosisiWallet(b).includes("🟠 sebagian dijual (bukan keluar)") && teksPosisiWallet(b).includes("floating +300% (+$150)"), teksPosisiWallet(b));
  uji("teks posisi keluar: realisasi + 🔴; wallet KOL berlabel 'wallet KOL'", teksPosisiWallet(c).includes("realisasi −$250") && teksPosisiWallet(c).includes("🔴 sudah keluar") && teksPosisiWallet(cari("debubro")).includes("(wallet KOL)"), teksPosisiWallet(c));
  const r = ringkasDompet(pos);
  uji("ringkas: 🔁2 + 🌱1 masih pegang = skor 3 SEDANG; keluar 3; status '?' TIDAK pegang & tidak menambah skor", r.skor === 3 && r.tingkat === "SEDANG" && r.nKeluar === 3 && r.nSebagian === 1 && r.nPegang === 2 && r.nTakTahu === 1, r);
  // /cek (dompetDiToken.cocokkanRoster) memakai penerapan yang sama → angka & status identik
  const rosterCek = new Map<string, AnggotaRoster>([...roster].map(([k2, x]) => [k2, { chain: "solana", wallet: x.wallet, nama: x.nama, kategori: x.kategori, penilaian: x.penilaian ?? null }]));
  const cek = cocokkanRoster("solana", rosterCek, baris, suplai, harga);
  const sama = pos.every((p) => {
    const q2 = cek.find((x) => x.wallet === p.wallet);
    const st = q2?.status === "tak-tahu" ? "?" : q2?.status;
    return !!q2 && q2.modalUsd === p.modalUsd && q2.mcMasuk === p.mcMasuk && st === p.status && q2.floatingPct === p.floatingPct && q2.masihPegang === (p.status === "keluar" ? false : p.status === "?" ? null : true);
  });
  uji("/cek cocokkanRoster = Telegram posisiWalletBagus (modal, MC masuk, status, floating, masihPegang) + penilaian ikut", sama && cek.find((x) => x.wallet === SOL_A)?.penilaian?.vonis === "UNTUNG", cek.map((x) => [x.nama, x.status, x.modalUsd, x.floatingPct]));
  uji("posisiDompetDiToken murni: kunci roster EVM huruf kecil", posisiDompetDiToken("bsc", new Set([EVM_A.toLowerCase()]), [{ address: EVM_A, amount_cur: 1, history_bought_cost: 10 }], null, null)[0]?.kunci === EVM_A.toLowerCase());
  uji("floatingPct(100k → 150k) = +50%", floatingPct(100_000, 150_000) === 50 && floatingPct(null, 1) === null);
  uji("bandingkanMc: beda 31% > 25% → ⚠, beda 10% → null", bandingkanMc(176_000 * 1.31, 176_000, 25) === "⚠ data beda 31%" && bandingkanMc(110, 100, 25) === null);
  uji("suplaiDari: MC/harga, cadangan circulating_supply", suplaiDari(400_000, 0.0004) === 1e9 && suplaiDari(null, null, { circulating_supply: "5" }) === 5);
}

console.log("== beli roster terekam bot (dompet_beli_alpha) ==");
{
  const db = baruDb();
  const roster = new Map<string, AnggotaBagus>([[EVM_A.toLowerCase(), { chain: "bsc", wallet: EVM_A, nama: "paus", kategori: "💎", sumber: "fomo", skor5: null, cielo: null, penilaian: pen("bsc", EVM_A, UNTUNG) }]]);
  db.prepare("INSERT INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES ('bsc', ?, ?, ?, 'bsc_tape', 'PILIHAN', 750)").run("0xabcdef0000000000000000000000000000000001", EVM_A.toLowerCase(), T);
  const pos = tambahDariBot(db, "bsc", "0xABCDEF0000000000000000000000000000000001", roster, []);
  uji("wallet roster di luar top 100 → sumber bot, status ❔, penilaian ikut", pos.length === 1 && pos[0]!.sumber === "bot" && pos[0]!.status === "?" && pos[0]!.beliUsd === 750 && pos[0]!.penilaian?.vonis === "UNTUNG", pos);
  uji("teks bot: '$750 terekam bot · tak di top 100 GMGN · ❔ status tak terbaca'", teksPosisiWallet(pos[0]!).includes("beli $750 terekam bot · tak di top 100 GMGN · ❔ status tak terbaca"), teksPosisiWallet(pos[0]!));
  uji("wallet yang sudah ada dari GMGN tidak diulang", tambahDariBot(db, "bsc", "0xabcdef0000000000000000000000000000000001", roster, [...pos]).length === 1);
  uji("ringkasDompet: baris bot saja → pegang 0, tak terbaca 1, skor 0", (() => { const r = ringkasDompet(pos); return r.nPegang === 0 && r.nTakTahu === 1 && r.skor === 0; })());
}

console.log("== gerbang early ==");
{
  const p = (status: PosisiWallet["status"]): PosisiWallet => ({ nama: "w", kategori: "🌱", wallet: "W", sumberRoster: "fomo", sumber: "gmgn", mcMasuk: null, beliUsd: null, nilaiKini: null, untung: null, realisasi: null, floatingPct: null, status, sejak: null });
  const cfg = { minWallet: 1, hitungTraderUtama: false };
  const lolos = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("1 wallet bagus pegang → lolos lewat wallet", lolos.lolos && lolos.lewat === "wallet" && lolos.keterangan === null, lolos);
  const tolak = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 1 }, cfg);
  uji("tanpa wallet bagus → tolak 'tanpa wallet bagus (0 dari 111 wallet bagus solana …)'", !tolak.lolos && /^tanpa wallet bagus \(0 dari 111 wallet bagus solana/.test(tolak.alasan ?? ""), tolak);
  const keluar = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("keluar")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("wallet bagus yang sudah keluar penuh tidak dihitung → tolak", !keluar.lolos && /1 sudah keluar/.test(keluar.alasan ?? ""), keluar);
  // 6 Okt 2026 (boss): dibeli trader inti ★ → lolos tanpa wallet bagus dengan ⚠ (juga di chain tanpa wallet bagus); saklar mati → tolak seperti dulu
  const inti = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 0, traderInti: ["frankdegods"] }, { ...cfg, lolosTraderInti: true });
  uji("tanpa wallet bagus + trader inti ★ → lolos lewat traderInti dengan ⚠ menyebut handle", inti.lolos && inti.lewat === "traderInti" && /⚠/.test(inti.keterangan ?? "") && /frankdegods/.test(inti.keterangan ?? ""), inti);
  const intiBase = putusanGerbangEarly({ sumber: "copyfomo", chain: "base", pos: [], nRoster: 0, traderUtama: 0, traderInti: ["unipcs"] }, { ...cfg, lolosTraderInti: true });
  uji("chain tanpa wallet bagus (base) + trader inti → tetap lolos", intiBase.lolos && /belum ada wallet bagus base/.test(intiBase.keterangan ?? ""), intiBase);
  uji("saklar lolosTraderInti mati → tolak seperti dulu", !putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 0, traderInti: ["frankdegods"] }, { ...cfg, lolosTraderInti: false }).lolos);
  uji("wallet bagus beli terekam bot (status tak terbaca) = ada di token → lolos", putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("?")], nRoster: 5, traderUtama: 0 }, cfg).lolos);
  const handle = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, nHandleRoster: 1, traderUtama: 0 }, cfg);
  uji("handle ber-wallet-bagus (alert, wallet di luar top 100) → lolos", handle.lolos && handle.lewat === "wallet");
  const badi = putusanGerbangEarly({ sumber: "memebadi", chain: "solana", pos: [], nRoster: 111, traderUtama: 0 }, cfg);
  uji("pilihan Badi tanpa wallet bagus → TETAP lolos + keterangan ⚪ 'tidak ada wallet bagus di sini'", badi.lolos && badi.lewat === "badi" && /tidak ada wallet bagus di sini/.test(badi.keterangan ?? "") && /pilihan Badi/.test(badi.keterangan ?? ""), badi);
  const badiAda = putusanGerbangEarly({ sumber: "memebadi", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, cfg);
  uji("pilihan Badi DENGAN wallet bagus → lolos lewat wallet, tanpa keterangan", badiAda.lolos && badiAda.lewat === "wallet" && badiAda.keterangan === null);
  const kosong = putusanGerbangEarly({ sumber: "copyfomo", chain: "robinhood", pos: [], nRoster: 0, traderUtama: 0 }, cfg);
  uji("belum ada wallet bagus di chain → tolak 'belum ada wallet bagus robinhood'", !kosong.lolos && /belum ada wallet bagus robinhood/.test(kosong.alasan ?? ""), kosong);
  const tu = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 1 }, { minWallet: 1, hitungTraderUtama: true });
  uji("hitungTraderUtama: pilihan boss tanpa wallet → lolos dengan keterangan", tu.lolos && tu.lewat === "traderUtama" && !!tu.keterangan, tu);
  const min2 = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("pegang")], nRoster: 111, traderUtama: 0 }, { minWallet: 2, hitungTraderUtama: false });
  uji("minWallet 2 dengan 1 wallet → tolak", !min2.lolos);
  // 3 Okt 2026: GMGN gagal → "belum diketahui", bukan "tidak ada wallet bagus"
  const gagalGmgn = "top trader GMGN gagal: HTTP 503";
  const tunda = putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [], nRoster: 111, traderUtama: 0, gmgnGagal: gagalGmgn }, cfg);
  uji("GMGN gagal + tanpa wallet terlihat → TUNDA 'belum diketahui … dicek ulang' (bukan 'tanpa wallet bagus')", !tunda.lolos && tunda.tunda === true && /^belum diketahui: top trader GMGN gagal/.test(tunda.alasan ?? "") && !/^tanpa wallet bagus/.test(tunda.alasan ?? ""), tunda);
  const badiGagal = putusanGerbangEarly({ sumber: "memebadi", chain: "solana", pos: [], nRoster: 111, traderUtama: 0, gmgnGagal: gagalGmgn }, cfg);
  uji("Badi + GMGN gagal → lolos dengan '❔ … belum diketahui', BUKAN 'tidak ada wallet bagus di sini'", badiGagal.lolos && /belum diketahui/.test(badiGagal.keterangan ?? "") && !/tidak ada wallet bagus di sini/.test(badiGagal.keterangan ?? ""), badiGagal);
  uji("GMGN gagal tapi wallet bagus terlihat dari bot → tetap lolos lewat wallet", putusanGerbangEarly({ sumber: "copyfomo", chain: "solana", pos: [p("?")], nRoster: 5, traderUtama: 0, gmgnGagal: gagalGmgn }, cfg).lolos);
}

console.log("== transfer masuk: ber-modal = perolehan; TANPA modal diketahui → tidak dihitung ==");
{
  const roster = new Map<string, AnggotaBagus>([["SolTransfer1", { chain: "solana", wallet: "SolTransfer1", nama: "airdropbro", kategori: "", sumber: "fomo", skor5: null, cielo: null }]]);
  // GMGN: 80 % unit dari transfer masuk TANPA history_transfer_in_cost (airdrop/kiriman), unrealized +900 %, realized $5 rb
  const baris = [{ address: "SolTransfer1", amount_cur: 1000, history_bought_amount: 200, history_bought_cost: 100, history_transfer_in_amount: 800, transfer_in_count: 1,
    buy_tx_count_cur: 1, unrealized_pnl: 9, unrealized_profit: 900, realized_profit: 5000, avg_cost: 0.5, usd_value: 1000 }];
  const pos = posisiWalletBagus("solana", roster, baris, 1e9, 1);
  const q = pos[0]!;
  const t = teksPosisiWallet(q);
  uji("transfer TANPA modal diketahui → floating & realisasi null, untung null, teks 'modal transfer masuk tak diketahui (… tidak dihitung)'",
    !!q && q.transferTanpaModal === true && q.floatingPct === null && q.floatingUsd === null && q.realisasi === null && q.untung === null && t.includes("❔ modal transfer masuk tak diketahui") && !t.includes("+900") && !t.includes("dari transfer"), { q, t });
  // RugDalio Robinhood: beli lewat Fomo = transfer dari relayer DENGAN history_transfer_in_cost → perolehan biasa (cocok aplikasi Fomo)
  const barisFomo = [{ ...baris[0], address: "SolTransfer1", history_transfer_in_cost: 400 }];
  const qF = posisiWalletBagus("solana", roster, barisFomo, 1e9, 1)[0]!;
  const tF = teksPosisiWallet(qF);
  uji("transfer BER-MODAL (beli Fomo lewat relayer) = perolehan: modal $100 + $400, untung & floating & realisasi dihitung, tanpa tanda transfer",
    qF.transferTanpaModal === false && qF.modalUsd === 500 && qF.untung === 5900 && qF.realisasi === 5000 && qF.floatingPct !== null && !tF.includes("transfer"), { qF, tF });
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

console.log("== PnL 30 hari GMGN (dompet_pnl) BUKAN lagi bukti/veto — satu sumber kualitas ==");
{
  const db = baruDb();
  const W1 = "0x1000000000000000000000000000000000000001", W2 = "0x2000000000000000000000000000000000000002", W3 = "0x3000000000000000000000000000000000000003";
  kvSetJson("dompet_roster", [{ chain: "bsc", wallet: W1, nama: "untungtapipnlrugi (Fomo)", kategori: "⚡" }, { chain: "bsc", wallet: W2, nama: "pnllolos (Fomo)", kategori: "🔁" }]);
  kvSetJson("dompet_pilihan", [{ chain: "bsc", wallet: W3, nama: "bossrugi", kategori: "💎", grupBoss: "Uji" }]);
  const pnl = db.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, ?, ?, ?, 40, NULL, ?, ?)");
  pnl.run(W1, -5_000, 20_000, -0.25, T, 10_000);   // PnL GMGN rugi …
  pnl.run(W2, 4_000, 10_000, 0.4, T, 12_000);      // PnL GMGN lolos gerbang lama …
  simpan(db, "bsc", W1, UNTUNG);                   // … tetapi NILAI-POSISI-1 untung → bagus
  simpan(db, "bsc", W3, RUGI);
  _resetCachePenilai();
  const r = rosterBagus("bsc"), k = rosterKandidat("bsc");
  uji("PnL GMGN rugi TIDAK memveto wallet yang untung beli sendiri", r.has(W1), [...r.keys()]);
  uji("PnL GMGN lolos TIDAK membuat bagus wallet yang belum dinilai NILAI-POSISI-1", !r.has(W2) && k.get(W2)?.penilaian?.vonis === "BELUM_DINILAI");
  uji("pilihan boss dengan vonis RUGI tetap lolos 'pilihan boss', vonis RUGI terlihat", r.has(W3) && k.get(W3)?.alasanBagus === "pilihan boss" && k.get(W3)?.penilaian?.vonis === "RUGI");
  const m = handleKeRoster(db, "bsc");
  uji("handle dari nama roster: wallet UNTUNG → handle ber-wallet-bagus; PnL lolos saja → tidak", m.has("untungtapipnlrugi") && !m.has("pnllolos"), [...m.keys()]);
  uji("handleDiblokir: global & per chain, kolIkut dikecualikan", (() => {
    const kk: KonteksPenilai = { kelas: {}, inti: new Set(), kolIkut: new Set(["ikut"]), blokir: new Set(["ikut"]), blokirChain: { robinhood: new Set(["x"]) }, tambahan: new Set(), kolBagusLama: new Set(), rapor: {} };
    return handleDiblokir("x", "robinhood", kk) && !handleDiblokir("x", "bsc", kk) && !handleDiblokir("Ikut", "bsc", kk);
  })());
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
