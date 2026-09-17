// UJI SINTETIS MODUL SUPPORT (17 Sep 2026) — jalur buatan dengan support JELAS harus terdeteksi,
// jalur acak TIDAK boleh menghasilkan zona ber-skor tinggi. Tidak menyentuh DB.
//   npx tsx src2/alat/uji-support.ts
import { deteksiSupport, zonaAktif, type BarHarga, type TxTapeSup } from "../keputusan/support.js";

const T0 = Date.UTC(2026, 8, 1, 0, 0, 0);
const bar = (i: number, harga: number, vol = 1000): BarHarga => ({ ts: T0 + i * 60e3, harga, vol });

let gagal = 0;
const cek = (nama: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "✅" : "❌"} ${nama} — ${detail}`);
  if (!ok) gagal++;
};

// ── 1. support jelas: tiga kali memantul di 1,00 lalu naik ───────────────────────────────
{
  const p: number[] = [];
  const kaki = (dasar: number, puncak: number, n: number) => {
    for (let i = 0; i < n; i++) p.push(dasar + ((puncak - dasar) * i) / n);
    for (let i = 0; i < n; i++) p.push(puncak - ((puncak - dasar) * i) / n);
  };
  p.push(1.30, 1.25, 1.18, 1.10, 1.04);
  kaki(1.0, 1.22, 12); kaki(1.01, 1.26, 12); kaki(1.0, 1.20, 12);
  p.push(1.0, 1.02, 1.05, 1.03);
  const b = p.map((h, i) => bar(i, h, 800 + (h < 1.05 ? 2500 : 0)));
  const tape: TxTapeSup[] = [];
  b.forEach((x, i) => { if (x.harga < 1.05) for (let k = 0; k < 3; k++) tape.push({ ts: x.ts, wallet: `w${(i + k) % 7}`, side: "buy", usd: 400 }); });
  const h = deteksiSupport(b, tape, b[b.length - 1]!.ts);
  const z = h.zona.filter((q) => q.valid && Math.abs(q.tengah - 1.0) / 1.0 < 0.06);
  cek("support jelas 1,00 terdeteksi & valid", z.length > 0 && (z[0]?.skor ?? 0) >= 40,
    `zona valid dekat 1,00: ${z.length}, skor ${z[0]?.skor ?? "—"}, komponen [${z[0]?.komponen.join(",") ?? ""}], struktur ${h.struktur}`);
  cek("zonaAktif() menemukan zona saat harga kembali ke sana", zonaAktif(h, 40) !== null,
    `zonaAktif = ${zonaAktif(h, 40)?.skor ?? "null"} (harga ${h.harga})`);
}

// ── 2. jalur acak: tidak boleh ada zona valid ber-skor tinggi ────────────────────────────
{
  let seed = 42;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const skorTinggi: number[] = [];
  for (let r = 0; r < 20; r++) {
    let h0 = 1;
    const b: BarHarga[] = [];
    for (let i = 0; i < 120; i++) { h0 *= 1 + (rnd() - 0.5) * 0.06; b.push(bar(i, h0, 500 + rnd() * 1000)); }
    const h = deteksiSupport(b, [], b[b.length - 1]!.ts);
    const t = h.zona.filter((q) => q.valid && q.skor >= 70).length;
    skorTinggi.push(t);
  }
  const rata = skorTinggi.reduce((a, b2) => a + b2, 0) / skorTinggi.length;
  cek("jalur acak jarang melahirkan zona skor ≥ 70", rata <= 1.0, `rata-rata ${rata.toFixed(2)} zona skor ≥ 70 per jalur acak (20 jalur)`);
}

// ── 3. previous resistance → support ────────────────────────────────────────────────────
{
  const p: number[] = [];
  for (let i = 0; i < 15; i++) p.push(0.80 + i * 0.0133);          // naik ke 1,00
  for (let i = 0; i < 10; i++) p.push(1.00 - i * 0.012);           // ditolak, turun
  for (let i = 0; i < 12; i++) p.push(0.88 + i * 0.0183);          // naik menembus 1,00 → 1,10
  for (let i = 0; i < 10; i++) p.push(1.10 - i * 0.010);           // kembali menguji 1,00
  const b = p.map((h, i) => bar(i, h));
  const h = deteksiSupport(b, [], b[b.length - 1]!.ts);
  const ada = h.zona.some((q) => q.komponen.includes("resistJadiSup") && Math.abs(q.tengah - 1.0) < 0.05);
  cek("resistensi lama jadi support terdeteksi", ada, `zona: ${h.zona.map((q) => `${q.tengah.toFixed(3)}(${q.skor})[${q.komponen.join(",")}]`).join(" ")}`);
}

// ── 4. konsolidasi sebelum impuls ───────────────────────────────────────────────────────
{
  const p: number[] = [];
  for (let i = 0; i < 20; i++) p.push(1.00 + (i % 3) * 0.004);     // datar
  for (let i = 0; i < 8; i++) p.push(1.01 + i * 0.09);             // impuls +72 % (≥ 25 % dalam 5 bar)
  for (let i = 0; i < 12; i++) p.push(1.73 - i * 0.055);           // koreksi kembali
  const b = p.map((h, i) => bar(i, h));
  const h = deteksiSupport(b, [], b[b.length - 1]!.ts);
  const ada = h.zona.some((q) => q.komponen.includes("konsolidasi"));
  cek("basis konsolidasi sebelum impuls terdeteksi", ada, `zona: ${h.zona.map((q) => `${q.tengah.toFixed(3)}(${q.skor})[${q.komponen.join(",")}]`).join(" ")}`);
}

// ── 5. tanpa tape: komponen berbasis tape dilaporkan tak tersedia ───────────────────────
{
  const b = Array.from({ length: 60 }, (_, i) => ({ ts: T0 + i * 60e3, harga: 1 + Math.sin(i / 5) * 0.05 }));
  const h = deteksiSupport(b, [], b[b.length - 1]!.ts);
  cek("komponen tanpa data dilaporkan jujur", h.komponenTakTersedia.includes("klasterBeli") && h.komponenTakTersedia.includes("tekananBeli") && h.komponenTakTersedia.includes("volumeNode"),
    `takTersedia: [${h.komponenTakTersedia.join(",")}]`);
}

// ── 6. tanpa look-ahead: zona pada waktu t tidak berubah bila bar sesudah t ditambahkan ──
{
  const p = Array.from({ length: 140 }, (_, i) => 1 + Math.sin(i / 7) * 0.08 + i * 0.001);
  const b = p.map((h, i) => bar(i, h));
  const pada = b[80]!.ts;
  const a = deteksiSupport(b.slice(0, 81), [], pada);
  const c = deteksiSupport(b, [], pada);
  const sama = JSON.stringify(a.zona.map((z) => [z.tengah.toFixed(8), z.skor])) === JSON.stringify(c.zona.map((z) => [z.tengah.toFixed(8), z.skor]));
  cek("tanpa look-ahead (bar masa depan tidak mengubah hasil)", sama, sama ? "identik" : `beda: ${a.zona.length} vs ${c.zona.length} zona`);
}

console.log(gagal === 0 ? "\nSEMUA UJI LULUS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
