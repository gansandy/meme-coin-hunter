// UJI SUSULAN 𝕏 KOL DI X untuk ⚡ EARLY (3 Okt 2026) — xRiset.ts (antre sumber 'early', kirimSusulanXEarly, susunKartuXEarly, kenalAkunX)
// + kartu ENTRY membawa ringkasan wallet bagus. SQLite in-memory, TANPA jaringan.   npx tsx src2/alat/uji-early-dompet.ts
// Boss: "di twitter bagaimana dicek banyak kol bagus ga yang ikut tweet. ini dilapor kemudian kalau belum bisa langsung".
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji, kvGetJson, kvSetJson } from "../db/database.js";
import {
  ambilAntreanXRiset, antreXRiset, catatTungguXEarly, kenalAkunX, kirimKartuXRisetTertunda, kirimSusulanXEarly, statusAntreXRiset, susunKartuXEarly, terimaHasilXRiset,
  KV_X_TUNGGU_EARLY, type HasilRiset, type TungguXEarly,
} from "../belajar/xRiset.js";
import { _resetCachePenilai, ringkasSatuBaris, type PosisiWallet } from "../belajar/penilaiWalletTelegram.js";
import { barisXEarly, teksPemicuDompet } from "../belajar/early.js";
import { normWallet, ringkasWallet, simpanKontrak, susunPenilaian, type TokenHoldings } from "../belajar/nilaiDompetChain.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, d === undefined ? "" : JSON.stringify(d)); } };
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetCachePenilai(); return d; };
const M = 60_000, J = 60 * M;
const T = Date.UTC(2026, 9, 3, 8, 0, 0);
const CA1 = "Ear1yTokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAApump";
const CA2 = "ConvTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBpump";
const CA3 = "BasiTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCpump";
const CA4 = "BasiTokenDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDpump";
// 3 Okt 2026: "KOL bagus" = handle dengan wallet UNTUNG BELI-SENDIRI-2 di chain itu (kelas A hanya keterangan statistik)
let nTok = 0;
const tokTerjual = (u: number): TokenHoldings => ({ history_total_buys: 1, history_bought_amount: "100", history_bought_cost: "100", history_sold_amount: "100", history_sold_income: String(100 + u), history_total_sells: 1, balance: "0", token: { token_address: `T${++nTok}`, symbol: `S${nTok}`, price: "1" } });
const kontrakUntung = (chain: string, wallet: string) => ringkasWallet({ chain, wallet: normWallet(chain, wallet), fetchedAt: Date.now(), lengkapHalaman: true, token: Array.from({ length: 10 }, () => tokTerjual(100)), kejadian: new Map() });

const hasil = (ca: string, akun: Array<{ username: string; followers: number; kelas: string; tweet60m: number; umurHari?: number }>) => ({
  ca, dicari: [ca], sumber: ["https://x.com/search?q=x"],
  akun: akun.map((a) => ({ username: a.username, followers: a.followers, umurHari: a.umurHari ?? 800, kelas: a.kelas, tweet10m: 0, tweet60m: a.tweet60m })),
  ringkas: { nAkun: 18, tweet10m: 4, tweet60m: 25, nBagus: akun.filter((a) => a.kelas === "bagus").length, nPromo: 4, nBot: 2, hangat: true, vonis: "KUAT", alasan: "3 akun bagus <tweet> hangat" },
});

console.log("== antre early → hasil → susulan ke topik early (bukan conviction) ==");
{
  const db = baruDb();
  // identitas: quanterty kelas A (kv trader_kelas); abc roster X valid (kol_roster); def tidak dikenal tapi agen menilai bagus
  kvSetJson("trader_kelas", { quanterty: { kelas: "A", hitRunner: 0.44, hitTp1: 0.6, n: 25 } });
  // quanterty: wallet fomo_wallet dipercaya (fomoscan) dengan vonis UNTUNG di solana → KOL bagus; kelas A ikut sebagai keterangan
  const W_Q = "QuantertyWalletQQQQQQQQQQQQQQQQQQQQQQQQQQQ1";
  db.prepare("INSERT INTO fomo_wallet (handle, chain, wallet, hits, bukti, first_seen, last_seen) VALUES ('quanterty', 'solana', ?, 1, ?, ?, ?)")
    .run(W_Q, JSON.stringify([{ token: "x", simbol: null, alertPada: T, txPada: T, ukuranAlert: 0, ukuranTx: 0, verifikasi: "fomoscan" }]), T, T);
  simpanKontrak(db, kontrakUntung("solana", W_Q));
  _resetCachePenilai();
  db.prepare("INSERT INTO kol_roster (handle_x, handle_fomo, sumber, x_terkonfirmasi, status, hit72, pertama, diperbarui) VALUES ('abc', NULL, 'fomoscan', 1, 'valid', 0.4, ?, ?)").run(T, T);
  uji("antre early baru", antreXRiset({ chain: "solana", ca: CA1, ticker: "EARLY", nama: null, sumber: "early", mcKartu: 52_000, pada: T }));
  uji("catat tunggu early", catatTungguXEarly({ chain: "solana", ca: CA1, sym: "EARLY", pada: T, mcKartu: 52_000 }));
  const kirimEarly: string[] = [];
  uji("belum ada hasil → belum ada susulan", kirimSusulanXEarly(T + 5 * M, (t) => kirimEarly.push(t)) === 0 && kirimEarly.length === 0);
  const r = terimaHasilXRiset([hasil(CA1, [
    { username: "quanterty", followers: 5_000, kelas: "biasa", tweet60m: 2 },
    { username: "abc", followers: 12_300, kelas: "biasa", tweet60m: 1 },
    { username: "def", followers: 54_000, kelas: "bagus", tweet60m: 1, umurHari: 770 },
    { username: "promo1", followers: 300, kelas: "promo", tweet60m: 5 },
  ])], T + 30 * M);
  uji("hasil riset diterima", r.diterima.length === 1, r);
  const kirimConv: string[] = [];
  uji("kirimKartuXRisetTertunda (job narasi → topik conviction) TIDAK mengirim baris early", kirimKartuXRisetTertunda(T + 34 * M, (t) => kirimConv.push(t)) === 0 && kirimConv.length === 0);
  const n = kirimSusulanXEarly(T + 34 * M, (t) => kirimEarly.push(t), db);
  const k = kirimEarly[0] ?? "";
  uji("susulan early terkirim satu kali ke pengirim early", n === 1 && kirimEarly.length === 1, kirimEarly);
  uji("judul: 𝕏 KOL DI X · $EARLY · susulan ⚡ early (+30 mnt = saat hasil masuk, MC kartu $52K)", k.includes("𝕏 <b>KOL DI X · $EARLY</b> · SOLANA · susulan ⚡ early (+30 mnt, MC kartu $52K)"), k);
  uji("KOL bagus yang ikut tweet: 3 (wallet untung, roster X valid, akun besar agen)", k.includes("KOL bagus yang ikut tweet: 3"), k);
  uji("@quanterty dikenali dari wallet UNTUNG di solana; kelas A hanya keterangan statistik", /@quanterty — ✅ untung beli sendiri di solana .*🅰 statistik harga sesudah alert: kelas A \(runner 44%, n25\).*2 tweet\/60 mnt/.test(k), k);
  uji("@abc dikenali roster X valid (hit 72 j 40%, sumber fomoscan)", k.includes("@abc — roster X valid (hit 72 j 40%, sumber fomoscan) · 12.3K follower"), k);
  uji("@def = akun besar di luar daftar kita", k.includes("@def — akun besar 54.0K follower, 2,1 th (di luar daftar kita)"), k);
  uji("promo tidak dihitung bagus; alasan agen di-escape", !k.includes("@promo1") && k.includes("&lt;tweet&gt;"), k);
  uji("kartu_terkirim_pada TIDAK disentuh susulan early (kolom milik kartu topik conviction)", (db.prepare("SELECT kartu_terkirim_pada k FROM x_riset_antre WHERE ca = ?").get(CA1) as { k: number | null }).k === null);
  uji("…dan baris early tetap tidak dikirim ke topik conviction", kirimKartuXRisetTertunda(T + 35 * M, (t) => kirimConv.push(t), 5, db) === 0 && kirimConv.length === 0);
  uji("entri tunggu dihapus sesudah terkirim", !kvGetJson<Record<string, TungguXEarly>>(KV_X_TUNGGU_EARLY, {})[`solana|${CA1}`]);
  uji("tidak dikirim dua kali", kirimSusulanXEarly(T + 40 * M, (t) => kirimEarly.push(t), db) === 0 && kirimEarly.length === 1);
}

console.log("== token yang barisnya milik conviction tetap dapat susulan early ==");
{
  const db = baruDb();
  uji("conviction mengantre lebih dulu", antreXRiset({ chain: "solana", ca: CA2, ticker: "CONV", nama: null, sumber: "conviction", mcKartu: 400_000, pada: T }));
  uji("antre early untuk token yang sama diabaikan (INSERT OR IGNORE)", !antreXRiset({ chain: "solana", ca: CA2, ticker: "CONV", nama: null, sumber: "early", mcKartu: 90_000, pada: T + M }));
  uji("…tetapi tunggu early tetap dicatat", catatTungguXEarly({ chain: "solana", ca: CA2, sym: "CONV", pada: T + M, mcKartu: 90_000 }));
  terimaHasilXRiset([hasil(CA2, [{ username: "zzz", followers: 100, kelas: "biasa", tweet60m: 1 }])], T + 20 * M);
  const early: string[] = [], conv: string[] = [];
  kirimSusulanXEarly(T + 21 * M, (t) => early.push(t), db);
  kirimKartuXRisetTertunda(T + 21 * M, (t) => conv.push(t), 5, db);
  uji("susulan early terkirim ke topik early", early.length === 1 && early[0]!.includes("susulan ⚡ early (+19 mnt, MC kartu $90K)"), early);
  uji("tanpa KOL bagus → '⚪ tidak ada KOL bagus yang tweet'", early[0]!.includes("⚪ tidak ada KOL bagus yang tweet (18 akun, 4 promo)"), early[0]);
  uji("kartu 𝕏 RISET X conviction tetap dikirim ke topik conviction", conv.length === 1 && conv[0]!.includes("susulan kartu 💎 conviction"), conv);
}

console.log("== kedaluwarsa digabung satu pesan, entri basi dibuang ==");
{
  const db = baruDb();
  antreXRiset({ chain: "solana", ca: CA3, ticker: "BASI1", nama: null, sumber: "early", mcKartu: 1, pada: T });
  antreXRiset({ chain: "solana", ca: CA4, ticker: "BASI2", nama: null, sumber: "early", mcKartu: 1, pada: T });
  catatTungguXEarly({ chain: "solana", ca: CA3, sym: "BASI1", pada: T, mcKartu: 1 });
  catatTungguXEarly({ chain: "solana", ca: CA4, sym: "BASI2", pada: T, mcKartu: 1 });
  const out: string[] = [];
  kirimSusulanXEarly(T + 2 * J + 5 * M, (t) => out.push(t), db); // > 2 jam tak diriset → kedaluwarsa
  uji("satu pesan gabungan 'belum sempat diriset' untuk 2 token", out.length === 1 && out[0] === "𝕏 belum sempat diriset di X (antrean pembaca penuh): $BASI1, $BASI2", out);
  uji("entri tunggu bersih", Object.keys(kvGetJson<Record<string, unknown>>(KV_X_TUNGGU_EARLY, {})).length === 0);
  uji("token sudah kedaluwarsa → tidak dicatat menunggu", !catatTungguXEarly({ chain: "solana", ca: CA3, sym: "BASI1", pada: T + 3 * J, mcKartu: 1 }));
  antreXRiset({ chain: "solana", ca: CA1, ticker: "LAMA", nama: null, sumber: "early", mcKartu: 1, pada: T + 3 * J });
  catatTungguXEarly({ chain: "solana", ca: CA1, sym: "LAMA", pada: T + 3 * J, mcKartu: 1 });
  kirimSusulanXEarly(T + 7 * J, (t) => out.push(t), db, 3);
  uji("entri > xSusulanJam yang belum diriset ikut DILAPOR 'belum sempat diriset' lalu dibuang", out.length === 2 && out[1] === "𝕏 belum sempat diriset di X (antrean pembaca penuh): $LAMA"
    && !kvGetJson<Record<string, unknown>>(KV_X_TUNGGU_EARLY, {})[`solana|${CA1}`], out);
}

console.log("== early lebih dulu, lalu narasi/conviction: KEDUA topik dapat kartu (temuan peninjau 3 Okt) ==");
{
  const db = baruDb();
  uji("early mengantre lebih dulu", antreXRiset({ chain: "solana", ca: CA1, ticker: "DUA", nama: null, sumber: "early", mcKartu: 40_000, pada: T }));
  catatTungguXEarly({ chain: "solana", ca: CA1, sym: "DUA", pada: T, mcKartu: 40_000 });
  uji("narasi mengantre token yang sama → baris DINAIKKAN (true)", antreXRiset({ chain: "solana", ca: CA1, ticker: "DUA", nama: "Dua", sumber: "narasi", mcKartu: 90_000, pada: T + 5 * M }));
  const b = db.prepare("SELECT sumber, pada, mc_kartu, status, nama FROM x_riset_antre WHERE ca = ?").get(CA1) as { sumber: string; pada: number; mc_kartu: number; status: string; nama: string };
  uji("baris kini sumber narasi, pada & MC kartu narasi, status tetap antre", b.sumber === "narasi" && b.pada === T + 5 * M && b.mc_kartu === 90_000 && b.status === "antre" && b.nama === "Dua", b);
  uji("antre ulang oleh early tidak menurunkan sumber", !antreXRiset({ chain: "solana", ca: CA1, ticker: "DUA", nama: null, sumber: "early", mcKartu: 1, pada: T + 6 * M })
    && (db.prepare("SELECT sumber FROM x_riset_antre WHERE ca = ?").get(CA1) as { sumber: string }).sumber === "narasi");
  terimaHasilXRiset([hasil(CA1, [{ username: "zzz", followers: 100, kelas: "biasa", tweet60m: 1 }])], T + 25 * M);
  const early: string[] = [], conv: string[] = [];
  kirimSusulanXEarly(T + 26 * M, (t) => early.push(t), db);
  kirimKartuXRisetTertunda(T + 26 * M, (t) => conv.push(t), 5, db);
  uji("susulan early terkirim ke topik early", early.length === 1 && early[0]!.includes("susulan ⚡ early (+25 mnt, MC kartu $40K)"), early);
  uji("kartu 𝕏 RISET X narasi terkirim ke topik conviction", conv.length === 1 && conv[0]!.includes("susulan kartu 🌋 narasi (+20 mnt, MC kartu $90K)"), conv);
}

console.log("== baris early kedaluwarsa lalu conviction → diantre ulang segar ==");
{
  const db = baruDb();
  antreXRiset({ chain: "solana", ca: CA2, ticker: "BASI", nama: null, sumber: "early", mcKartu: 1, pada: T });
  ambilAntreanXRiset(5, T + 3 * J, db); // memicu kedaluwarsa (> 2 jam)
  uji("baris early kedaluwarsa", statusAntreXRiset("solana", CA2, db) === "kedaluwarsa");
  uji("conviction mengantre → dinaikkan & diantre ulang", antreXRiset({ chain: "solana", ca: CA2, ticker: "BASI", nama: null, sumber: "conviction", mcKartu: 500_000, pada: T + 3 * J }));
  const b = db.prepare("SELECT sumber, status, hasil_json, diambil_pada FROM x_riset_antre WHERE ca = ?").get(CA2) as { sumber: string; status: string; hasil_json: string | null; diambil_pada: number | null };
  uji("status antre, sumber conviction, tanpa hasil lama", b.sumber === "conviction" && b.status === "antre" && b.hasil_json === null && b.diambil_pada === null, b);
  uji("baris conviction yang kedaluwarsa TIDAK diantre ulang oleh narasi (alur lama tak berubah)", (() => {
    antreXRiset({ chain: "solana", ca: CA3, ticker: "C3", nama: null, sumber: "conviction", mcKartu: 1, pada: T });
    ambilAntreanXRiset(5, T + 3 * J, db);
    return !antreXRiset({ chain: "solana", ca: CA3, ticker: "C3", nama: null, sumber: "narasi", mcKartu: 1, pada: T + 3 * J }) && statusAntreXRiset("solana", CA3, db) === "kedaluwarsa";
  })());
}

console.log("== pembaca X mengambil narasi/conviction lebih dulu, early paling akhir ==");
{
  const db = baruDb();
  antreXRiset({ chain: "solana", ca: CA1, ticker: "E1", nama: null, sumber: "early", mcKartu: 1, pada: T + 10 * M });
  antreXRiset({ chain: "solana", ca: CA2, ticker: "N1", nama: null, sumber: "narasi", mcKartu: 1, pada: T });
  antreXRiset({ chain: "solana", ca: CA3, ticker: "C1", nama: null, sumber: "conviction", mcKartu: 1, pada: T + 5 * M });
  const a = ambilAntreanXRiset(2, T + 12 * M, db);
  uji("2 slot → conviction & narasi (terbaru dulu), early yang lebih baru menunggu", a.map((x) => x.ticker).join() === "C1,N1", a.map((x) => x.ticker));
  uji("sisa slot berikutnya → early", ambilAntreanXRiset(2, T + 13 * M, db).map((x) => x.ticker).join() === "E1");
}

console.log("== baris 𝕏 & wallet pemicu degentape di kartu ⚡ EARLY (murni) ==");
{
  uji("menunggu (pilihan Badi tanpa wallet bagus) → menyusul + keterangan Badi", barisXEarly(true, "antre", "badi").startsWith("𝕏 cek KOL bagus di X menyusul (antre riset — pilihan Badi tanpa wallet bagus;"));
  uji("riset kedaluwarsa → 'tidak bisa dicek: … kedaluwarsa'", barisXEarly(false, "kedaluwarsa", "wallet") === "𝕏 tidak bisa dicek: riset X token ini sudah kedaluwarsa (pernah diantre, pembaca X tidak sempat)");
  uji("antre gagal → 'belum bisa dicek'", barisXEarly(false, null, "wallet") === "𝕏 belum bisa dicek: antrean riset X gagal");
  const t = teksPemicuDompet({ ag: { chain: "solana", wallet: "W", nama: "frank<x>", kategori: "🔁", sumber: "fomo", skor5: null, cielo: null }, usd: 1200, mc: 45_000 }, "frankdegods", 81_000);
  uji("wallet roster pemicu degentape: nama, sumber, $ beli, MC beli, floating", t === "⭐ 🔁 frank&lt;x&gt; (leaderboard Fomo, pemicu degentape frankdegods): beli $1,2rb di MC 45k · floating +80% · ❔ tak di top 100 GMGN", t);
}

console.log("== susunKartuXEarly & kenalAkunX (murni / DB) ==");
{
  const db = baruDb();
  kvSetJson("dompet_roster", [{ chain: "solana", wallet: "WalletRosterXXXXXXXXXXXXXXXXXXXXXXXXXXXXX1", nama: "@frank", kategori: "🔁" }]);
  db.prepare("INSERT INTO kol_roster (handle_x, handle_fomo, sumber, x_terkonfirmasi, status, pertama, diperbarui) VALUES ('frank_x', 'frank', 'fomoscan', 1, 'belum', ?, ?)").run(T, T);
  const kenal0 = kenalAkunX(db, "solana", ["frank_x"]);
  uji("wallet roster BELUM dinilai → handle tidak dikenal sebagai KOL bagus (statistik/roster bukan bukti)", !kenal0.has("frank_x"), [...kenal0]);
  simpanKontrak(db, kontrakUntung("solana", "WalletRosterXXXXXXXXXXXXXXXXXXXXXXXXXXXXX1"));
  _resetCachePenilai();
  const kenal = kenalAkunX(db, "solana", ["frank_x", "orangLain"]);
  uji("username X → handle Fomo → wallet roster (nama '@frank') UNTUNG → dikenal dengan vonis per chain", /^✅ untung beli sendiri di solana .* · wallet Wall…X1/.test(kenal.get("frank_x") ?? ""), [...kenal]);
  uji("username tak dikenal → tidak ada keterangan", !kenal.has("oranglain"));
  const h = hasil(CA1, []) as unknown as HasilRiset;
  const t = susunKartuXEarly({ chain: "solana", ca: CA1, sym: "$X", pada: T, mcKartu: 10_000 }, { ...h, akun: [], ringkas: { ...h.ringkas, nBagus: 0 } }, T + 15 * M);
  uji("kartu tanpa akun: baris ⚪, CA & catatan DATA", t.includes("⚪ tidak ada KOL bagus") && t.includes(`<code>${CA1}</code>`) && t.includes("DATA, bukan saran beli"), t);
}

console.log("== ringkasan wallet untuk kartu ⚡ ENTRY ==");
{
  const p: PosisiWallet = { nama: "tully<2>", kategori: "🌱", wallet: "W", sumberRoster: "pilihan", sumber: "gmgn", mcMasuk: 1, beliUsd: 100, nilaiKini: null, untung: null, realisasi: null, floatingPct: null, status: "pegang", sejak: null };
  const s = ringkasSatuBaris([p], null);
  uji("ringkas satu baris: jumlah, pegang, tingkat, nama (di-escape)", s.startsWith("⭐ wallet bagus 1 (pegang 1, keluar 0) · conviction RENDAH") && s.includes("tully&lt;2&gt;"), s);
  const pb: PosisiWallet = { ...p, nama: "bot", status: "?", sumber: "bot" };
  uji("ringkas satu baris: status tak terbaca dihitung terpisah", ringkasSatuBaris([p, pb], null).startsWith("⭐ wallet bagus 2 (pegang 1, keluar 0, tak terbaca 1)"), ringkasSatuBaris([p, pb], null));
  const tp = teksPemicuDompet({ ag: { chain: "solana", wallet: "W", nama: "frank", kategori: "🔁", sumber: "kol", skor5: null, cielo: null, penilaian: susunPenilaian("solana", "W", null) }, usd: 1200, mc: 45_000 }, "frankdegods", 81_000);
  uji("pemicu degentape wallet KOL: sumber 'wallet KOL' + vonis per chain ditulis", tp.includes("(wallet KOL, pemicu degentape frankdegods)") && tp.endsWith("· ❔ belum dinilai di solana"), tp);
  uji("Badi tanpa wallet: keterangan ⚪ tanpa tag HTML", ringkasSatuBaris([], "⚪ <b>tidak ada wallet bagus di sini</b> (x) — lolos karena pilihan Badi") === "⚪ tidak ada wallet bagus di sini (x) — lolos karena pilihan Badi");
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
