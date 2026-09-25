// Uji pemantau dompet swing pemenang (belajar/swingPemenang.ts): npx tsx src2/alat/uji-swing-pemenang.ts
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import { petaDompet, swingPemenangTick, teksKartuSwing, type DompetSwing } from "../belajar/swingPemenang.js";

let gagal = 0;
const cek = (n: string, ok: boolean, info?: unknown) => { if (!ok) gagal++; console.log(`${ok ? "✓" : "✗"} ${n}${ok ? "" : ` — ${JSON.stringify(info)}`}`); };

const d = new Database(":memory:");
jalankanMigrasiKe(d);
_pakaiDbUntukUji(d);
getConfig().swingPemenang.kirimKartu = false; // tanpa notify di uji

const W = "0xAbC0000000000000000000000000000000000001";
const daftar: DompetSwing[] = [{ w: W, sym: "PONS", ca: "0xp", pB: 0.18, pJ: 0.68, untung: 1_918_000, sik: 6 }];
cek("petaDompet lower-case", petaDompet(daftar).has(W.toLowerCase()));
cek("teks kartu memuat rekam jejak & CA", /PONS untung \$1918K/.test(teksKartuSwing({ wallet: W, token: "0xt", simbol: "TOK", usd: 500, rekam: daftar, nDompetToken: 2 })) && /0xt/.test(teksKartuSwing({ wallet: W, token: "0xt", simbol: null, usd: null, rekam: daftar, nDompetToken: 1 })));

const ins = d.prepare("INSERT INTO rh_swap (blok, log_index, tx, pada, pool_id, token, quote, arah, wallet, pengirim, jumlah_token, jumlah_quote, usd, sqrt, liq, fee_ppm, diterima) VALUES (?, ?, ?, ?, 'p', ?, NULL, ?, ?, 'x', '1', NULL, ?, '1', '1', 0, ?)");
ins.run(1, 0, "t0", 1000, "0xtok", 1, "0xlain", 10, 1000); // sebelum kursor
kvSet("swing_pemenang_daftar", JSON.stringify(daftar));
const n0 = await swingPemenangTick(2000);
cek("tick pertama hanya menyetel kursor", n0 === 0);
ins.run(2, 0, "t1", 3000, "0xTOK", 1, W, 250, 3000);   // beli dompet pantauan
ins.run(3, 0, "t2", 3100, "0xtok", 1, "0xlain", 99, 3100); // dompet lain — abaikan
ins.run(4, 0, "t3", 9000, "0xtok", 0, W.toLowerCase(), 400, 9000); // jual dompet pantauan
const n1 = await swingPemenangTick(10_000);
const rows = d.prepare("SELECT wallet, token, arah, usd FROM swing_sinyal ORDER BY pada").all() as Array<{ wallet: string; token: string; arah: number; usd: number }>;
cek("dua sinyal (beli & jual) dompet pantauan tercatat, huruf kecil", n1 === 2 && rows.length === 2 && rows[0]!.arah === 1 && rows[1]!.arah === 0 && rows[0]!.wallet === W.toLowerCase() && rows[0]!.token === "0xtok", rows);
const n2 = await swingPemenangTick(11_000);
cek("tick ulang tidak mencatat ganda", n2 === 0 && (d.prepare("SELECT COUNT(*) n FROM swing_sinyal").get() as { n: number }).n === 2);
getConfig().swingPemenang.aktif = false;
ins.run(5, 0, "t4", 12_000, "0xtok", 1, W, 1, 12_000);
cek("saklar mati → tidak mencatat", (await swingPemenangTick(13_000)) === 0);

if (gagal) { console.log(`\n${gagal} GAGAL`); process.exit(1); }
console.log("\nsemua lulus");
