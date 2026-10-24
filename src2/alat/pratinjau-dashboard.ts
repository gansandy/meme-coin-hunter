import { readFileSync } from "node:fs";
// PRATINJAU DASHBOARD LOKAL (3 Okt 2026) — melihat tampilan index.html TANPA bot, TANPA DB, TANPA config, TANPA jaringan, TANPA kata sandi.
//
//   npx tsx src2/alat/pratinjau-dashboard.ts [--port 8790] [--skenario normal|gagal|kosong]
//   lalu buka http://127.0.0.1:8790  (desktop) — untuk HP pakai lebar 390 px di alat pengembang browser.
//
// Menyajikan src2/dashboard/public/index.html apa adanya (dibaca ulang tiap permintaan; versiUi = mtime berkas → halaman memuat ulang
// sendiri sesudah index.html diedit) + API TIRUAN /api/v2/* berisi DATA CONTOH (bukan data nyata; kepala menampilkan lencana "Data tiruan").
// Hanya mendengarkan 127.0.0.1. Tidak menulis apa pun. Tidak memanggil Telegram/GMGN/DexScreener.
//
// Contoh yang bisa dicoba di Cek CA (tempel di kotak CA):
//   NovaXk9mQ2demo1111111111111111111111111111  Solana — data LENGKAP (wallet pegang/jual sebagian/keluar, kartu keluar, X jalan, rugger)
//   0x5eba000000000000000000000000000000000b5c  BSC    — SEBAGIAN: GMGN keamanan & top trader gagal, data wallet SEBAGIAN, X & proyek gagal
//   0xba5e000000000000000000000000000000000ba5  Base   — chain belum dinilai penilai wallet, FDV dipakai sebagai market cap
//   0x01d0000000000000000000000000000000000a1d  BSC    — KEDALUWARSA: dari cache, bukti wallet > 48 jam, jawaban lambat 3 dtk
//                                                         (uji: tekan Cek lalu segera cek NOVA — respons lama tidak boleh menimpa)
//   0x9a9a000000000000000000000000000000009a9a  → 502 sumber gagal · alamat lain → 404 tidak ditemukan
// Ganti skenario saat berjalan: http://127.0.0.1:8790/__skenario?set=gagal  (gagal = wallet/kartu/utama/pantauan 500 · kosong = daftar kosong)
// 4 Okt 2026: /api/v2/grafik (NOVA deret lengkap + celah + aksi; SEBAGIAN 1 titik; kedaluwarsa = lambat 3 dtk) & /api/v2/pantauan
// (daftar di memori proses: GET/POST/DELETE, isi awal NOVA + satu token tanpa data pasar).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { REF_GMGN } from "../util/gmgnTautan.js";
type J = Record<string, unknown>;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BERKAS_HTML = path.join(__dirname, "..", "dashboard", "public", "index.html");
const arg = (nama: string): string | null => { const i = process.argv.indexOf(nama); return i > 0 ? process.argv[i + 1] ?? null : null; };
const PORT = Number(arg("--port") ?? 8790);
let skenario: "normal" | "gagal" | "kosong" = (["normal", "gagal", "kosong"].includes(arg("--skenario") ?? "") ? arg("--skenario") : "normal") as "normal" | "gagal" | "kosong";

const M = 60_000, JAM = 3_600_000, HARI = 86_400_000;
export const CA = {
  nova: "NovaXk9mQ2demo1111111111111111111111111111",
  sebagian: "0x5eba000000000000000000000000000000000b5c",
  base: "0xba5e000000000000000000000000000000000ba5",
  lama: "0x01d0000000000000000000000000000000000a1d",
  rusak: "0x9a9a000000000000000000000000000000009a9a",
};

// ---------------------------------------------------------------------------------------------
// Wallet tiruan: penilaian NILAI-POSISI-1 dengan semua keadaan (cukup / sebagian / belum dinilai / kedaluwarsa / gagal)
// ---------------------------------------------------------------------------------------------
type Vonis = "UNTUNG" | "UNTUNG_1_TOKEN" | "BELUM_JUAL_UNTUNG" | "RUGI" | "DATA_KURANG" | "BELUM_DINILAI";
function penilaian(chain: string, wallet: string, vonis: Vonis, o: { umurMs?: number; gagal?: string | null; aset?: number; modal?: number; belum?: number; real?: number; periode?: number; bahaya?: boolean } = {}, now = Date.now()): J {
  const nm = chain;
  if (vonis === "BELUM_DINILAI") {
    const ringkas = ["solana", "bsc", "robinhood"].includes(chain) ? `belum dinilai di ${nm}${o.gagal ? ` — pengambilan terakhir gagal: ${o.gagal}` : ""}` : `belum dinilai: chain ${nm} belum didukung penilai`;
    return { chain, wallet, vonis, bagus: false, kedaluwarsa: false, dicekPada: null, metode: "NILAI-POSISI-1", ringkas, label: `❔ ${ringkas}`, ikon: "❔", angka: null, alasan: [], gagalTerakhir: o.gagal ?? null, gagalPada: o.gagal ? now - 40 * M : null, rinci: null };
  }
  const umur = o.umurMs ?? 3 * JAM;
  const kedaluwarsa = umur > 48 * JAM;
  const aset = o.aset ?? 42_000, modal = o.modal ?? 18_000, belum = o.belum ?? aset - modal, real = o.real ?? 9_400;
  const teks = { UNTUNG: `untung di ${nm}`, UNTUNG_1_TOKEN: `untung di ${nm} bergantung 1 token`, BELUM_JUAL_UNTUNG: `belum jual di ${nm}`, RUGI: `rugi di ${nm}`, DATA_KURANG: `belum ternilai di ${nm} (data kurang: token dinilai < 5)` }[vonis];
  const ringkas = `${o.bahaya ? "WALLET RUGGER (daftar boss) — bukan wallet bagus · " : ""}${teks} — nilai posisi $${Math.round(aset / 1000)} rb, untung belum dijual ${belum >= 0 ? "+" : "−"}$${Math.abs(Math.round(belum / 1000))} rb, terealisasi 40 h ${real >= 0 ? "+" : "−"}$${Math.abs(Math.round(real / 1000))} rb${kedaluwarsa ? ` — KEDALUWARSA, dicek ${Math.round(umur / HARI)} hari lalu` : ""}`;
  return {
    chain, wallet, vonis, bagus: vonis === "UNTUNG" && !kedaluwarsa && !o.bahaya, kedaluwarsa, dicekPada: now - umur, metode: "NILAI-POSISI-1", ringkas, label: `${o.bahaya ? "⛔" : "✅"} ${ringkas}`, ikon: "✅",
    angka: { nilaiPosisiUsd: aset, nPosisiTerbuka: 6, terealisasiUsd: real, periodeHari: o.periode ?? 40, jendelaHari: 40, belumUsd: belum, modalUsd: modal, tanpaTerbaikUsd: vonis === "UNTUNG_1_TOKEN" ? -1_200 : real * 0.6, nTokenTerjual: 14, nTokenDinilai: 21, menangPct: 57, terbesar: { simbol: "PONS", usd: 6_100 } },
    alasan: vonis === "DATA_KURANG" ? ["token dinilai 3 < 5", "daftar token 40 hari terpotong (anggaran panggilan habis): jendela 4.2 hari < 7 hari (ambang usulan)"] : vonis === "RUGI" ? ["terealisasi negatif dan posisi terbuka rugi"] : [],
    gagalTerakhir: o.gagal ?? null, gagalPada: o.gagal ? now - 20 * M : null,
    rinci: {
      periode: "token aktif 40 hari terakhir, histori penuh per token; nilai posisi = posisi terbuka likuid di antara token itu; terealisasi = realized_profit TERCATAT seumur token itu (bukan hanya penjualan dalam jendela); token yang terakhir aktif > 40 hari lalu (termasuk posisi terbuka lama) TIDAK dihitung — keputusan pemilik 3 Okt 2026", kasUsd: 3_250, porsiPosisiTerbesar: 0.46, posisiTerbesar: { simbol: "PONS", nilaiUsd: aset * 0.46 },
      sampah: { nToken: 9, nilaiGmgnUsd: 120, modalGmgnUsd: 2_340 }, takLengkap: { nToken: 2, bobotUsd: 410 }, keluarTakTercatat: { nToken: 1, modalUsd: 180 }, unitTakBerlabel: { nToken: 3 },
      tanpaLikuiditasDijual: 1, sumberTerealisasi: { gmgn: 12, rumus: 2 }, dataCukup: { ok: vonis !== "DATA_KURANG", status: vonis === "DATA_KURANG" ? "kurang" : "cukup" },
    },
  };
}
function walletContoh(now: number): J[] {
  const kol = (handle: string, o: J = {}): J => ({ handle, inti: false, kelas: null, hitRunner: 0.31, nDinilai: 22, rapor: "bagus", followers: 41_000, rank30: 12, pnlFomo30Usd: 88_000, winRate: 0.58, handleX: handle, xTerkonfirmasi: true, ...o });
  const w = (nama: string, chain: string, wallet: string, p: J, o: J = {}): J => ({
    kunci: `${chain}|${wallet.toLowerCase()}`, chain, wallet, nama, kategori: "", skor5: null, sumber: ["roster"], handles: [], tingkat: "roster", bagus: !!p.bagus, alasanBagus: [], kol: null, penilaian: p,
    pnl30: { usd: 152_000, modalUsd: 40_000, rasio: 3.8, winrate: 61, lolos: true, dicekPada: now - 5 * JAM }, beliTerakhir: [], terakhirAktif: now - 2 * JAM, ...o,
  });
  const S1 = "OrionW4LLetDemo11111111111111111111111111111", S2 = "LumenW4LLetDemo22222222222222222222222222222", S3 = "NebulaW4LLetDemo3333333333333333333333333333";
  const daftar: J[] = [
    w("Orion", "solana", S1, penilaian("solana", S1, "UNTUNG", { umurMs: 2 * JAM }, now), { sumber: ["pilihan", "fomo"], tingkat: "pilihan", grupBoss: "Good Whale", kategori: "🔁", kol: kol("orion_demo", { inti: true, kelas: "A" }), handles: ["orion_demo"], alasanBagus: ["grup boss: Good Whale", "untung nyata di solana"], skor5: 5 }),
    w("Lumen", "solana", S2, penilaian("solana", S2, "BELUM_JUAL_UNTUNG", { aset: 96_000, modal: 31_000, real: -2_100 }, now), { kategori: "💎" }),
    w("Flux", "bsc", "0xf10a000000000000000000000000000000000f1a", penilaian("bsc", "0xf10a000000000000000000000000000000000f1a", "UNTUNG_1_TOKEN", { umurMs: 3 * HARI }, now), { kategori: "⚡", kol: kol("flux_bsc") }),
    w("Vega", "robinhood", "0xbe9a000000000000000000000000000000000be9", penilaian("robinhood", "0xbe9a000000000000000000000000000000000be9", "RUGI", { aset: 2_100, modal: 9_800, real: -14_500 }, now), { kategori: "🌱" }),
    w("Nebula", "solana", S3, penilaian("solana", S3, "DATA_KURANG", { aset: 900, modal: 700, real: 40, periode: 4.2 }, now)),
    w("Kappa", "bsc", "0x4a99a000000000000000000000000000000004a9", penilaian("bsc", "0x4a99a000000000000000000000000000000004a9", "BELUM_DINILAI", { gagal: "HTTP 429 GMGN (dijeda 15 mnt)" }, now)),
    // kontrak metode lama (menunggu penilaian ulang) — modalUsd = total biaya beli, BUKAN modal tersisa
    w("Lama", "solana", "LamaW4LLetDemo44444444444444444444444444444", { ...penilaian("solana", "LamaW4LLetDemo44444444444444444444444444444", "UNTUNG", { umurMs: 20 * JAM, modal: 210_000 }, now), metode: "BELI-SENDIRI-3", rinci: null }),
    w("Basilisk", "base", "0xba51000000000000000000000000000000000ba5", penilaian("base", "0xba51000000000000000000000000000000000ba5", "BELUM_DINILAI", {}, now)),
  ];
  const vonisPutar: Vonis[] = ["UNTUNG", "BELUM_DINILAI", "RUGI", "BELUM_JUAL_UNTUNG", "BELUM_DINILAI", "DATA_KURANG", "UNTUNG"];
  const chainPutar = ["solana", "bsc", "robinhood"];
  for (let i = 1; i <= 26; i++) {
    const chain = chainPutar[i % 3]!;
    const alamat = chain === "solana" ? `Contoh${String(i).padStart(2, "0")}W4LLetDemo999999999999999999999999` : `0x${String(i).padStart(4, "0")}${"c".repeat(36)}`;
    daftar.push(w(`Contoh ${i}`, chain, alamat, penilaian(chain, alamat, vonisPutar[i % vonisPutar.length]!, { umurMs: (i % 9) * 6 * JAM + JAM, aset: 5_000 + i * 1_300, modal: 4_000 + i * 900, real: (i % 2 ? 1 : -1) * i * 310 }, now), { terakhirAktif: now - i * 3 * JAM }));
  }
  return daftar;
}
function beli24j(now: number): J[] {
  // kunci = `${chain}|${alamat}` seperti server, supaya baris beli tersambung ke roster wallet (vonis, grup boss, PnL)
  const b = (simbol: string, chain: string, ca: string, nama: string, mcMasuk: number, mcKini: number, menitLalu: number, sumber: string, wallet: string, o: J = {}): J => ({
    chain, ca, simbol, ts: now - menitLalu * M, usd: 850, mcMasuk, mcKini, mcKiniPada: now - 4 * M, untungPct: (mcKini / mcMasuk - 1) * 100, sumber, handle: null, thesis: null,
    kunci: `${chain}|${wallet.toLowerCase()}`, nama, kategori: "🔁", kolHandle: null, bagus: true, ...o,
  });
  const S1 = "OrionW4LLetDemo11111111111111111111111111111", S2 = "LumenW4LLetDemo22222222222222222222222222222";
  return [b("NOVA", "solana", CA.nova, "Orion", 310_000, 420_000, 18, "kol_alert", S1, { kolHandle: "orion_demo", thesis: { handle: "orion_demo", teks: "narasi kucing AI baru mulai, holder bersih", pada: now - 20 * M, jenis: "thesis" } }),
    b("KITE", "bsc", "0x7e7e000000000000000000000000000000007e7e", "Flux", 95_000, 61_000, 75, "dt_tape", "0xf10a000000000000000000000000000000000f1a", { kategori: "⚡", usd: 2_400 }),
    b("LUMA", "solana", "LumaDemo1111111111111111111111111111111111", "Lumen", 48_000, 133_000, 130, "kol_fomo", S2, { kategori: "💎", usd: 320 }),
    b("PONS", "solana", "PonsDemo1111111111111111111111111111111111", "Orion", 1_200_000, 1_510_000, 240, "fomo_wallet_tx", S1)];
}
function walletGabung(q: URLSearchParams, now: number): J {
  const filter = q.get("filter") ?? "bagus", chain = q.get("chain") ?? "semua";
  let wallet = walletContoh(now).filter((x) => chain === "semua" || x.chain === chain);
  if (filter === "bagus") wallet = wallet.filter((x) => x.bagus || x.tingkat === "pilihan");
  if (filter === "kol") wallet = wallet.filter((x) => x.kol);
  if (skenario === "kosong") wallet = [];
  const dicek = wallet.map((x) => (x.penilaian as J).dicekPada).filter((x): x is number => typeof x === "number");
  const perVonis: Record<string, number> = {};
  for (const x of wallet) { const v = String((x.penilaian as J).vonis); perVonis[v] = (perVonis[v] ?? 0) + 1; }
  return {
    pada: now - 2 * M, dariCache: true, filter, chain,
    ringkas: {
      total: wallet.length, bagus: wallet.filter((x) => x.bagus).length, kol: wallet.filter((x) => x.kol).length, perChain: {}, perSumber: { pilihan: 1, roster: wallet.length - 1, fomo: 1 }, aktif24j: 3, punyaPnl30: wallet.length,
      punyaVonis: wallet.filter((x) => (x.penilaian as J).vonis !== "BELUM_DINILAI").length, perVonis, kedaluwarsa: wallet.filter((x) => (x.penilaian as J).kedaluwarsa).length,
      buktiTerbaru: dicek.length ? Math.max(...dicek) : null, buktiTertua: dicek.length ? Math.min(...dicek) : null, nDaftar: wallet.length, nGagal: wallet.filter((x) => (x.penilaian as J).gagalTerakhir).length,
    },
    wallet,
    beli24j: skenario === "kosong" ? [] : beli24j(now).filter((b) => chain === "semua" || b.chain === chain),
    bahaya: skenario === "kosong" ? [] : [{ chain: "solana", wallet: "RuggerDemo99999999999999999999999999999999", label: "rugger PEPE2 (daftar boss)", sejak: "2 Okt 2026", evm: false }],
  };
}

// ---------------------------------------------------------------------------------------------
// Cek CA tiruan
// ---------------------------------------------------------------------------------------------
function thesisContoh(ca: string, now: number): J {
  return {
    ca, chain: "solana", jumlahCaller: 2,
    perCaller: [
      { handle: "orion_demo", sumber: ["copyfomo"], nBeli: 2, nJual: 0, keN: 2, usdTotal: 2_400, mcapPertama: 310_000, hitRateCaller: 0.41, pertamaPada: now - 3 * JAM, terakhirPada: now - 50 * M, thesisTerakhir: { jenis: "update", pada: now - 50 * M, teks: "Peluncuran produk diklaim minggu ini — belum diverifikasi. Menambah di zona support 4H." } },
      { handle: "flux_bsc", sumber: ["grup alpha"], nBeli: 1, nJual: 1, keN: 1, usdTotal: 600, mcapPertama: 385_000, hitRateCaller: null, pertamaPada: now - 2 * JAM, terakhirPada: now - 20 * M, thesisTerakhir: null },
    ],
    konfluensi: { jendelaJam: 24, total: 2, copyfomo: 1, alpha: 1, china: 0, rhTape: 0 }, conviction: [{ handle: "orion_demo", keN: 2, thesisDiperbarui: true, belumJual: true }],
    ringkasan: "2 caller dalam 24 jam; orion_demo menambah (ke-2) dengan thesis diperbarui; flux_bsc sudah menjual sebagian.",
  };
}
function barisWallet(o: J): J {
  return { wallet: "", nama: "?", kategori: "", sumber: ["roster"], kol: null, pnl30: null, mcMasuk: null, modalUsd: null, nilaiKiniUsd: null, untungUsd: null, untungPct: null, kiniPct: null, persenTerjual: null, status: "pegang", sejak: null, transferTanpaModal: false, sumberPosisi: "gmgn", thesis: null, ketKategori: "", alasanBagus: [], skor5: null, penilaian: null, floatingPct: null, floatingUsd: null, ...o };
}
function itemFilter(hasilKontrak: string): J[] {
  return [
    { kunci: "kontrak", nama: "Kontrak", hasil: hasilKontrak, nilai: hasilKontrak === "LOLOS" ? "honeypot tidak · pajak 0/0 % · LP terbakar 100 %" : "honeypot belum diketahui (GMGN keamanan gagal) · pajak belum diketahui", alasan: hasilKontrak === "LOLOS" ? [] : ["sub-cek inti belum terbaca: honeypot, pajak jual"] },
    { kunci: "likuiditas", nama: "Likuiditas", hasil: "LOLOS", nilai: "$86 rb (pool terbesar) · perputaran 6×", alasan: [] },
    { kunci: "distribusi", nama: "Distribusi", hasil: "PERINGATAN", nilai: "top-10 31 % · bundle 8 % · sniper 12 %", alasan: ["top-10 di atas 30 %"] },
    { kunci: "holder_asli", nama: "Holder asli", hasil: "LOLOS", nilai: "4 % holder didebu · KOL beli 2/2", alasan: [] },
    { kunci: "aktivitas", nama: "Aktivitas", hasil: "LOLOS", nilai: "tx 1 jam beli 214 / jual 160", alasan: [] },
    { kunci: "fee", nama: "Global fee", hasil: "TIDAK_TAHU", nilai: "fee global belum diketahui (GMGN tanpa field)", alasan: [] },
    { kunci: "kejar", nama: "Harga (jangan kejar)", hasil: "LOLOS", nilai: "harga 1,35× harga beli trader pertama", alasan: [] },
    { kunci: "jejak_dev", nama: "Jejak dev", hasil: "LOLOS", nilai: "dev membuat 1 token · post dihapus 0×", alasan: [] },
  ];
}
function cekContoh(jenis: "nova" | "sebagian" | "base" | "lama", ca: string, now: number): J {
  const chain = jenis === "nova" ? "solana" : jenis === "base" ? "base" : "bsc";
  const simbol = { nova: "NOVA", sebagian: "SEBA", base: "BASEY", lama: "LAMA" }[jenis];
  const pada = jenis === "lama" ? now - 55_000 : now - 4_000;
  const W = walletContoh(now);
  const pOrion = (W[0]!.penilaian as J), pLumen = (W[1]!.penilaian as J), pFlux = (W[2]!.penilaian as J);
  const kedaluwarsa = (p: J): J => ({ ...p, kedaluwarsa: true, dicekPada: now - 3 * HARI, ringkas: String(p.ringkas) + " — KEDALUWARSA, dicek 3 hari lalu" });
  const daftar: J[] = jenis === "base" ? [] : [
    barisWallet({ wallet: W[0]!.wallet, nama: "Orion", kategori: "🔁", sumber: ["pilihan", "fomo"], kol: { handle: "orion_demo", kelas: "A", inti: true, rapor: "bagus", followers: 41_000, pnlFomo30Usd: 88_000 }, mcMasuk: 310_000, modalUsd: 2_400, nilaiKiniUsd: 2_950, untungUsd: 550, untungPct: 22.8, kiniPct: 35, status: "pegang", sejak: now - 3 * JAM, penilaian: jenis === "lama" ? kedaluwarsa(pOrion) : pOrion, floatingPct: 22.8, floatingUsd: 550 }),
    barisWallet({ wallet: W[1]!.wallet, nama: "Lumen", kategori: "💎", mcMasuk: 385_000, modalUsd: 5_100, nilaiKiniUsd: 5_410, untungUsd: 310, untungPct: 6.1, status: "pegang", sejak: now - 2 * JAM, penilaian: pLumen, floatingPct: 6.1, floatingUsd: 310 }),
    barisWallet({ wallet: W[2]!.wallet, nama: "Flux", kategori: "⚡", kol: { handle: "flux_bsc", kelas: null, inti: false, rapor: null, followers: 9_000, pnlFomo30Usd: null }, mcMasuk: 290_000, modalUsd: 600, nilaiKiniUsd: 240, untungUsd: 180, untungPct: 30, persenTerjual: 60, status: "sebagian", sejak: now - 2 * JAM, penilaian: jenis === "sebagian" ? null : pFlux, floatingPct: 12, floatingUsd: 29 }),
    barisWallet({ wallet: "", nama: "kol_tanpa_alamat", sumber: ["alert"], sumberPosisi: "alert", mcMasuk: 350_000, modalUsd: 400, status: "tak_tahu", sejak: now - 70 * M, kol: { handle: "kol_tanpa_alamat", kelas: "B", inti: false, rapor: "netral", followers: 3_000, pnlFomo30Usd: null } }),
    barisWallet({ wallet: "Ex1tW4LLetDemo555555555555555555555555555555", nama: "Exit Whale", mcMasuk: 120_000, modalUsd: 3_000, untungUsd: 4_200, untungPct: 140, status: "keluar", sejak: now - 9 * JAM, penilaian: penilaian(chain, "x", "RUGI", {}, now) }),
    ...Array.from({ length: 3 }, (_, i) => barisWallet({ wallet: `Ekor${i}W4LLetDemo66666666666666666666666666666`, nama: `Ekor ${i + 1}`, mcMasuk: 200_000 + i * 50_000, modalUsd: 300, status: "pegang", sejak: now - (5 + i) * JAM, penilaian: penilaian(chain, "y", "BELUM_DINILAI", {}, now), floatingPct: -5 + i * 9, floatingUsd: -15 + i * 30 })),
  ];
  const ringkas = { nDi: daftar.length, nPegang: daftar.filter((d) => d.status === "pegang").length, nSebagian: daftar.filter((d) => d.status === "sebagian").length, nKeluar: daftar.filter((d) => d.status === "keluar").length, nTakTahu: daftar.filter((d) => d.status === "tak_tahu").length, modalUsd: 11_800, untungUsd: 1_040, untungPct: 8.8, medianPct: 6.1, nUntung: 3, nDinilai: 4, conviction: "SEDANG", skorConviction: 55, tanda: "SEBAGIAN", teksTanda: "1 wallet bagus menjual sebagian", nMemegang: 0, nPerluPembaruan: 0 };
  ringkas.nMemegang = ringkas.nPegang + ringkas.nSebagian;
  ringkas.nPerluPembaruan = daftar.filter((d) => { const p = d.penilaian as J | null; return !p || p.vonis === "BELUM_DINILAI" || !!p.kedaluwarsa || !!p.gagalTerakhir; }).length;
  const sumber = (gagal: string[]): J[] => ["DexScreener", "GMGN token info", "GMGN keamanan", "GMGN top trader", "GMGN top holder"].map((nama) => ({ nama, ok: !gagal.includes(nama), galat: gagal.includes(nama) ? (nama === "GMGN keamanan" ? "HTTP 500 untuk /v1/token/security" : "HTTP 429 (dibatasi)") : null, waktuData: pada, dariCache: jenis === "lama" }));
  const gagalSumber = jenis === "sebagian" ? ["GMGN keamanan", "GMGN top trader"] : [];
  return {
    ca, chain, simbol, nama: { nova: "Nova Demo", sebagian: "Sebagian Demo", base: "Base Demo", lama: "Lama Demo" }[jenis], pada, tokenId: jenis === "nova" ? 4242 : null,
    pasar: { harga: 0.0042, mc: jenis === "base" ? 1_250_000 : 420_000, liq: 86_000, umurMenit: 190, pairCreatedAt: now - 190 * M, vol24: 1_900_000, vol1: 210_000, turnover: 6.2, volPerHolder: 950, beli1: 214, jual1: 160, hargaH1Pct: 4.2, hargaH24Pct: jenis === "lama" ? -12.6 : 18.4, sumberHarga: "dexscreener", mcJenis: jenis === "base" ? "fdv" : "mc", umurTokenMenit: jenis === "nova" ? 260 : null },
    keamanan: { adaData: jenis !== "sebagian", honeypot: jenis === "sebagian" ? null : false, pajakBeliPct: 0, pajakJualPct: jenis === "sebagian" ? null : 0, mintable: chain === "solana" ? false : null, openSource: true, lpLockedPct: 100, lpLockedOrBurned: true, freezeAuthority: chain === "solana" ? false : null, mintAuthority: chain === "solana" ? false : null, creatorPct: 1, lockedRatio: null, mintFreezeDicek: chain === "solana" },
    distribusi: { holderCount: 2_000, top10Pct: 0.31, bundlePct: 0.08, sniperPct: 0.12, devPct: 0.01, freshPct: 0.18, ratWalletPct: 0.03, botDegenPct: 0.4, smartMoney: 3, kol: 2, launchpad: chain === "solana" ? "pump.fun" : null, launchpadProgress: 1, holdersTop: [{ addr: W[0]!.wallet, handle: "orion_demo", twitter: "orion_demo", nama: null, tags: ["kol", "smart_degen"], usd: 2_950, beliUsd: 2_400, floatingPct: 22.8, realisasi: 0, buruk: [] }] },
    trader: { nOrang: 48, nPegang: 31, nSudahJual: 22, realisasi: 41_000, pctUntung: 64, medianFloatingPct: 12, nSiapKabur: 4, nFomo: 2, nInti: 1, nSmart: 5, daftar: [], baris: [] },
    alert: { n: 2, nBeliInti: 1, hargaTraderPertama: 0.0031, daftar: [{ pada: now - 3 * JAM, handle: "orion_demo", inti: true, arah: "beli", sizeUsd: 1_200, harga: 0.0031, kiniPct: 35 }, { pada: now - 50 * M, handle: "orion_demo", inti: true, arah: "beli", sizeUsd: 1_200, harga: 0.0038, kiniPct: 10 }], teks: "" },
    saringanF4: { gagal: 0, lolos: true, cek: [{ nama: "MCAP ≤ $3 jt", hasil: "LOLOS", nilai: "$420 rb", teks: "" }, { nama: "likuiditas ≥ $10k", hasil: "LOLOS", nilai: "$86 rb", teks: "" }] },
    narasi: { tags: "ai, kucing", skorBot: 61 },
    wallet: null,
    thesis: jenis === "base" ? { ca, chain, jumlahCaller: 0, perCaller: [], konfluensi: { jendelaJam: 24, total: 0, copyfomo: 0, alpha: 0, china: 0, rhTape: 0 }, conviction: [], ringkasan: "" } : thesisContoh(ca, now),
    runner: { ada: false, alasan: "token belum ada di DB — pantau 15 menit", menitData: 0 },
    pantau: { dipantau: false, sejak: null, keluarPada: null, tier: null, state: null, skorTerakhir: null, menitData: 0, kolektorJalan: false, kolektorAlasan: "kolektor mikro (mikro-posisi) tidak ada di hanyaData.jobIzin — Mode hanya data" },
    tautan: { dashboard: `http://127.0.0.1:${PORT}/#cek=${chain}:${ca}`, gmgn: `https://gmgn.ai/${chain === "solana" ? "sol" : chain}/token/${REF_GMGN}_${ca}` },
    verdict: { f4: "LOLOS semua", runner: "token belum ada di DB" },
    filter: { lolos: jenis !== "sebagian", nGagal: 0, nPeringatan: 1, nTidakTahu: 1, nSebagian: jenis === "sebagian" ? 1 : 0, item: itemFilter(jenis === "sebagian" ? "SEBAGIAN" : "LOLOS") },
    walletBagus: jenis === "base"
      ? { nRoster: 0, chain, galatRoster: null, nKandidat: 0, nBelumDinilai: 0, ringkas: { ...ringkas, nDi: 0, nPegang: 0, nSebagian: 0, nKeluar: 0, nTakTahu: 0, nMemegang: 0, nPerluPembaruan: 0, conviction: "KOSONG", tanda: null, teksTanda: null }, daftar: [], kolLain: [] }
      : { nRoster: 4, chain, galatRoster: null, nKandidat: 30, nBelumDinilai: 12, alasanKandidat: { perVonis: { UNTUNG: 4, RUGI: 7, BELUM_DINILAI: 12, DATA_KURANG: 5, BELUM_JUAL_UNTUNG: 2 }, kedaluwarsa: 1, gagal: 2 }, ringkas, daftar, kolLain: ["kol_lain (📉 rugi di " + chain + ")"] },
    sosialTautan: { x: "https://x.com/nova_demo", web: "https://example.com", tg: null, sumber: ["DexScreener"], xHandle: "nova_demo" },
    sumber: sumber(gagalSumber),
    dataWallet: jenis === "sebagian" ? { status: "SEBAGIAN", galat: ["GMGN top trader: HTTP 429 (dibatasi)"], nTopTrader: null, nTopHolder: 100 } : { status: "LENGKAP", galat: [], nTopTrader: 100, nTopHolder: 100 },
    deteksi: { otomatis: true, dicoba: [chain] },
    bahaya: jenis === "nova" ? { nDaftar: 1, temuan: [{ wallet: "RuggerDemo99999999999999999999999999999999", status: "sebagian", nilaiKiniUsd: 1_800, sumber: ["top holder GMGN"], label: "rugger PEPE2 (daftar boss)", keterangan: null }], teks: "⛔ wallet rugger" } : { nDaftar: 1, temuan: [], teks: null },
  };
}
function sosialContoh(now: number): J {
  return {
    vonis: "JALAN", pada: now - 6 * M,
    akunX: { ada: true, username: "nova_demo", followers: 12_400, tingkat: "kecil", umurHari: 41, bioAdaCa: true, gantiNama: null },
    tweet: { jamLalu: 2, n24j: 5, n7h: 31, hanyaRetweet: false, teks: "Contoh tweet: build week, dashboard v2 sedang diuji." },
    website: { url: "https://example.com", hidup: true, judul: "Nova Demo", kode: 200 },
    tautan: { x: "https://x.com/nova_demo", xHandle: "nova_demo", xJenis: "akun", web: "https://example.com", tg: null, sumber: ["DexScreener"], jejak: { tokenDibuatAkunX: 1, postDihapus: 0, dexPaid: true } },
    alasan: ["aktivitas produk belum diverifikasi (tidak ada sumber)"],
  };
}

// ---------------------------------------------------------------------------------------------
// Kartu Telegram tiruan (log baru → "terekam sejak" 9 jam lalu)
// ---------------------------------------------------------------------------------------------
function kartuContoh(q: URLSearchParams, now: number): J {
  const k = (id: number, menit: number, jenis: string, aksi: string, judul: string, ringkas: string, chain: string, ca: string, simbol: string, mc: number): J =>
    ({ id, pada: now - menit * M, jenis, topik: jenis, chain, ca, simbol, judul, ringkas, aksi, pemicu: null, mc, sumber_url: "https://t.me/contoh/1", teks: judul + "\n" + ringkas });
  let semua: J[] = skenario === "kosong" ? [] : [
    k(1, 4, "top_tier", "tambah", "★ TOP TIER · Orion menambah $NOVA · SOLANA", "MC $310 rb · masih memegang · ke-2", "solana", CA.nova, "NOVA", 310_000),
    k(2, 4, "top_tier", "tambah", "★ TOP TIER · Orion menambah $NOVA · SOLANA", "MC $310 rb · masih memegang · ke-2 (topik lain)", "solana", CA.nova, "NOVA", 310_000),
    k(3, 12, "early", "beli", "⚡ EARLY · $KITE · BSC", "Badi menyebut KITE · wallet berkualitas belum terkonfirmasi", "bsc", "0x7e7e000000000000000000000000000000007e7e", "KITE", 61_000),
    k(4, 18, "call_kol", "ambigu", "📣 TP/KELUAR · $AERO · BSC", "Call TP pada AERO — porsi tidak disebut · lihat pesan sumber", "bsc", "0xae20000000000000000000000000000000000ae2", "AERO", 820_000),
    k(20, 9, "konfluensi_top", "beli", "🤝 KONFLUENSI TOP TRADER · $NOVA · SOLANA — 2 → 3 top trader", "frankdegods★ 10.02 $2.0K @$120.0K · Orion★ 10.20 $2.0K · rodotfun 10.41 $1.0K", "solana", CA.nova, "NOVA", 300_000),
    k(5, 35, "conviction_update", "jual_sebagian", "UPDATE CONVICTION · $NOVA · SOLANA", "🔴 flux_bsc JUAL 60 % (sisa ±40 %)", "solana", CA.nova, "NOVA", 380_000),
    k(6, 70, "conviction", "keluar", "🔴 KELUAR · $NOVA · SOLANA", "Exit Whale HABIS (jual semua) di MC $1,1 jt — waktu kartu", "solana", CA.nova, "NOVA", 1_100_000),
    k(7, 140, "narasi", "info", "💥 NARASI MELEDAK · kucing AI", "3 token, 2 KOL · klaster tautan tweet", "solana", "", "", 0),
    k(8, 300, "top_tier", "beli", "★ TOP TIER · Lumen masuk $PONS · SOLANA", "MC $1,2 jt · BARU masuk", "solana", "PonsDemo1111111111111111111111111111111111", "PONS", 1_200_000),
    k(9, 25, "sinyal", "info", "🧲 KONFLUENSI $LUMA (solana): 3 trader terpantau beli dalam 4 mnt · MC saat pertama $48 rb", "Orion, Lumen, flux_bsc · baris lama berjenis sinyal", "solana", "LumaDemo1111111111111111111111111111111111", "LUMA", 61_000),
    k(10, 50, "conviction_lain", "info", "🔁 PEMIMPIN NARASI BANGKIT · $SOCKET · SOLANA · MC 805k", "pemimpin narasi lama naik lagi", "solana", "SockDemo1111111111111111111111111111111111", "SOCKET", 805_000),
    { ...k(11, 2, "top_tier_lain", "info", "🧭 FUNDAMENTAL $dontcopy · SOLANA · MC $3,4 rb · dianalisis 05/10 04:21 WIB", "📊 Pasar: liq ? · vol 24j $12,7 rb (40 beli/44 jual) · 24j -37%", "solana", "GBJWfDrMPTVNgBNKTHULBg4cCsK3FdPTPcRntMgbeVxP", "dontcopy", 3_400),
      teks: "🧭 FUNDAMENTAL $dontcopy · SOLANA · MC $3,4 rb · dianalisis 05/10 04:21 WIB\n📊 Pasar: liq ? · vol 24j $12,7 rb (40 beli/44 jual) · 24j -37% · umur pool 427 hari\n   proksi puncak (penutupan harian, 7 hari, 1 pool) ±$4,5 rb → kini -24%\n👥 Holder: pool 99,1% · 10 pemilik terbesar 0,9% · terbesar 0,8%\n🤖 ringkasan AI tidak tersedia — hanya data terukur di atas\n🔎 sumber: pasar ✓ · riwayat harga ✓ · X profil — tak dicantumkan · situs — tak dicantumkan · DefiLlama ∅ kosong · holder ✓ · AI ∅ kosong\nKualitas proyek ≠ harga ≠ entry. Analisis data, bukan saran beli.\nGBJWfDrMPTVNgBNKTHULBg4cCsK3FdPTPcRntMgbeVxP" },
  ];
  // status pembeli KOL terkini (server: statusPembeli.ts) — NOVA: sebagian sudah jual; KITE: semua keluar; PONS: masih pegang
  for (const x of semua) {
    if (x.simbol === "NOVA") x.pembeli = { n: 3, habis: 1, sebagian: 1, pegang: 1, terakhirJualPada: now - 35 * M };
    if (x.simbol === "KITE") x.pembeli = { n: 1, habis: 1, sebagian: 0, pegang: 0, terakhirJualPada: now - 8 * M };
    if (x.simbol === "PONS") x.pembeli = { n: 2, habis: 0, sebagian: 0, pegang: 2, terakhirJualPada: null };
  }
  // 🖼 logo contoh (URL CDN DexScreener asli; satu sengaja rusak untuk menguji cadangan ikon)
  const LOGO: Record<string, string> = { NOVA: "https://cdn.dexscreener.com/cms/images/b3l3Zb07-koKytCB?width=800&height=800&quality=95&format=auto", KITE: "https://cdn.dexscreener.com/cms/images/JX2RrZ66bLidsZwd?width=800&height=800&quality=95&format=auto", AERO: "https://cdn.dexscreener.com/cms/images/rusak-uji?width=800&height=800" };
  for (const x of semua) x.logo = LOGO[String(x.simbol)] ?? null;
  semua.sort((a, b) => Number(b.pada) - Number(a.pada)); // server: ORDER BY pada DESC
  const ca = q.get("ca"), chain = q.get("chain"), saring = q.get("saring"), aksi = q.get("aksi");
  if (ca) semua = semua.filter((x) => x.ca === ca && (!chain || x.chain === chain));
  if (aksi) semua = semua.filter((x) => x.aksi === aksi);
  if (saring === "early") semua = semua.filter((x) => x.jenis === "early");
  else if (saring === "top") semua = semua.filter((x) => String(x.jenis).startsWith("top_tier"));
  else if (saring === "conviction") semua = semua.filter((x) => ["conviction", "conviction_update"].includes(String(x.jenis)));
  else if (saring === "konfluensi") semua = semua.filter((x) => x.jenis === "konfluensi" || (x.jenis === "sinyal" && String(x.judul).includes("KONFLUENSI")));
  else if (saring === "toptrader") semua = semua.filter((x) => x.jenis === "konfluensi_top");
  else if (saring === "keluar") semua = semua.filter((x) => ["keluar", "jual_sebagian", "ambigu"].includes(String(x.aksi)) && x.jenis !== "cek");
  const n = semua.length;
  semua = semua.slice(0, Number(q.get("limit") ?? 100));
  return { pada: now, ok: true, jam: Number(q.get("jam") ?? 24), n, kartu: semua, perJenis: {}, perAksi: {}, terekamSejak: skenario === "kosong" ? null : now - 9 * JAM };
}

// ---------------------------------------------------------------------------------------------
// Rute
// ---------------------------------------------------------------------------------------------
const tunda = (ms: number) => new Promise((r) => setTimeout(r, ms));
// ---------------------------------------------------------------------------------------------
// Grafik & pantauan tiruan (4 Okt 2026) — bentuk sama dengan /api/v2/grafik & /api/v2/pantauan (dashboard/grafik.ts, pantauan.ts)
// NOVA: deret MC lengkap + celah data + aksi beli/jual (satu berwaktu alert) · SEBAGIAN: 1 titik saja · LAMA: jawaban lambat 3 dtk
// ---------------------------------------------------------------------------------------------
const RENTANG_MS: Record<string, number> = { "1h": JAM, "6h": 6 * JAM, "24h": 24 * JAM, "7d": 7 * HARI };
function grafikContoh(chain: string, ca: string, rentang: string, now: number): J {
  const lebar = RENTANG_MS[rentang] ?? 6 * JAM, dari = now - lebar;
  const titik: J[] = [], aksi: J[] = [];
  const suplai = 1e9;
  if (ca === CA.nova || ca === CA.lama) {
    let x = 0.00031, s = 7; const acak = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const langkah = Math.max(60_000, lebar / 180);
    for (let t = now - 7 * HARI; t <= now; t += langkah) {
      x *= 1 + (acak() - 0.47) * 0.06;
      if (t < dari) continue;
      if (t > now - lebar * 0.55 && t < now - lebar * 0.45) continue; // celah data (bot tidak merekam) → garis putus
      titik.push({ t: Math.round(t), harga: x, mc: x * suplai, sumber: t > now - lebar * 0.2 ? "mikro_token" : "token_snapshots" });
    }
    // skala supaya titik terakhir = harga kini contoh ($0,00042 → MC $420 rb), seperti Cek CA NOVA
    const skala = titik.length ? 0.00042 / Number(titik[titik.length - 1]!.harga) : 1;
    for (const p of titik) { p.harga = Number(p.harga) * skala; p.mc = Number(p.harga) * suplai; }
    const contoh: Array<[number, string, string, number | null, string, string]> = [
      [0.8, "orion_demo", "beli", 1_200, "dt_tape", "transaksi"], [0.62, "lumen_sol", "beli", 640, "kol_fomo_events", "transaksi"],
      [0.35, "flux_bsc", "jual", 360, "kol_alert", "alert"], [0.15, "orion_demo", "beli", null, "buku_call", "pesan"], [0.05, "ALPHA 7xQ…9fP2", "beli", 210, "dompet_beli_alpha", "transaksi"],
    ];
    for (const [f, nama, jenis, usd, sumber, waktu] of contoh) aksi.push({ t: Math.round(now - lebar * f), wallet: sumber === "kol_alert" || sumber === "buku_call" || sumber === "kol_fomo_events" ? null : "7xQdemo9fP2", nama, jenis, usd, sumber, waktu, mc: null, bagus: nama === "orion_demo" ? true : null });
  } else if (ca === CA.sebagian) {
    titik.push({ t: now - 40 * M, harga: 0.0021, mc: null, sumber: "cek_cache" });
    aksi.push({ t: now - 30 * M, wallet: null, nama: "flux_bsc", jenis: "beli", usd: 500, sumber: "kol_alert", waktu: "alert", mc: 2_100_000, bagus: null });
  }
  const sumber = [...new Set(titik.map((p) => p.sumber))];
  return {
    pada: now, ok: true, chain, ca, rentang, simbol: ca === CA.nova ? "NOVA" : ca === CA.sebagian ? "SEBA" : null, titik, aksi,
    cakupan: { jendela: { dari, sampai: now }, dari: titik[0]?.t ?? null, sampai: titik[titik.length - 1]?.t ?? null, nTitik: titik.length, nTitikMentah: titik.length, sumber, sumberAksi: [...new Set(aksi.map((a) => a.sumber))], nAksi: aksi.length, aksiDipotong: 0,
      tokenDiDb: ca === CA.nova || ca === CA.lama, suplai: ca === CA.nova ? suplai : null, mcDihitung: ca === CA.nova, rosterGalat: null,
      cadangan: ca === CA.sebagian ? { sumber: "geckoterminal", dicoba: true, ok: false, dariCache: false, galat: "GeckoTerminal gagal: HTTP 429 (contoh)" } : null,
      catatan: ca === CA.nova ? ["MC sebagian titik = harga × suplai (MC/harga baris tokens), bukan MC yang dilaporkan sumber"] : ca === CA.sebagian ? ["pengamatan bot di jendela ini < 3 titik"] : [] },
  };
}
const pantauanTiruan: J[] = [];
function itemPantauanContoh(chain: string, ca: string, catatan: string | null, now: number, simbol: string | null, ditambah = now): J {
  const ada = simbol !== null;
  return {
    chain, ca, simbol, catatan, sumber: "dashboard", ditambahPada: ditambah,
    awal: ada ? { harga: 0.00035, mc: 350_000, liq: 61_000, pada: ditambah - 4 * M, sumber: "cek_cache" } : { harga: null, mc: null, liq: null, pada: null, sumber: null },
    kini: ada ? { harga: 0.00042, mc: 420_000, liq: 66_000, pada: now - 3 * M, sumber: "token_snapshots" } : { harga: null, mc: null, liq: null, pada: null, sumber: null },
    perubahan: ada && ditambah < now - 5 * M ? { hargaPct: 20, mcPct: 20, liqPct: 8.2, adaDataBaru: true } : { hargaPct: null, mcPct: null, liqPct: null, adaDataBaru: false },
    walletTerakhir: ada ? [
      { t: now - 25 * M, wallet: "7xQdemo9fP2", nama: "orion_demo", jenis: "beli", usd: 1_200, sumber: "dt_tape", waktu: "transaksi", mc: 410_000, bagus: true },
      { t: now - 80 * M, wallet: null, nama: "flux_bsc", jenis: "jual", usd: 360, sumber: "kol_alert", waktu: "alert", mc: 380_000, bagus: null },
    ] : [],
    keluar: ada ? { n: 1, terakhir: { pada: now - 70 * M, jenis: "conviction_update", aksi: "jual_sebagian", judul: "🔔 UPDATE CONVICTION · $NOVA · flux_bsc JUAL 40% bag" } } : { n: 0, terakhir: null },
  };
}

const MULAI_PRATINJAU = Date.now(); // kartu hidup: acuan waktu perubahan status contoh
async function jawabApi(metode: string, jalur: string, q: URLSearchParams, badan: string): Promise<{ kode: number; isi: J | J[] }> {
  const now = Date.now();
  const p = jalur.replace(/^\/api\/v2\//, "");
  const gagal500 = (nama: string) => ({ kode: 500, isi: { ok: false, alasan: `pratinjau skenario gagal: ${nama} sengaja 500` } });
  if (p === "ringkasan") {
    let versiUi = 0; try { versiUi = Math.round(fs.statSync(BERKAS_HTML).mtimeMs); } catch { /* abaikan */ }
    return { kode: 200, isi: { hanyaData: { aktif: true, nJobIzin: 24 }, jobTerdaftar: ["kartu-log", "nilai-dompet-chain", "saran-alpha", "thesis-kol"], mode: "BAYANGAN", uptimeDetik: 3600, persona: "pemburu", modeTrading: "paper", modeEksekusi: "manual", skorMinimum: 60, corong: {}, siklusTerakhir: null, portofolio: { cashUsd: 1000, vaultUsd: 0, totalEquityUsd: 1000 }, posisiTerbuka: 0, versiUi, detak: { terakhirPada: now - 40_000, nJob: 24, nGagalBeruntun: 0 }, pratinjau: true } };
  }
  if (p === "config") return { kode: 200, isi: { pada: now, hanyaData: { aktif: true, nJobIzin: 24, nVarianIzin: 0, nJobTerdaftar: 24 }, chainAktif: ["solana", "bsc", "robinhood", "base"], gmgnTrade: { aktif: false, chains: [], varianChain: {} }, laporan: { jamLaporanHarian: 7 }, umum: { modeTrading: "paper", modeEksekusi: "manual" } } };
  if (p === "utama") {
    if (skenario === "gagal") return gagal500("utama");
    const kosong = skenario === "kosong";
    return { kode: 200, isi: {
      pada: now - 3_000,
      saran: kosong ? null : { pada: now - 22 * M, model: "nemotron (contoh)", nKandidat: 14, narasi: [{ tema: "kucing AI", status: "naik", ringkas: "3 token kucing berbasis AI disebut 4 KOL dalam 6 jam", token: ["$NOVA", "$MEOWAI"] }, { tema: "Robinhood meme", status: "turun", ringkas: "volume RH turun sejak pagi", token: ["$RHOOD"] }], saran: [{ aksi: "PANTAU", simbol: "NOVA", ca: CA.nova, chain: "solana", keyakinan: 58, alasan: "2 wallet bagus masih memegang; tesis produk belum terverifikasi", risiko: "top-10 31 %" }] },
      alert: { jam: 2, n: kosong ? 0 : 2, nInti: kosong ? 0 : 1, daftar: kosong ? [] : [{ pada: now - 50 * M, handle: "orion_demo", inti: true, arah: "beli", symbol: "NOVA", ca: CA.nova, chain: "solana", size_usd: 1_200, mcap_usd: 380_000, mcap_kini: 420_000, umur_menit: 190, n_handle_2j: 2, n_beli_2j: 3, kelipatan: null }, { pada: now - 80 * M, handle: "flux_bsc", inti: false, arah: "jual", symbol: "NOVA", ca: CA.nova, chain: "solana", size_usd: 360, mcap_usd: 380_000, mcap_kini: 420_000, umur_menit: 160, n_handle_2j: 2, n_beli_2j: 3, kelipatan: 1.3 }] },
      sinyal: kosong ? [] : [
        { id: 1, pada: now - 3 * JAM, sumber: "fomo-konfluensi", kekuatan: 3, detail: "3 trader terpantau beli dalam 4 mnt: orion_demo, flux_bsc, lumen", mcap_usd: 48_000, mcap_kini: 133_000, hasil_1j: 1.42, hasil_6j: null, hasil_24j: null, symbol: "LUMA", chain: "solana", address: "LumaDemo1111111111111111111111111111111111" },
        { id: 2, pada: now - 9 * JAM, sumber: "conviction", kekuatan: 2, detail: "2 pembeli bagus/24 j: Orion menambah, Lumen masuk", mcap_usd: 1_200_000, mcap_kini: 1_510_000, hasil_1j: 1.05, hasil_6j: 0.74, hasil_24j: null, symbol: "PONS", chain: "solana", address: "PonsDemo1111111111111111111111111111111111" }], thesis: kosong ? [] : [{ pada: now - 50 * M, handle: "orion_demo", inti: true, symbol: "NOVA", chain: "solana", ca: CA.nova, ke_n: 2, jenis: "update", mcap_usd: 380_000, mcap_kini: 420_000, teks: "Menambah di support 4H; peluncuran produk diklaim minggu ini (belum diverifikasi)." }],
      runner: { ringkas: { perState: {}, total: 0 }, teratas: [], transisi: [], nBeku: 12, kolektor: { runnerJalan: false } },
      early: { lolos: [], lainnya: [] },
    } };
  }
  if (p === "saran") return { kode: 200, isi: { pada: now, saran: null, riwayat: [] } };
  if (p === "saran/jalankan" && metode === "POST") return { kode: 200, isi: { pada: now, ok: false, alasan: "pratinjau: agen tidak dijalankan" } };
  // 📈 PERFORMA SINYAL (contoh, bentuk = belajar/performaSinyal.bacaPerforma)
  if (p === "performa") {
    const it = (id: number, sym: string, chain: string, jenis: string, menitLalu: number, mcCall: number, xP: number, xK: number, keP: number) => ({ id, chain, ca: (chain === "solana" ? "Perf" + sym + "1111111111111111111111111111pump" : "0x" + String(id).padStart(40, "0")).slice(0, chain === "solana" ? 44 : 42),
      simbol: sym, jenis, jenisSemua: [jenis], waktu: now - menitLalu * M, waktuIso: "", mcCall, mcPuncak: mcCall * xP, mcKini: mcCall * xK, xPuncak: xP, xKini: xK, puncakPada: now - (menitLalu - keP) * M, menitKePuncak: keP,
      kiniPada: now - 20_000, status: "aktif", callDari: "live", logo: id === 1 ? "https://cdn.dexscreener.com/cms/images/72YJDuGRyAuPnjkP?width=800&height=800&quality=95&format=auto" : id === 9 ? "https://cdn.dexscreener.com/cms/images/b3l3Zb07-koKytCB?width=800&height=800&quality=95&format=auto" : null, tonggak: xP >= 10 ? 10 : xP >= 5 ? 5 : xP >= 3 ? 3 : xP >= 2 ? 2 : 0, tautan: { gmgn: "https://gmgn.ai/sol/token/0xalpha_x", dexscreener: "https://dexscreener.com/solana/x" } });
    const top = skenario === "kosong" ? [] : [it(1, "XFUN", "solana", "narasi", 180, 21_000, 25.39, 9.1, 95), it(2, "AlterLife", "solana", "early", 130, 15_000, 10.79, 0.18, 22), it(3, "zDOG", "bsc", "top_tier", 125, 44_000, 9.63, 5.88, 70),
      it(4, "SI", "robinhood", "konfluensi_top", 48, 2_100_000, 9.56, 1.5, 30), it(5, "aiswim", "solana", "top_tier", 240, 9_000, 9.34, 0.11, 41), it(6, "pDOG", "solana", "phoenix", 65, 31_000, 9.23, 0.68, 12),
      it(7, "NU7", "solana", "conviction", 250, 120_000, 8.05, 0.45, 60), it(8, "Wiggify", "solana", "early", 70, 8_000, 6.71, 0.07, 9), it(9, "TEXCAT", "solana", "top_tier", 6, 30_637, 6.2, 6.2, 5), it(10, "JEANBATON", "solana", "call_badi", 29, 14_534, 3.01, 3.01, 29)];
    const tonggak = top.filter((t) => t.xPuncak >= 3).slice(0, 6).map((t, i) => ({ idTonggak: 100 + i, waktuTonggak: t.puncakPada ?? now, kelipatan: t.tonggak, ...t }));
    return { kode: 200, isi: { pada: now, ok: true, periode: q.get("periode") ?? "hari", sejak: now - 9 * JAM, ringkas: top.length ? { nSinyal: 214, nTerukur: 201, n2x: 38, n3x: 21, n5x: 12, n10x: 2, nDiAtasHargaSinyal: 10, pct2x: 18.9, medianXPuncak: 1.31, xPuncakTertinggi: 25.39 } : null, top, tonggak, semua: [], nIsiBalik: 3 } };
  }
  // 🤝 KONFLUENSI TOP TRADER (contoh: Solana didukung + Ethereum belum didukung)
  if (p === "penjaga-dijaga") return { kode: 200, isi: JSON.parse(readFileSync(new URL("./fixture/penjaga-dijaga.json", import.meta.url), "utf8")) };
  if (p === "konfluensi-top") return { kode: 200, isi: { pada: now, ok: true, jam: 24, minTrader: 2, topTrader: Array.from({ length: 38 }, (_, i) => "t" + i), daftar: skenario === "kosong" ? [] : [
    { ca: CA.nova, chain: "solana", chainTeks: "solana", sym: "NOVA", pertama: now - 58 * M, terakhir: now - 9 * M, mcAwal: 120_000, mcKini: 300_000, ubahPct: 150, pembeli: [
      { handle: "frankdegods", inti: true, pertama: now - 58 * M, usd: 2000, mc: 120_000, sisa: 0, jual: true },
      { handle: "Orion", inti: true, pertama: now - 40 * M, usd: 2000, mc: 150_000, sisa: 1, jual: false },
      { handle: "rodotfun", inti: false, pertama: now - 9 * M, usd: 1000, mc: 290_000, sisa: 0.4, jual: true }] },
    { ca: "0x1b54e762aa34cf6e28e9c082f2848e28e45da6b8", chain: null, chainTeks: "ethereum", sym: "CLAUS", pertama: now - 150 * M, terakhir: now - 146 * M, mcAwal: 1_280_000, mcKini: null, ubahPct: null, pembeli: [
      { handle: "frankdegods", inti: true, pertama: now - 150 * M, usd: 5000, mc: 1_280_000, sisa: 1, jual: false },
      { handle: "rodotfun", inti: false, pertama: now - 146 * M, usd: 6400, mc: 1_750_000, sisa: 1, jual: false }] },
  ] } };
  if (p === "kartu") { if (skenario === "gagal") return gagal500("kartu"); return { kode: 200, isi: kartuContoh(q, now) }; }
  // 9 Okt 2026 kartu hidup: status per token; ≥ 40 dtk sejak pratinjau jalan, token pertama berubah jadi "semua keluar" (uji kedip BERUBAH)
  if (p === "kantor") { // 🏢 kantor pixel: agen tiruan; tiap 30 dtk satu agen "baru kirim kartu" supaya animasi terlihat
    const daftar = [["toptier","Top Tier","🏆","melapor tiap trader inti beli",148],["konf","Konfluensi","🤝","mencatat ≥ 2 top trader di 1 CA",22],["conv","Conviction","🎯","beli berkeyakinan + saringan",9],["early","Early","🌱","token baru yang dibeli wallet bagus",31],["narasi","Narasi","🌋","narasi meledak + riset X",64],["phoenix","Phoenix","🐦‍🔥","token mati bangkit (sambelikanlabs)",6],["fund","Analis","🧭","analisis fundamental",12],["satpam","Satpam Keluar","👮","cek on-chain trader sudah jual",0],["akuntan","Akuntan","📈","harga sinyal → puncak → kini",0],["watcher","Watcher Sol","⚡","intip wallet trader 1–2 dtk (QuickNode)",57]] as const;
    const giliran = Math.floor((now - MULAI_PRATINJAU) / 30_000) % daftar.length;
    const agen = daftar.map(([id, nama, ikon, tugas, n24], i) => ({ id, nama, ikon, tugas, jenis: [], n24,
      keadaan: id === "phoenix" ? "macet" : id === "akuntan" ? "libur" : i === giliran ? "kerja" : "siaga",
      terakhir: n24 ? { pada: i === giliran ? now - 5_000 - (Math.floor((now - MULAI_PRATINJAU) / 30_000)) : now - (i + 3) * 60_000, judul: id === "watcher" ? "pr6spr beli $FARM $252" : `${nama.toUpperCase()} · $XYZ · SOLANA · MC 48k` } : null,
      job: { umurDetik: id === "phoenix" ? 900 : 12, intervalDetik: 30, gagalBeruntun: id === "phoenix" ? 4 : 0, pesanGagal: id === "phoenix" ? "timeout dm_pantau" : null } }));
    return { kode: 200, isi: { pada: now, ok: true, agen } };
  }
  if (p === "kartu/status") {
    if (skenario === "gagal") return gagal500("kartu/status");
    const contoh = kartuContoh(new URLSearchParams("jam=24&limit=150"), now) as { kartu: Array<{ chain: string | null; ca: string | null; pembeli: { n: number; habis: number; sebagian: number; pegang: number; terakhirJualPada: number | null } | null }> };
    const status: Record<string, unknown> = {};
    const kunci = String(q.get("k") ?? "").split(",").filter(Boolean);
    for (const kk of kunci) {
      const c = contoh.kartu.find((x) => `${x.chain}|${x.ca}` === kk);
      status[kk] = c ? c.pembeli : null;
    }
    const pertama = kunci.find((kk) => status[kk]);
    if (pertama && now - MULAI_PRATINJAU > 40_000) { const s = status[pertama] as { n: number }; status[pertama] = { n: s.n, habis: s.n, sebagian: 0, pegang: 0, terakhirJualPada: now - 5_000 }; }
    return { kode: 200, isi: { pada: now, ok: true, status } };
  }
  if (p === "wallet/gabung") { if (skenario === "gagal") return gagal500("wallet/gabung"); return { kode: 200, isi: walletGabung(q, now) }; }
  const mDet = p.match(/^wallet\/gabung\/([a-z]+)\/([A-Za-z0-9]+)$/);
  if (mDet) {
    await tunda(500);
    const w = walletContoh(now).find((x) => x.wallet === mDet[2]);
    if (!w) return { kode: 404, isi: { ok: false, alasan: "wallet tidak ada di daftar tiruan" } };
    return { kode: 200, isi: { pada: now, ok: true, wallet: w, beli: beli24j(now).slice(0, 2).map((b) => ({ ...b, thesis: { handle: "orion_demo", teks: "contoh thesis", pada: now - JAM, jenis: "thesis" } })), bukti: [{ simbol: "NOVA", token: CA.nova, alertPada: now - 3 * JAM, txPada: now - 3 * JAM - 40_000, verifikasi: "onchain" }] } };
  }
  const mSos = p.match(/^cek\/([a-z]+)\/([A-Za-z0-9]+)\/sosial$/);
  if (mSos) {
    await tunda(900);
    if (mSos[2] === CA.sebagian) return { kode: 502, isi: { pada: now, ok: false, alasan: "fxtwitter: HTTP 503 (contoh kegagalan)", sosial: null } };
    return { kode: 200, isi: { pada: now, ok: true, dariCache: mSos[2] === CA.lama, sosial: sosialContoh(now) } };
  }
  const mKirim = p.match(/^cek\/([a-z]+)\/([A-Za-z0-9]+)\/kirim$/);
  if (mKirim && metode === "POST") return { kode: 200, isi: { pada: now, ok: false, alasan: "pratinjau: tidak ada Telegram, tidak dikirim" } };
  const mCek = p.match(/^cek\/([a-z]+)\/([A-Za-z0-9]+)$/);
  if (mCek) {
    const ca = mCek[2]!;
    if (ca === CA.lama) await tunda(3_000); else await tunda(700);
    if (ca === CA.rusak) return { kode: 502, isi: { pada: now, ok: false, alasan: "DexScreener gagal saat mendeteksi chain (solana: HTTP 503 · bsc: HTTP 503) — coba lagi atau pilih chain manual", cek: null } };
    const jenis = ca === CA.nova ? "nova" : ca === CA.sebagian ? "sebagian" : ca === CA.base ? "base" : ca === CA.lama ? "lama" : null;
    if (!jenis) return { kode: 404, isi: { pada: now, ok: false, alasan: `pair tidak ditemukan untuk ${ca} (pratinjau: hanya CA contoh yang dikenal)`, cek: null } };
    const cek = cekContoh(jenis, ca, now);
    return { kode: 200, isi: { pada: cek.pada as number, ok: true, dariCache: jenis === "lama", umurDetik: jenis === "lama" ? 55 : 0, cek } };
  }
  if (p.startsWith("pantau/") && metode === "POST") return { kode: 200, isi: { pada: now, ok: false, alasan: "pratinjau: kolektor mikro tidak berjalan" } };
  if (p === "grafik") {
    const chain = q.get("chain") ?? "", ca = q.get("ca") ?? "", rentang = q.get("rentang") ?? "6h";
    if (!["solana", "bsc", "robinhood", "base", "arc"].includes(chain) || !/^[A-Za-z0-9]{32,44}$/.test(ca)) return { kode: 400, isi: { pada: now, ok: false, alasan: "chain/ca tidak valid" } };
    if (!RENTANG_MS[rentang]) return { kode: 400, isi: { pada: now, ok: false, alasan: "rentang tidak dikenal (1h|6h|24h|7d)" } };
    if (ca === CA.lama) await tunda(3_000); else await tunda(400);
    return { kode: 200, isi: grafikContoh(chain, ca, rentang, now) };
  }
  if (p === "pantauan") {
    if (skenario === "gagal") return gagal500("pantauan");
    if (!pantauanTiruan.length && skenario === "normal") pantauanTiruan.push(itemPantauanContoh("solana", CA.nova, "tunggu retest 350k", now, "NOVA", now - 5 * JAM), itemPantauanContoh("bsc", "0x7a7a000000000000000000000000000000007a7a", null, now, null, now - 2 * HARI));
    const chain = q.get("chain"), ca = q.get("ca");
    if (metode === "GET") {
      const item = skenario === "kosong" ? [] : pantauanTiruan.filter((x) => !chain || (x.chain === chain && String(x.ca).toLowerCase() === String(ca).toLowerCase()));
      return { kode: 200, isi: { pada: now, ok: true, batas: 100, n: item.length, item, kartuTerekamSejak: now - 30 * JAM, rosterGalat: null } };
    }
    if (metode === "POST") {
      let b: { chain?: string; ca?: string; catatan?: string } = {};
      try { b = JSON.parse(badan || "{}") as typeof b; } catch { return { kode: 400, isi: { pada: now, ok: false, alasan: "badan bukan JSON" } }; }
      if (!b.chain || !["solana", "bsc", "robinhood", "base", "arc"].includes(b.chain) || !/^[A-Za-z0-9]{32,44}$/.test(b.ca ?? "")) return { kode: 400, isi: { pada: now, ok: false, alasan: "chain/ca tidak valid (pratinjau)" } };
      const ada = pantauanTiruan.find((x) => x.chain === b.chain && String(x.ca).toLowerCase() === String(b.ca).toLowerCase());
      if (ada) return { kode: 200, isi: { pada: now, ok: true, sudahAda: true, item: ada } };
      const it = itemPantauanContoh(b.chain, b.ca!, b.catatan ?? null, now, b.ca === CA.nova ? "NOVA" : b.ca === CA.sebagian ? "SEBA" : null);
      pantauanTiruan.unshift(it);
      return { kode: 201, isi: { pada: now, ok: true, sudahAda: false, item: it } };
    }
    if (metode === "DELETE") {
      const i = pantauanTiruan.findIndex((x) => x.chain === chain && String(x.ca).toLowerCase() === String(ca).toLowerCase());
      if (i < 0) return { kode: 404, isi: { pada: now, ok: false, alasan: "token ini tidak ada di daftar pantauan" } };
      pantauanTiruan.splice(i, 1);
      return { kode: 200, isi: { pada: now, ok: true, dihapus: { chain, ca } } };
    }
  }
  // halaman Lainnya — bentuk minimal (kosong) supaya keadaan kosong terlihat
  const kosong: Record<string, J | J[]> = {
    keputusan: [], proposals: [], posisi: { riwayatSejak: null, terbuka: [], ditutup: [] }, varian: { riwayatSejak: null, ditutup: [], terbuka: [], live: { varianChain: {}, varianTunggu: {} } },
    live: { aktif: false, posisi: [], order: [], hariIni: null, total: null },
    wallet: { ringkas: { total: 0, terpercaya: 0, kandidat: 0, pengikut: 0, blokir: 0 }, handleBlokir: [], walletBlokir: [], traderInti: [], wallet: [], txTerbaru: [], tokenDikirim: [], verifikasi24j: [], keunggulan24j: { n: 0 }, tolakOnchain: 0 },
    "wallet/profil": { pada: now, ringkas: { total: 0, perTier: {} }, wallet: [] }, "trader/validasi": { pada: now, traderInti: [], ringkas: { total: 0, peringatan: 0, inti: 0 }, validasi: [] },
    mikro: { jam: 6, totalBaris: 0, token: [] }, "runner/kandidat": { pada: now, ringkas: { total: 0, perState: {}, perChain: {}, perTier: {} }, token: [], kandidatTerbaru: [] },
    alpha: { ringkas: { narasi: 0, perChain: {}, chainWatchlist: [], gagal: 0, chatter: 0 }, chat: [], konfluensi: [], leakme: [], meta: [], tema: [], narasi: [], callerStat: [] },
    agen: { siap: false, jumlah: 0, catatan: [] },
  };
  if (p in kosong) return { kode: 200, isi: kosong[p]! };
  return { kode: 404, isi: { ok: false, alasan: `pratinjau: rute ${metode} ${jalur} tidak ditiru` } };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
    if (url.pathname === "/kantor.html") { // 🏢 kantor pixel (13 Okt 2026)
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(path.join(path.dirname(BERKAS_HTML), "kantor.html"), "utf8"));
      return;
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(fs.readFileSync(BERKAS_HTML, "utf8"));
      return;
    }
    // Aset gambar tema neon (public/aset/ & public/aset/mt/) — produksi disajikan @fastify/static; di sini hanya nama berkas
    // .png/.webp/.svg polos (satu subfolder "mt/" opsional, tanpa ../); 5 Okt 2026: .svg untuk logo/favicon 0xAlpha
    // 🌐 kamus bahasa (5 Okt 2026): /i18n/en.json, /i18n/tr.json
    const mKamus = url.pathname.match(/^\/i18n\/(en|tr)\.json$/);
    if (mKamus) {
      const berkas = path.join(path.dirname(BERKAS_HTML), "i18n", mKamus[1] + ".json");
      if (fs.existsSync(berkas)) { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(fs.readFileSync(berkas)); return; }
    }
    const mAset = url.pathname.match(/^\/aset\/((?:mt\/)?[a-z0-9-]+\.(png|webp|svg))$/);
    if (mAset) {
      const berkas = path.join(path.dirname(BERKAS_HTML), "aset", mAset[1]!);
      if (fs.existsSync(berkas)) {
        res.writeHead(200, { "content-type": mAset[2] === "webp" ? "image/webp" : mAset[2] === "svg" ? "image/svg+xml" : "image/png", "cache-control": "no-store" });
        res.end(fs.readFileSync(berkas));
        return;
      }
    }
    // Bingkai HP: http://127.0.0.1:8790/__hp?lebar=390&tinggi=844#cek=auto:<CA> — iframe selebar HP (Chrome headless di Windows tidak bisa
    // membuat jendela < ±500 px). Hash setelah # diteruskan ke dashboard di dalam bingkai; kepala bingkai menulis apakah ada gulir horizontal.
    if (url.pathname === "/__hp") {
      const lebar = Math.max(320, Math.min(800, Number(url.searchParams.get("lebar") ?? 390) || 390));
      const tinggi = Math.max(400, Math.min(6000, Number(url.searchParams.get("tinggi") ?? 844) || 844));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(`<!doctype html><meta charset="utf-8"><title>Bingkai HP ${lebar} px</title><body style="margin:0;background:#111;color:#ccc;font:13px sans-serif">
<div id="ket" style="padding:4px 8px">bingkai ${lebar}×${tinggi} px</div>
<iframe id="f" style="width:${lebar}px;height:${tinggi}px;border:0;display:block"></iframe>
<script>const f=document.getElementById("f");f.src="/"+location.hash;
setInterval(()=>{try{const d=f.contentDocument.documentElement;document.getElementById("ket").textContent="bingkai ${lebar} px · lebar isi "+d.scrollWidth+" px"+(d.scrollWidth>d.clientWidth?" · ADA GULIR HORIZONTAL":" · tanpa gulir horizontal");}catch(e){}},1000);</script></body>`);
      return;
    }
    if (url.pathname === "/__skenario") {
      const s = url.searchParams.get("set");
      if (s === "normal" || s === "gagal" || s === "kosong") skenario = s;
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(`skenario pratinjau: ${skenario}\n`);
      return;
    }
    if (url.pathname.startsWith("/api/v2/")) {
      let badan = "";
      if (req.method === "POST") { for await (const potong of req) { badan += String(potong); if (badan.length > 10_000) break; } }
      const { kode, isi } = await jawabApi(req.method ?? "GET", url.pathname, url.searchParams, badan);
      res.writeHead(kode, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify(isi));
      return;
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("tidak ada");
  } catch (err) {
    res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
    res.end(String(err));
  }
});
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Pratinjau dashboard (DATA TIRUAN, skenario ${skenario}) di http://127.0.0.1:${PORT} — Ctrl+C untuk berhenti.`);
  console.log(`CA contoh: NOVA lengkap ${CA.nova} · sebagian ${CA.sebagian} · Base ${CA.base} · kedaluwarsa+lambat ${CA.lama} · 502 ${CA.rusak}`);
});
