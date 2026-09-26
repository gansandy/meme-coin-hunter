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
