// UJI WALLET BAGUS GABUNGAN (3 Okt 2026) — npx tsx src2/alat/uji-wallet-bagus.ts
//
// TANPA jaringan: DB SQLite in-memory + migrasi asli (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh). Config hanya diubah DI MEMORI
// (saveConfig tidak pernah dipanggil) lalu dipulihkan.
//
// Yang dijaga: roster = pilihan (config + kv dompet_pilihan) ∪ kv dompet_roster ∪ fomo_wallet DIPERCAYA; blokir (uji.handleBlokir &
// fomoWallet.walletBlokir) dibuang; KOL tanpa bukti → bagus=false "KOL belum terbukti"; kelas A / PnL 30 hari lolos → bagus; alamat
// EVM beda huruf = satu wallet (sumber digabung); kol_fomo.wallet (alamat SETORAN) tidak pernah muncul; beliTerakhirWallet dedup 2 mnt
// lintas sumber, untungPct dari tokens.mcap_usd, thesis per handle; kumpulkanWalletGabung filter/chain/urutan/cache.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import {
  bacaKonteksKol, beliTerakhirWallet, daftarWalletBagus, kumpulkanWalletGabung, pnl30Wallet, teksWalletGabung, _resetCacheWalletGabung, usdId, pctId,
} from "../belajar/walletBagus.js";
import { _resetCachePenilai, handleKeRoster, muatKonteks, rosterBagus, vonisHandle } from "../belajar/penilaiWalletTelegram.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const cfg = getConfig();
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
kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: PILIHAN_KV, nama: "alpha satu", label: "insider", kategori: "💎🔁", skor5: 4.5 }, { chain: "solana", wallet: TULLY, kategori: "🔁" }]);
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

console.log("\n1. ROSTER GABUNGAN");
{
  const r = daftarWalletBagus(undefined, d);
  const cari = (w: string) => [...r.values()].find((a) => a.wallet.toLowerCase() === w.toLowerCase());
  const tully = cari(TULLY), pil = cari(PILIHAN_KV), ros = cari(ROSTER_EVM), kola = cari(KOLA_EVM), tanpa = cari(TANPA_BUKTI), pnl = cari(PNL_BAGUS);
  ok("pilihan config (@tullytubs) + kv (kategori ikut) → tingkat pilihan, bagus, nama tanpa '@', handle tullytubs", !!tully && tully.tingkat === "pilihan" && tully.bagus && tully.nama === "tullytubs" && tully.kategori === "🔁" && tully.handles.includes("tullytubs"), tully);
  ok("pilihan kv: nama + kategori + skor5", pil?.nama === "alpha satu" && pil.kategori === "💎🔁" && pil.skor5 === 4.5 && pil.sumber.join() === "pilihan", pil);
  ok("roster Fomo: nama tanpa ' (Fomo)', EVM beda huruf = SATU wallet, sumber roster+fomo, tingkat roster", !!ros && ros.nama === "rosterguy" && ros.tingkat === "roster" && ros.sumber.includes("roster") && ros.sumber.includes("fomo") && [...r.values()].filter((a) => a.wallet.toLowerCase() === ROSTER_EVM.toLowerCase()).length === 1, ros);
  ok("kunci = chain|kunciCa (EVM huruf kecil)", r.has(`bsc|${ROSTER_EVM.toLowerCase()}`) && r.has(`solana|${TULLY}`));
  ok("KOL kelas A → bagus, alasan kelas A (teks vonisHandle), konteks follower/rank/PnL Fomo", !!kola && kola.bagus && kola.alasanBagus.some((x) => x.startsWith("kelas A (runner 35%, n12)")) && kola.kol?.followers === 12000 && kola.kol?.rank30 === 7 && kola.kol?.pnlFomo30Usd === 5000 && kola.kol.kelas === "A", kola);
  ok("KOL tanpa bukti → bagus=false 'KOL belum terbukti' (tetap ada, kol≠null)", !!tanpa && !tanpa.bagus && tanpa.alasanBagus.join() === "KOL belum terbukti" && tanpa.kol?.handle === "KolTanpaBukti", tanpa);
  ok("PnL 30 hari lolos (dompet_pnl) → bagus", !!pnl && pnl.bagus && pnl.alasanBagus.some((x) => /untung nyata 30 hari/.test(x)), pnl);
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
{
  _resetCacheWalletGabung();
  const r = kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW }, d);
  ok("filter bagus: KOL belum terbukti tidak ikut; total = 5 (2 pilihan solana, roster, KolA, PnlBagus)", r.ringkas.total === 5 && !r.wallet.some((w) => w.wallet === TANPA_BUKTI) && r.ringkas.bagus === 5, r.ringkas);
  ok("urutan: pilihan → roster → KOL kelas A → bagus lain", r.wallet[0]!.tingkat === "pilihan" && r.wallet[1]!.tingkat === "pilihan" && r.wallet[2]!.tingkat === "roster" && r.wallet[3]!.wallet === KOLA_EVM && r.wallet[4]!.wallet === PNL_BAGUS, r.wallet.map((w) => w.nama));
  ok("ringkas.perSumber & perChain", r.ringkas.perSumber.pilihan === 2 && r.ringkas.perSumber.roster === 1 && r.ringkas.perSumber.fomo === 3 && r.ringkas.perChain.solana === 3 && r.ringkas.perChain.bsc === 2, r.ringkas);
  const kola = r.wallet.find((w) => w.wallet === KOLA_EVM)!;
  ok("beliTerakhir ≤ 3 dalam 7 hari, terakhirAktif = beli terbaru", kola.beliTerakhir.length === 3 && kola.terakhirAktif === NOW - 2 * H, kola.beliTerakhir.map((b) => b.simbol));
  ok("pnl30 terisi untuk PnlBagus (lolos) & punyaPnl30 = 1", r.wallet.find((w) => w.wallet === PNL_BAGUS)?.pnl30?.lolos === true && r.ringkas.punyaPnl30 === 1);
  ok("beli24j: beli 24 jam semua wallet, urut terbaru, dengan nama/kolHandle", r.beli24j.length === 3 && r.beli24j[0]!.simbol === "SATU" && r.beli24j[0]!.kolHandle === "KolA" && r.beli24j.every((b, i) => i === 0 || r.beli24j[i - 1]!.ts >= b.ts), r.beli24j.map((b) => [b.simbol, b.nama]));
  ok("aktif24j = 2 (KolA, tullytubs)", r.ringkas.aktif24j === 2, r.ringkas.aktif24j);
  const c = kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW + M }, d);
  ok("cache 5 mnt: panggilan kedua dariCache", c.dariCache === true && r.dariCache === false);
  ok("cache kedaluwarsa sesudah 5 mnt", kumpulkanWalletGabung({ filter: "bagus", chain: "semua", nowMs: NOW + 6 * M }, d).dariCache === false);
  const k = kumpulkanWalletGabung({ filter: "kol", chain: "semua", nowMs: NOW }, d);
  ok("filter kol: wallet ber-konteks KOL (KolTanpaBukti, rosterguy, KolA, PnlBagus) — pilihan tanpa handle KOL tidak", k.wallet.some((w) => w.wallet === TANPA_BUKTI && !w.bagus) && k.wallet.some((w) => w.nama === "rosterguy") && !k.wallet.some((w) => w.wallet === PILIHAN_KV), k.wallet.map((w) => w.nama));
  const s = kumpulkanWalletGabung({ filter: "semua", chain: "bsc", nowMs: NOW }, d);
  ok("chain bsc + filter semua: hanya bsc", s.wallet.length === 2 && s.wallet.every((w) => w.chain === "bsc"), s.wallet.map((w) => w.nama));
  const t = teksWalletGabung(r, 25);
  ok("teksWalletGabung: teks biasa (tanpa HTML), memuat nama, beli & blok 'Beli 24 jam' dan catatan PnL 30h", !/<\/?[bi]>/.test(t) && t.includes("tullytubs") && t.includes("📍 Beli 24 jam (3)") && t.includes("$SATU") && t.includes("PnL 30h"), t);
  ok("format: usdId $150 rb / $2,1 rb / $1,20 jt; pctId +50 %", usdId(150_000) === "$150 rb" && usdId(2100) === "$2,1 rb" && usdId(1_200_000) === "$1,20 jt" && pctId(50) === "+50 %" && pctId(-5.25) === "−5,3 %", [usdId(150_000), usdId(2100), usdId(1_200_000), pctId(-5.25)]);
  console.log("\n" + t.split("\n").map((l) => "    " + l).join("\n"));
}

// ── 3 Okt 2026 (temuan peninjau): SATU vonis dengan kartu Telegram + veto untung nyata + blokir per chain ──
console.log("\n4. VONIS SATU (penilaiWalletTelegram.vonisHandle) — kelas B, rapor saja, veto PnL, blokir per chain, kesetaraan");
{
  const d2 = new Database(":memory:");
  jalankanMigrasiKe(d2);
  _pakaiDbUntukUji(d2);
  _resetCachePenilai();
  _resetCacheWalletGabung();
  const blokirChainAwal = JSON.parse(JSON.stringify(cfg.uji.handleBlokirChain ?? {})) as Record<string, string[]>;
  cfg.uji.handleBlokirChain = { robinhood: ["picadura"] };
  cfg.dompetPilihan.wallets = [];
  const W = (n: number) => `0x${String(n).padStart(40, "0")}`;
  const PIL_RUGI = W(1), ROS_RUGI = W(2), ROS_OK = W(3), KB = W(4), RAPOR = W(5), A_RUGI = W(6), A_TIPIS = W(7), PICA = W(8), A_OK = W(9), A_LOLOS = W(10);
  kvSetJson("dompet_pilihan", [{ chain: "bsc", wallet: PIL_RUGI, nama: "pilihanRugi", kategori: "💎" }]);
  kvSetJson("dompet_roster", [{ chain: "bsc", wallet: ROS_RUGI, nama: "rosrugi (Fomo)", kategori: "⚡" }, { chain: "bsc", wallet: ROS_OK, nama: "rosok (Fomo)", kategori: "🔁" }]);
  kvSetJson("trader_kelas", {
    bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 }, arugi: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 }, atipis: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 },
    picadura: { kelas: "A", hitRunner: 0.5, hitTp1: null, n: 30 }, aok: { kelas: "A", hitRunner: 0.45, hitTp1: null, n: 15 }, alama: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 },
  });
  kvSetJson("trader_inti", []);
  kvSetJson("kol_rapor", { raporbagus: { label: "bagus", nDinilai: 11, teks: "", dihitung: 0, n: 11, pct2x: 40, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 } });
  const fw2 = d2.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES (?, ?, ?, 1, ?, ?, ?)");
  for (const [h, ch, w] of [["Bebe", "bsc", KB], ["RaporBagus", "bsc", RAPOR], ["ARugi", "bsc", A_RUGI], ["ATipis", "bsc", A_TIPIS], ["picadura", "robinhood", PICA], ["picadura", "bsc", PICA], ["AOk", "bsc", A_OK], ["Lolos", "bsc", A_LOLOS]] as const)
    fw2.run(h, ch, w, resmi(CA1), NOW - 5 * D, NOW - H);
  const pnl = d2.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, ?, ?, ?, 40, NULL, ?, ?)");
  pnl.run(PIL_RUGI, -900, 5000, -0.18, NOW - D, 4000);   // pilihan boss rugi → TIDAK diveto
  pnl.run(ROS_RUGI, -25_800, 60_000, -0.43, NOW - D, 30_000); // roster Fomo rugi → veto
  pnl.run(A_RUGI, -88_500, 200_000, -0.44, NOW - D, 100_000);  // kelas A rugi → veto (BURUK)
  pnl.run(A_TIPIS, 300, 10_000, 0.03, NOW - D, 10_000);        // kelas A untung tipis 3 % < 15 % → veto (B)
  pnl.run(A_LOLOS, 4_000, 10_000, 0.4, NOW - D, 12_000);       // tanpa kelas, untung lolos → BAGUS 💰
  d2.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, NULL, NULL, NULL, NULL, 'kosong', ?, NULL)").run(A_OK, NOW - D); // GMGN kosong = belum bukti
  const A_LAMA = W(11); // kelas A, baris dompet_pnl LAMA tanpa jual_usd (nilaiLolos selalu menolak) → bukan bukti veto
  fw2.run("ALama", "bsc", A_LAMA, resmi(CA1), NOW - 5 * D, NOW - H);
  d2.prepare("INSERT INTO dompet_pnl (chain, wallet, pnl30_usd, modal_usd, rasio, winrate, gagal, dicek_pada, jual_usd) VALUES ('bsc', ?, 9000, 10000, 0.9, 50, NULL, ?, NULL)").run(A_LAMA, NOW - D);
  const r = daftarWalletBagus(undefined, d2);
  const cari = (w: string, ch = "bsc") => r.get(`${ch}|${w.toLowerCase()}`);
  ok("pilihan boss dengan PnL rugi tetap bagus (tidak diveto)", cari(PIL_RUGI)?.bagus === true, cari(PIL_RUGI));
  ok("roster Fomo PnL rugi → bagus=false 'rugi 30 hari', tetap di daftar", cari(ROS_RUGI)?.bagus === false && /^rugi 30 hari \(PnL −\$25,8rb\)/.test(cari(ROS_RUGI)?.alasanBagus[0] ?? ""), cari(ROS_RUGI));
  ok("roster Fomo tanpa PnL → bagus", cari(ROS_OK)?.bagus === true);
  ok("KOL kelas B saja → bagus=false 'kelas B'", cari(KB)?.bagus === false && /^kelas B/.test(cari(KB)?.alasanBagus[0] ?? ""), cari(KB));
  ok("KOL rapor 'bagus' saja → bagus=false 'KOL belum terbukti' + catatan rapor", cari(RAPOR)?.bagus === false && cari(RAPOR)?.alasanBagus[0] === "KOL belum terbukti" && /rapor alert bagus/.test(cari(RAPOR)?.alasanBagus[1] ?? ""), cari(RAPOR));
  ok("KOL kelas A tapi PnL 30h RUGI → bagus=false 'rugi 30 hari'", cari(A_RUGI)?.bagus === false && /^rugi 30 hari/.test(cari(A_RUGI)?.alasanBagus[0] ?? ""), cari(A_RUGI));
  ok("KOL kelas A untung tipis (3 % < 15 %) → bagus=false 'belum lolos gerbang'", cari(A_TIPIS)?.bagus === false && /belum lolos gerbang/.test(cari(A_TIPIS)?.alasanBagus[0] ?? ""), cari(A_TIPIS));
  ok("KOL kelas A dengan baris GMGN 'kosong' (gagal) → tidak diveto, bagus", cari(A_OK)?.bagus === true, cari(A_OK));
  ok("KOL kelas A dengan baris dompet_pnl lama tanpa jual_usd → tidak diveto, bagus", cari(A_LAMA)?.bagus === true, cari(A_LAMA));
  ok("KOL tanpa kelas tapi untung nyata lolos → bagus 'untung nyata 30 hari lolos'", cari(A_LOLOS)?.bagus === true && cari(A_LOLOS)!.alasanBagus.some((x) => /untung nyata 30 hari lolos/.test(x)), cari(A_LOLOS));
  ok("handleBlokirChain: picadura dibuang di robinhood, tetap dinilai di bsc", !cari(PICA, "robinhood") && cari(PICA)?.bagus === true, [cari(PICA, "robinhood"), cari(PICA)?.bagus]);
  // KESETARAAN dengan kartu Telegram: wallet fomo saja bagus ⇔ vonisHandle BAGUS; roster/pilihan bagus ⇔ ada di rosterBagus
  const k = muatKonteks(d2), hr = handleKeRoster(d2, "bsc"), ros = rosterBagus("bsc");
  const beda: string[] = [];
  for (const a of r.values()) {
    if (a.chain !== "bsc") continue;
    if (a.tingkat === "dipercaya") {
      const p = pnl30Wallet(d2, a.chain, a.wallet);
      const v = a.handles.some((h) => vonisHandle(h, "bsc", k, hr, { pnl: p && p.usd !== null && p.jualUsd != null ? { usd: p.usd, lolos: p.lolos } : undefined }).vonis === "BAGUS");
      if (v !== a.bagus) beda.push(`${a.nama}: walletBagus ${a.bagus} vs vonis ${v}`);
    } else if (ros.has(a.wallet.toLowerCase()) !== a.bagus) beda.push(`${a.nama}: walletBagus ${a.bagus} vs rosterBagus ${ros.has(a.wallet.toLowerCase())}`);
  }
  ok("kesetaraan walletBagus ⇔ kartu Telegram (vonisHandle & rosterBagus) di semua wallet bsc", beda.length === 0, beda);
  ok("kartu Telegram: handle kelas A yang rugi → BURUK 📉 lewat PnL gabungan (tanpa opsi)", (() => { const v = vonisHandle("ARugi", "bsc", k, hr); return v.vonis === "BURUK" && v.ikon === "📉"; })());
  ok("kartu Telegram: picadura di robinhood → BURUK 🚫 (blokir per chain)", vonisHandle("picadura", "robinhood", k, handleKeRoster(d2, "robinhood")).vonis === "BURUK");
  const tk = teksWalletGabung(kumpulkanWalletGabung({ filter: "semua", chain: "bsc", nowMs: NOW }, d2), 25);
  ok("teks /wallet semua: kategori dalam kata + alasan '✗ rugi 30 hari' + legenda kategori", /conviction holder/.test(tk) && /✗ rugi 30 hari/.test(tk) && /Kategori: 🌱 early\/insider/.test(tk), tk);
  cfg.uji.handleBlokirChain = blokirChainAwal;
}

cfg.dompetPilihan = awal.pilihan;
cfg.uji.handleBlokir = awal.handleBlokir;
cfg.fomoWallet.walletBlokir = awal.walletBlokir;
_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
