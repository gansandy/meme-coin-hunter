// UJI BACA GAMBAR BADI (27 Sep 2026) — fungsi murni labelKuning.ts & gambarBadi.ts. Tanpa jaringan.
//   npx tsx src2/alat/uji-gambar-badi.ts
import { cariKotakKuning, kuning } from "../belajar/labelKuning.js";
import { angkaLabel, teksLevelGambar, pilihUkuranFoto, slugKanal } from "../belajar/gambarBadi.js";
import { uraiLevelBadi } from "../dagang/bdy.js";

let lulus = 0, gagal = 0;
function uji(nama: string, ok: boolean, detail?: unknown) {
  if (ok) { lulus++; console.log(`  ✓ ${nama}`); } else { gagal++; console.log(`  ✗ ${nama}`, detail === undefined ? "" : JSON.stringify(detail)); }
}
// kanvas sintetis 400×200 gelap; label kuning 40×16 di sumbu kanan (y 90–105); garis kuning tipis 2 px melintang; label merah
const W = 400, H = 200, K = 3;
const buf = Buffer.alloc(W * H * K, 20);
const isi = (x0: number, y0: number, w: number, h: number, rgb: [number, number, number]) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = (y * W + x) * K; buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; } };
isi(0, 97, W, 2, [255, 235, 59]);        // garis kuning tipis melintang
isi(358, 90, 40, 16, [255, 235, 59]);    // label kuning di sumbu kanan
isi(358, 40, 40, 16, [242, 54, 69]);     // label merah (harga sekarang)
isi(360, 150, 30, 45, [255, 210, 0]);    // blok kuning tinggi (gambar, bukan label)
const k = cariKotakKuning(buf, W, H, K);
uji("kuning(): kuning TradingView ya, merah/putih tidak", kuning(255, 235, 59) && !kuning(242, 54, 69) && !kuning(255, 255, 255));
uji("tepat satu label kuning terdeteksi (garis tipis, label merah, blok tinggi ditolak)", k.length === 1 && k[0]!.y === 90 && k[0]!.h === 16 && k[0]!.x + k[0]!.w === 398, k); // lebar boleh menyambung ke ujung garis kuning (seperti chart asli)
uji("angkaLabel: '15K' → 15000; '$1.2M' → 1,2 jt; '300,5k' → 300500; 'hello' → null",
  angkaLabel("15K") === 15_000 && angkaLabel("$1.2M") === 1_200_000 && angkaLabel("300,5k") === 300_500 && angkaLabel("hello") === null);
uji("angkaLabel: bacaan model '15k.' tetap 15000", angkaLabel("15k.") === 15_000);
uji("teksLevelGambar satu level → dibaca uraiLevelBadi sebagai 15k", uraiLevelBadi(teksLevelGambar([15_000])!)?.atas === 15_000);
const dua = uraiLevelBadi(teksLevelGambar([300_000, 400_000])!);
uji("teksLevelGambar dua label → rentang 300k–400k", dua?.bawah === 300_000 && dua?.atas === 400_000, dua);
uji("teksLevelGambar kosong → null", teksLevelGambar([]) === null);
uji("caption kilas balik + label gambar ('Kalau masuk di 15k udah 2X' + label) → bukan level", uraiLevelBadi(`Kalau masuk di 15k udah 2X ${teksLevelGambar([15_000])}`) === null);
uji("pilihUkuranFoto: terbesar ≤1280", pilihUkuranFoto([{ className: "PhotoSize", w: 320, h: 200, type: "m" }, { className: "PhotoSizeProgressive", w: 1280, h: 720, type: "y" }, { className: "PhotoSize", w: 2560, h: 1440, type: "w" }])?.type === "y");
uji("slugKanal: 'CA grade A' → ca-grade-a", slugKanal("CA grade A") === "ca-grade-a" && slugKanal("TOKEN HOT DI X") === "token-hot-di-x");
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
