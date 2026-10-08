// UJI CEK CA V2 (3 Okt 2026) — npx tsx src2/alat/uji-cek-v2.ts
//
// TANPA jaringan: DB SQLite in-memory + migrasi asli (hanya untuk cache kv sosial), fxtwitter/website/scan DI-MOCK. Config hanya diubah
// DI MEMORI lalu dipulihkan.
//
// Yang dijaga: filterCek (honeypot → GAGAL kontrak, bot/degen ≥ 0,7 → PERINGATAN, likuiditas < $10k → GAGAL, tanpa data → TIDAK_TAHU,
// jangan kejar, chip sniper/dev); susunWalletBagusCek (holder + trader GMGN digabung, % untung, baris "alert" untuk KOL terbukti tanpa
// wallet di top 100, KOL lain belum terbukti, thesis per handle); tautanSosial (DexScreener info + GMGN link + URL status + komunitas);
// petakanStatusesFx (retweet diabaikan, urutan acak); vonisProyek (5 vonis); cekSosialToken (mock, cache kv); formatTeksCekV2 (urutan
// blok FILTER → WALLET BAGUS → 𝕏 & PROYEK → Caller → tautan; tanpa "👥 Top"; tanpa HTML); pecahTeksTelegram.
// Bagian 5 (3 Okt 2026): kontrak SEBAGIAN / mint EVM "tidak dicek", LP kosong = null, status sumber & dataWallet, 404 chain manual,
// 502 sumber gagal — DexScreener & GMGN lewat _pasangPengambilCekUntukUji (tiruan, tanpa jaringan).
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { alasanKandidatDari, umurTokenDariGmgn, ambilSumberCekRinci, barisFilterCek, barisWalletBagusCek, dataWalletDari, filterCek, formatTeksCekV2, pecahTeksTelegram, perluPembaruanPenilaian, subCekKontrakBelum, susunObjekCek, susunWalletBagusCek, teksKualitasCek, _pasangPengambilCekUntukUji, type DsPair, type SumberCek } from "../belajar/cekToken.js";
import { petakanSecurity } from "../collectors/gmgnOpen.js";
import { cekSosialToken, petakanStatusesFx, tautanSosial, teksSosial, vonisProyek, uraiTautanX, hostTerlarang, type DepsSosial, type SosialToken, type TautanSosial } from "../belajar/sosialToken.js";
import type { AnggotaWalletBagus, KonteksKol } from "../belajar/walletBagus.js";
import { vonisHandle, type AnggotaBagus, type KonteksPenilai } from "../belajar/penilaiWalletTelegram.js";
import { normWallet, penilaianDompet, ringkasWallet, simpanKontrak, susunPenilaian, type TokenHoldings } from "../belajar/nilaiDompetChain.js";
import type { GmgnTokenInfo } from "../collectors/gmgnOpen.js";
import type { SecurityReport } from "../collectors/types.js";
import type { ThesisToken } from "../belajar/thesisKol.js";
import { uraiDompetBahaya } from "../belajar/dompetBahaya.js";

let gagal = 0, lulus = 0;
const ok = (nama: string, syarat: boolean, detail: unknown = ""): void => {
  if (syarat) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
};

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
const cfg = getConfig();
const saringanAwal = JSON.parse(JSON.stringify(cfg.conviction.saringan)) as typeof cfg.conviction.saringan;
cfg.conviction.saringan.botDegenTolak = false; // default config (audit 26 Sep): bot/degen = PERINGATAN, bukan tolak

const NOW = Date.UTC(2026, 9, 3, 1, 0, 0);
const H = 3_600_000, D = 86_400_000;
const CA = "0xcec0000000000000000000000000000000000c02";
const W_HOLDER = "0xAAAA000000000000000000000000000000000001"; // wallet bagus hanya di top HOLDER
const W_TRADER = "0xbbbb000000000000000000000000000000000002"; // wallet bagus di top TRADER (PnL lengkap)
const W_KOL_LAIN = "0xcccc000000000000000000000000000000000003"; // KOL fomo dipercaya tapi belum terbukti
const SEC_AMAN = { chain: "bsc", address: CA, isHoneypot: false, buyTaxPct: 0, sellTaxPct: 0, isMintable: false, isOpenSource: true, canTakeBackOwnership: false, lpLockedOrBurned: true, lpLockedPct: 100, top10HolderPct: 20, holderCount: 500, creatorPct: 1, freezeAuthority: null, mintAuthority: null, dataLengkap: true } as SecurityReport;
const thesisKosong = (): ThesisToken => ({ ca: CA, chain: "bsc", jumlahCaller: 0, perCaller: [], konfluensi: { copyfomo: 0, alpha: 0, china: 0, rhTape: 0, total: 0, jendelaJam: 24 }, conviction: [], ringkasan: "" });
const konteks = (handle: string, o: Partial<KonteksKol> = {}): KonteksKol => ({ handle, inti: false, kelas: null, hitRunner: null, nDinilai: null, rapor: null, followers: null, rank30: null, pnlFomo30Usd: null, winRate: null, handleX: null, xTerkonfirmasi: false, ...o });
// Konteks vonis uji (penilaiWalletTelegram.KonteksPenilai): TraderA kelas A, Bebe kelas B, ARugi kelas A tapi PnL 30h rugi, Bintang inti,
// "diblok" diblokir di bsc, RaporBagus hanya rapor alert "bagus".
const konteksUji: KonteksPenilai = {
  kelas: { tradera: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 10 }, bebe: { kelas: "B", hitRunner: 0.22, hitTp1: null, n: 9 }, arugi: { kelas: "A", hitRunner: 0.4, hitTp1: null, n: 20 } },
  inti: new Set(["bintang"]), kolIkut: new Set(), blokir: new Set(), blokirChain: { bsc: new Set(["diblok"]) }, tambahan: new Set(), kolBagusLama: new Set(),
  rapor: { raporbagus: { label: "bagus", nDinilai: 11, teks: "", dihitung: 0, n: 11, pct2x: 40, medPengikut: null, medPegangMnt: null, pctCepat: null, nJualTerukur: 0, nBelumJual: 0 } },
  pnlHandle: (_chain, h) => (h === "arugi" ? { usd: -88_500, lolos: false } : null),
};
// 3 Okt 2026 (agen sambung): kontrak NILAI-POSISI-1 tiruan lewat ringkasWallet asli (sama dengan uji-wallet-bagus) → penilaianDompet
let nTok = 0;
const tokTerjual = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `T${++nTok}`, symbol: `S${nTok}`, price: "1" } });
const VONIS_UJI = { untung: Array.from({ length: 10 }, () => 100), rugi: Array.from({ length: 10 }, () => -100) };
const kontrakUji = (wallet: string, v: keyof typeof VONIS_UJI, fetchedAt = Date.now()) =>
  ringkasWallet({ chain: "bsc", wallet: normWallet("bsc", wallet), fetchedAt, lengkapHalaman: true, token: VONIS_UJI[v].map(tokTerjual), kejadian: new Map() });
const nilaiUji = (wallet: string, v: keyof typeof VONIS_UJI) => { simpanKontrak(d, kontrakUji(wallet, v)); return penilaianDompet("bsc", wallet, d); };
const W_BINTANG = "0xb1b1000000000000000000000000000000000004"; // wallet Bintang UNTUNG di bsc, tidak di top 100 GMGN
const W_ARUGI = "0xa2a2000000000000000000000000000000000005";   // wallet ARugi RUGI di bsc
// handle → wallet kandidat di bsc (penilaian nyata dari tabel dompet_nilai_chain in-memory)
const handleRosterUji = (): Map<string, AnggotaBagus[]> => new Map([
  ["bintang", [{ chain: "bsc", wallet: W_BINTANG, nama: "Bintang", kategori: "", sumber: "kol", skor5: null, cielo: null, handle: "bintang", penilaian: nilaiUji(W_BINTANG, "untung") }]],
  ["arugi", [{ chain: "bsc", wallet: W_ARUGI, nama: "ARugi", kategori: "", sumber: "kol", skor5: null, cielo: null, handle: "arugi", penilaian: nilaiUji(W_ARUGI, "rugi") }]],
]);
const anggota = (wallet: string, o: Partial<AnggotaWalletBagus>): AnggotaWalletBagus => ({ kunci: `bsc|${wallet.toLowerCase()}`, chain: "bsc", wallet, nama: "?", kategori: "", skor5: null, sumber: ["roster"], handles: [], tingkat: "roster", bagus: true, alasanBagus: [], kol: null, ...o });
function sumber(o: Partial<SumberCek> = {}): SumberCek {
  return {
    ca: CA, chain: "bsc", pada: NOW, pair: null, info: null, sec: null, top: [],
    inti: new Set(), handleFomo: new Set(), walletKe: new Map(), walletKandidat: new Map(), alerts: [], tok: null,
    batas: { alertFomoMcapMaksUsd: 3e6, alertFomoUmurMaksJam: 48, top10MaksPct: 35, maksKelipatanDariTrader: 2.5 },
    watch: null, wallet: null, thesis: thesisKosong(), runner: null, ...o,
  };
}
const info = (raw: Record<string, unknown>, o: Partial<GmgnTokenInfo> = {}): GmgnTokenInfo => ({ holderCount: 500, liquidity: 50_000, price: 0.002, mcap: 200_000, raw, ...o } as unknown as GmgnTokenInfo);
const item = (f: ReturnType<typeof filterCek>, k: string) => f.item.find((i) => i.kunci === k)!;

console.log("\n1. FILTER");
{
  const kosong = filterCek(sumber(), null, null, null, null);
  ok("tanpa data apa pun (BSC) → 7 item TIDAK_TAHU + global fee TIDAK_BERLAKU, lolos (tanpa GAGAL)", kosong.item.length === 8 && kosong.item.every((i) => i.hasil === (i.kunci === "fee" ? "TIDAK_BERLAKU" : "TIDAK_TAHU")) && kosong.lolos && kosong.nTidakTahu === 7, kosong.item.map((i) => i.hasil));
  const hp = filterCek(sumber({ sec: { ...SEC_AMAN, isHoneypot: true } }), 0.002, 200_000, 50_000, 3);
  ok("honeypot → GAGAL kontrak; filter tidak lolos", item(hp, "kontrak").hasil === "GAGAL" && item(hp, "kontrak").alasan.includes("honeypot") && !hp.lolos && hp.nGagal === 1, item(hp, "kontrak"));
  ok("kontrak aman → LOLOS dengan nilai", item(filterCek(sumber({ sec: SEC_AMAN }), null, null, null, null), "kontrak").hasil === "LOLOS");
  const bot = filterCek(sumber({ info: info({ stat: { bot_degen_rate: 0.75 } }) }), 0.002, 200_000, 50_000, 3);
  ok("bot/degen 75 % (≥ 0,7, botDegenTolak false) → PERINGATAN aktivitas, bukan GAGAL", item(bot, "aktivitas").hasil === "PERINGATAN" && item(bot, "aktivitas").alasan.some((a) => /bot\/degen 75%/.test(a)) && bot.lolos, item(bot, "aktivitas"));
  const liq = filterCek(sumber({ sec: SEC_AMAN }), 0.002, 200_000, 8_000, 3);
  ok("likuiditas $8 rb < $10 rb → GAGAL likuiditas", item(liq, "likuiditas").hasil === "GAGAL" && !liq.lolos, item(liq, "likuiditas"));
  ok("likuiditas $50 rb → LOLOS", item(filterCek(sumber(), null, null, 50_000, null), "likuiditas").hasil === "LOLOS");
  const putar = filterCek(sumber(), null, null, 10_000, 45);
  ok("perputaran ≥ 40× → PERINGATAN aktivitas", item(putar, "aktivitas").hasil === "PERINGATAN", item(putar, "aktivitas"));
  const kejar = filterCek(sumber({ alerts: [{ pada: NOW - H, handle: "x", arah: "beli", size_usd: 100, harga: 0.001, mcap_usd: 60_000 }] }), 0.003, 200_000, 50_000, 3);
  ok("harga 3× harga beli trader pertama (≥ 2,5×) & MC 3,3× MC alert (≥ 3×) → PERINGATAN kejar", item(kejar, "kejar").hasil === "PERINGATAN" && item(kejar, "kejar").alasan.length === 2, item(kejar, "kejar"));
  const chip = filterCek(sumber({ info: info({}, { sniperRatio: 0.25, devHoldRatio: 0.15, ratWalletRatio: 0.05 } as Partial<GmgnTokenInfo>) }), null, null, null, null);
  ok("chip lama: sniper 25 % > 20 % → PERINGATAN distribusi; dev 15 % > 10 % → PERINGATAN jejak dev", item(chip, "distribusi").hasil === "PERINGATAN" && item(chip, "jejak_dev").hasil === "PERINGATAN", [item(chip, "distribusi"), item(chip, "jejak_dev")]);
  ok("fee: chain bsc → TIDAK_BERLAKU 'hanya Solana' (bukan BELUM DIKETAHUI)", item(kosong, "fee").hasil === "TIDAK_BERLAKU" && /hanya Solana/.test(item(kosong, "fee").nilai), item(kosong, "fee"));
  ok("fee: chain solana tanpa data → TIDAK_TAHU", item(filterCek(sumber({ chain: "solana" }), null, null, null, null), "fee").hasil === "TIDAK_TAHU");
  ok("teks /cek: global fee BSC di baris 'tidak berlaku', bukan 'tak terbaca'", barisFilterCek(kosong).some((b) => /➖ tidak berlaku: Global fee/.test(b)) && !barisFilterCek(kosong).some((b) => /tak terbaca:.*Global fee/.test(b)), barisFilterCek(kosong));
  const liqOk = item(filterCek(sumber(), null, null, 50_000, null), "likuiditas");
  ok("likuiditas: nilai menyebut asal angka & ambang saringan F4 lama", /ambang saringan F4 lama ≥/.test(liqOk.nilai) && /\(GMGN\)|pool terbesar/.test(liqOk.nilai), liqOk);
}

console.log("\n2. WALLET BAGUS DI DALAM");
{
  const roster = new Map<string, AnggotaWalletBagus>([
    [`bsc|${W_HOLDER.toLowerCase()}`, anggota(W_HOLDER, { nama: "pausHolder", kategori: "💎", tingkat: "pilihan", sumber: ["pilihan"], alasanBagus: ["pilihan boss"], skor5: 4.5 })],
    [`bsc|${W_TRADER}`, anggota(W_TRADER, { nama: "traderA", kategori: "🔁", handles: ["TraderA"], sumber: ["roster", "fomo"], kol: konteks("TraderA", { kelas: "A" }), penilaian: nilaiUji(W_TRADER, "untung") })],
    [`bsc|${W_KOL_LAIN}`, anggota(W_KOL_LAIN, { nama: "kolLemah", tingkat: "dipercaya", sumber: ["fomo"], handles: ["kolLemah"], bagus: false, alasanBagus: ["KOL belum terbukti"], kol: konteks("kolLemah") })],
  ]);
  const kolFn = (h: string): KonteksKol | null => (h.toLowerCase() === "bintang" ? konteks("Bintang", { inti: true, followers: 9000 }) : h.toLowerCase() === "tradera" ? konteks("TraderA", { kelas: "A" }) : h.toLowerCase() === "biasa" ? konteks("biasa") : null);
  const hrUji = handleRosterUji();
  // 3 Okt 2026: saldo 1 jt unit dari 1 jt dibeli (dulu 1.000 unit = 0,1 % → kena ambang debu posisiDompetDiToken = keluar)
  const s = sumber({
    holders: [{ address: W_HOLDER, amount_cur: 1_000_000, usd_value: 2000, avg_cost: 0.001, history_bought_cost: 1000, profit: 1000, buy_amount_cur: 1_000_000 }],
    top: [
      { address: W_TRADER, avg_cost: 0.001, amount_cur: 0, usd_value: 0, history_bought_cost: 2000, profit: 2000, sell_tx_count_cur: 3, sell_amount_percentage: 1, buy_amount_cur: 2_000_000 },
      { address: W_KOL_LAIN, avg_cost: 0.002, amount_cur: 10, usd_value: 30 },
    ],
    walletKe: new Map([[W_KOL_LAIN, "kolLemah"]]),
    alerts: [
      { pada: NOW - 2 * H, handle: "Bintang", arah: "beli", size_usd: 800, harga: 0.0015, mcap_usd: 150_000 },
      { pada: NOW - 3 * H, handle: "biasa", arah: "beli", size_usd: 100, harga: 0.0015, mcap_usd: 150_000 },
    ],
    thesis: { ...thesisKosong(), jumlahCaller: 1, perCaller: [{ handle: "TraderA", sumber: ["copyfomo"], nBeli: 1, nJual: 1, keN: 1, usdTotal: 2000, mcapPertama: 100_000, pertamaPada: NOW - 5 * H, terakhirPada: NOW - H, thesisTerakhir: { pada: NOW - 4 * H, teks: "narasi AI kuat", jenis: "baru" }, hitRateCaller: null, jualDilacak: true }] },
    // vonis = vonisHandle ASLI (satu vonis dengan kartu Telegram) atas konteks uji: Bintang punya wallet UNTUNG di bsc (inti = statistik saja)
    bagus: { roster, kol: kolFn, pnl30: new Map([[`bsc|${W_TRADER}`, { usd: 22_800, lolos: true, winrate: 55 }]]), vonis: (h: string) => vonisHandle(h, "bsc", konteksUji, hrUji) },
  });
  const w = susunWalletBagusCek(s, 0.002, 1e8);
  const cari = (nm: string) => w.daftar.find((x) => x.nama === nm);
  ok("nRoster = anggota bagus chain ini (KOL belum terbukti tidak dihitung)", w.nRoster === 2, w.nRoster);
  ok("wallet bagus di top HOLDER saja tetap terbaca: pegang, +100 %, MC masuk $100 rb", cari("pausHolder")?.status === "pegang" && Math.abs((cari("pausHolder")?.untungPct ?? 0) - 100) < 1e-9 && cari("pausHolder")?.mcMasuk === 100_000 && cari("pausHolder")?.sumberPosisi === "gmgn", cari("pausHolder"));
  ok("keterangan wallet: kategori dalam kata, alasanBagus, skor5", cari("pausHolder")?.ketKategori === "conviction holder" && cari("pausHolder")?.alasanBagus?.join() === "pilihan boss" && cari("pausHolder")?.skor5 === 4.5, cari("pausHolder"));
  ok("wallet bagus di top TRADER: keluar, +100 %, PnL 30h (+winrate) & thesis per handle, sumber roster+fomo", cari("traderA")?.status === "keluar" && cari("traderA")?.pnl30?.usd === 22_800 && cari("traderA")?.pnl30?.winrate === 55 && cari("traderA")?.thesis?.teks === "narasi AI kuat" && cari("traderA")?.sumber.join() === "roster,fomo", cari("traderA"));
  const al = cari("Bintang");
  ok("caller vonis BAGUS (wallet UNTUNG di bsc) tanpa wallet di top 100 → baris 'alert': MC alert, kiniPct, alasan = vonis + inti sebagai statistik, penilaian wallet acuan",
    al?.sumberPosisi === "alert" && al.mcMasuk === 150_000 && Math.abs((al.kiniPct ?? 0) - 33.333) < 0.01 && al.sumber.includes("alert") && al.status === "tak_tahu" && al.kol?.inti === true
    && /^✅ untung di bsc — nilai posisi/.test(al.alasanBagus?.[0] ?? "") && !!al.alasanBagus?.includes("🔹 trader inti F4 (statistik)") && al.penilaian?.vonis === "UNTUNG" && al.penilaian.wallet === W_BINTANG, al);
  ok("caller KOL belum terbukti ('biasa') tidak jadi baris alert", !cari("biasa"));
  ok("KOL lain di dalam dengan alasan: biasa (alert, belum dinilai di bsc) & kolLemah (top trader, wallet belum terbukti)", w.kolLain.join("|") === "biasa (❔ belum dinilai di bsc: wallet bsc belum dikenal)|kolLemah (KOL belum terbukti)", w.kolLain);
  // 3 Okt 2026 (agen sambung): penilaian per baris, floating, ringkasan "masih memegang · perlu pembaruan"
  ok("penilaian per baris: traderA UNTUNG (roster), pausHolder pilihan tanpa kontrak → null (belum dinilai, bukan nol)",
    cari("traderA")?.penilaian?.vonis === "UNTUNG" && cari("traderA")?.penilaian?.angka?.nTokenTerjual === 10 && cari("pausHolder")?.penilaian === null, [cari("traderA")?.penilaian?.vonis, cari("pausHolder")?.penilaian]);
  ok("floating: pausHolder pegang → +100 % (harga 0,002 ÷ avg 0,001); traderA keluar → floating null",
    Math.abs((cari("pausHolder")?.floatingPct ?? 0) - 100) < 1e-9 && cari("traderA")?.floatingPct === null, [cari("pausHolder")?.floatingPct, cari("traderA")?.floatingPct]);
  ok("ringkas: nMemegang 1 (pegang + sebagian), nPerluPembaruan 1 (pausHolder belum dinilai), chain bsc", w.ringkas.nMemegang === 1 && w.ringkas.nPerluPembaruan === 1 && w.chain === "bsc", w.ringkas);
  {
    const pBasi = susunPenilaian("bsc", W_TRADER, { kontrak: kontrakUji(W_TRADER, "untung"), umurMs: 50 * H, kedaluwarsa: true, gagalTerakhir: null, gagalPada: null });
    const pSegar = susunPenilaian("bsc", W_TRADER, { kontrak: kontrakUji(W_TRADER, "untung", NOW - 3 * H), umurMs: 3 * H, kedaluwarsa: false, gagalTerakhir: null, gagalPada: null });
    ok("teksKualitasCek: segar → label + 'data 3 j lalu'; kedaluwarsa → ⌛ + 'KEDALUWARSA, dicek'; tanpa penilaian → 'belum dinilai di robinhood'",
      /^✅ untung di bsc — nilai posisi .* · data 3 j lalu$/.test(teksKualitasCek(pSegar, "bsc", NOW)) && /^⌛ .*KEDALUWARSA, dicek 2 hari lalu$/.test(teksKualitasCek(pBasi, "bsc", NOW)) && teksKualitasCek(null, "robinhood", NOW) === "❔ belum dinilai di robinhood",
      [teksKualitasCek(pSegar, "bsc", NOW), teksKualitasCek(pBasi, "bsc", NOW)]);
    ok("perluPembaruanPenilaian: null / BELUM_DINILAI / kedaluwarsa / gagal terakhir → ya; UNTUNG segar → tidak",
      perluPembaruanPenilaian(null) && perluPembaruanPenilaian(penilaianDompet("bsc", "0xbelum0000000000000000000000000000000000", d)) && perluPembaruanPenilaian(pBasi)
      && perluPembaruanPenilaian({ ...pSegar, gagalTerakhir: "HTTP 429" }) && !perluPembaruanPenilaian(pSegar));
  }
  ok("ringkas: 3 di dalam (1 pegang · 1 keluar · 1 tak tahu), tertimbang (1000+2000)/(1000+2000) = +100 %", w.ringkas.nDi === 3 && w.ringkas.nKeluar === 1 && w.ringkas.nDinilai === 2 && Math.abs((w.ringkas.untungPct ?? 0) - 100) < 1e-9, w.ringkas);
  ok("ringkas: baris alert 'tak tahu' TIDAK dihitung pegang (nPegang 1, nTakTahu 1) & tidak menambah conviction (💎 = 2 → SEDANG)", w.ringkas.nPegang === 1 && w.ringkas.nTakTahu === 1 && w.ringkas.skorConviction === 2 && w.ringkas.conviction === "SEDANG", w.ringkas);
  ok("EXIT dihitung dari status terbaca: 1 keluar dari 2 terbaca → EXIT", w.ringkas.tanda === "EXIT" && /1 dari 2 wallet bagus \(status terbaca\)/.test(w.ringkas.teksTanda ?? ""), w.ringkas.teksTanda);
  ok("tanpa s.bagus → kosong (nRoster 0)", susunWalletBagusCek(sumber(), null, null).nRoster === 0);
  ok("tanpa fungsi vonis → tidak ada baris alert (caller masuk KOL lain tanpa vonis)", (() => { const x = susunWalletBagusCek({ ...s, bagus: { roster, kol: kolFn } }, 0.002, 1e8); return !x.daftar.some((d) => d.sumberPosisi === "alert") && x.kolLain.includes("Bintang"); })());

  // 3 Okt 2026 (temuan peninjau): kelas B / rapor saja / diblokir per chain / KOL rugi bukan ⭐; alert JUAL bukan "sebagian"; tanpa bukti pegang ≠ pegang
  {
    const hr2 = handleRosterUji();
    const s2 = sumber({
      alerts: [
        { pada: NOW - 2 * H, handle: "Bebe", arah: "beli", size_usd: 300, harga: 0.0015, mcap_usd: 150_000 },
        { pada: NOW - 2 * H, handle: "diblok", arah: "beli", size_usd: 300, harga: 0.0015, mcap_usd: 150_000 },
        { pada: NOW - 2 * H, handle: "RaporBagus", arah: "beli", size_usd: 300, harga: 0.0015, mcap_usd: 150_000 },
        { pada: NOW - 2 * H, handle: "ARugi", arah: "beli", size_usd: 300, harga: 0.0015, mcap_usd: 150_000 },
        { pada: NOW - 3 * H, handle: "Bintang", arah: "beli", size_usd: 800, harga: 0.0015, mcap_usd: 150_000 },
        { pada: NOW - H, handle: "Bintang", arah: "jual", size_usd: 500, harga: 0.003, mcap_usd: 300_000 },
      ],
      bagus: { roster, kol: kolFn, vonis: (h: string) => vonisHandle(h, "bsc", konteksUji, hr2) },
    });
    const w2 = susunWalletBagusCek(s2, 0.002, 1e8);
    const kl = w2.kolLain.join(" | ");
    ok("kelas B / diblokir per chain / rapor 'bagus' saja / kelas A rugi → bukan baris ⭐, masuk KOL lain dengan alasannya",
      !w2.daftar.some((d) => ["Bebe", "diblok", "RaporBagus", "ARugi"].includes(d.nama)) && /Bebe \(❔ belum dinilai di bsc.*🅱 statistik harga sesudah alert: kelas B/.test(kl) && /diblok \(🚫 diblokir boss di bsc\)/.test(kl)
      && /RaporBagus \(❔ belum dinilai di bsc.*rapor alert bagus \(n11, statistik\)/.test(kl) && /ARugi \(📉 rugi di bsc — nilai posisi/.test(kl), w2.kolLain);
    const bt = w2.daftar.find((d) => d.nama === "Bintang");
    ok("alert KOL yang sudah kirim alert JUAL → status 'jual_alert' (bukan 'sebagian'), dihitung tak tahu", bt?.status === "jual_alert" && w2.ringkas.nSebagian === 0 && w2.ringkas.nTakTahu === 1 && w2.ringkas.nPegang === 0, [bt?.status, w2.ringkas]);
    ok("semua baris status tak terbaca → tidak ada EXIT/SEBAGIAN, conviction RENDAH skor 0", w2.ringkas.tanda === null && w2.ringkas.skorConviction === 0 && w2.ringkas.conviction === "RENDAH", w2.ringkas);
  }

  // objek lengkap + teks V2
  const pair: DsPair = { chainId: "bsc", priceUsd: "0.002", marketCap: 200_000, pairCreatedAt: NOW - 5 * H, liquidity: { usd: 50_000 }, volume: { h24: 150_000, h1: 9_000 }, priceChange: { h1: 4.2, h24: -12 }, baseToken: { symbol: "UJIV2", name: "Uji V2" },
    info: { websites: [{ label: "Website", url: "https://ujiv2.example" }], socials: [{ type: "twitter", url: "https://x.com/ujiv2" }, { type: "telegram", url: "https://t.me/ujiv2" }] } };
  const o = susunObjekCek({ ...s, pair, sec: SEC_AMAN, info: info({ link: { twitter_username: "lainlagi" }, dev: { twitter_del_post_token_count: 0 } }) });
  ok("susunObjekCek: field baru filter/walletBagus/sosialTautan ada, field lama tetap", o.filter.item.length === 8 && o.walletBagus.daftar.length === 3 && o.sosialTautan.x === "https://x.com/ujiv2" && Array.isArray(o.saringanF4.cek) && !!o.trader && !!o.alert, o.sosialTautan);
  const sosial: SosialToken = { tautan: o.sosialTautan, akunX: null, tweet: null, website: null, vonis: "JALAN", alasan: [], teks: "𝕏 & PROYEK: 🟢 JALAN — @ujiv2", pada: NOW };
  const teks = formatTeksCekV2(o, { barisVol: "Volume: uji", sosial, barisScan: "🔎 Scan (uji)" });
  const i = (x: string) => teks.indexOf(x);
  ok("formatTeksCekV2: urutan kepala → FILTER → WALLET BAGUS → 𝕏 & PROYEK → Caller → Volume → Scan → tautan", i("🔎 $UJIV2 (bsc)") === 0 && i("🧪 FILTER") > 0 && i("⭐ WALLET BAGUS DI DALAM: 3") > i("🧪 FILTER") && i("𝕏 & PROYEK") > i("⭐ WALLET BAGUS") && i("💭 Caller") > i("𝕏 & PROYEK") && i("Volume: uji") > i("💭 Caller") && i("🔎 Scan (uji)") > i("Volume: uji") && teks.trimEnd().endsWith(`#cek=bsc:${CA}`), teks);
  ok("formatTeksCekV2: tanpa '👥 Top', '📨 Alert', '🧪 Saringan F4', '👛 Wallet', '🏃 Runner', tanpa HTML", !/👥 Top|📨 Alert|Saringan F4|👛 Wallet|🏃 Runner/.test(teks) && !/<\/?(b|i|code)>/.test(teks));
  ok("formatTeksCekV2: baris kualitas per chain di bawah tiap wallet (UNTUNG + umur data / belum dinilai) & ringkasan masih memegang · perlu pembaruan",
    /traderA .*\n {5}kualitas bsc: ✅ untung di bsc — nilai posisi \$0, untung belum dijual \+\$0, terealisasi 40 h \+\$1,0 rb \(tanpa token terbaik \+\$900\) · data \d+ (mnt|j) lalu/.test(teks)
    && /pausHolder .*\n {5}kualitas bsc: ❔ belum dinilai di bsc/.test(teks) && /\n {2}1 masih memegang · 1 perlu pembaruan \(penilaian kualitas/.test(teks) && /Kualitas = vonis NILAI-POSISI-1 per chain/.test(teks), teks);
  ok("formatTeksCekV2: baris wallet memuat %, floating, status, [pilihan · kategori dalam kata], PnL 30h*, 💭 thesis, KOL lain + alasan, legenda", /pausHolder \[pilihan · conviction holder\] masuk MC \$100 rb · modal \$1,0 rb · kini \$2,0 rb · \+100 % · floating \+100 % · 🟢 pegang/.test(teks) && /PnL 30h \+\$22,8 rb\*/.test(teks) && /💭 "narasi AI kuat"/.test(teks) && /KOL lain di dalam \(belum terbukti bagus\): .*kolLemah \(KOL belum terbukti\)/.test(teks) && /Kategori: 🌱 early\/insider/.test(teks) && /1 status tak terbaca/.test(teks), teks);
  ok("formatTeksCekV2 tanpa sosial → '𝕏 & PROYEK: ❔ belum terbaca (batas waktu)'", formatTeksCekV2(o).includes("𝕏 & PROYEK: ❔ belum terbaca (batas waktu)"));
  console.log("\n" + teks.split("\n").map((l) => "    " + l).join("\n"));
}

console.log("\n3. TAUTAN SOSIAL & VONIS PROYEK");
{
  const t = tautanSosial({ websites: [{ url: "https://x.com/bukanweb" }, { url: "proyek.io" }], socials: [{ type: "twitter", url: "https://twitter.com/Proyek_X" }] }, { link: { twitter_username: "lain", telegram: "proyekgrup" }, dev: { twitter_create_token_count: 3, twitter_del_post_token_count: 2 } });
  ok("DexScreener didahulukan: X akun @Proyek_X, website x.com dibuang → proyek.io, TG dari GMGN, dexPaid, jejak GMGN", t.x === "https://twitter.com/Proyek_X" && t.xHandle === "Proyek_X" && t.xJenis === "akun" && t.web === "https://proyek.io" && t.tg === "https://t.me/proyekgrup" && t.jejak.dexPaid && t.jejak.tokenDibuatAkunX === 3 && t.jejak.postDihapus === 2 && t.sumber.join() === "dexscreener,gmgn", t);
  const st = tautanSosial(null, { link: { twitter_username: "https://x.com/elonmusk/status/1234567890123456789?s=46" } });
  ok("GMGN twitter_username = URL status → xJenis status, handle penulis", st.xJenis === "status" && st.xHandle === "elonmusk" && !st.jejak.dexPaid, st);
  const km = tautanSosial(null, null, { x: "https://x.com/i/communities/1888888888", web: null, tg: null });
  ok("cadangan scan: komunitas X → xJenis komunitas, sumber scan", km.xJenis === "komunitas" && km.xHandle === null && km.sumber.join() === "scan", km);
  ok("uraiTautanX: username polos, path bukan akun (x.com/home) → handle null", uraiTautanX("@abc_1")?.handle === "abc_1" && uraiTautanX("https://x.com/home")?.handle === null);
  ok("hostTerlarang: localhost/127.x/10.x/192.168.x/IPv6 ditolak, domain publik boleh", hostTerlarang("localhost") && hostTerlarang("127.0.0.1") && hostTerlarang("10.1.2.3") && hostTerlarang("192.168.1.1") && hostTerlarang("[::1]") && !hostTerlarang("proyek.io") && !hostTerlarang("8.8.8.8"));

  // statuses fxtwitter: urutan acak, retweet diabaikan
  const j = { code: 200, results: [
    { created_timestamp: (NOW - 30 * H) / 1000, reposted_by: null, text: "lama" },
    { created_timestamp: (NOW - 1 * H) / 1000, reposted_by: { screen_name: "x" }, text: "RT terbaru (diabaikan)" },
    { created_timestamp: (NOW - 3 * H) / 1000, reposted_by: null, text: "tweet sendiri terbaru" },
    { created_timestamp: (NOW - 10 * H) / 1000, text: "tengah" },
  ] };
  const tw = petakanStatusesFx(j, "proyek", NOW);
  ok("petakanStatusesFx: maks created_timestamp tweet SENDIRI (RT diabaikan), n24j 2, n7h 3", tw.terakhirPada === NOW - 3 * H && tw.teks === "tweet sendiri terbaru" && Math.abs((tw.jamLalu ?? 0) - 3) < 1e-9 && tw.n24j === 2 && tw.n7h === 3 && !tw.hanyaRetweet, tw);
  const rt = petakanStatusesFx({ code: 200, results: [{ created_timestamp: NOW / 1000, reposted_by: { a: 1 } }] }, "p", NOW);
  ok("petakanStatusesFx: hanya retweet → terakhirPada null, hanyaRetweet", rt.terakhirPada === null && rt.hanyaRetweet);
  ok("petakanStatusesFx: kode 404 → galat", petakanStatusesFx({ code: 404 }, "p", NOW).galat !== null);

  const tAkun: TautanSosial = { x: "https://x.com/proyek", xHandle: "proyek", xJenis: "akun", web: "https://proyek.io", tg: null, sumber: ["gmgn"], jejak: { tokenDibuatAkunX: null, postDihapus: null, dexPaid: false } };
  const akun = (o: Partial<NonNullable<SosialToken["akunX"]>> = {}): NonNullable<SosialToken["akunX"]> => ({ username: "proyek", ada: true, followers: 12_300, following: 10, tweets: 300, dibuatMs: NOW - 40 * D, umurHari: 40, bioAdaCa: true, gantiNama: null, galat: null, tingkat: "luar biasa", ...o });
  const web = (hidup: boolean): NonNullable<SosialToken["website"]> => ({ url: "https://proyek.io", hidup, kode: hidup ? 200 : 503, judul: hidup ? "Proyek" : null, galat: hidup ? null : "HTTP 503" });
  ok("vonis JALAN: akun ada + tweet sendiri ≤ 24 j", vonisProyek({ akun: akun(), tweet: tw, web: web(true), tautan: tAkun }, 50).vonis === "JALAN");
  const tdk = vonisProyek({ akun: akun({ followers: 20, gantiNama: "dulu @lama", bioAdaCa: false }), tweet: { ...tw, jamLalu: 72, terakhirPada: NOW - 72 * H }, web: web(true), tautan: { ...tAkun, jejak: { ...tAkun.jejak, postDihapus: 1 } } }, 50);
  ok("vonis TIDAK_AKTIF_24J + peringatan (tweet 3 hari lalu, ganti nama, follower < 50, CA tidak di bio, post dihapus)", tdk.vonis === "TIDAK_AKTIF_24J" && /3 hari lalu/.test(tdk.alasan[0] ?? "") && tdk.alasan.some((a) => /ganti nama/.test(a)) && tdk.alasan.some((a) => /follower 20 < 50/.test(a)) && tdk.alasan.includes("CA tidak di bio") && tdk.alasan.some((a) => /dihapus/.test(a)), tdk);
  ok("vonis MATI: akun 404 & website mati", vonisProyek({ akun: akun({ ada: false, followers: null, tingkat: null }), tweet: null, web: web(false), tautan: tAkun }, 50).vonis === "MATI");
  ok("vonis TIDAK_ADA_X: tanpa tautan X", vonisProyek({ akun: null, tweet: null, web: web(true), tautan: { ...tAkun, x: null, xHandle: null, xJenis: null } }, 50).vonis === "TIDAK_ADA_X");
  ok("vonis TIDAK_TAHU: fxtwitter galat / komunitas", vonisProyek({ akun: akun({ galat: "kode 500" }), tweet: null, web: null, tautan: tAkun }, 50).vonis === "TIDAK_TAHU" && vonisProyek({ akun: null, tweet: null, web: null, tautan: km }, 50).vonis === "TIDAK_TAHU");

  // cekSosialToken dengan mock (tanpa jaringan) + cache kv
  let nProfil = 0;
  const deps: DepsSosial = {
    profil: async () => { nProfil++; return { code: 200, user: { screen_name: "proyek", id: "777", followers: 12_300, following: 10, tweets: 300, joined: new Date(NOW - 40 * D).toUTCString(), description: `CA ${CA}` } }; },
    statuses: async () => j,
    website: async (url) => ({ url, hidup: true, kode: 200, judul: "Proyek Resmi", galat: null }),
    scan: async () => null,
  };
  const s1 = await cekSosialToken({ ca: CA, chain: "bsc", sosialTautan: tAkun }, deps, NOW);
  ok("cekSosialToken (mock): JALAN, follower 12.300 'luar biasa', CA di bio, web hidup + judul, teks 1 baris tanpa HTML", s1.vonis === "JALAN" && s1.akunX?.tingkat === "luar biasa" && s1.akunX.bioAdaCa && s1.website?.judul === "Proyek Resmi" && s1.teks.startsWith("𝕏 & PROYEK: 🟢 JALAN — @proyek 12.300 follower 🟢🟢") && !/<\/?b>/.test(s1.teks), s1.teks);
  const s2 = await cekSosialToken({ ca: CA, chain: "bsc", sosialTautan: tAkun }, deps, NOW + 60_000);
  ok("cache kv 30 mnt: panggilan kedua tanpa fxtwitter", nProfil === 1 && s2.pada === s1.pada);
  const lambat: DepsSosial = { ...deps, profil: () => new Promise(() => { /* tak pernah selesai */ }), statuses: () => new Promise(() => { /* idem */ }) };
  const t0 = Date.now();
  const s3 = await cekSosialToken({ ca: "0xcec0000000000000000000000000000000000c03", chain: "bsc", sosialTautan: tAkun }, lambat, NOW);
  ok("batas waktu 8 dtk: fxtwitter menggantung → TIDAK_TAHU (bukan MATI), selesai ≤ 9 dtk", s3.vonis === "TIDAK_TAHU" && Date.now() - t0 < 9_000, { vonis: s3.vonis, ms: Date.now() - t0 });
  const tanpaX = await cekSosialToken({ ca: "0xcec0000000000000000000000000000000000c04", chain: "bsc", sosialTautan: tautanSosial(null, null) }, deps, NOW);
  ok("tanpa tautan apa pun → TIDAK_ADA_X tanpa panggilan jaringan", tanpaX.vonis === "TIDAK_ADA_X" && nProfil === 1 && /TIDAK ADA X/.test(teksSosial(tanpaX)));
}

console.log("\n4. PECAH TEKS TELEGRAM");
{
  const blok = (c: string, n: number) => Array.from({ length: n }, () => c.repeat(50)).join("\n");
  const teks = [blok("a", 30), blok("b", 30), blok("c", 30)].join("\n\n"); // 3 blok × ±1530 huruf
  const p = pecahTeksTelegram(teks, 3900);
  ok("dipotong di batas blok '\\n\\n': 3 blok ±1530 → 2 pesan (a+b, c), tiap ≤ 3900", p.length === 2 && p.every((x) => x.length <= 3900) && p[0]!.startsWith("a") && p[0]!.includes("b") && p[1]!.startsWith("c"), p.map((x) => x.length));
  ok("isi tidak hilang (gabungan = teks asli)", p.join("\n\n") === teks);
  const raksasa = pecahTeksTelegram("x".repeat(9000), 3900);
  ok("baris raksasa dipotong paksa ≤ 3900", raksasa.length === 3 && raksasa.every((x) => x.length <= 3900) && raksasa.join("").length === 9000, raksasa.map((x) => x.length));
  ok("teks pendek → 1 pesan", pecahTeksTelegram("halo").length === 1);
}

console.log("\n5. KONTRAK SEBAGIAN · LP KOSONG · SUMBER & DATA WALLET · 404 CHAIN MANUAL (3 Okt 2026, fetcher tiruan)");
{
  const kon = (s: Partial<SumberCek>) => item(filterCek(sumber(s), null, null, null, null), "kontrak");
  const evm = kon({ sec: SEC_AMAN });
  ok("EVM: sub-cek inti terbaca → LOLOS, nilai 'mint/freeze authority: tidak berlaku (EVM)' (bukan 'mint tidak')", evm.hasil === "LOLOS" && /mint\/freeze authority: tidak berlaku \(EVM\)/.test(evm.nilai) && !/mint tidak/.test(evm.nilai), evm);
  const evmSeb = kon({ sec: { ...SEC_AMAN, sellTaxPct: null } });
  ok("EVM: pajak jual kosong → SEBAGIAN 'belum terbaca: pajak jual' (bukan LOLOS)", evmSeb.hasil === "SEBAGIAN" && /belum terbaca: pajak jual/.test(evmSeb.nilai), evmSeb);
  const fSeb = filterCek(sumber({ sec: { ...SEC_AMAN, isHoneypot: null } }), null, null, null, null);
  ok("SEBAGIAN tidak menggagalkan filter (lolos tetap, nSebagian 1) & teks '◐ Kontrak SEBAGIAN'", fSeb.lolos && fSeb.nSebagian === 1 && barisFilterCek(fSeb).some((b) => /◐ Kontrak SEBAGIAN: .*belum terbaca: honeypot/.test(b)) && /1 sebagian terbaca/.test(barisFilterCek(fSeb)[0]!), barisFilterCek(fSeb));
  const solAman = { ...SEC_AMAN, chain: "solana", mintAuthority: false, freezeAuthority: false, isMintable: false } as SecurityReport;
  const sol = kon({ chain: "solana", sec: solAman });
  ok("Solana: mint & freeze dicabut terbaca → LOLOS 'mint dicabut · freeze dicabut'", sol.hasil === "LOLOS" && /mint dicabut · freeze dicabut/.test(sol.nilai), sol);
  const solSeb = kon({ chain: "solana", sec: { ...solAman, freezeAuthority: null } });
  ok("Solana: freeze authority kosong → SEBAGIAN 'belum terbaca: freeze authority'", solSeb.hasil === "SEBAGIAN" && /freeze authority/.test(solSeb.nilai), solSeb);
  ok("subCekKontrakBelum EVM tidak menuntut mint/freeze", subCekKontrakBelum({ ...SEC_AMAN, mintAuthority: null, freezeAuthority: null, isMintable: null }, "bsc").length === 0);
  ok("petakanSecurity: lock_percent & burn_ratio kosong → LP null (bukan 0 %)", (() => { const r = petakanSecurity("bsc", CA, { is_honeypot: 0, buy_tax: 0, sell_tax: 0 }); return r.lpLockedPct === null && r.lpLockedOrBurned === null; })());
  ok("petakanSecurity: burn_ratio 0,9 saja → LP 90 %, terkunci/bakar", (() => { const r = petakanSecurity("bsc", CA, { burn_ratio: 0.9 }); return r.lpLockedPct === 90 && r.lpLockedOrBurned === true; })());
  ok("petakanSecurity EVM: mint/freeze null (tidak dicek)", (() => { const r = petakanSecurity("bsc", CA, { renounced_mint: 1 }); return r.isMintable === null && r.mintAuthority === null && r.freezeAuthority === null; })());

  const st = (nama: string, okk: boolean) => ({ nama, ok: okk, galat: okk ? null : "HTTP 500", waktuData: NOW, dariCache: false });
  ok("dataWalletDari: top+holder gagal → GAGAL (n null)", (() => { const x = dataWalletDari({ top: [], holders: [], sumberStatus: [st("GMGN top trader", false), st("GMGN top holder", false)] }); return x.status === "GAGAL" && x.nTopTrader === null && x.nTopHolder === null && x.galat.length === 2; })());
  ok("dataWalletDari: satu gagal → SEBAGIAN; keduanya ok & kosong → KOSONG; ada isi → LENGKAP", dataWalletDari({ top: [{}], holders: [], sumberStatus: [st("GMGN top trader", true), st("GMGN top holder", false)] }).status === "SEBAGIAN"
    && dataWalletDari({ top: [], holders: [], sumberStatus: [st("GMGN top trader", true), st("GMGN top holder", true)] }).status === "KOSONG"
    && dataWalletDari({ top: [{}], holders: [{}], sumberStatus: [st("GMGN top trader", true), st("GMGN top holder", true)] }).status === "LENGKAP");
  ok("dataWalletDari: SumberCek lama tanpa status, top kosong → KOSONG (nTopHolder null bila tidak diminta)", (() => { const x = dataWalletDari({ top: [] }); return x.status === "KOSONG" && x.nTopHolder === null; })());

  // ambilSumberCekRinci dengan pengambil tiruan (tanpa DexScreener/GMGN sungguhan)
  const pairUji: DsPair = { chainId: "bsc", priceUsd: "0.002", marketCap: 200_000, liquidity: { usd: 50_000 }, baseToken: { symbol: "UJIV3" } };
  const gagalGmgn = async () => ({ data: null, galat: "HTTP 500 untuk /v1/market/token_top_traders" });
  const kosong404 = async () => ({ data: null, galat: "GMGN kode 404" });
  _pasangPengambilCekUntukUji({ dex: async () => ({ pair: null, galat: null }), info: kosong404, sec: kosong404, top: kosong404, holders: kosong404 });
  const m404 = await ambilSumberCekRinci(CA, "bsc", { holders: true, tolakTakDitemukan: true });
  ok("chain manual tanpa pair & GMGN tanpa data → 404 'tidak ditemukan di chain ini (bsc)'", m404.s === null && m404.kode === 404 && /tidak ditemukan di chain ini \(bsc\)/.test(m404.alasan ?? ""), m404);
  const lama = await ambilSumberCekRinci(CA, "bsc", { holders: true });
  ok("jalur pipa (tanpa tolakTakDitemukan) → perilaku lama: objek tetap dibuat", lama.s !== null && lama.s.chain === "bsc" && lama.s.pair === null);
  const a404 = await ambilSumberCekRinci(CA, undefined, { holders: true, tolakTakDitemukan: true });
  ok("auto tanpa pair di robinhood/bsc/base → 404 dengan daftar chain dicoba", a404.kode === 404 && /robinhood\/bsc\/base/.test(a404.alasan ?? ""), a404);
  _pasangPengambilCekUntukUji({ dex: async () => ({ pair: null, galat: "DexScreener HTTP 503" }) });
  const a502 = await ambilSumberCekRinci(CA, undefined, { tolakTakDitemukan: true });
  ok("auto, DexScreener gagal di semua chain → 502 (sumber gagal ≠ tidak ditemukan)", a502.kode === 502 && /DexScreener gagal/.test(a502.alasan ?? ""), a502);
  let nPanggilGmgn = 0;
  const hitung = async () => { nPanggilGmgn++; return { data: [] as Array<Record<string, unknown>>, galat: null }; };
  _pasangPengambilCekUntukUji({ dex: async () => ({ pair: null, galat: null }), info: kosong404, sec: async () => { nPanggilGmgn++; return { data: SEC_AMAN, galat: null }; }, top: hitung, holders: hitung });
  await ambilSumberCekRinci(CA, "bsc", { holders: true, tolakTakDitemukan: true });
  ok("404 chain manual: hanya GMGN token info yang dipanggil (keamanan/top trader/top holder tidak terbuang)", nPanggilGmgn === 0, nPanggilGmgn);
  _pasangPengambilCekUntukUji({
    dex: async (chain) => ({ pair: chain === "bsc" ? pairUji : null, galat: chain === "robinhood" ? "DexScreener HTTP 429" : null }),
    info: kosong404, sec: async () => ({ data: SEC_AMAN, galat: null }), top: gagalGmgn, holders: async () => { throw new Error("tiruan melempar"); },
  });
  const ok1 = await ambilSumberCekRinci(CA, undefined, { holders: true, tolakTakDitemukan: true });
  const o1 = ok1.s ? susunObjekCek(ok1.s) : null;
  const gagalNama = (o1?.sumber ?? []).filter((x) => !x.ok).map((x) => x.nama).join(",");
  ok("auto: terdeteksi bsc (robinhood 429 dicatat), sumber gagal terlihat: info, top trader, top holder (pengambil melempar = galat)", !!o1 && o1.chain === "bsc" && o1.deteksi?.otomatis === true && o1.deteksi.dicoba.join() === "robinhood,bsc" && gagalNama === "GMGN token info,GMGN top trader,GMGN top holder" && /robinhood: DexScreener HTTP 429/.test(o1.sumber[0]!.galat ?? "") && o1.sumber[0]!.ok, o1?.sumber);
  ok("dataWallet GAGAL (top trader & top holder gagal) — bukan 'tidak ada wallet bagus'", o1?.dataWallet.status === "GAGAL", o1?.dataWallet);
  const teks1 = o1 ? formatTeksCekV2(o1) : "";
  ok("teks /cek: '(bsc, terdeteksi otomatis)', baris '⚠️ Sumber gagal', '⭐ Wallet bagus: ❔ belum diketahui' tanpa 'tidak ada dari'", /\(bsc, terdeteksi otomatis\)/.test(teks1) && /⚠️ Sumber gagal: GMGN token info/.test(teks1) && /⭐ Wallet bagus: ❔ belum diketahui — data wallet GMGN gagal/.test(teks1) && !/tidak ada dari \d+ wallet bagus/.test(teks1), teks1);
  _pasangPengambilCekUntukUji({ dex: async () => ({ pair: pairUji, galat: null }), info: kosong404, sec: async () => ({ data: SEC_AMAN, galat: null }), top: async () => ({ data: [], galat: null }), holders: gagalGmgn });
  const ok2 = await ambilSumberCekRinci(CA, "bsc", { holders: true, tolakTakDitemukan: true });
  const o2 = ok2.s ? susunObjekCek(ok2.s) : null;
  ok("chain manual ditemukan: deteksi.otomatis false; top holder gagal → dataWallet SEBAGIAN & teks peringatan", !!o2 && o2.deteksi?.otomatis === false && o2.dataWallet.status === "SEBAGIAN" && /⚠️ Data wallet SEBAGIAN/.test(formatTeksCekV2(o2)) && !/terdeteksi otomatis/.test(formatTeksCekV2(o2)), o2?.dataWallet);
  ok("objek dari SumberCek lama (tanpa status): sumber [] & deteksi null, teks tanpa baris sumber gagal", (() => { const o = susunObjekCek(sumber()); return o.sumber.length === 0 && o.deteksi === null && !/Sumber gagal/.test(formatTeksCekV2(o)); })());
  _pasangPengambilCekUntukUji(null);
}

console.log("\n3 Okt: ⛔ WALLET RUGGER (kv dompet_bahaya) di Cek CA");
{
  const RUG = "0xDDdd000000000000000000000000000000000009";
  const daftar = uraiDompetBahaya([{ chain: "bsc", wallet: RUG, label: "⛔ rugger (boss)", sejak: "2026-10-03" }]);
  const oB = susunObjekCek(sumber({ top: [{ address: RUG.toLowerCase(), amount_cur: 5000, usd_value: 1200, sell_tx_count_cur: 0, buy_volume_cur: 300 }], holders: [], bahaya: { daftar, jejak: [] } }));
  ok("objek: bahaya.temuan 1 wallet (alamat EVM beda huruf tetap cocok), status pegang, teks '⛔ WALLET RUGGER (daftar boss) ada di token ini — … MASIH PEGANG'",
    oB.bahaya?.nDaftar === 1 && oB.bahaya.temuan.length === 1 && oB.bahaya.temuan[0]!.status === "pegang"
    && (oB.bahaya.teks ?? "").startsWith("⛔ WALLET RUGGER (daftar boss) ada di token ini — 0xDD…0009 🟢 MASIH PEGANG · nilai $1,2rb · top trader"), oB.bahaya);
  const bTeks = formatTeksCekV2(oB).split("\n");
  ok("teks /cek: peringatan = baris ke-2 (tepat sesudah judul 🔎)", bTeks[0]!.startsWith("🔎 $") && bTeks[1] === oB.bahaya!.teks, bTeks.slice(0, 3));
  ok("teks /cek tanpa HTML (Telegram teks biasa)", !bTeks[1]!.includes("<b>"));
  const oK = susunObjekCek(sumber({ top: [{ address: RUG, amount_cur: 0, sell_tx_count_cur: 3 }], bahaya: { daftar, jejak: [] } }));
  ok("rugger saldo 0 + pernah jual → '🔴 sudah keluar (jual habis)'", (oK.bahaya?.teks ?? "").includes("🔴 sudah keluar (jual habis)"), oK.bahaya?.teks);
  const oBot = susunObjekCek(sumber({ top: [], beliBot: [{ wallet: RUG.toLowerCase(), t: NOW, u: 250 }], bahaya: { daftar, jejak: [] } }));
  ok("hanya beli terekam bot → '❔ status pegang tak terbaca · beli $250 · beli terekam bot'", (oBot.bahaya?.teks ?? "").includes("❔ status pegang tak terbaca · beli $250 · beli terekam bot"), oBot.bahaya?.teks);
  const oN = susunObjekCek(sumber({ top: [{ address: "0x1234000000000000000000000000000000000001", amount_cur: 5 }], bahaya: { daftar, jejak: [] } }));
  ok("rugger tidak ada di token → tanpa baris peringatan", oN.bahaya?.temuan.length === 0 && oN.bahaya.teks === null && !formatTeksCekV2(oN).includes("WALLET RUGGER"));
  ok("SumberCek lama tanpa bahaya → nDaftar 0, tanpa peringatan", (() => { const o = susunObjekCek(sumber()); return o.bahaya?.nDaftar === 0 && o.bahaya.teks === null; })());
  const daftarSol = uraiDompetBahaya([{ chain: "solana", wallet: "97K6nsFhBWDKwQf6heDDhDtsCRC4779LPHSFZkc2zqK4", label: "⛔ rugger (boss)" }]);
  ok("entri Solana tidak berlaku di bsc (token bsc)", susunObjekCek(sumber({ top: [{ address: "97K6nsFhBWDKwQf6heDDhDtsCRC4779LPHSFZkc2zqK4", amount_cur: 5 }], bahaya: { daftar: daftarSol, jejak: [] } })).bahaya?.temuan.length === 0);
}
cfg.conviction.saringan = saringanAwal;
_pakaiDbUntukUji(null);

console.log("\n3 Okt: roster kosong — galat baca vs belum dinilai vs tidak ada yang untung");
{
  const kosong = (x: Partial<import("../belajar/cekToken.js").WalletBagusCek>) => barisWalletBagusCek({ nRoster: 0, chain: "bsc", ringkas: { nDi: 0, nPegang: 0, nSebagian: 0, nKeluar: 0, modalUsd: null, untungUsd: null, untungPct: null, medianPct: null, nUntung: 0, nDinilai: 0, conviction: "KOSONG", skorConviction: 0, tanda: null, teksTanda: null }, daftar: [], kolLain: [], ...x }, Date.now())[0]!;
  ok("galat baca roster → '❔ roster tak terbaca', bukan 'roster kosong'", /❔ roster tak terbaca \(no such table\)/.test(kosong({ galatRoster: "no such table" })) && !/roster kosong/.test(kosong({ galatRoster: "no such table" })), kosong({ galatRoster: "no such table" }));
  ok("kandidat belum dinilai → '❔ belum ada wallet ber-vonis UNTUNG di bsc (12 dari 30 kandidat belum dinilai …)'", /❔ belum ada wallet ber-vonis UNTUNG di bsc \(12 dari 30 kandidat belum dinilai/.test(kosong({ nKandidat: 30, nBelumDinilai: 12 })), kosong({ nKandidat: 30, nBelumDinilai: 12 }));
  ok("semua kandidat dinilai, tak ada yang untung → disebut terang", /30 kandidat sudah dinilai, tidak ada yang untung/.test(kosong({ nKandidat: 30, nBelumDinilai: 0 })), kosong({ nKandidat: 30, nBelumDinilai: 0 }));
  ok("susunWalletBagusCek tanpa roster (galat) membawa galatRoster", susunWalletBagusCek({ chain: "bsc", bagusGalat: "SQLITE_BUSY" } as unknown as SumberCek, null, null).galatRoster === "SQLITE_BUSY");
  ok("perluPembaruanPenilaian: chain tak didukung (arc) → TIDAK dihitung perlu pembaruan", !perluPembaruanPenilaian(susunPenilaian("arc", "0x1", null)));
}

console.log("\n3 Okt: bidang tampilan baru (aditif) — asal market cap, umur token, alasan kandidat");
{
  const pairFdv: DsPair = { chainId: "bsc", priceUsd: "0.002", fdv: 400_000, liquidity: { usd: 50_000 }, baseToken: { symbol: "FDV" } };
  const oFdv = susunObjekCek(sumber({ pair: pairFdv }));
  ok("pair tanpa marketCap tapi ada FDV → mc = FDV, mcJenis 'fdv'", oFdv.pasar.mc === 400_000 && oFdv.pasar.mcJenis === "fdv", oFdv.pasar);
  const oMc = susunObjekCek(sumber({ pair: { ...pairFdv, marketCap: 300_000 } }));
  ok("marketCap ada → mcJenis 'mc'", oMc.pasar.mc === 300_000 && oMc.pasar.mcJenis === "mc");
  const oG = susunObjekCek(sumber({ info: info({ creation_timestamp: Math.round((NOW - 90 * 60_000) / 1000) }) }));
  ok("tanpa pair → mc GMGN (mcJenis 'gmgn'), umur token 90 mnt dari creation_timestamp (detik), umur pair null", oG.pasar.mcJenis === "gmgn" && oG.pasar.umurTokenMenit === 90 && oG.pasar.umurMenit === null, oG.pasar);
  ok("tanpa data mc → mcJenis null; creation_timestamp kosong/masa depan → null", susunObjekCek(sumber()).pasar.mcJenis === null && umurTokenDariGmgn({}, NOW) === null && umurTokenDariGmgn({ creation_timestamp: (NOW + D) / 1000 }, NOW) === null && umurTokenDariGmgn({ creation_timestamp: NOW - 2 * H }, NOW) === 120);
  const ak = alasanKandidatDari([{ penilaian: null }, { penilaian: susunPenilaian("bsc", "0x1", null, { gagalTerakhir: "HTTP 429", gagalPada: NOW }) }, { penilaian: { ...susunPenilaian("bsc", "0x2", null), vonis: "RUGI", kedaluwarsa: true } }]);
  ok("alasanKandidatDari: per vonis (tanpa penilaian = BELUM_DINILAI), kedaluwarsa, gagal", ak.perVonis.BELUM_DINILAI === 2 && ak.perVonis.RUGI === 1 && ak.kedaluwarsa === 1 && ak.gagal === 1, ak);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
