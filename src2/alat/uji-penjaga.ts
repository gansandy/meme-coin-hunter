// Uji penjaga harga (14 Okt 2026): hitungPenjaga tanpa DB/jaringan.
import { hitungPenjaga } from "../belajar/penjaga.js";
let gagal = 0, lulus = 0;
const uji = (n: string, ok: boolean, info?: unknown) => { if (ok) lulus++; else { gagal++; console.log("GAGAL:", n, info ?? ""); } };
// harga = usd / j. Snapshot 1: harga 1 (puncak). 2: harga 0,4 (−60 %) — A & B beli. 3: harga 0,8 — B jual habis, A tahan.
const s = [
  { ts: 1, rows: [{ wallet: "X", j: 1000, usd: 1000 }] },
  { ts: 2, rows: [{ wallet: "X", j: 1000, usd: 400 }, { wallet: "A", j: 1000, usd: 400 }, { wallet: "B", j: 500, usd: 200 }] },
  { ts: 3, rows: [{ wallet: "X", j: 1000, usd: 800 }, { wallet: "A", j: 1000, usd: 800 }] },
];
const h = hitungPenjaga(s, new Map([["A", "ALPHA"]]));
uji("2 penjaga (A,B)", h.nPenjaga === 2, h);
uji("1 bertahan (A)", h.nBertahan === 1, h);
uji("B di luar top / sisa 0", h.penjaga.find((p) => p.wallet === "B")?.sisa === 0 && h.penjaga.find((p) => p.wallet === "B")?.diLuarTop === true);
uji("X bukan penjaga (beli di puncak)", !h.penjaga.some((p) => p.wallet === "X"));
uji("dana bertahan = 1000 × 0,8", Math.abs(h.usdBertahan - 800) < 1e-6, h.usdBertahan);
uji("sisa total 1000/1500", Math.abs((h.sisaPct ?? 0) - 66.67) < 0.1, h.sisaPct);
uji("kelas ikut", h.penjaga.find((p) => p.wallet === "A")?.kelas === "ALPHA");
const kecil = hitungPenjaga([{ ts: 1, rows: [{ wallet: "X", j: 10, usd: 10 }] }, { ts: 2, rows: [{ wallet: "X", j: 10, usd: 4 }, { wallet: "K", j: 100, usd: 40 }] }], new Map());
uji("beli < $100 bukan penjaga", kecil.nPenjaga === 0, kecil);
const satu = hitungPenjaga([{ ts: 1, rows: [{ wallet: "A", j: 1000, usd: 400 }] }], new Map(), 1);
uji("21 Okt: snapshot pertama hanya patokan (bukan penjaga)", satu.nPenjaga === 0, satu);
const puncakLama = hitungPenjaga([{ ts: 1, rows: [{ wallet: "X", j: 1000, usd: 400 }] }, { ts: 2, rows: [{ wallet: "X", j: 1000, usd: 400 }, { wallet: "A", j: 1000, usd: 400 }] }], new Map(), 1);
uji("puncak sebelum pantau dipakai (A masuk di 0,4 dgn puncak 1; X patokan)", puncakLama.nPenjaga === 1 && puncakLama.penjaga[0]?.wallet === "A", puncakLama);
console.log(`uji-penjaga: ${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
