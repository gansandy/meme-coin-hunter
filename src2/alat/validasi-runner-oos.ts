// VALIDASI OUT-OF-SAMPLE runner-dip (praregistrasi docs/riset/runner-dip-24sep.md §VALIDASI OUT-OF-SAMPLE, commit c62cda1).
// Mesin = fungsi produksi `langkahRunner` TANPA modifikasi; data = lilin GMGN (15 mnt primer; 1 mnt jam pertama + 15 mnt sensitivitas).
//   npx tsx src2/alat/validasi-runner-oos.ts <holdout.json> <holdout-lilin.json> <tag-jupiter.json> [keluaran.json]
// holdout.json: { runner: [ca, padaMs, mc, caller][], asof: [...] } dari buku_call; holdout-lilin.json: { diambil, info{ca:{ct}}, l15{ca:[[ms,o,h,l,c,v]]}, l1{...} }.
import fs from "node:fs";
import { langkahRunner, ARM_RUNNER, type KeadaanD, type LilinD } from "../belajar/dipKonfluensi.js";
import { bersihPaper, bersihPraReg } from "../belajar/kontrakPaper.js";

type Arm = (typeof ARM_RUNNER)[number];
const TAG_BUKAN_MEME = ["xstocks", "stocks", "rwa", "stablecoin"];
const JAM_1M = 3600, L15 = 900, MATI_DTK = 24 * 3600, UMUR_MAKS_HARI = 30;

export interface HasilSinyal {
  ca: string; t0: number; hari: string; mc: number; status: "dinilai" | "dikecualikan"; alasan: string | null;
  arm: Record<Arm, { masuk: boolean; x: number | null; xStres: number | null; keadaan: "tp" | "hari7" | "terbuka" | "mati" | "idle" | "menunggu"; jamKeTp: number | null }>;
}

/** Jalankan satu arm atas deret lilin tertutup (urut, detik) persis seperti tick paper: berhenti di tiap peristiwa, lanjut dari `sampai`. */
export function jalankanArm(arm: Arm, lilin: LilinD[], t0: number, akhirDataS: number): HasilSinyal["arm"][Arm] {
  let st: KeadaanD = { puncak: null, masukTs: null, hargaMasuk: null, keluarTs: null, hargaKeluar: null, alasan: null, terakhir: null };
  let sisa = lilin;
  for (let putaran = 0; putaran < 10_000 && sisa.length; putaran++) {
    const h = langkahRunner(arm, st, sisa, t0);
    st = h;
    if (h.selesai) break;
    if (h.sampai === null) break;
    const s = h.sampai;
    const berikut = sisa.filter((c) => c.ts > s);
    if (berikut.length === sisa.length) break;
    sisa = berikut;
  }
  const akhirJendela = t0 + 168 * 3600;
  const terakhirLilin = lilin.length ? lilin[lilin.length - 1]!.ts : t0;
  if (st.hargaMasuk === null) {
    // belum masuk: kedaluwarsa (jendela habis) = idle; jendela masih berjalan di akhir data = menunggu (idle 0 untuk pembanding, dihitung terpisah)
    return { masuk: false, x: null, xStres: null, keadaan: akhirDataS >= akhirJendela ? "idle" : "menunggu", jamKeTp: null };
  }
  if (st.keluarTs !== null && st.hargaKeluar !== null) {
    const x = st.hargaKeluar / st.hargaMasuk;
    return { masuk: true, x, xStres: x, keadaan: st.alasan === "tp" ? "tp" : "hari7", jamKeTp: st.alasan === "tp" ? (st.keluarTs - (st.masukTs ?? t0)) / 3600 : null };
  }
  // terbuka di akhir data. Token tanpa lilin > 24 j sebelum akhir data = MATI → 0 (sama dengan studi in-sample)
  if (akhirDataS - terakhirLilin > MATI_DTK) return { masuk: true, x: 0, xStres: 0, keadaan: "mati", jamKeTp: null };
  return { masuk: true, x: (st.terakhir ?? st.hargaMasuk) / st.hargaMasuk, xStres: 0, keadaan: "terbuka", jamKeTp: null };
}

const keLilin = (a: number[][] | undefined, akhirS: number, lebar: number): LilinD[] =>
  (a ?? []).map(([ms, o, h, l, c]) => ({ ts: Math.round(ms! / 1000), open: o!, high: h!, low: l!, close: c! }))
    .filter((c) => c.close > 0 && c.ts + lebar <= akhirS).sort((p, q) => p.ts - q.ts);

export function nilaiSinyal(sig: [string, number, number, string], data: { diambil: number; info: Record<string, { ct: number | null }>; l15: Record<string, number[][]>; l1: Record<string, number[][]> },
  tags: Record<string, string[] | null>, mode: "15m" | "1m+15m"): HasilSinyal {
  const [ca, padaMs, mc] = sig;
  const t0 = padaMs / 1000;
  const akhirS = Math.floor(data.diambil / 1000);
  const hari = new Date(padaMs + 7 * 3_600_000).toISOString().slice(0, 10);
  const kosong = Object.fromEntries(ARM_RUNNER.map((a) => [a, { masuk: false, x: null, xStres: null, keadaan: "idle", jamKeTp: null }])) as HasilSinyal["arm"];
  const ct = data.info[ca]?.ct ?? null;
  const tagBukan = (tags[ca] ?? []).find((t) => TAG_BUKAN_MEME.includes(t.toLowerCase()));
  const kecuali = tagBukan ? `tag ${tagBukan}` : ct === null ? "umur token tidak diketahui" : t0 - ct > UMUR_MAKS_HARI * 86_400 ? `umur token ${((t0 - ct) / 86_400).toFixed(0)} hari` : null;
  if (kecuali) return { ca, t0, hari, mc, status: "dikecualikan", alasan: kecuali, arm: kosong };
  let lilin: LilinD[];
  if (mode === "15m") lilin = keLilin(data.l15[ca], akhirS, L15);
  else {
    const satu = keLilin(data.l1[ca], akhirS, 60).filter((c) => c.ts >= t0 && c.ts < t0 + JAM_1M);
    const lima = keLilin(data.l15[ca], akhirS, L15).filter((c) => c.ts >= t0 + JAM_1M + 1);
    lilin = satu.concat(lima);
  }
  const arm = Object.fromEntries(ARM_RUNNER.map((a) => [a, jalankanArm(a, lilin, t0, akhirS)])) as HasilSinyal["arm"];
  return { ca, t0, hari, mc, status: "dinilai", alasan: lilin.length ? null : "tanpa lilin", arm };
}

/** Bootstrap blok per hari sinyal (benih tetap, sama dengan evaluasi-dip-kertas). */
export function bootstrapBlok(blok: number[][], ulang = 2000, benih = 7): { rata: number; p5: number; p95: number } {
  let s = benih; const acak = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const rata = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const semua = blok.flat(); const hasil: number[] = [];
  for (let i = 0; i < ulang; i++) { const ambil: number[] = []; for (let j = 0; j < blok.length; j++) ambil.push(...blok[Math.floor(acak() * blok.length)]!); hasil.push(rata(ambil)); }
  hasil.sort((a, b) => a - b);
  return { rata: rata(semua), p5: hasil[Math.floor(ulang * 0.05)] ?? 0, p95: hasil[Math.floor(ulang * 0.95)] ?? 0 };
}

export function ringkas(hs: HasilSinyal[], bersih: (x: number) => number) {
  const dinilai = hs.filter((h) => h.status === "dinilai");
  const perArm = Object.fromEntries(ARM_RUNNER.map((arm) => {
    const pos = dinilai.map((h) => h.arm[arm]).filter((a) => a.masuk);
    const v = pos.map((a) => bersih(a.x!) - 1), vs = pos.map((a) => bersih(a.xStres!) - 1);
    const rata = (a: number[]) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : NaN);
    const keadaan: Record<string, number> = {};
    for (const h of dinilai) keadaan[h.arm[arm].keadaan] = (keadaan[h.arm[arm].keadaan] ?? 0) + 1;
    const urut = [...v].sort((p, q) => p - q);
    const median = !urut.length ? NaN : urut.length % 2 ? urut[urut.length >> 1]! : (urut[urut.length / 2 - 1]! + urut[urut.length / 2]!) / 2;
    return [arm, { n: pos.length, rata: rata(v), rataStres: rata(vs), median, tanpa2: rata(urut.slice(0, -2)),
      menang: pos.length ? v.filter((x) => x > 0).length / pos.length : NaN, keadaan }];
  }));
  // per PELUANG r80 − rk (idle/menunggu = 0), dan r70 − rk; blok per hari sinyal. Penyebut = SEMUA sinyal termasuk yang dikecualikan
  // (selisih 0), sesuai praregistrasi "dilaporkan, tetap di penyebut peluang" (koreksi audit 24 Sep).
  const selisih = (a: Arm, b: Arm, stres: boolean) => {
    const perHari = new Map<string, number[]>();
    for (const h of hs) {
      const nilai = (x: HasilSinyal["arm"][Arm]) => (x.masuk ? bersih((stres ? x.xStres : x.x)!) - 1 : 0);
      (perHari.get(h.hari) ?? perHari.set(h.hari, []).get(h.hari)!).push(nilai(h.arm[a]) - nilai(h.arm[b]));
    }
    return { ...bootstrapBlok([...perHari.values()]), n: hs.length, hari: perHari.size };
  };
  return { nSinyal: hs.length, nDinilai: dinilai.length, dikecualikan: hs.filter((h) => h.status === "dikecualikan").map((h) => h.alasan), perArm,
    r80_rk: selisih("r80", "rk", false), r80_rk_stres: selisih("r80", "rk", true), r70_rk: selisih("r70", "rk", false) };
}

function main(): void {
  const [fHold, fLilin, fTag, fOut] = process.argv.slice(2);
  if (!fHold || !fLilin || !fTag) { console.error("pakai: validasi-runner-oos.ts <holdout.json> <holdout-lilin.json> <tag-jupiter.json> [keluaran.json]"); process.exit(2); }
  const hold = JSON.parse(fs.readFileSync(fHold, "utf8")) as { runner: Array<[string, number, number, string]>; asof: Array<[string, number, number, string]> };
  const data = JSON.parse(fs.readFileSync(fLilin, "utf8"));
  const tags = JSON.parse(fs.readFileSync(fTag, "utf8")) as Record<string, string[] | null>;
  const out: Record<string, unknown> = { diambil: new Date(data.diambil).toISOString() };
  for (const [nama, semesta] of [["runner", hold.runner], ["asof_200k_1jt", hold.asof]] as const) {
    for (const mode of ["15m", "1m+15m"] as const) {
      const hs = semesta.map((s) => nilaiSinyal(s, data, tags, mode));
      out[`${nama}|${mode}|praReg`] = ringkas(hs, (x) => bersihPraReg(x));
      out[`${nama}|${mode}|konservatif`] = ringkas(hs, (x) => bersihPaper(x));
      if (mode === "15m") out[`${nama}|detail`] = hs.map((h) => ({ ca: h.ca, hari: h.hari, mc: h.mc, status: h.status, alasan: h.alasan,
        r80: h.arm.r80.keadaan + (h.arm.r80.x !== null ? ` ${h.arm.r80.x.toFixed(3)}` : ""), r70: h.arm.r70.keadaan + (h.arm.r70.x !== null ? ` ${h.arm.r70.x.toFixed(3)}` : ""),
        rk: h.arm.rk.keadaan + (h.arm.rk.x !== null ? ` ${h.arm.rk.x.toFixed(3)}` : "") }));
    }
  }
  const teks = JSON.stringify(out, null, 1);
  if (fOut) fs.writeFileSync(fOut, teks);
  const p = (k: string) => out[k] as ReturnType<typeof ringkas>;
  for (const k of Object.keys(out).filter((k) => k.includes("|praReg") || k.includes("|konservatif"))) {
    const r = p(k);
    const f = (x: number) => (Number.isFinite(x) ? (x * 100).toFixed(1) + "%" : "-");
    console.log(`\n[${k}] sinyal ${r.nSinyal}, dinilai ${r.nDinilai}, dikecualikan ${r.dikecualikan.length}`);
    for (const arm of ARM_RUNNER) { const a = (r.perArm as Record<string, { n: number; rata: number; rataStres: number; median: number; tanpa2: number; menang: number; keadaan: Record<string, number> }>)[arm]!;
      console.log(`  ${arm}: n ${a.n} · rata ${f(a.rata)} · stres ${f(a.rataStres)} · median ${f(a.median)} · tanpa-2 ${f(a.tanpa2)} · menang ${f(a.menang)} · ${JSON.stringify(a.keadaan)}`); }
    console.log(`  r80−rk per peluang: ${f(r.r80_rk.rata)} [${f(r.r80_rk.p5)}; ${f(r.r80_rk.p95)}] (${r.r80_rk.hari} hari) · stres ${f(r.r80_rk_stres.rata)} [${f(r.r80_rk_stres.p5)}; ${f(r.r80_rk_stres.p95)}] · r70−rk ${f(r.r70_rk.rata)}`);
  }
}

if (process.argv[1]?.includes("validasi-runner-oos")) main();
