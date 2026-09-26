// LABEL KUNING CHART (27 Sep 2026, boss: "harus bisa baca gambar coi"). Badidoyo menandai level entri di chart TradingView/padre
// dengan garis/label KUNING di sumbu harga kanan (contoh MIC 25 Sep: label "15K"). Model vision gratis (llama-3.2-11b) sering salah
// membaca seluruh chart (label merah ikut disebut, kartu PnL disebut chart) → bagian yang menentukan uang dibuat DETERMINISTIK:
// piksel kuning di pita kanan gambar → kotak label → potongan diperbesar; model hanya membaca teks di potongan kecil itu.
import sharp from "sharp";

export interface KotakKuning { x: number; y: number; w: number; h: number }

/** FUNGSI MURNI: piksel RGB kuning khas label TradingView (kuning terang, biru rendah). */
export function kuning(r: number, g: number, b: number): boolean { return r >= 200 && g >= 170 && b <= 110 && r - b >= 120 && g - b >= 90; }

/**
 * FUNGSI MURNI atas buffer RGB mentah: kotak label kuning di pita kanan (lebarPita × lebar gambar). Label = baris-baris berurutan
 * yang tiap barisnya punya ≥ minPiksel piksel kuning di pita, tinggi 8–30 px, pipih & padat (garis tipis 1–3 px dan gambar kuning besar bukan label).
 */
export function cariKotakKuning(data: Buffer | Uint8Array, lebar: number, tinggi: number, kanal: number, o: { lebarPita?: number; minPiksel?: number } = {}): KotakKuning[] {
  const x0 = Math.floor(lebar * (1 - (o.lebarPita ?? 0.12))), minP = o.minPiksel ?? 12;
  const baris: Array<{ n: number; kiri: number; kanan: number }> = [];
  for (let y = 0; y < tinggi; y++) {
    let n = 0, kiri = lebar, kanan = -1;
    for (let x = x0; x < lebar; x++) {
      const i = (y * lebar + x) * kanal;
      if (kuning(data[i]!, data[i + 1]!, data[i + 2]!)) { n++; if (x < kiri) kiri = x; if (x > kanan) kanan = x; }
    }
    baris.push({ n, kiri, kanan });
  }
  const out: KotakKuning[] = [];
  for (let y = 0; y < tinggi; y++) {
    if (baris[y]!.n < minP) continue;
    let y2 = y, kiri = baris[y]!.kiri, kanan = baris[y]!.kanan;
    while (y2 + 1 < tinggi && baris[y2 + 1]!.n >= minP) { y2++; kiri = Math.min(kiri, baris[y2]!.kiri); kanan = Math.max(kanan, baris[y2]!.kanan); }
    const h = y2 - y + 1;
    const w = kanan - kiri + 1;
    let isi = 0; for (let yy = y; yy <= y2; yy++) isi += baris[yy]!.n;
    // label sumbu: pipih (tinggi 8–30 px, lebar ≥ 1,6 × tinggi) dan padat kuning (≥ 55 % luas) — gambar kartun/latar kuning ditolak
    if (h >= 8 && h <= 30 && w >= 1.6 * h && isi / (w * h) >= 0.55) out.push({ x: kiri, y, w, h });
    y = y2;
  }
  return out;
}

/** Berkas gambar → potongan PNG (diperbesar 4×, tepi 2 px) tiap label kuning di sumbu kanan. */
export async function potongLabelKuning(berkas: string | Buffer): Promise<Array<{ kotak: KotakKuning; png: Buffer }>> {
  const { data, info } = await sharp(berkas).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const kotak = cariKotakKuning(data, info.width, info.height, info.channels).slice(0, 4);
  const out: Array<{ kotak: KotakKuning; png: Buffer }> = [];
  for (const k of kotak) {
    const left = Math.max(0, k.x - 2), top = Math.max(0, k.y - 2);
    const width = Math.min(info.width - left, k.w + 4), height = Math.min(info.height - top, k.h + 4);
    const png = await sharp(berkas).extract({ left, top, width, height }).resize({ width: width * 4, kernel: "nearest" }).png().toBuffer();
    out.push({ kotak: k, png });
  }
  return out;
}

// ── KOTAK ZONA (27 Sep 2026): Badidoyo menandai area entri dengan KOTAK kuning transparan (olive ±RGB 64,61,28 di latar gelap
// ±16,17,21) TANPA label angka (contoh DIABLO 22 Sep: kotak 185k–210k = teks "Area entri 185k-210k"). Tepi kotak → harga lewat
// label skala sumbu kanan (linear TradingView): baris teks sumbu dicari dari piksel terang, angkanya dibaca model per potongan.

/** FUNGSI MURNI: piksel isi kotak zona olive/kuning transparan di latar gelap. */
export function olive(r: number, g: number, b: number): boolean {
  return r >= 40 && r <= 130 && g >= 38 && g <= 125 && Math.abs(r - g) <= 14 && r - b >= 22 && b <= 70;
}

/** FUNGSI MURNI: kotak zona = baris berurutan dengan ≥ minLebar piksel olive di area chart (5 %–92 % lebar), tinggi 5–150 px. */
export function cariKotakZona(data: Buffer | Uint8Array, lebar: number, tinggi: number, kanal: number, o: { minLebar?: number } = {}): Array<{ yAtas: number; yBawah: number; lebar: number }> {
  const x0 = Math.floor(lebar * 0.05), x1 = Math.floor(lebar * 0.92), minL = o.minLebar ?? Math.max(60, Math.floor(lebar * 0.12));
  const n: number[] = [];
  for (let y = 0; y < tinggi; y++) {
    let c = 0;
    for (let x = x0; x < x1; x++) { const i = (y * lebar + x) * kanal; if (olive(data[i]!, data[i + 1]!, data[i + 2]!)) c++; }
    n.push(c);
  }
  const out: Array<{ yAtas: number; yBawah: number; lebar: number }> = [];
  for (let y = 0; y < tinggi; y++) {
    if (n[y]! < minL) continue;
    let y2 = y, maks = n[y]!;
    while (y2 + 1 < tinggi && n[y2 + 1]! >= minL * 0.6) { y2++; maks = Math.max(maks, n[y2]!); }
    if (y2 - y + 1 >= 5 && y2 - y + 1 <= 150) out.push({ yAtas: y, yBawah: y2, lebar: maks });
    y = y2;
  }
  return out.sort((a, b) => b.lebar - a.lebar).slice(0, 2);
}

/** FUNGSI MURNI: baris teks label skala di pita sumbu kanan (≥ 94 % lebar): teks terang (R,G,B > 150) di LATAR GELAP (label
 *  berlatar warna — harga sekarang merah/hijau, volume — dilewati). Tinggi 6–16 px. */
export function barisLabelSumbu(data: Buffer | Uint8Array, lebar: number, tinggi: number, kanal: number): Array<{ y0: number; y1: number; x0: number }> {
  const x0 = Math.floor(lebar * 0.935);
  const terang: number[] = [], warna: number[] = [];
  for (let y = 0; y < tinggi; y++) {
    let t = 0, w = 0;
    for (let x = x0; x < lebar; x++) {
      const i = (y * lebar + x) * kanal, r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
      if (r > 150 && g > 150 && b > 150) t++;
      else if (Math.max(r, g, b) - Math.min(r, g, b) > 60 && Math.max(r, g, b) > 90) w++; // latar berwarna
    }
    terang.push(t); warna.push(w);
  }
  const out: Array<{ y0: number; y1: number; x0: number }> = [];
  for (let y = 0; y < tinggi; y++) {
    if (!terang[y]) continue;
    let y2 = y, wSum = warna[y]!;
    while (y2 + 1 < tinggi && terang[y2 + 1]! > 0) { y2++; wSum += warna[y2]!; }
    const h = y2 - y + 1;
    if (h >= 6 && h <= 16 && wSum / h < 5) out.push({ y0: y, y1: y2, x0 });
    y = y2;
  }
  return out;
}

/** FUNGSI MURNI: regresi linear y → nilai dari titik label; null bila < 3 titik atau galat relatif > 4 % (bacaan tak konsisten). */
export function skalaSumbu(titik: Array<{ y: number; v: number }>): { a: number; b: number } | null {
  if (titik.length < 3) return null;
  const n = titik.length, my = titik.reduce((s, t) => s + t.y, 0) / n, mv = titik.reduce((s, t) => s + t.v, 0) / n;
  const sxy = titik.reduce((s, t) => s + (t.y - my) * (t.v - mv), 0), sxx = titik.reduce((s, t) => s + (t.y - my) ** 2, 0);
  if (sxx === 0) return null;
  const b = sxy / sxx, a = mv - b * my;
  if (b >= 0) return null; // harga naik ke atas: y bertambah → nilai turun
  const rentang = Math.max(...titik.map((t) => t.v)) - Math.min(...titik.map((t) => t.v));
  if (titik.some((t) => Math.abs(a + b * t.y - t.v) > 0.04 * rentang)) return null;
  return { a, b };
}

/** Potongan PNG label sumbu (diperbesar 4×) + kotak zona dari berkas gambar. */
export async function potongZonaDanSumbu(berkas: string | Buffer): Promise<{ zona: Array<{ yAtas: number; yBawah: number }>; label: Array<{ yTengah: number; png: Buffer }> }> {
  const { data, info } = await sharp(berkas).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const zona = cariKotakZona(data, info.width, info.height, info.channels);
  if (!zona.length) return { zona: [], label: [] };
  const baris = barisLabelSumbu(data, info.width, info.height, info.channels);
  // ≤ 6 label terdekat ke tengah kotak zona pertama (hemat panggilan model)
  const tengah = (zona[0]!.yAtas + zona[0]!.yBawah) / 2;
  const pilih = [...baris].sort((p, q) => Math.abs((p.y0 + p.y1) / 2 - tengah) - Math.abs((q.y0 + q.y1) / 2 - tengah)).slice(0, 6);
  const label: Array<{ yTengah: number; png: Buffer }> = [];
  for (const l of pilih) {
    const top = Math.max(0, l.y0 - 3), height = Math.min(info.height - top, l.y1 - l.y0 + 7), width = info.width - l.x0;
    const png = await sharp(berkas).extract({ left: l.x0, top, width, height }).resize({ width: width * 4, kernel: "nearest" }).png().toBuffer();
    label.push({ yTengah: (l.y0 + l.y1) / 2, png });
  }
  return { zona: zona.map(({ yAtas, yBawah }) => ({ yAtas, yBawah })), label };
}
