// UJI WALLET BAHAYA / RUGGER (3 Okt 2026) — npx tsx src2/alat/uji-dompet-bahaya.ts
//
// TANPA jaringan: DB SQLite in-memory + migrasi asli (`_pakaiDbUntukUji`, data/hunter.db tidak disentuh). Config hanya diubah DI MEMORI
// (saveConfig tidak pernah dipanggil) lalu dipulihkan.
//
// Yang dijaga (boss 3 Okt: "ini wallet rugger juga harus diketahui (danger) 97K6nsFhBWDKwQf6heDDhDtsCRC4779LPHSFZkc2zqK4"):
//   - kv dompet_bahaya diurai (array/objek, EVM huruf kecil, unik), cache ±60 dtk, entri Solana hanya Solana, entri EVM di semua chain EVM;
//   - cocokkanBahaya / temuanBahayaDiToken: status pegang / sebagian / keluar (debu) / tak terbaca (beli terekam bot, degentape);
//   - teks peringatan "⛔ WALLET RUGGER (daftar boss) ada di token ini — <status>" (teks biasa & HTML ter-escape), sisip tepat sesudah judul;
//   - wallet bahaya TIDAK PERNAH bagus: penilaianDompet/bagusDompetChain (walau vonis UNTUNG), rosterKandidat/rosterBagus (walau pilihan
//     boss), daftarWalletBagus/kumpulkanWalletGabung (tampil terpisah di `bahaya`), kandidatDompetChain (tidak diantre penilai),
//     dompetPilihan ⭐; kartu ⭐ / 🧬 susulan / 🧬 DOMPET ALPHA memuat baris peringatan tepat sesudah judul.
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSetJson } from "../db/database.js";
import {
  AMBANG_DEBU_BAHAYA, JUDUL_PERINGATAN_BAHAYA, _resetCacheBahaya, adalahBahaya, bacaJejakBahayaDb, bahayaUntukChain, berlakuDiChain, cocokkanBahaya, daftarDompetBahaya,
  normBahaya, peringatanBahayaKartu, sisipkanSetelahJudul, teksDaftarBahaya, teksPeringatanBahaya, temuanBahayaDiToken, uraiDompetBahaya,
} from "../belajar/dompetBahaya.js";
import { AMBANG_DEBU, _resetCachePenilai, rosterBagus, rosterKandidat } from "../belajar/penilaiWalletTelegram.js";
import { _resetCacheWalletGabung, daftarWalletBagus, kumpulkanWalletGabung, teksWalletGabung } from "../belajar/walletBagus.js";
import { bagusDompetChain, kandidatDompetChain, normWallet, penilaianDompet, ringkasWallet, simpanKontrak, type TokenHoldings } from "../belajar/nilaiDompetChain.js";
import { dompetPilihan, peringatanSusulan, susunKartuPilihan, susunKartuSusulan } from "../belajar/laporanInsider.js";
import { susunKartuSinyal } from "../belajar/bukuPraPump.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const cfg = getConfig();
const awal = { pilihan: JSON.parse(JSON.stringify(cfg.dompetPilihan)) as typeof cfg.dompetPilihan };

const RUG = "97K6nsFhBWDKwQf6heDDhDtsCRC4779LPHSFZkc2zqK4";       // rugger boss (Solana)
const RUG_EVM = "0xDeaD00000000000000000000000000000000BeEf";      // rugger EVM (huruf campur di kv)
const BAIK = "BaiK1111111111111111111111111111111111111111";       // wallet Solana UNTUNG biasa
const CA_SOL = "TokSoL11111111111111111111111111111111111pump";
const CA_EVM = "0xca50000000000000000000000000000000000005";
const NOW = Date.now();

// kontrak NILAI-POSISI-1 tiruan (sama dengan uji-wallet-bagus) — vonis UNTUNG segar
let nTok = 0;
const tokTerjual = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `T${++nTok}`, symbol: `S${nTok}`, price: "1" } });
const untung = (chain: string, wallet: string) => simpanKontrak(d, ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt: Date.now(), lengkapHalaman: true, token: Array.from({ length: 10 }, () => tokTerjual(100)), kejadian: new Map() }));

console.log("\n1. kv dompet_bahaya: urai, normalisasi, cache, chain");
{
  const u = uraiDompetBahaya([{ chain: "solana", wallet: RUG, label: "⛔ rugger (boss)", sejak: "2026-10-03" }, { chain: "bsc", wallet: RUG_EVM }, { chain: "bsc", wallet: RUG_EVM.toLowerCase() }, { chain: "solana" }, null, "x"]);
  ok("array: 2 entri unik (EVM beda huruf = satu), baris tanpa alamat dibuang", u.length === 2, u);
  ok("EVM: kunci huruf kecil, evm=true; Solana apa adanya", u[1]!.kunci === RUG_EVM.toLowerCase() && u[1]!.evm && u[0]!.kunci === RUG && !u[0]!.evm, u);
  ok("label bawaan bila kosong", u[1]!.label.startsWith("⛔"), u[1]);
  ok("objek {kunci: baris} juga diurai", uraiDompetBahaya({ a: { chain: "solana", wallet: RUG } }).length === 1);
  ok("normBahaya: EVM huruf kecil, Solana tetap", normBahaya(RUG_EVM) === RUG_EVM.toLowerCase() && normBahaya(` ${RUG} `) === RUG);
  ok("berlakuDiChain: Solana ↔ solana saja; EVM bsc ↔ robinhood/base juga; 'semua' ↔ semua",
    berlakuDiChain(u[0]!, "solana") && !berlakuDiChain(u[0]!, "bsc") && berlakuDiChain(u[1]!, "robinhood") && berlakuDiChain(u[1]!, "bsc") && !berlakuDiChain(u[1]!, "solana")
    && berlakuDiChain({ chain: "semua", evm: false }, "bsc"));
  // verifikasi 3 Okt: ejaan "sol" (GMGN) = solana, di kv maupun di pemanggil; chain kosong → cocok per alamat saja
  const uSol = uraiDompetBahaya([{ chain: "SOL", wallet: RUG }]);
  ok("kv chain 'SOL' → 'solana'; pemanggil 'sol' juga cocok; chain kosong tetap cocok per alamat",
    uSol[0]!.chain === "solana" && berlakuDiChain(uSol[0]!, "sol") && berlakuDiChain(uSol[0]!, "solana") && berlakuDiChain(uSol[0]!, "") && !berlakuDiChain(uSol[0]!, "bsc")
    && cocokkanBahaya("sol", [RUG], undefined, uSol).length === 1, uSol);

  ok("kv belum ada → daftar kosong, tidak melempar", daftarDompetBahaya(d).length === 0);
  kvSetJson("dompet_bahaya", [{ chain: "solana", wallet: RUG, label: "⛔ rugger (boss)", sejak: "2026-10-03" }]);
  ok("cache ±60 dtk: kv baru belum terbaca sebelum kedaluwarsa", daftarDompetBahaya(d).length === 0);
  ok("…sesudah 61 dtk kv dibaca ulang", daftarDompetBahaya(d, Date.now() + 61_000).length === 1);
  kvSetJson("dompet_bahaya", [{ chain: "solana", wallet: RUG, label: "⛔ rugger (boss)", sejak: "2026-10-03" }, { chain: "bsc", wallet: RUG_EVM, label: "⛔ rugger EVM uji" }]);
  _resetCacheBahaya();
  ok("_resetCacheBahaya → 2 entri", daftarDompetBahaya(d).length === 2);
  ok("bahayaUntukChain: solana 1 (hanya entri Solana), robinhood 1 (entri EVM bsc berlaku di EVM)", bahayaUntukChain("solana", d).length === 1 && bahayaUntukChain("robinhood", d)[0]?.chain === "bsc");
  ok("adalahBahaya: alamat EVM huruf kecil di robinhood → ya; rugger Solana di bsc → tidak", adalahBahaya("robinhood", RUG_EVM.toLowerCase()) && !adalahBahaya("bsc", RUG) && adalahBahaya("solana", RUG));
  ok("cocokkanBahaya: daftar alamat campur → hanya rugger", cocokkanBahaya("solana", [BAIK, RUG, null, ""], d).map((e) => e.wallet).join() === RUG);
  ok("ambang debu sama dengan penilaiWalletTelegram.AMBANG_DEBU", AMBANG_DEBU_BAHAYA.porsiSisa === AMBANG_DEBU.porsiSisa && AMBANG_DEBU_BAHAYA.nilaiUsd === AMBANG_DEBU.nilaiUsd);
}

console.log("\n2. temuan di token & teks peringatan");
{
  const daftar = bahayaUntukChain("solana", d);
  const st = (top: Array<Record<string, unknown>>, holders: Array<Record<string, unknown>> = []) => temuanBahayaDiToken("solana", { top, holders }, daftar)[0];
  ok("pegang: saldo > 0, tanpa jual", st([{ address: RUG, amount_cur: 1000, usd_value: 500 }])?.status === "pegang");
  ok("sebagian: saldo > 0, pernah jual", st([{ address: RUG, amount_cur: 1000, usd_value: 500, sell_tx_count_cur: 2 }])?.status === "sebagian");
  ok("keluar: saldo 0", st([{ address: RUG, amount_cur: 0, sell_tx_count_cur: 2 }])?.status === "keluar");
  ok("keluar: sisa debu ≤ 1 % unit dibeli", st([{ address: RUG, amount_cur: 5, history_bought_amount: 1000, usd_value: 50 }])?.status === "keluar");
  ok("holder melengkapi saldo bila baris top trader tanpa saldo; sumber 'top trader + top holder'", (() => { const t = st([{ address: RUG, sell_tx_count_cur: 0 }], [{ address: RUG, balance: 900, usd_value: 300 }]); return t?.status === "pegang" && t.sumber.join() === "top trader,top holder"; })());
  ok("wallet lain di baris → tidak ada temuan", temuanBahayaDiToken("solana", { top: [{ address: BAIK, amount_cur: 1 }] }, daftar).length === 0);
  const bot = temuanBahayaDiToken("solana", { beliBot: [{ wallet: RUG, u: 120 }] }, daftar)[0];
  ok("hanya beli terekam bot → status tak terbaca", bot?.status === "tak-tahu" && bot.sumber[0] === "beli terekam bot" && bot.beliUsd === 120, bot);
  const t = teksPeringatanBahaya(temuanBahayaDiToken("solana", { top: [{ address: RUG, amount_cur: 1000, usd_value: 1234 }] }, daftar))!;
  ok("teks biasa: '⛔ WALLET RUGGER (daftar boss) ada di token ini — 97K6…zqK4 🟢 MASIH PEGANG · nilai $1,2rb · top trader — waspada, bukan wallet bagus'",
    t === "⛔ WALLET RUGGER (daftar boss) ada di token ini — 97K6…zqK4 🟢 MASIH PEGANG · nilai $1,2rb · top trader — waspada, bukan wallet bagus", t);
  const h = teksPeringatanBahaya([{ chain: "robinhood", wallet: RUG_EVM, label: "<penipu>", sejak: null, chainDaftar: "bsc", status: "keluar", sumber: ["top holder"], nilaiKiniUsd: null, beliUsd: null, jualUsd: null }], { html: true })!;
  ok("HTML: judul tebal, isi ter-escape, chain asal disebut ('terdaftar di bsc')", h.startsWith(`<b>${JUDUL_PERINGATAN_BAHAYA}</b> — `) && h.includes("(&lt;penipu&gt;)") && h.includes("terdaftar di bsc") && h.includes("🔴 sudah keluar"), h);
  ok("tanpa temuan → null", teksPeringatanBahaya([]) === null);
  ok("sisipkanSetelahJudul: baris ke-2; null → array sama", sisipkanSetelahJudul(["J", "a"], "P").join("|") === "J|P|a" && sisipkanSetelahJudul(["J", "a"], null).join("|") === "J|a");

  // jejak DB: dompet_beli_alpha + dt_tape (degentape, jual)
  d.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, handle, side, kind, token, symbol, usd, mcap, ts, diterima_pada) VALUES (91, 'solana', ?, NULL, 'buy', 'swap', ?, 'RUGX', 800, 50000, ?, ?)").run(RUG, CA_SOL, NOW - 3_600_000, NOW);
  d.prepare("INSERT INTO dt_tape (id, chain, wallet_chain, handle, side, kind, token, symbol, usd, mcap, ts, diterima_pada) VALUES (92, 'solana', ?, NULL, 'sell', 'swap', ?, 'RUGX', 900, 90000, ?, ?)").run(RUG, CA_SOL, NOW - 600_000, NOW);
  const jejak = bacaJejakBahayaDb(d, "solana", CA_SOL);
  ok("bacaJejakBahayaDb: degentape beli $800 / jual $900", jejak.length === 1 && jejak[0]!.sumber === "degentape" && jejak[0]!.beliUsd === 800 && jejak[0]!.jualUsd === 900 && jejak[0]!.nJual === 1, jejak);
  ok("bacaJejakBahayaDb: token lain → []", bacaJejakBahayaDb(d, "solana", "TokLain111").length === 0);
  ok("bacaJejakBahayaDb: chain tanpa entri berlaku (rugger Solana saja, entri EVM tidak di DB token ini) → []", bacaJejakBahayaDb(d, "bsc", CA_EVM).length === 0);
  const pk = peringatanBahayaKartu(d, "solana", CA_SOL, { top: [] })!;
  ok("peringatanBahayaKartu (kartu tanpa baris GMGN): jejak degentape → 'degentape: pernah jual $900, sisa pegang tak terbaca'", pk.startsWith(`<b>${JUDUL_PERINGATAN_BAHAYA}</b>`) && pk.includes("degentape: pernah jual $900, sisa pegang tak terbaca"), pk);
  const pk2 = peringatanBahayaKartu(d, "solana", CA_SOL, { top: [{ address: RUG, amount_cur: 0, sell_tx_count_cur: 1 }] })!;
  ok("GMGN (keluar) + degentape → status GMGN menang, sumber digabung", pk2.includes("🔴 sudah keluar (jual habis)") && pk2.includes("top trader + degentape"), pk2);
  ok("token tanpa rugger → null", peringatanBahayaKartu(d, "solana", "TokLain111", { top: [{ address: BAIK, amount_cur: 1 }] }) === null);
}

console.log("\n3. wallet bahaya TIDAK PERNAH bagus");
{
  untung("solana", RUG); untung("solana", BAIK); untung("bsc", RUG_EVM);
  const pR = penilaianDompet("solana", RUG, d), pB = penilaianDompet("solana", BAIK, d);
  ok("penilaianDompet rugger ber-vonis UNTUNG → bagus=false, label '⛔ WALLET RUGGER (daftar boss) — bukan wallet bagus · …'", pR.vonis === "UNTUNG" && !pR.bagus && pR.label.startsWith("⛔ WALLET RUGGER (daftar boss) — bukan wallet bagus · untung") && pR.ikon === "⛔", pR.label);
  ok("penilaianDompet wallet biasa UNTUNG → tetap bagus", pB.bagus && pB.vonis === "UNTUNG");
  ok("bagusDompetChain: rugger false, wallet biasa true; rugger EVM (huruf campur) false", !bagusDompetChain("solana", RUG, d) && bagusDompetChain("solana", BAIK, d) && !bagusDompetChain("bsc", RUG_EVM, d));

  // rugger dimasukkan SENGAJA ke pilihan boss (config + kv) & roster: tetap dibuang
  cfg.dompetPilihan.wallets = [{ chain: "solana", wallet: RUG, label: "@ruggerboss" }, { chain: "solana", wallet: BAIK, label: "baik" }];
  kvSetJson("dompet_pilihan", [{ chain: "solana", wallet: RUG, nama: "rugger", kategori: "💎" }, { chain: "bsc", wallet: RUG_EVM.toLowerCase(), nama: "rugEvm" }]);
  kvSetJson("dompet_roster", [{ chain: "solana", wallet: RUG, nama: "rugger (Fomo)", kategori: "🔁" }]);
  _resetCachePenilai(); _resetCacheWalletGabung();
  const kand = rosterKandidat("solana");
  ok("rosterKandidat: rugger dibuang walau pilihan boss; wallet pilihan lain tetap", !kand.has(RUG) && kand.has(BAIK), [...kand.keys()]);
  ok("rosterBagus: rugger tidak ada", !rosterBagus("solana").has(RUG) && !rosterBagus("bsc").has(RUG_EVM.toLowerCase()));
  const wb = daftarWalletBagus(undefined, d);
  ok("daftarWalletBagus: rugger Solana & EVM tidak ada di roster", ![...wb.values()].some((a) => a.wallet === RUG || a.wallet.toLowerCase() === RUG_EVM.toLowerCase()) && [...wb.values()].some((a) => a.wallet === BAIK), [...wb.keys()]);
  const g = kumpulkanWalletGabung({ filter: "semua", chain: "semua", nowMs: NOW }, d);
  ok("kumpulkanWalletGabung: rugger tidak di `wallet`, tampil terpisah di `bahaya` (2 entri)", !g.wallet.some((w) => w.wallet === RUG) && (g.bahaya ?? []).length === 2, g.bahaya);
  const gs = kumpulkanWalletGabung({ filter: "bagus", chain: "solana", nowMs: NOW + 1 }, d);
  ok("filter chain solana → bahaya hanya entri Solana", (gs.bahaya ?? []).length === 1 && gs.bahaya![0]!.wallet === RUG);
  const tw = teksWalletGabung(g);
  ok("teks /wallet: blok '⛔ WALLET BAHAYA (daftar boss, 2)' dengan alamat lengkap", tw.includes("⛔ WALLET BAHAYA (daftar boss, 2)") && tw.includes(`⛔ ${RUG} · solana`) && tw.includes("berlaku di semua chain EVM"), tw);
  ok("teksDaftarBahaya kosong → []", teksDaftarBahaya([]).length === 0);
  const k = kandidatDompetChain(d);
  ok("kandidatDompetChain: rugger tidak diantre penilai (walau di dompet_pilihan/roster); wallet lain tetap", !k.some((x) => x.wallet === RUG || x.wallet === RUG_EVM.toLowerCase()) && k.some((x) => x.wallet === BAIK), k);
  const dp = dompetPilihan(d);
  ok("dompetPilihan ⭐: rugger tidak dikartu sebagai pilihan boss", ![...dp.values()].some((w) => w.wallet === RUG || w.wallet === RUG_EVM.toLowerCase()) && [...dp.values()].some((w) => w.wallet === BAIK), [...dp.keys()]);
}

console.log("\n4. kartu ⭐ / 🧬 susulan / 🧬 DOMPET ALPHA: peringatan tepat sesudah judul");
{
  const PB = peringatanBahayaKartu(d, "solana", CA_SOL, { top: [{ address: RUG, amount_cur: 500, usd_value: 90 }] })!;
  const kp = susunKartuPilihan({ label: "baik", sym: "RUGX", chain: "solana", ca: CA_SOL, wallet: BAIK, usd: 600, mc: 40_000, ts: NOW - 60_000, nowMs: NOW, alasan: "beli ≥ $500",
    kelas: null, skor: null, hitN: null, trialN: null, bersama: [], sumber: "pilihan", peringatanBahaya: PB }).split("\n");
  ok("⭐ TOP TIER pilihan: baris ke-2 = peringatan rugger", kp[0]!.startsWith("🏆 TOP TIER · ⭐") && kp[1] === PB, kp.slice(0, 3));
  const ks = susunKartuSusulan({ sym: "RUGX", chain: "solana", ca: CA_SOL, menitSejakKartu: 30, baris: [], peringatanBahaya: PB }).split("\n");
  ok("🧬 SUSULAN: baris ke-2 = peringatan rugger", ks[0]!.startsWith("🧬 <b>SUSULAN") && ks[1] === PB, ks.slice(0, 3));
  const sus = peringatanSusulan(d, "solana", CA_SOL, [{ wallet: RUG, arah: "JUAL", usd: 400, mc: null, kelas: null, handle: null, bersihUsd: null }])!;
  ok("peringatanSusulan: wallet susulan = rugger MENJUAL → 'MENJUAL $400 (porsi tak diketahui)'", sus.includes("MENJUAL $400 (porsi tak diketahui)") && sus.includes("kartu"), sus);
  ok("peringatanSusulan: wallet biasa & token tanpa jejak → null", peringatanSusulan(d, "solana", "TokLain111", [{ wallet: BAIK, arah: "BELI", usd: 1, mc: null, kelas: null, handle: null, bersihUsd: null }]) === null);
  const kg = susunKartuSinyal({ sym: "RUGX", chain: "solana", ca: CA_SOL, nWallet: 2, nKlaster: 2, beli: [], info: new Map(), nowMs: NOW, peringatanBahaya: PB }).split("\n");
  ok("🧬 DOMPET ALPHA: baris ke-2 = peringatan rugger", kg[0]!.startsWith("🧬 <b>DOMPET ALPHA") && kg[1] === PB, kg.slice(0, 3));
  ok("tanpa peringatan → kartu ⭐ tidak berubah", susunKartuPilihan({ label: "baik", sym: "X", chain: "solana", ca: CA_SOL, wallet: BAIK, usd: 600, mc: null, ts: NOW, nowMs: NOW, alasan: "a", kelas: null, skor: null, hitN: null, trialN: null, bersama: [], sumber: "pilihan" })
    === susunKartuPilihan({ label: "baik", sym: "X", chain: "solana", ca: CA_SOL, wallet: BAIK, usd: 600, mc: null, ts: NOW, nowMs: NOW, alasan: "a", kelas: null, skor: null, hitN: null, trialN: null, bersama: [], sumber: "pilihan", peringatanBahaya: null }));
}

// pulihkan config & DB
cfg.dompetPilihan.wallets = awal.pilihan.wallets;
_resetCacheBahaya(); _resetCachePenilai(); _resetCacheWalletGabung();
_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
