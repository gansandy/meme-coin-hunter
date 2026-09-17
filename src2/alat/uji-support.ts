// UJI SINTETIS MODUL SUPPORT (17 Sep 2026) — jalur buatan dengan support JELAS harus terdeteksi,
// jalur acak TIDAK boleh menghasilkan zona ber-skor tinggi. Tidak menyentuh DB.
//   npx tsx src2/alat/uji-support.ts
import {
  deteksiSupport, zonaAktif, zonaBawahPada, zonaTersediaPada, type BarHarga, type TxTapeSup,
} from "../keputusan/support.js";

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

// ── 7. TIMESTAMP KETERSEDIAAN: support yang terlihat SESUDAH reversal tidak tersedia SEBELUMNYA ──────────
// (18 Sep 2026, Astra: "support yang terlihat sesudah reversal tidak boleh dipakai seolah tersedia sebelum
//  reversal. Persist zone_created_at, confirmed_at, constituent timestamps…")
{
  const p: number[] = [];
  for (let i = 0; i < 30; i++) p.push(1.60 - i * 0.02);            // tren turun panjang
  for (let i = 0; i < 26; i++) p.push(1.00 + (i % 4) * 0.006);     // dasar mendatar di 1,00
  for (let i = 0; i < 20; i++) p.push(1.02 + i * 0.03);            // REVERSAL: naik tajam dari dasar
  for (let i = 0; i < 40; i++) p.push(1.62 - i * 0.012);           // kembali menguji dasar
  const b = p.map((h, i) => bar(i, h, 900 + (h < 1.08 ? 3000 : 0)));
  const tape: TxTapeSup[] = [];
  b.forEach((x, i) => { if (x.harga < 1.08) for (let k = 0; k < 3; k++) tape.push({ ts: x.ts, wallet: `w${(i + k) % 9}`, side: "buy", usd: 350 }); });
  const pada = b[b.length - 1]!.ts;
  const h = deteksiSupport(b, tape, pada);
  const tsReversal = b[56]!.ts;                                    // bar pertama sesudah dasar mendatar

  cek("quote_at = ts bar TERAKHIR yang dipakai (bukan waktu pemanggilan)", h.tsQuote === pada, `tsQuote ${h.tsQuote} vs pada ${pada}`);
  cek("tiap zona menyimpan zone_created_at + constituent timestamps",
    h.zona.every((z) => z.tsBukti.length === z.bukti.length && (z.tsDibuat === null || z.tsDibuat === Math.min(...z.tsBukti))),
    `zona: ${h.zona.map((z) => `${z.tengah.toFixed(3)}:${z.tsBukti.length}`).join(" ")}`);
  cek("tidak ada bukti penyusun yang timestampnya SESUDAH waktu keputusan",
    h.zona.every((z) => z.tsBukti.every((t) => t <= pada)), "semua tsBukti ≤ pada");
  cek("constituent timestamps urut naik", h.zona.every((z) => z.tsBukti.every((t, i) => i === 0 || t >= z.tsBukti[i - 1]!)), "urut");

  const bawah = h.zonaBawah;
  cek("ada zona valid di bawah harga untuk diuji ketersediaannya", bawah.length > 0, `${bawah.length} zona`);
  if (bawah.length) {
    const konfirmasiTerkecil = Math.min(...bawah.map((z) => z.tsKonfirmasi ?? Infinity));
    const sebelum = zonaBawahPada(h, konfirmasiTerkecil - 1);
    cek("zona TIDAK tersedia sebelum bukti independen keduanya sah dibaca",
      sebelum.length < bawah.length && sebelum.every((z) => (z.tsKonfirmasi ?? Infinity) < konfirmasiTerkecil),
      `${bawah.length} zona pada akhir vs ${sebelum.length} zona sebelum konfirmasi pertama`);
    cek("zonaBawahPada() tidak pernah mengembalikan zona yang konfirmasinya di masa depan",
      zonaBawahPada(h, tsReversal).every((z) => (z.tsKonfirmasi ?? Infinity) <= tsReversal),
      `pada reversal: ${zonaBawahPada(h, tsReversal).length} dari ${bawah.length} zona`);
    const z0 = bawah[0]!;
    cek("zonaTersediaPada() persis pada batas konfirmasi",
      !zonaTersediaPada(z0, (z0.tsKonfirmasi ?? 0) - 1) && zonaTersediaPada(z0, z0.tsKonfirmasi ?? 0),
      `konfirmasi ${z0.tsKonfirmasi}`);
  }
}

console.log(gagal === 0 ? "\nSEMUA UJI LULUS" : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
