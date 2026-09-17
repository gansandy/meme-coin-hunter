// Uji KLAN ELIT (varian KE, 17 Sep 2026) — TANPA jaringan, TANPA menyentuh DB produksi.
//   npx tsx src2/alat/uji-klan-elit.ts
//
// Yang diuji (semuanya fungsi murni `deteksiKonfluensi`, tanpa DB):
//   1. k anggota berbeda dalam jendela → tepat SATU pemicu, pada beli anggota ke-k;
//   2. beli berulang oleh handle yang sama TIDAK dihitung dua kali (satu orang = satu suara);
//   3. jendela dihormati: beli ke-k di luar W menit → tidak memicu;
//   4. handle di luar daftar pantau diabaikan;
//   5. token terlalu tua (> umurMaksJam) dibuang;
//   6. urutan & jeda antar anggota benar (siapa pertama, +berapa detik);
//   7. event `sell` tidak pernah memicu;
//   8. satu pemicu per token walau anggota ke-(k+1) menyusul.
import { deteksiKonfluensi, type EventKlan } from "../belajar/klanElit.js";

let gagal = 0;
function harap(kondisi: boolean, pesan: string): void {
  console.log(`  ${kondisi ? "OK  " : "GAGAL"} ${pesan}`);
  if (!kondisi) gagal++;
}

const T = Date.UTC(2026, 8, 17, 6, 0, 0);       // patokan waktu tetap agar uji deterministik
const LAHIR = T - 3600e3;                        // token lahir 1 jam sebelum patokan
const CA = "0xaaaabbbbccccddddeeeeffff0000111122223333";
const PANTAU = new Set(["rowdy", "unipcs", "smokey0x", "mev"]);

function e(handle: string, menit: number, opsi?: Partial<EventKlan>): EventKlan {
  return {
    handle, chain: "robinhood", ca: CA, tipe: "buy", usd: 1000, mcap: 250_000, harga: 0.00025,
    ts: T + menit * 60e3, symbol: "UJI", sisaUsd: null, tutup: null, lahir: LAHIR, sumber: "uji",
    ...opsi,
  };
}

// ── 1 & 6: k = 3 dalam W = 60 mnt ──
{
  const ev = [e("rowdy", 0), e("unipcs", 5), e("smokey0x", 12)];
  const k = deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3);
  harap(k.length === 1, `k=3 W=60: tepat 1 pemicu (dapat ${k.length})`);
  harap(k[0]?.tPicu === T + 12 * 60e3, "pemicu = waktu beli anggota KE-3, bukan yang pertama");
  harap(k[0]?.urutan.map((u) => u.handle).join(",") === "rowdy,unipcs,smokey0x", "urutan anggota terjaga (siapa pertama)");
  harap(Math.round(((k[0]?.urutan[2]?.ts ?? 0) - (k[0]?.urutan[0]?.ts ?? 0)) / 1000) === 720, "jeda anggota ke-3 dari yang pertama = 720 dtk");
  harap(k[0]?.umurJam !== null && Math.abs((k[0]!.umurJam ?? 0) - 1.2) < 0.01, `umur token saat pemicu ≈ 1,2 j (dapat ${k[0]?.umurJam?.toFixed(2)})`);
}

// ── 2: beli berulang satu handle tidak menambah hitungan ──
{
  const ev = [e("rowdy", 0), e("rowdy", 2), e("rowdy", 4), e("unipcs", 6)];
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3).length === 0, "rowdy beli 3× + unipcs 1× → BUKAN konfluensi k=3");
  harap(deteksiKonfluensi(ev, PANTAU, 2, 60, 48, T + 3600e3).length === 1, "…tetapi k=2 memicu (2 handle berbeda)");
}

// ── 3: jendela dihormati ──
{
  const ev = [e("rowdy", 0), e("unipcs", 5), e("smokey0x", 200)];
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 4 * 3600e3).length === 0, "anggota ke-3 datang 200 mnt kemudian → tidak memicu W=60");
  harap(deteksiKonfluensi(ev, PANTAU, 3, 240, 48, T + 5 * 3600e3).length === 1, "…memicu bila W=240 mnt");
}

// ── 4: handle di luar daftar pantau diabaikan ──
{
  const ev = [e("rowdy", 0), e("orangasing", 3), e("orangasing2", 6)];
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3).length === 0, "2 dari 3 pembeli bukan anggota → tidak memicu");
}

// ── 5: token terlalu tua dibuang ──
{
  const tua = { lahir: T - 80 * 3600e3 };
  const ev = [e("rowdy", 0, tua), e("unipcs", 5, tua), e("smokey0x", 12, tua)];
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3).length === 0, "umur token 80 j > 48 j → dibuang");
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 96, T + 3600e3).length === 1, "…lolos bila umurMaks 96 j");
}

// ── 7: sell tidak memicu ──
{
  const ev = [e("rowdy", 0), e("unipcs", 5, { tipe: "sell" }), e("smokey0x", 8, { tipe: "sell" })];
  harap(deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3).length === 0, "dua event sell tidak ikut dihitung sebagai beli");
}

// ── 8: satu pemicu per token ──
{
  const ev = [e("rowdy", 0), e("unipcs", 5), e("smokey0x", 12), e("mev", 20)];
  const k = deteksiKonfluensi(ev, PANTAU, 3, 60, 48, T + 3600e3);
  harap(k.length === 1, `anggota ke-4 menyusul → tetap 1 pemicu (dapat ${k.length})`);
  harap(k[0]?.urutan.length === 3, "pemicu membawa tepat k=3 anggota");
}

// ── 9: dua token berbeda → dua pemicu terpisah ──
{
  const CA2 = "0x9999888877776666555544443333222211110000";
  const ev = [
    e("rowdy", 0), e("unipcs", 5),
    e("rowdy", 1, { ca: CA2 }), e("smokey0x", 3, { ca: CA2 }),
  ];
  const k = deteksiKonfluensi(ev, PANTAU, 2, 60, 48, T + 3600e3);
  harap(k.length === 2, `dua token → dua pemicu (dapat ${k.length})`);
  harap(k[0]!.tPicu <= k[1]!.tPicu, "hasil urut menurut waktu pemicu");
}

console.log(gagal === 0 ? "\n✅ SEMUA UJI KLAN ELIT LULUS" : `\n❌ ${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
