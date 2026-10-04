// UJI WALLET BAGUS GABUNGAN (3 Okt 2026) — npx tsx src2/alat/uji-wallet-bagus.ts
//
// TANPA jaringan: DB SQLite in-memory + migrasi asli (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh). Config hanya diubah DI MEMORI
// (saveConfig tidak pernah dipanggil) lalu dipulihkan.
//
// Yang dijaga: roster = pilihan (config + kv dompet_pilihan) ∪ kv dompet_roster ∪ fomo_wallet DIPERCAYA; blokir (uji.handleBlokir &
// fomoWallet.walletBlokir) dibuang; KUALITAS = penilaian NILAI-POSISI-1 per chain (3 Okt 2026): UNTUNG segar → bagus; belum dinilai /
// RUGI / UNTUNG_1_TOKEN → bagus=false dengan label jujur; kelas A & PnL 30 hari GMGN BUKAN bukti; pilihan boss / kolIkut lolos; alamat
// EVM beda huruf = satu wallet (sumber digabung); kol_fomo.wallet (alamat SETORAN) tidak pernah muncul; beliTerakhirWallet dedup 2 mnt
// lintas sumber, untungPct dari tokens.mcap_usd, thesis per handle; kumpulkanWalletGabung filter/chain/urutan/cache.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import {
  bacaKonteksKol, beliTerakhirWallet, daftarWalletBagus, kumpulkanWalletGabung, kumpulkanWalletGabungAsync, pnl30Wallet, teksWalletGabung, _resetCacheWalletGabung, usdId, pctId, umurBukti,
} from "../belajar/walletBagus.js";
import { _resetCachePenilai, handleKeRoster, muatKonteks, rosterBagus, vonisHandle } from "../belajar/penilaiWalletTelegram.js";
import { normWallet, ringkasWallet, simpanKontrak, type TokenHoldings } from "../belajar/nilaiDompetChain.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const cfg = getConfig();
// kontrak NILAI-POSISI-1 tiruan lewat ringkasWallet asli (fetchedAt = sekarang → belum kedaluwarsa)
let nTok = 0;
const tokTerjual = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `T${++nTok}`, symbol: `S${nTok}`, price: "1" } });
const VONIS = { untung: Array.from({ length: 10 }, () => 100), rugi: Array.from({ length: 10 }, () => -100), satu: [5000, ...Array.from({ length: 9 }, () => -100)] };
const nilai = (db: Database.Database, chain: string, wallet: string, v: keyof typeof VONIS) =>
  simpanKontrak(db, ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt: Date.now(), lengkapHalaman: true, token: VONIS[v].map(tokTerjual), kejadian: new Map() }));
const awal = { pilihan: JSON.parse(JSON.stringify(cfg.dompetPilihan)) as typeof cfg.dompetPilihan, handleBlokir: [...cfg.uji.handleBlokir], walletBlokir: [...cfg.fomoWallet.walletBlokir] };

const M = 60_000, H = 3_600_000, D = 86_400_000;
const NOW = Date.UTC(2026, 9, 3, 1, 0, 0);
const TULLY = "BwBsoGeqN2St2vcurGBSUKXbC2WTZ73eKRcfAYhfgQtK";
const PILIHAN_KV = "PiLiHaN111111111111111111111111111111111111";
const PILIHAN_BLOKIR = "0x9999999999999999999999999999999999999999";
const ROSTER_EVM = "0xAbCdEf0000000000000000000000000000000001"; // huruf campur — fomo_wallet menyimpan huruf kecil
const KOLA_EVM = "0x1111111111111111111111111111111111111111";
const SETORAN = "0x5e7024a40000000000000000000000000000beef";   // kol_fomo.wallet = alamat SETORAN (tidak boleh muncul)
const TANPA_BUKTI = "So1TanpaBukti11111111111111111111111111111";
const PNL_BAGUS = "So2PnlBagus1111111111111111111111111111111";
const BLOKIR_H = "0x3333333333333333333333333333333333333333";
const CA1 = "0xca10000000000000000000000000000000000001";
const CA2 = "0xca20000000000000000000000000000000000002";

cfg.dompetPilihan.wallets = [{ chain: "solana", wallet: TULLY, label: "@tullytubs" }, { chain: "bsc", wallet: PILIHAN_BLOKIR, label: "pilihan terblokir" }];
cfg.uji.handleBlokir = [...awal.handleBlokir, "blokirsaya"];
cfg.fomoWallet.walletBlokir = [...awal.walletBlokir, PILIHAN_BLOKIR];

// ── data ──
kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: PILIHAN_KV, nama: "alpha satu", label: "insider", kategori: "💎🔁", skor5: 4.5, grupBoss: "Uji" }, { chain: "solana", wallet: TULLY, kategori: "🔁", grupBoss: "Uji" }]);
kvSetJson("dompet_roster", [{ chain: "bsc", wallet: ROSTER_EVM, nama: "rosterguy (Fomo)", kategori: "🔁" }]);
kvSetJson("trader_kelas", { kola: { kelas: "A", hitRunner: 0.35, hitTp1: 0.6, n: 12 } });
kvSetJson("trader_inti", []);
kvSetJson("kol_rapor", {});
const resmi = (token: string) => JSON.stringify([{ token, simbol: "X", alertPada: NOW - D, txPada: NOW - D - M, ukuranAlert: 100, ukuranTx: 100, verifikasi: "fomoscan" }]);
const fw = d.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
fw.run("KolA", "bsc", KOLA_EVM, resmi(CA1), NOW - 5 * D, NOW - H);
fw.run("rosterguy", "bsc", ROSTER_EVM.toLowerCase(), resmi(CA1), NOW - 5 * D, NOW - H);
fw.run("KolTanpaBukti", "solana", TANPA_BUKTI, resmi("So1Tok"), NOW - 5 * D, NOW - H);
fw.run("PnlBagus", "solana", PNL_BAGUS, resmi("So2Tok"), NOW - 5 * D, NOW - H);
fw.run("blokirsaya", "bsc", BLOKIR_H, resmi(CA1), NOW - 5 * D, NOW - H);
d.prepare("INSERT INTO kol_fomo (trader_id, handle, display_name, chain, wallet, followers, pnl_7d_usd, pnl_30d_usd, rank_7d, rank_30d, win_rate, first_seen, last_seen) VALUES ('T1', 'KolA', 'Kol A', 'bsc', ?, 12000, 100, 5000, 3, 7, 0.55, ?, ?)")
  .run(SETORAN, NOW - 10 * D, NOW);
d.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('solana', ?, 5000, 10000, 0.5, 40, NULL, ?, 12000)").run(PNL_BAGUS, NOW - D);
const kol = d.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd, harga, mcap_usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
kol.run(NOW - 2 * H, "KolA", "beli", "SATU", "bsc", CA1, 500, 0.0001, 100_000);
kol.run(NOW - 3 * D, "KolA", "beli", "LAMA", "bsc", "0xca30000000000000000000000000000000000003", 200, 0.1, 80_000);
kol.run(NOW - 9 * D, "KolA", "beli", "TUA", "bsc", "0xca40000000000000000000000000000000000004", 200, 0.1, 80_000); // > 7 hari
d.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, handle, side, kind, token, symbol, usd, mcap, ts, diterima_pada) VALUES (1, 'bsc', ?, 'KolA', 'buy', 'swap', ?, 'SATU', 510, 101000, ?, ?)")
  .run(KOLA_EVM, CA1, NOW - 2 * H + 30_000, NOW);
d.prepare("INSERT INTO kol_fomo_events (id, trader_id, handle, type, chain, token_address, ticker, usd_value, mcap_usd, occurred_at) VALUES ('e1', 'T1', 'KolA', 'buy', 'bsc', ?, 'DUA', 300, 50000, ?)").run(CA2, NOW - 5 * H);
d.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, mcap_usd) VALUES ('bsc', ?, 'SATU', ?, ?, 150000)").run(CA1, NOW - D, NOW - 10 * M);
d.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, mcap_usd) VALUES ('bsc', ?, 'DUA', ?, ?, 25000)").run(CA2, NOW - D, NOW - 10 * M);
d.prepare("INSERT INTO thesis_kol (pada, sumber, handle, ca, symbol, chain, teks) VALUES (?, 'copyfomo', 'KolA', ?, 'SATU', 'bsc', ?)").run(NOW - 2 * H, CA1, "dev aktif, komunitas kuat " + "y".repeat(300));
d.prepare("INSERT INTO dompet_beli_alpha (chain, ca, wallet, ts, sumber, kelas, usd) VALUES ('solana', 'So9Tok', ?, ?, 'rh', 'PILIHAN', 77)").run(TULLY, NOW - 3 * H);
nilai(d, "bsc", KOLA_EVM, "untung");
nilai(d, "bsc", ROSTER_EVM, "untung");

console.log("\n1. ROSTER GABUNGAN");
{
  const r = daftarWalletBagus(undefined, d);
  const cari = (w: string) => [...r.values()].find((a) => a.wallet.toLowerCase() === w.toLowerCase());
  const tully = cari(TULLY), pil = cari(PILIHAN_KV), ros = cari(ROSTER_EVM), kola = cari(KOLA_EVM), tanpa = cari(TANPA_BUKTI), pnl = cari(PNL_BAGUS);
  ok("pilihan config (@tullytubs) + kv (kategori ikut) → tingkat pilihan, bagus, nama tanpa '@', handle tullytubs", !!tully && tully.tingkat === "pilihan" && tully.bagus && tully.nama === "tullytubs" && tully.kategori === "🔁" && tully.handles.includes("tullytubs"), tully);
  ok("pilihan kv: nama + kategori + skor5", pil?.nama === "alpha satu" && pil.kategori === "💎🔁" && pil.skor5 === 4.5 && pil.sumber.join() === "pilihan", pil);
  ok("roster Fomo: nama tanpa ' (Fomo)', EVM beda huruf = SATU wallet, sumber roster+fomo, tingkat roster", !!ros && ros.nama === "rosterguy" && ros.tingkat === "roster" && ros.sumber.includes("roster") && ros.sumber.includes("fomo") && [...r.values()].filter((a) => a.wallet.toLowerCase() === ROSTER_EVM.toLowerCase()).length === 1, ros);
  ok("kunci = chain|kunciCa (EVM huruf kecil)", r.has(`bsc|${ROSTER_EVM.toLowerCase()}`) && r.has(`solana|${TULLY}`));
  ok("KOL dengan vonis UNTUNG di bsc → bagus, alasan[0] = ringkas vonis, kelas A hanya keterangan statistik, konteks follower/rank/PnL Fomo",
    !!kola && kola.bagus && kola.alasanBagus[0]!.startsWith("untung di bsc — nilai posisi") && kola.alasanBagus.some((x) => /🅰 statistik harga sesudah alert: kelas A \(runner 35%, n12\)/.test(x))
    && kola.penilaian?.vonis === "UNTUNG" && kola.kol?.followers === 12000 && kola.kol?.rank30 === 7 && kola.kol?.pnlFomo30Usd === 5000 && kola.kol.kelas === "A", kola);
  ok("KOL belum dinilai → bagus=false '❔ belum dinilai di solana' (tetap ada, kol≠null)", !!tanpa && !tanpa.bagus && tanpa.alasanBagus.join() === "❔ belum dinilai di solana" && tanpa.kol?.handle === "KolTanpaBukti", tanpa);
  ok("PnL 30 hari GMGN lolos (dompet_pnl) BUKAN bukti → bagus=false, belum dinilai", !!pnl && !pnl.bagus && pnl.alasanBagus[0] === "❔ belum dinilai di solana", pnl);
  ok("pilihan boss belum dinilai → bagus 'pilihan boss' + vonis tetap tampil", !!tully && tully.bagus && tully.alasanBagus[0] === "pilihan boss" && tully.alasanBagus[1] === "❔ belum dinilai di solana", tully?.alasanBagus);
  ok("blokir: handle uji.handleBlokir & wallet fomoWallet.walletBlokir dibuang", !cari(BLOKIR_H) && !cari(PILIHAN_BLOKIR));
  ok("kol_fomo.wallet (alamat SETORAN) tidak pernah muncul", !JSON.stringify([...r.values()]).toLowerCase().includes(SETORAN.toLowerCase()));
  ok("filter chain: daftarWalletBagus('bsc') hanya bsc", [...daftarWalletBagus("bsc", d).values()].every((a) => a.chain === "bsc") && daftarWalletBagus("bsc", d).size === 2);
  const k = bacaKonteksKol(d);
  ok("bacaKonteksKol: handle tak dikenal → null; dikenal → konteks (huruf besar/kecil bebas, '@' dibuang)", k("tidakada") === null && k("@KOLA")?.kelas === "A");
}

console.log("\n2. BELI TERAKHIR (beli di mana)");
{
  const kola = daftarWalletBagus("bsc", d).get(`bsc|${KOLA_EVM}`)!;
  const b = beliTerakhirWallet(kola, { sejakMs: NOW - 7 * D, maks: 10 }, d);
  const satu = b.filter((x) => x.ca.toLowerCase() === CA1);
  ok("dedup: kol_alert + dt_tape CA sama selisih 30 dtk = SATU beli (sumber prioritas kol_alert)", satu.length === 1 && satu[0]!.sumber === "kol_alert", b.map((x) => [x.sumber, x.ca.slice(0, 6), x.ts]));
  ok("untungPct dari tokens.mcap_usd: MC masuk $100 rb → kini $150 rb = +50 %", satu[0]?.mcMasuk === 100_000 && satu[0]?.mcKini === 150_000 && Math.abs((satu[0]?.untungPct ?? 0) - 50) < 1e-9, satu[0]);
  ok("thesis per handle KOL (thesis_kol, ≤ 200 huruf)", satu[0]?.thesis?.handle === "KolA" && (satu[0]?.thesis?.teks.length ?? 999) <= 200 && /dev aktif/.test(satu[0]?.thesis?.teks ?? ""), satu[0]?.thesis);
  const dua = b.find((x) => x.ca === CA2);
  ok("kol_fomo_events (trader_id dari kol_fomo per handle) ikut: $DUA MC $50 rb → $25 rb = −50 %", dua?.sumber === "kol_fomo" && Math.abs((dua?.untungPct ?? 0) + 50) < 1e-9 && dua?.simbol === "DUA", dua);
  ok("jendela 7 hari: beli 9 hari lalu tidak ikut; urut terbaru dulu", !b.some((x) => x.simbol === "TUA") && b.every((x, i) => i === 0 || b[i - 1]!.ts >= x.ts), b.map((x) => x.simbol));
  ok("maks dihormati", beliTerakhirWallet(kola, { sejakMs: NOW - 7 * D, maks: 1 }, d).length === 1);
  const tully = daftarWalletBagus("solana", d).get(`solana|${TULLY}`)!;
  const bt = beliTerakhirWallet(tully, { sejakMs: NOW - 7 * D, maks: 5 }, d);
  ok("dompet_beli_alpha (wallet pilihan tanpa handle KOL): beli tanpa thesis", bt.length === 1 && bt[0]!.sumber === "dompet_beli_alpha" && bt[0]!.thesis === null && bt[0]!.usd === 77, bt);
}

console.log("\n3. HALAMAN WALLET GABUNGAN");
const semuaBelum = (ws: Array<{ penilaian?: { vonis: string; rinci?: unknown } }>): boolean =>
  ws.filter((w) => w.penilaian?.vonis === "BELUM_DINILAI").length > 0 && ws.filter((w) => w.penilaian?.vonis === "BELUM_DINILAI").every((w) => w.penilaian!.rinci === null);
{
  _resetCacheWalletGabung();
  const r = kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW }, d);
  ok("filter bagus: belum dinilai & PnL GMGN saja tidak ikut; total = 4 (2 pilihan solana, rosterguy UNTUNG, KolA UNTUNG)", r.ringkas.total === 4 && !r.wallet.some((w) => w.wallet === TANPA_BUKTI || w.wallet === PNL_BAGUS) && r.ringkas.bagus === 4, r.ringkas);
  ok("urutan: pilihan → bagus (terbaru aktif dulu); kelas A tidak menaikkan urutan", r.wallet[0]!.tingkat === "pilihan" && r.wallet[1]!.tingkat === "pilihan" && r.wallet[2]!.wallet === KOLA_EVM && r.wallet[3]!.nama === "rosterguy", r.wallet.map((w) => w.nama));
  ok("ringkas.perSumber & perChain, punyaVonis 2", r.ringkas.perSumber.pilihan === 2 && r.ringkas.perSumber.roster === 1 && r.ringkas.perSumber.fomo === 2 && r.ringkas.perChain.solana === 2 && r.ringkas.perChain.bsc === 2 && r.ringkas.punyaVonis === 2, r.ringkas);
  // 3 Okt 2026 (aditif, kepala tab Wallet): umur bukti = dicekPada terbaru/tertua di antara wallet yang SUDAH dinilai; belum dinilai tidak dihitung
  const dicek = r.wallet.map((w) => w.penilaian?.dicekPada).filter((x): x is number => typeof x === "number");
  ok("ringkas.buktiTerbaru/buktiTertua/nDaftar/nGagal (umur bukti)", r.ringkas.nDaftar === r.wallet.length && dicek.length === 2 && r.ringkas.buktiTerbaru === Math.max(...dicek) && r.ringkas.buktiTertua === Math.min(...dicek) && r.ringkas.nGagal === 0, r.ringkas);
  const tanpa = umurBukti([{ penilaian: undefined }, { penilaian: { dicekPada: null, gagalTerakhir: "HTTP 429" } as never }]);
  ok("umurBukti: tanpa penilaian ternilai → null (bukan 0); gagal terakhir dihitung", tanpa.buktiTerbaru === null && tanpa.buktiTertua === null && tanpa.nDaftar === 2 && tanpa.nGagal === 1, tanpa);
  const kontrakKola = r.wallet.find((w) => w.wallet === KOLA_EVM)?.penilaian;
  ok("penilaian.rinci (aditif) membawa periode & cakupan sampah apa adanya; belum dinilai → rinci null", !!kontrakKola?.rinci && typeof kontrakKola.rinci.periode === "string" && !!kontrakKola.rinci.sampah && typeof kontrakKola.rinci.sampah.nToken === "number"
    && semuaBelum(kumpulkanWalletGabung({ filter: "semua", chain: "semua", nowMs: NOW }, d).wallet), kontrakKola?.rinci);
  const kola = r.wallet.find((w) => w.wallet === KOLA_EVM)!;
  ok("beliTerakhir ≤ 3 dalam 7 hari, terakhirAktif = beli terbaru", kola.beliTerakhir.length === 3 && kola.terakhirAktif === NOW - 2 * H, kola.beliTerakhir.map((b) => b.simbol));
  const semua = kumpulkanWalletGabung({ filter: "semua", chain: "semua", nowMs: NOW }, d);
  ok("pnl30 GMGN tetap DITAMPILKAN (PnlBagus lolos) walau bukan bukti kualitas", semua.wallet.find((w) => w.wallet === PNL_BAGUS)?.pnl30?.lolos === true && semua.wallet.find((w) => w.wallet === PNL_BAGUS)?.bagus === false && r.ringkas.punyaPnl30 === 0);
  ok("beli24j: beli 24 jam semua wallet, urut terbaru, dengan nama/kolHandle", r.beli24j.length === 3 && r.beli24j[0]!.simbol === "SATU" && r.beli24j[0]!.kolHandle === "KolA" && r.beli24j.every((b, i) => i === 0 || r.beli24j[i - 1]!.ts >= b.ts), r.beli24j.map((b) => [b.simbol, b.nama]));
  ok("aktif24j = 2 (KolA, tullytubs)", r.ringkas.aktif24j === 2, r.ringkas.aktif24j);
  const c = kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW + M }, d);
  ok("cache 5 mnt: panggilan kedua dariCache", c.dariCache === true && r.dariCache === false);
  ok("cache kedaluwarsa sesudah 5 mnt", kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW + 6 * M }, d).dariCache === false);
  // 5 Okt 2026 (Astra P1): versi async dicicil — isi sama dengan sinkron, satu perhitungan per kunci, bolehBasi → cache lama + tanda basi
  _resetCacheWalletGabung();
  const [a1, a2] = await Promise.all([kumpulkanWalletGabungAsync({ filter: "bagus", chain: "semua", nowMs: NOW }, d), kumpulkanWalletGabungAsync({ filter: "bagus", chain: "semua", nowMs: NOW }, d)]);
  ok("async: isi sama dengan sinkron; dua permintaan bersamaan berbagi satu perhitungan", a1 === a2 && a1.dariCache === false && JSON.stringify(a1.wallet.map((w) => w.kunci)) === JSON.stringify(r.wallet.map((w) => w.kunci)) && a1.beli24j.length === r.beli24j.length);
  const basi = await kumpulkanWalletGabungAsync({ filter: "bagus", chain: "semua", nowMs: NOW + 6 * M, bolehBasi: true }, d);
  ok("async bolehBasi: cache kedaluwarsa → data lama SEGERA dengan basi=true & pada lama (umur jujur)", basi.basi === true && basi.pada === NOW && basi.dariCache === true, { basi: basi.basi, pada: basi.pada });
  const baru = await kumpulkanWalletGabungAsync({ filter: "bagus", chain: "semua", nowMs: NOW + 6 * M }, d);
  ok("async: sesudah perhitungan belakang selesai, cache segar terpakai (pada baru)", baru.pada === NOW + 6 * M && !baru.basi, baru.pada);
  const k = kumpulkanWalletGabung({ filter: "kol", chain: "semua", nowMs: NOW }, d);
  ok("filter kol: wallet ber-konteks KOL (KolTanpaBukti, rosterguy, KolA, PnlBagus) — pilihan tanpa handle KOL tidak", k.wallet.some((w) => w.wallet === TANPA_BUKTI && !w.bagus) && k.wallet.some((w) => w.nama === "rosterguy") && !k.wallet.some((w) => w.wallet === PILIHAN_KV), k.wallet.map((w) => w.nama));
  const s = kumpulkanWalletGabung({ filter: "semua", chain: "bsc", nowMs: NOW }, d);
  ok("chain bsc + filter semua: hanya bsc", s.wallet.length === 2 && s.wallet.every((w) => w.chain === "bsc"), s.wallet.map((w) => w.nama));
  const t = teksWalletGabung(r, 25);
  ok("teksWalletGabung: teks biasa (tanpa HTML), nama, vonis per chain per wallet, blok 'Beli 24 jam', catatan vonis", !/<\/?[bi]>/.test(t) && t.includes("tullytubs") && t.includes("📍 Beli 24 jam (3)") && t.includes("$SATU")
    && t.includes("✅ untung di bsc — nilai posisi") && t.includes("❔ belum dinilai di solana") && t.includes("Kualitas = vonis NILAI-POSISI-1"), t);
  ok("format: usdId $150 rb / $2,1 rb / $1,20 jt; pctId +50 %", usdId(150_000) === "$150 rb" && usdId(2100) === "$2,1 rb" && usdId(1_200_000) === "$1,20 jt" && pctId(50) === "+50 %" && pctId(-5.25) === "−5,3 %", [usdId(150_000), usdId(2100), usdId(1_200_000), pctId(-5.25)]);
  console.log("\n" + t.split("\n").map((l) => "    " + l).join("\n"));
}

// ── 3 Okt 2026: SATU sumber kualitas (penilaian NILAI-POSISI-1 per chain) = kartu Telegram; PnL GMGN & kelas bukan bukti ──
console.log("\n4. SATU SUMBER KUALITAS — vonis per chain, pengecualian pemilik, kesetaraan dengan kartu Telegram");
{
  const d2 = new Database(":memory:");
  jalankanMigrasiKe(d2);
  _pakaiDbUntukUji(d2);
  _resetCachePenilai();
  _resetCacheWalletGabung();
  const blokirChainAwal = JSON.parse(JSON.stringify(cfg.uji.handleBlokirChain ?? {})) as Record<string, string[]>;
  const ikutAwal = [...cfg.conviction.kolIkut];
  cfg.uji.handleBlokirChain = { robinhood: ["picadura"] };
  cfg.conviction.kolIkut = ["IkutBoss"];
  cfg.dompetPilihan.wallets = [];
  const W = (n: number) => `0x${String(n).padStart(40, "0")}`;
  const PIL_RUGI = W(1), ROS_RUGI = W(2), ROS_OK = W(3), KB = W(4), RAPOR = W(5), A_RUGI = W(6), A_SATU = W(7), PICA = W(8), A_OK = W(9), A_LOLOS = W(10), IKUT = W(11), MULTI = W(12);
  const RISET_RUGI = W(13), RISET_OK = W(14);
  // 3 Okt 2026 (boss: "Saya ga pernah pilih itu"): baris kv TANPA grupBoss = riset bot → tanpa pengecualian pemilik
  kvSetJson("dompet_pilihan", [{ chain: "bsc", wallet: PIL_RUGI, nama: "pilihanRugi", kategori: "💎", grupBoss: "Uji" },
    { chain: "bsc", wallet: RISET_RUGI, nama: "risetRugi", kategori: "🌱⚡" }, { chain: "bsc", wallet: RISET_OK, nama: "risetOk", kategori: "🔁" }]);
  kvSetJson("dompet_roster", [{ chain: "bsc", wallet: ROS_RUGI, nama: "rosrugi (Fomo)", kategori: "⚡" }, { chain: "bsc", wallet: ROS_OK, nama: "rosok (Fomo)", kategori: "🔁" }]);
  kvSetJson("trader_kelas", {
    bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 }, arugi: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 }, asatu: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 },
    picadura: { kelas: "A", hitRunner: 0.5, hitTp1: null, n: 30 }, aok: { kelas: "A", hitRunner: 0.45, hitTp1: null, n: 15 },
  });
  kvSetJson("trader_inti", []);
  kvSetJson("kol_rapor", { raporbagus: { label: "bagus", nDinilai: 11, teks: "", dihitung: 0, n: 11, pct2x: 40, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 } });
  const fw2 = d2.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
  for (const [h, ch, w] of [["Bebe", "bsc", KB], ["RaporBagus", "bsc", RAPOR], ["ARugi", "bsc", A_RUGI], ["ASatu", "bsc", A_SATU], ["picadura", "robinhood", PICA], ["picadura", "bsc", PICA],
    ["AOk", "bsc", A_OK], ["Lolos", "bsc", A_LOLOS], ["IkutBoss", "bsc", IKUT], ["Multi", "bsc", MULTI], ["Multi", "robinhood", MULTI]] as const)
    fw2.run(h, ch, w, resmi(CA1), NOW - 5 * D, NOW - H);
  nilai(d2, "bsc", RISET_RUGI, "rugi"); nilai(d2, "bsc", RISET_OK, "untung");
  nilai(d2, "bsc", PIL_RUGI, "rugi"); nilai(d2, "bsc", ROS_RUGI, "rugi"); nilai(d2, "bsc", ROS_OK, "untung"); nilai(d2, "bsc", A_RUGI, "rugi"); nilai(d2, "bsc", A_SATU, "satu");
  nilai(d2, "bsc", PICA, "untung"); nilai(d2, "bsc", MULTI, "untung");
  d2.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, 4000, 10000, 0.4, 40, NULL, ?, 12000)").run(A_LOLOS, NOW - D);
  d2.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, -25800, 60000, -0.43, 40, NULL, ?, 30000)").run(ROS_OK, NOW - D);
  const r = daftarWalletBagus(undefined, d2);
  const cari = (w: string, ch = "bsc") => r.get(`${ch}|${w.toLowerCase()}`);
  ok("pilihan boss dengan vonis RUGI → tetap bagus 'pilihan boss', vonis 📉 rugi ditampilkan", cari(PIL_RUGI)?.bagus === true && cari(PIL_RUGI)?.alasanBagus[0] === "pilihan boss" && /^📉 rugi di bsc — nilai posisi/.test(cari(PIL_RUGI)?.alasanBagus[1] ?? ""), cari(PIL_RUGI)?.alasanBagus);
  ok("riset bot (kv tanpa grupBoss) RUGI → bagus=false, BUKAN 'pilihan boss', sumber riset", cari(RISET_RUGI)?.bagus === false && !cari(RISET_RUGI)?.alasanBagus.some((x) => x.startsWith("pilihan boss")) && cari(RISET_RUGI)?.sumber.includes("riset") === true && cari(RISET_RUGI)?.tingkat === "roster", cari(RISET_RUGI));
  ok("riset bot UNTUNG → bagus lewat vonis, bukan pilihan boss", cari(RISET_OK)?.bagus === true && !cari(RISET_OK)?.alasanBagus.some((x) => x.startsWith("pilihan boss")), cari(RISET_OK)?.alasanBagus);
  ok("roster Fomo RUGI → bagus=false '📉 rugi di bsc', tetap di daftar", cari(ROS_RUGI)?.bagus === false && /^📉 rugi di bsc — nilai posisi/.test(cari(ROS_RUGI)?.alasanBagus[0] ?? ""), cari(ROS_RUGI)?.alasanBagus);
  ok("roster Fomo UNTUNG → bagus walau PnL 30 hari GMGN rugi (bukan veto lagi)", cari(ROS_OK)?.bagus === true && cari(ROS_OK)?.penilaian?.vonis === "UNTUNG");
  ok("KOL kelas B belum dinilai → bagus=false '❔ belum dinilai di bsc' + keterangan 🅱", cari(KB)?.bagus === false && cari(KB)?.alasanBagus[0] === "❔ belum dinilai di bsc" && /🅱 statistik/.test(cari(KB)?.alasanBagus[1] ?? ""), cari(KB)?.alasanBagus);
  ok("KOL rapor 'bagus' saja → bagus=false + catatan rapor (statistik)", cari(RAPOR)?.bagus === false && /rapor alert bagus/.test(cari(RAPOR)?.alasanBagus[1] ?? ""), cari(RAPOR)?.alasanBagus);
  ok("KOL kelas A belum dinilai → bagus=false (kelas A bukan bukti)", cari(A_OK)?.bagus === false && cari(A_OK)?.alasanBagus[0] === "❔ belum dinilai di bsc", cari(A_OK)?.alasanBagus);
  ok("KOL kelas A RUGI → bagus=false 📉", cari(A_RUGI)?.bagus === false && /^📉/.test(cari(A_RUGI)?.alasanBagus[0] ?? ""));
  ok("KOL kelas A UNTUNG_1_TOKEN → bagus=false 🎯", cari(A_SATU)?.bagus === false && /^🎯/.test(cari(A_SATU)?.alasanBagus[0] ?? ""), cari(A_SATU)?.alasanBagus);
  ok("PnL 30 hari GMGN lolos tanpa vonis → bagus=false (bukan bukti)", cari(A_LOLOS)?.bagus === false);
  ok("handle conviction.kolIkut belum dinilai → bagus 'pilihan boss (kolIkut @IkutBoss)' + vonis", cari(IKUT)?.bagus === true && cari(IKUT)?.alasanBagus[0] === "pilihan boss (kolIkut @IkutBoss)" && cari(IKUT)?.alasanBagus[1] === "❔ belum dinilai di bsc", cari(IKUT)?.alasanBagus);
  ok("handleBlokirChain: picadura dibuang di robinhood, tetap dinilai di bsc", !cari(PICA, "robinhood") && cari(PICA)?.bagus === true, [cari(PICA, "robinhood"), cari(PICA)?.bagus]);
  ok("PER CHAIN: alamat sama UNTUNG di bsc, belum dinilai di robinhood → bagus di bsc saja", cari(MULTI)?.bagus === true && cari(MULTI, "robinhood")?.bagus === false && cari(MULTI, "robinhood")?.alasanBagus[0] === "❔ belum dinilai di robinhood", cari(MULTI, "robinhood")?.alasanBagus);
  // KESETARAAN dengan kartu Telegram: walletBagus.bagus ⇔ rosterBagus; wallet fomo dengan satu handle: bagus ⇔ vonisHandle BAGUS
  const beda: string[] = [];
  for (const ch of ["bsc", "robinhood"]) {
    const k = muatKonteks(d2), hr = handleKeRoster(d2, ch), ros = rosterBagus(ch);
    for (const a of r.values()) {
      if (a.chain !== ch) continue;
      if (ros.has(a.wallet.toLowerCase()) !== a.bagus) beda.push(`${ch} ${a.nama}: walletBagus ${a.bagus} vs rosterBagus ${ros.has(a.wallet.toLowerCase())}`);
      if (a.tingkat === "dipercaya" && a.handles.length === 1) {
        const v = vonisHandle(a.handles[0]!, ch, k, hr).vonis === "BAGUS";
        if (v !== a.bagus) beda.push(`${ch} ${a.nama}: walletBagus ${a.bagus} vs vonis ${v}`);
      }
    }
  }
  ok("kesetaraan walletBagus ⇔ kartu Telegram (rosterBagus & vonisHandle) di bsc & robinhood", beda.length === 0, beda);
  const k = muatKonteks(d2);
  ok("kartu Telegram: handle kelas A yang RUGI di bsc → BURUK 📉", (() => { const v = vonisHandle("ARugi", "bsc", k, handleKeRoster(d2, "bsc")); return v.vonis === "BURUK" && v.ikon === "📉"; })());
  ok("kartu Telegram: picadura di robinhood → BURUK 🚫 (blokir per chain)", vonisHandle("picadura", "robinhood", k, handleKeRoster(d2, "robinhood")).vonis === "BURUK");
  ok("kartu Telegram: Multi BAGUS di bsc, ❔ di robinhood", vonisHandle("Multi", "bsc", k, handleKeRoster(d2, "bsc")).vonis === "BAGUS" && vonisHandle("Multi", "robinhood", k, handleKeRoster(d2, "robinhood")).vonis === "TAKDIKENAL");
  const tk = teksWalletGabung(kumpulkanWalletGabung({ filter: "semua", chain: "bsc", nowMs: NOW }, d2), 25);
  ok("teks /wallet semua: kategori dalam kata + '✗ 📉 rugi di bsc' + legenda kategori", /conviction holder/.test(tk) && /✗ 📉 rugi di bsc — nilai posisi/.test(tk) && /Kategori: 🌱 early\/insider/.test(tk), tk);
  cfg.uji.handleBlokirChain = blokirChainAwal;
  cfg.conviction.kolIkut = ikutAwal;
}

cfg.dompetPilihan = awal.pilihan;
cfg.uji.handleBlokir = awal.handleBlokir;
cfg.fomoWallet.walletBlokir = awal.walletBlokir;
_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
