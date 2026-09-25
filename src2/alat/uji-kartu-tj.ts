// Uji kartu RENCANA/TERISI/JUAL/UPDATE uji $20 (dagang/kartuTj.ts): npx tsx src2/alat/uji-kartu-tj.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { fmtMcTj, kirimUpdateJualBilaBerubah, sidikZona, tandaiSidikTj, teksJualTj, teksRencanaTj, teksTerisiTj, zonaKeMc } from "../dagang/kartuTj.js";

let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };
const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);

cek("format MC", fmtMcTj(2_500_000) === "$2.50M" && fmtMcTj(85_400) === "$85K" && fmtMcTj(null) === "?");
const res = zonaKeMc([{ lo: 2, hi: 2.2, kekuatan: 3 }], 1, 100_000);
cek("zona harga → MC (supply = MC ÷ harga)", Math.abs(res[0]!.lo - 200_000) < 1e-6 && Math.abs(res[0]!.hi - 220_000) < 1e-6 && res[0]!.kekuatan === 3, res);
cek("harga tidak sah → tanpa zona", zonaKeMc([{ lo: 1, hi: 2, kekuatan: 2 }], 0, 1).length === 0);

const rencana = teksRencanaTj({ sym: "TOK", chain: "solana", ca: "CaTok", mcKini: 100_000, alasan: "3 KOL akumulasi", levelMc: [80_000, 60_000], porsi: [0.3, 0.7], modalUsd: 10, berlakuHari: 7, resistance: res, porsiJual: 0.25, bagIntiMin: 0.44, nLilin: 40, saklar: null, tf: "4H" });
cek("rencana: level support + $ per level", /1\) MC \$80K · 30 % = \$3\.00/.test(rencana) && /2\) MC \$60K · 70 % = \$7\.00/.test(rencana), rencana);
cek("rencana: zona resistance MC", /MC \$200K–\$220K \(kekuatan 3\)/.test(rencana) && /25 % sisa per zona, bag inti ≥ 44 %/.test(rencana), rencana);
cek("rencana: CA bisa disalin", /<code>CaTok<\/code>/.test(rencana));
const tanpaRes = teksRencanaTj({ sym: "A<b>", chain: "solana", ca: "x", mcKini: 1, alasan: null, levelMc: [1], porsi: [1], modalUsd: 10, berlakuHari: 7, resistance: [], porsiJual: 0.25, bagIntiMin: 0.44, nLilin: 5, saklar: "saklar tanggaLive mati", tf: "4H" });
cek("rencana: tanpa resistance dijelaskan jujur + saklar tertahan + escape HTML", /belum ada zona resistance 4H/.test(tanpaRes) && /Beli live tertahan: saklar tanggaLive mati/.test(tanpaRes) && /\$A&lt;b&gt;/.test(tanpaRes), tanpaRes);
const res1h = teksRencanaTj({ sym: "TOK", chain: "solana", ca: "x", mcKini: 1, alasan: null, levelMc: [1], porsi: [1], modalUsd: 10, berlakuHari: 7, resistance: [], porsiJual: 0.25, bagIntiMin: 0.44, nLilin: 5, saklar: null, tf: "1H" });
cek("rencana: tf \"1H\" (25 Sep malam, resolusi S/R baru) → label timeframe ikut berubah", /SUPPORT 1H/.test(res1h) && /belum ada zona resistance 1H/.test(res1h), res1h);

const isi = teksTerisiTj({ sym: "TOK", chain: "solana", ca: "CaTok", level: 1, nLevel: 2, mcIsi: 79_000, usdMasuk: 3, totalMasuk: 3, mcRata: 79_000, sisaLevel: [{ mc: 60_000, porsi: 0.7 }], modalUsd: 10, resistance: res, porsiJual: 0.25, bagIntiMin: 0.44, tf: "4H" });
cek("terisi: level, total, sisa level", /level 1\/2 di MC \$79K · \$3\.00/.test(isi) && /Level support tersisa: MC \$60K \(\$7\.00\)/.test(isi), isi);

const jual = teksJualTj({ sym: "TOK", ca: "CaTok", mcJual: 205_000, zona: res[0]!, porsiDijual: 0.25, usdDiterima: 1.9, sisaPct: 0.75, totalMasuk: 3, totalKeluar: 1.9, resistanceBerikut: [], bagIntiMin: 0.44, tf: "4H" });
cek("jual: terima, terealisasi, sisa bag", /terima \$1\.90/.test(jual) && /sudah kembali \$1\.90 \(−\$1\.10 terealisasi\)/.test(jual) && /sisa bag 75 %/.test(jual), jual);
cek("jual: tanpa resistance berikutnya menyebut timeframe ('4H')", /Belum ada resistance 4H berikutnya/.test(jual), jual);

const terkirim: string[] = [];
const kirim = (t: string) => { terkirim.push(t); };
const o = { sym: "TOK", ca: "CaTok", mcKini: 150_000, mcRata: 79_000, sisaPct: 1, resistance: res, porsiJual: 0.25, bagIntiMin: 0.44, tf: "4H" };
tandaiSidikTj(7, res);
cek("update: zona sama dengan yang sudah dilaporkan → tidak dikirim", !kirimUpdateJualBilaBerubah(7, o, kirim) && terkirim.length === 0);
cek("update: pergeseran < 5 % dianggap sama", sidikZona(res) === sidikZona([{ lo: 201_000, hi: 221_000, kekuatan: 3 }]));
const res2 = [...res, { lo: 400_000, hi: 440_000, kekuatan: 2 }];
cek("update: zona baru → dikirim sekali", kirimUpdateJualBilaBerubah(7, { ...o, resistance: res2 }, kirim) && terkirim.length === 1 && /MC \$400K–\$440K/.test(terkirim[0]!));
cek("update: tidak mengulang", !kirimUpdateJualBilaBerubah(7, { ...o, resistance: res2 }, kirim) && terkirim.length === 1);

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
process.exit(0);
