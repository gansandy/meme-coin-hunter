const r = require(process.argv[2]).filter((o) => !o.gagal && o.nLilin > 0);
const BIAYA = 0.03;
const f = (v) => (v >= 0 ? "+" : "") + (v * 100).toFixed(1) + "%";
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const av = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
// TP-saja: kena → tp, tidak → harga akhir. TP+SL50: kena SL dulu (turun50Dulu) → 0,5.
const hasilTp = (o, tp, sl) => { const k = o.kena[String(tp)]; if (sl && (k ? k.turun50Dulu : o.lembahSebelumPuncak <= 0.5 || Math.min(o.akhir, 1) <= 0.5)) { if (!k || k.turun50Dulu) return 0.5; } return k ? tp : o.akhir; };
function ringkas(n, s) {
  if (!s.length) return;
  console.log(`\n${n}  n=${s.length}  puncak median ${med(s.map((o) => o.puncak)).toFixed(2)}×  | ≥1,3× ${(s.filter((o) => o.puncak >= 1.3).length / s.length * 100).toFixed(0)}%  ≥2× ${(s.filter((o) => o.puncak >= 2).length / s.length * 100).toFixed(0)}%  ≥3× ${(s.filter((o) => o.puncak >= 3).length / s.length * 100).toFixed(0)}%  ≥10× ${(s.filter((o) => o.puncak >= 10).length / s.length * 100).toFixed(0)}%  | menit ke puncak median ${med(s.map((o) => o.tPuncak))}  | harga akhir median ${med(s.map((o) => o.akhir)).toFixed(2)}×`);
  for (const tp of [1.3, 2, 3]) for (const sl of [false, true]) {
    const net = s.map((o) => hasilTp(o, tp, sl) * (1 - BIAYA) - 1);
    const h = Math.floor(net.length / 2);
    console.log(`   TP${Math.round((tp - 1) * 100)}${sl ? "+SL50" : "     "} ${f(av(net))} menang ${(net.filter((v) => v > 0).length / net.length * 100).toFixed(0)}% | paruh ${f(av(net.slice(0, h)))} / ${f(av(net.slice(h)))}`);
  }
}
r.sort((a, b) => a.pada - b.pada);
console.log("gagal/tanpa lilin:", require(process.argv[2]).length - r.length);
ringkas("SEMUA call early 24 jam", r);
ringkas("Solana", r.filter((o) => o.chain === "solana"));
ringkas("Robinhood", r.filter((o) => o.chain === "robinhood"));
ringkas("0 bendera", r.filter((o) => o.ben.includes("0bendera")));
ringkas("1 bendera", r.filter((o) => o.ben.includes("1bendera")));
ringkas("MC call ≥ $50K", r.filter((o) => o.mc >= 50e3));
ringkas("MC call < $20K", r.filter((o) => o.mc < 20e3));
const jam = (o) => new Date(o.pada + 7 * 3600e3).getUTCHours();
ringkas("jam WIB 18–04", r.filter((o) => jam(o) >= 18 || jam(o) < 4));
ringkas("jam WIB 04–18", r.filter((o) => jam(o) >= 4 && jam(o) < 18));
console.log("\n2 jam terakhir:");
for (const o of r.filter((o) => Date.now() - o.pada < 2.5 * 3600e3)) console.log(new Date(o.pada + 7 * 3600e3).toISOString().slice(11, 16), o.chain.slice(0, 3), String(o.sym).padEnd(10), "MC", Math.round(o.mc / 1e3) + "k", "puncak", o.puncak.toFixed(2) + "×", "di menit", o.tPuncak, "| sekarang", o.akhir.toFixed(2) + "×");
