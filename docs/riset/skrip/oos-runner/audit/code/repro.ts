import fs from "node:fs";
import { nilaiSinyal, ringkas, jalankanArm, bootstrapBlok, type HasilSinyal } from "C:/Users/Sandy/Meme Coin Hunter/src2/alat/validasi-runner-oos.ts";
import { langkahRunner, ARM_RUNNER, type KeadaanD, type LilinD } from "C:/Users/Sandy/Meme Coin Hunter/src2/belajar/dipKonfluensi.ts";
import { bersihPraReg } from "C:/Users/Sandy/Meme Coin Hunter/src2/belajar/kontrakPaper.ts";
const R = "C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/riset/";
const H = JSON.parse(fs.readFileSync(R + "holdout.json", "utf8")), L = JSON.parse(fs.readFileSync(R + "holdout-lilin.json", "utf8")), T = JSON.parse(fs.readFileSync(R + "tag-jupiter.json", "utf8"));
const D = new Map<string, number>(JSON.parse(fs.readFileSync(R + "holdout-daftar.json", "utf8")));
const O = JSON.parse(fs.readFileSync(R + "oos-hasil.json", "utf8"));
const pct = (x: number) => (x * 100).toFixed(1) + "%";
const b = (x: number) => bersihPraReg(x);
for (const [nama, U] of [["runner", H.runner], ["asof", H.asof]] as const) for (const mode of ["15m", "1m+15m"] as const) {
  const hs = U.map((s: any) => nilaiSinyal(s, L, T, mode)); const r = ringkas(hs, b) as any; const a = r.perArm.r80;
  console.log(`${nama} ${mode}: dinilai ${r.nDinilai} r80 n${a.n} rata ${pct(a.rata)} stres ${pct(a.rataStres)} med ${pct(a.median)} menang ${pct(a.menang)} ${JSON.stringify(a.keadaan)} | rk n${r.perArm.rk.n} ${pct(r.perArm.rk.rata)} stres ${pct(r.perArm.rk.rataStres)} | r80-rk ${pct(r.r80_rk.rata)} [${pct(r.r80_rk.p5)};${pct(r.r80_rk.p95)}] hari ${r.r80_rk.hari} stres ${pct(r.r80_rk_stres.rata)} [${pct(r.r80_rk_stres.p5)};${pct(r.r80_rk_stres.p95)}]`);
  const key = `${nama === "asof" ? "asof_200k_1jt" : nama}|${mode}|praReg`; const o = O[key];
  if (o) console.log("   original file r80 rata", pct(o.perArm.r80.rata), "r80-rk", pct(o.r80_rk.rata));
  // (1) excluded kept in opportunity denominator (difference 0)
  const perHari = new Map<string, number[]>(); const perHariS = new Map<string, number[]>();
  const v = (x: any, s: boolean) => (x.masuk ? b(s ? x.xStres : x.x) - 1 : 0);
  for (const h of hs) { const d = h.status === "dinilai" ? v(h.arm.r80, false) - v(h.arm.rk, false) : 0; const ds = h.status === "dinilai" ? v(h.arm.r80, true) - v(h.arm.rk, true) : 0;
    (perHari.get(h.hari) ?? perHari.set(h.hari, []).get(h.hari)!).push(d); (perHariS.get(h.hari) ?? perHariS.set(h.hari, []).get(h.hari)!).push(ds); }
  const bb = bootstrapBlok([...perHari.values()]), bs = bootstrapBlok([...perHariS.values()]);
  console.log(`   [excluded in denominator n=${hs.length}] r80-rk ${pct(bb.rata)} [${pct(bb.p5)};${pct(bb.p95)}] stres ${pct(bs.rata)} [${pct(bs.p5)};${pct(bs.p95)}]; days ${[...perHari.keys()].sort().join(",")} sizes ${[...perHari.values()].map((x) => x.length).join(",")}`);
  // (2) floor(t0) like production
  const hsF = U.map((s: any) => nilaiSinyal([s[0], Math.floor(s[1] / 1000) * 1000, s[2], s[3]], L, T, mode));
  const diff = hsF.filter((h: HasilSinyal, i: number) => JSON.stringify(h.arm) !== JSON.stringify(hs[i]!.arm)).length;
  console.log("   floor(t0) changes", diff, "signals");
  // (3) signals whose fetch window started earlier than this signal (1m coverage of first hour incomplete)
  if (mode === "1m+15m") {
    const bad = hs.filter((h) => h.status === "dinilai" && D.get(h.ca)! < h.t0 * 1000 - 1000);
    for (const h of bad) { const d = (h.t0 * 1000 - D.get(h.ca)!) / 60000; const n1 = (L.l1[h.ca] ?? []).filter((c: number[]) => c[0] / 1000 >= h.t0 && c[0] / 1000 < h.t0 + 3600).length;
      const h15 = hs15(nama).find((x) => x.ca === h.ca)!;
      console.log(`   fetch ${d.toFixed(0)}m early ${h.ca.slice(0, 6)} 1m-in-hour ${n1}: r80 ${h.arm.r80.keadaan} ${h.arm.r80.x?.toFixed(3)} rk ${h.arm.rk.keadaan} ${h.arm.rk.x?.toFixed(3)} (15m: r80 ${h15.arm.r80.keadaan} ${h15.arm.r80.x?.toFixed(3)} rk ${h15.arm.rk.x?.toFixed(3)})`); }
    const keep = hs.filter((h) => !bad.includes(h)); const r2 = ringkas(keep, b) as any;
    console.log(`   1m+15m WITHOUT ${bad.length} mis-windowed: r80 n${r2.perArm.r80.n} ${pct(r2.perArm.r80.rata)} stres ${pct(r2.perArm.r80.rataStres)} rk ${pct(r2.perArm.rk.rata)} r80-rk ${pct(r2.r80_rk.rata)} [${pct(r2.r80_rk.p5)};${pct(r2.r80_rk.p95)}]`);
  }
  // (4) horizon elapsed but position still 'terbuka'/'menunggu'
  const akhirS = Math.floor(L.diambil / 1000);
  for (const h of hs) for (const arm of ARM_RUNNER) { const x = h.arm[arm]; if (h.status === "dinilai" && akhirS >= h.t0 + 168 * 3600 && (x.keadaan === "terbuka" || x.keadaan === "menunggu" || x.keadaan === "mati")) console.log("   horizon elapsed but", arm, x.keadaan, h.ca.slice(0, 6)); }
}
function hs15(nama: string) { const U = nama === "runner" ? H.runner : H.asof; return U.map((s: any) => nilaiSinyal(s, L, T, "15m")); }
