// Uji fungsi murni narasi × call awsnum (belajar/narasiAws.ts). Jalankan: npx tsx src2/alat/uji-narasi-aws.ts
import { bacaPesanAws, nilaiNarasi } from "../belajar/narasiAws.js";

let gagal = 0;
const cek = (nama: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${nama}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };

const teks = "🎯 GMGN · pump.fun · Amish Coin\n$Amishcoin · 1m\n\n💵 PRICE\n  MC        $25,311\n  Peak MC   $26,000\n\n📋 CA\nGXXtxSBBDuQPsqjKaDh4vmCZCo7UfZmNaEpn2pNRQZ8p\n\nby awsnum";
const p = bacaPesanAws(teks);
cek("bongkar nama", p?.nama === "Amish Coin", p);
cek("bongkar simbol", p?.simbol === "Amishcoin", p);
cek("bongkar MC (bukan Peak MC)", p?.mcUsd === 25311, p);
cek("bongkar CA", p?.ca === "GXXtxSBBDuQPsqjKaDh4vmCZCo7UfZmNaEpn2pNRQZ8p", p);
cek("bukan pesan sinyal → null", bacaPesanAws("📈 update $X") === null);

const s = { minNamaSama: 1, minTema: 3, klaster: true };
const t = { ca: "T", simbol: "JIRACHI", nama: "Jirachi" };
cek("nama sama 1 → narasi", nilaiNarasi(t, [{ ca: "A", simbol: "jirachi", nama: "" }], false, s).narasi);
cek("CA sendiri tidak dihitung", !nilaiNarasi(t, [{ ca: "T", simbol: "JIRACHI", nama: "" }], false, s).narasi);
const kucing = { ca: "T", simbol: "DCAT", nama: "Dino Cat" };
const pemb = [{ ca: "A", simbol: "VCAT", nama: "Vibe Cat" }, { ca: "B", simbol: "GCAT", nama: "Good Cat" }, { ca: "C", simbol: "X", nama: "Space Cat" }];
const h = nilaiNarasi(kucing, pemb, false, s);
cek("tema 'cat' 3 token → narasi", h.narasi && h.tema?.kata === "cat" && h.tema.n === 3, h);
cek("tema 2 token < minTema → bukan", !nilaiNarasi(kucing, pemb.slice(0, 2), false, s).narasi);
cek("klaster katalis → narasi", nilaiNarasi({ ca: "T", simbol: "ZZZ", nama: "" }, [], true, s).narasi);
cek("klaster dimatikan → bukan", !nilaiNarasi({ ca: "T", simbol: "ZZZ", nama: "" }, [], true, { ...s, klaster: false }).narasi);
cek("kata umum (coin/pump) tidak jadi tema", !nilaiNarasi({ ca: "T", simbol: "X", nama: "Pump Coin" }, [{ ca: "A", simbol: "Y", nama: "Pump Coin" }, { ca: "B", simbol: "Z", nama: "coin pump" }, { ca: "C", simbol: "W", nama: "pump coin" }], false, { ...s, minNamaSama: 9 }).narasi);

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
