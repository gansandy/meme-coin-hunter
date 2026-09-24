// FIXTURE RUNNER-DIP (24 Sep 2026): sumber sinyal call pertama MC $1–20 jt (buku_call) + langkah arm r70/r80/rk — DB in-memory, tanpa jaringan.
//   npx tsx src2/alat/uji-runner-dip.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import { catatSinyalRunnerTick, langkahRunner, dipKertasTick, type DepsDip, type LilinD, type KeadaanD } from "../belajar/dipKonfluensi.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const baru = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = 1_790_000_000_000;
let msg = 0;
const call = (d: Database.Database, ca: string, pada: number, mc: number, chain = "solana") =>
  d.prepare("INSERT INTO buku_call (sumber, msg_id, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis) VALUES ('uji', ?, 'kol', 'manusia', 'call', ?, ?, ?, ?, 'mcap')").run(++msg, chain, ca, pada, mc);
const depsR = (umurHari: Record<string, number>, tag: Record<string, string[]> = {}) => ({
  umurTokenDtk: async (ca: string) => (umurHari[ca] === undefined ? null : Math.floor(T / 1000) - umurHari[ca]! * 86_400),
  tagJupiter: async (ca: string) => tag[ca] ?? [],
});
const baris = (d: Database.Database, arm: string, ca: string) => d.prepare("SELECT * FROM dip_kertas WHERE arm = ? AND ca = ?").get(arm, ca) as Record<string, number | string | null> | undefined;

console.log("== sumber sinyal ==");
{
  const d = baru();
  call(d, "LAMA", T - 86_400_000, 2_000_000); // sebelum kursor
  uji("tick pertama hanya memasang kursor", (await catatSinyalRunnerTick(T, depsR({}))) === 0);
  call(d, "BARU", T + 1000, 1_500_000);
  call(d, "BARU", T + 2000, 3_000_000);          // call ≥ $1 jt kedua → bukan sinyal baru
  call(d, "LAMA", T + 3000, 2_500_000);          // sudah pernah ≥ $1 jt sebelum kursor → bukan sinyal
  call(d, "KECIL", T + 4000, 400_000);           // di bawah $1 jt
  call(d, "BESAR", T + 5000, 45_000_000);        // di atas $20 jt
  call(d, "TUA", T + 6000, 1_200_000);
  call(d, "SAHAM", T + 7000, 1_300_000);
  call(d, "0xabc", T + 8000, 1_300_000, "bsc");
  const n = await catatSinyalRunnerTick(T + 10_000, depsR({ BARU: 2, TUA: 40, SAHAM: 1 }, { SAHAM: ["xstocks"] }));
  uji("3 sinyal: BARU (pantau), TUA & SAHAM (dikecualikan)", n === 3, n);
  uji("BARU → r70/r80/rk pantau, mc_sinyal = MC call pertama", ["r70", "r80", "rk"].every((a) => baris(d, a, "BARU")?.status === "pantau") && baris(d, "r80", "BARU")?.mc_sinyal === 1_500_000, baris(d, "r80", "BARU"));
  uji("TUA dikecualikan (umur 40 hari)", String(baris(d, "r70", "TUA")?.alasan_status).includes("umur token"), baris(d, "r70", "TUA"));
  uji("SAHAM dikecualikan (tag xstocks)", String(baris(d, "r70", "SAHAM")?.alasan_status).includes("xstocks"), baris(d, "r70", "SAHAM"));
  uji("LAMA, KECIL, BESAR, EVM tidak dicatat", !baris(d, "r70", "LAMA") && !baris(d, "r70", "KECIL") && !baris(d, "r70", "BESAR") && !baris(d, "r70", "0xabc"));
  uji("tick ulang tidak menggandakan", (await catatSinyalRunnerTick(T + 20_000, depsR({ BARU: 2 }))) === 0);
}

console.log("== langkah arm ==");
const t0 = 1_790_000_000;
const lil = (closes: number[], highs?: number[]): LilinD[] => closes.map((c, i) => ({ ts: t0 + 120 + 900 * i, open: c, high: highs?.[i] ?? c, low: c, close: c }));
const kosong: KeadaanD = { puncak: null, masukTs: null, hargaMasuk: null, keluarTs: null, hargaKeluar: null, alasan: null, terakhir: null };
{
  // puncak 10 (high), lalu close turun ke 2,9 (≤ 30 % → r70 masuk), 1,9 (≤ 20 % → r80 masuk)
  const L = lil([5, 8, 9, 2.9, 1.9], [5, 8, 10, 2.9, 1.9]);
  const r70 = langkahRunner("r70", kosong, L, t0);
  uji("r70 masuk di close 2,9 (≤ 0,3 × puncak 10)", r70.peristiwa === "masuk" && Math.abs(r70.pemicuMasuk! - 2.9 * 1.02) < 1e-9, r70);
  const r80 = langkahRunner("r80", kosong, L, t0);
  uji("r80 menunggu sampai close 1,9 (≤ 0,2 × 10)", r80.peristiwa === "masuk" && Math.abs(r80.pemicuMasuk! - 1.9 * 1.02) < 1e-9, r80);
  const rk = langkahRunner("rk", kosong, L, t0);
  uji("rk masuk di lilin pertama", rk.peristiwa === "masuk" && Math.abs(rk.pemicuMasuk! - 5 * 1.02) < 1e-9, rk);
  const lanjut = langkahRunner("r80", { ...r80, peristiwa: undefined } as unknown as KeadaanD, [...L, { ts: t0 + 120 + 900 * 5, open: 3, high: 3, low: 3, close: 3 }], t0);
  uji("r80 keluar saat close ≥ 1,5 × masuk", lanjut.peristiwa === "keluar" && lanjut.alasan === "tp", lanjut);
}

console.log("== tick: arm runner diproses mesin yang sama ==");
{
  const d = baru();
  d.prepare("INSERT INTO dip_kertas (arm, ca, chain, pada, handle, mc_sinyal, status) VALUES ('r80', 'CAR', 'solana', ?, 'kol', 2000000, 'pantau')").run(t0 * 1000);
  const L = lil([5, 8, 9, 1.9], [5, 8, 10, 1.9]);
  const deps: DepsDip = {
    lilin: async (_ca, res, a, b) => (res === "15m" ? L.filter((c) => c.ts * 1000 >= a && c.ts * 1000 <= b) : L.filter((c) => c.ts * 1000 >= a && c.ts * 1000 <= b && c.ts < t0 + 3600)),
    qMasuk: async () => ({ harga: 2, raw: "1000", gagal: null }),
    qKeluar: async () => ({ harga: 3, gagal: null }),
  };
  await dipKertasTick((t0 + 120 + 900 * 4 + 900) * 1000, 12, deps);
  const r = baris(d, "r80", "CAR");
  uji("r80 aktif dengan harga quote 2 setelah close ≤ 20 % puncak", r?.status === "aktif" && r?.harga_masuk === 2, r);
}

_pakaiDbUntukUji(null);
console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
