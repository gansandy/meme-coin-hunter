// UJI BACA GAMBAR BADI (27 Sep 2026) — fungsi murni labelKuning.ts & gambarBadi.ts. Tanpa jaringan.
//   npx tsx src2/alat/uji-gambar-badi.ts
import { cariKotakKuning, kuning, cariKotakZona, olive, skalaSumbu } from "../belajar/labelKuning.js";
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
uji("tepat satu label kuning terdeteksi (garis tipis, label merah, blok tinggi ditolak)", k.length === 1 && k[0]!.y === 90 && k[0]!.h === 16 && k[0]!.x + k[0]!.w === W, k); // lebar boleh menyambung ke ujung garis kuning (seperti chart asli)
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
// kotak zona olive (DIABLO 22 Sep: RGB 64,61,28 di latar 16,17,21)
uji("olive(): isi kotak zona ya; latar gelap, kuning label, abu-abu tidak", olive(64, 61, 28) && !olive(16, 17, 21) && !olive(255, 235, 59) && !olive(120, 120, 120));
const W2 = 600, H2 = 300, buf2 = Buffer.alloc(W2 * H2 * K, 18);
for (let y = 140; y < 160; y++) for (let x = 100; x < 500; x++) { const i = (y * W2 + x) * K; buf2[i] = 64; buf2[i + 1] = 61; buf2[i + 2] = 28; }
const z = cariKotakZona(buf2, W2, H2, K);
uji("kotak zona 20 px terdeteksi y 140–159", z.length === 1 && z[0]!.yAtas === 140 && z[0]!.yBawah === 159, z);
const sk = skalaSumbu([{ y: 56, v: 450e3 }, { y: 102, v: 400e3 }, { y: 194, v: 300e3 }, { y: 286, v: 200e3 }]);
uji("skalaSumbu linear: y 278 ≈ 208,7k, y 297 ≈ 188k (DIABLO)", !!sk && Math.abs(sk.a + sk.b * 278 - 208_696) < 50 && Math.abs(sk.a + sk.b * 297 - 188_043) < 50, sk);
uji("skalaSumbu: label tak konsisten (salah baca 40K) → null", skalaSumbu([{ y: 56, v: 450e3 }, { y: 102, v: 400e3 }, { y: 194, v: 40e3 }, { y: 286, v: 200e3 }]) === null);
uji("skalaSumbu: < 3 label → null", skalaSumbu([{ y: 56, v: 450e3 }, { y: 102, v: 400e3 }]) === null);
console.log(`${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
