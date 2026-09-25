// Uji pendeteksi zona S/R (src2/belajar/zonaSr.ts) dengan lilin SINTETIS — tanpa jaringan, tanpa DB.
//   npx tsx src2/alat/uji-zona-sr.ts
import { resistanceDiAtas, supportDiBawah, titikSwing, zonaSr, type LilinSr, type ZonaSr } from "../belajar/zonaSr.js";

let gagal = 0;
function harap(ok: boolean, pesan: string): void { console.log(`  ${ok ? "OK " : "GAGAL"} ${pesan}`); if (!ok) gagal++; }

/** Lilin dari titik-titik jalur (interpolasi geometrik), ekor ±1 %. */
function jalur(titik: Array<[number, number]>): LilinSr[] {
  const out: LilinSr[] = [];
  let prev = titik[0]![1];
  for (let s = 1; s < titik.length; s++) {
    const [n, target] = titik[s]!;
    const awal = prev;
    for (let i = 1; i <= n; i++) {
      const c = awal * Math.pow(target / awal, i / n);
      const o = prev;
      out.push({ t: out.length, o, c, h: Math.max(o, c) * 1.01, l: Math.min(o, c) * 0.99 });
      prev = c;
    }
  }
  return out;
}
const dekat = (z: ZonaSr, harga: number, tol = 0.06) => z.lo <= harga * (1 + tol) && z.hi >= harga * (1 - tol);
const cari = (zs: ZonaSr[], harga: number) => zs.find((z) => dekat(z, harga));

// ---------------------------------------------------------------------------
console.log("[1] fractal: swing baru sah setelah `sayap` lilin sesudahnya tutup");
{
  const l = jalur([[0, 100], [5, 150], [5, 110]]); // puncak di idx 4
  const puncak = l.reduce((m, x, i) => (x.h >= l[m]!.h ? i : m), 0); // lilin sesudah puncak buka di puncak → high sama; swing = yang terakhir
  harap(!titikSwing(l, puncak + 1, 2).some((t) => t.idx === puncak && t.jenis === "H"), `puncak idx ${puncak} BELUM sah di k=${puncak + 1}`);
  harap(titikSwing(l, puncak + 2, 2).some((t) => t.idx === puncak && t.jenis === "H"), `puncak idx ${puncak} sah di k=${puncak + 2}`);
}

// ---------------------------------------------------------------------------
console.log("[2] range 100–150 berulang → support ≈100 & resistance ≈150, kuat");
const range = jalur([[0, 120], [4, 100], [6, 150], [6, 101], [6, 148], [6, 99], [6, 151], [6, 102], [5, 125]]);
{
  const k = range.length - 1;
  const zs = zonaSr(range, k);
  const s = cari(zs, 100), r = cari(zs, 150);
  harap(!!s && s.peran === "support", `zona ≈100 ada & peran support (${s ? `${s.lo.toFixed(1)}–${s.hi.toFixed(1)} ${s.peran}` : "-"})`);
  harap(!!r && r.peran === "resistance", `zona ≈150 ada & peran resistance (${r ? `${r.lo.toFixed(1)}–${r.hi.toFixed(1)} ${r.peran}` : "-"})`);
  harap(!!s && s.sentuh >= 3, `support disentuh ≥3 kali (sentuh ${s?.sentuh}, pantul ${s?.pantul}, kekuatan ${s?.kekuatan})`);
  harap(!!r && r.sentuh >= 3, `resistance disentuh ≥3 kali (sentuh ${r?.sentuh}, kekuatan ${r?.kekuatan})`);
  harap(zs.every((z) => z.hi / z.lo <= 1.08 * 1.02 / 0.98 + 1e-9), "lebar tiap zona ≤ 8 % + pad");
  const sup = supportDiBawah(zs, range[k]!.c)[0];
  harap(!!sup && dekat(sup, 100), `supportDiBawah → terkuat ≈100 (${sup?.lo.toFixed(1)})`);
  const res = resistanceDiAtas(zs, range[k]!.c)[0];
  harap(!!res && dekat(res, 150), `resistanceDiAtas → terdekat ≈150 (${res?.lo.toFixed(1)})`);
}

// ---------------------------------------------------------------------------
console.log("[3] bebas look-ahead: hasil di k tidak berubah bila lilin sesudah k diganti");
{
  const k = 30;
  const a = zonaSr(range, k);
  const b = zonaSr(range.slice(0, k + 1), k);
  const ubah = range.map((x, i) => (i > k ? { ...x, h: x.h * 3, l: x.l * 0.2, c: x.c * 0.5 } : x));
  const c = zonaSr(ubah, k);
  harap(JSON.stringify(a) === JSON.stringify(b), "zonaSr(lilin, k) == zonaSr(lilin[0..k], k)");
  harap(JSON.stringify(a) === JSON.stringify(c), "masa depan diacak → zona di k identik");
  let semua = true;
  for (let kk = 5; kk < range.length; kk += 3) {
    if (JSON.stringify(zonaSr(range, kk)) !== JSON.stringify(zonaSr(range.slice(0, kk + 1), kk))) semua = false;
  }
  harap(semua, "berlaku untuk semua k (langkah 3)");
}

// ---------------------------------------------------------------------------
console.log("[4] flip: resistance 200 ditolak 2×, tembus ke 260, diuji ulang dari atas & bertahan → support");
{
  const l = jalur([[0, 150], [5, 200], [5, 160], [5, 199], [5, 165], [6, 260], [6, 204], [6, 240]]);
  const k = l.length - 1;
  const zs = zonaSr(l, k);
  const z = cari(zs, 200);
  harap(!!z && z.flip, `zona ≈200 flip=true (${z ? `${z.lo.toFixed(0)}–${z.hi.toFixed(0)} H${z.nHigh} L${z.nLow}` : "-"})`);
  harap(!!z && z.peran === "support", `zona ≈200 sekarang support (close ${l[k]!.c.toFixed(0)})`);
  harap(!!z && z.kekuatan >= z.sentuh + z.pantul + 2, `bonus flip masuk kekuatan (${z?.kekuatan})`);
  // sebelum retest: belum flip
  const kSebelum = l.findIndex((x, i) => i > 15 && x.c > 250);
  const z0 = cari(zonaSr(l, kSebelum), 200);
  harap(!!z0 && !z0.flip, `sebelum retest (k=${kSebelum}) belum flip`);
}

// ---------------------------------------------------------------------------
console.log("[5] tanpa flip bila tembus lalu jatuh kembali di bawah zona (retest gagal)");
{
  const l = jalur([[0, 150], [5, 200], [5, 160], [5, 199], [5, 165], [6, 260], [6, 150], [4, 170]]);
  const z = cari(zonaSr(l, l.length - 1), 200);
  harap(!!z && !z.flip, `zona ≈200 flip=false (retest tutup di bawah lo)`);
}

// ---------------------------------------------------------------------------
console.log("[6] data kosong / pendek");
harap(zonaSr([], 0).length === 0, "kosong → []");
harap(zonaSr(range.slice(0, 2), 1).length === 0, "2 lilin → belum ada swing sah");

console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
