// UJI 📈 PERFORMA SINYAL (5 Okt 2026) — npx tsx src2/alat/uji-performa-sinyal.ts
// Dijaga: tonggak, hari WIB, puncak hanya dari DUA bacaan berturut (lonjakan satu bacaan diabaikan), kartu terlambat = tidak terukur
// (tanpa GMGN, tidak ditebak), satu sinyal per CA per 24 jam (kartu lanjutan menambah jenis_semua), kartu jenis lain tidak dihitung, harga call live
// hanya ≤ 3 mnt sesudah kartu, tonggak tercatat + disiarkan sekali, ringkasan/TOP 10, API /api/v2/performa & /api/luar/v1/performa.
import Database from "better-sqlite3";
import { getConfig, loadConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { catatKartu, _resetKartuLogUntukUji } from "../belajar/kartuLog.js";
import { awalHariWib, bacaPerforma, daftarkanSinyal, kutipanSah, kutipSinyal, langkahHarga, ringkasPerforma, tonggakDari, type BarisPerforma } from "../belajar/performaSinyal.js";
import { dengarSiaran } from "../util/siaran.js";
import { buatKunciApi, _resetApiLuarUntukUji } from "../dashboard/apiLuar.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci).slice(0, 500) : "")); } };
const MNT = 60_000, JAM = 3_600_000;

// [1] murni
ok("tonggak: 1,9→0 · 2→2 · 4,9→3 · 6,2→5 · 120→100", tonggakDari(1.9) === 0 && tonggakDari(2) === 2 && tonggakDari(4.9) === 3 && tonggakDari(6.2) === 5 && tonggakDari(120) === 100);
const t0 = Date.UTC(2026, 9, 5, 1, 30); // 08.30 WIB
ok("00.00 WIB = 17.00 UTC hari sebelumnya", awalHariWib(t0) === Date.UTC(2026, 9, 4, 17, 0));
const awal = { harga_call: 1, harga_puncak: 1, mc_puncak: 30_000, puncak_pada: 0, bacaan_terakhir: 1, tonggak: 0 };
const lonjak = langkahHarga(awal, 19, 570_000, 1000);
ok("lonjakan SATU bacaan 19× tidak menjadi puncak (min(1, 19) = 1)", lonjak.x_puncak === 1 && lonjak.x_kini === 19 && lonjak.tonggakBaru === null, lonjak);
const turun = langkahHarga({ ...awal, bacaan_terakhir: 19 }, 1.1, 33_000, 2000);
ok("bacaan sesudahnya kembali 1,1 → puncak 1,1 (bukan 19)", Math.abs(turun.x_puncak - 1.1) < 1e-9, turun);
const a = langkahHarga({ ...awal, bacaan_terakhir: 6 }, 6.4, 192_000, 3000);
ok("dua bacaan ≥ 6 → puncak 6×, tonggak baru 5, MC puncak dari bacaan terkonfirmasi", a.x_puncak === 6 && a.tonggakBaru === 5 && Math.round(a.mc_puncak!) === 180_000, a);
const b = langkahHarga({ ...awal, harga_puncak: 6, tonggak: 5, bacaan_terakhir: 6.4 }, 5, 150_000, 4000);
ok("turun sesudah puncak: puncak tetap 6×, tanpa tonggak baru", b.x_puncak === 6 && b.x_kini === 5 && b.tonggakBaru === null);
const mk = (id: number, x: number | null, xk: number | null, pada: number): BarisPerforma => ({ id, chain: "solana", ca: "CA" + id, simbol: "S" + id, jenis: "early", jenis_semua: null, kartu_id: id, pada,
  harga_call: x === null ? null : 1, mc_call: 1e4, call_dari: "live", harga_puncak: x, mc_puncak: null, puncak_pada: pada + 5 * MNT, harga_kini: xk, mc_kini: null, kini_pada: pada, bacaan_terakhir: xk,
  x_puncak: x, x_kini: xk, tonggak: tonggakDari(x), status: "aktif", selesai_pada: null });
const rp = ringkasPerforma([mk(1, 25.4, 0.2, 1), mk(2, 1.2, 1.1, 2), mk(3, 6.2, 6.2, 3), mk(4, null, null, 4), mk(5, 2, 0.5, 5)], 10);
ok("ringkasan: 5 sinyal, 4 terukur, ≥2× 3, ≥5× 2, ≥10× 1, di atas harga 2; TOP urut 25,4 → 6,2 → 2 → 1,2", rp.ringkas.nSinyal === 5 && rp.ringkas.nTerukur === 4 && rp.ringkas.n2x === 3
  && rp.ringkas.n5x === 2 && rp.ringkas.n10x === 1 && rp.ringkas.nDiAtasHargaSinyal === 2 && rp.top.map((t) => t.xPuncak).join(",") === "25.4,6.2,2,1.2", rp);

// [2] alur DB
const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); _resetKartuLogUntukUji();
const SOL1 = "So1aNaPerfA111111111111111111111111111pump", SOL2 = "So1aNaPerfB111111111111111111111111111pump", BSC = "0x7e7e000000000000000000000000000000007e7e";
const T = Date.now();
catatKartu("early", `⚡ <b>EARLY · $AAA</b> · SOLANA\nMC $30K\n<code>${SOL1}</code>`, {}, d, T - 60_000);
catatKartu("conviction", `💎 <b>CONVICTION · $AAA</b> · SOLANA\n<code>${SOL1}</code>`, {}, d, T - 30_000); // lanjutan CA sama
catatKartu("forensik", `🔬 DEEP ANALYSIS · $BBB · SOLANA\n<code>${SOL2}</code>`, {}, d, T - 30_000);  // jenis tidak dihitung
catatKartu("topTier", `★ <b>TOP TIER · Orion menambah $CCC</b> · BSC\n<code>${BSC}</code>`, {}, d, T - 2 * JAM); // terlambat → tidak terukur
const nD = daftarkanSinyal(d, T);
const baris = d.prepare("SELECT * FROM sinyal_performa ORDER BY id").all() as BarisPerforma[];
ok("daftar: 2 sinyal (AAA early+conviction digabung, forensik tidak), CCC terlambat = tanpa_data", nD === 2 && baris.length === 2 && baris[0]!.status === "baru"
  && JSON.parse(baris[0]!.jenis_semua!).join(",") === "early,conviction" && baris[1]!.status === "tanpa_data", baris.map((r) => [r.ca, r.status, r.jenis_semua]));
ok("daftar ulang: tidak dobel", daftarkanSinyal(d, T + 1000) === 0 && (d.prepare("SELECT COUNT(*) n FROM sinyal_performa").get() as { n: number }).n === 2);
const harga: Record<string, number> = { [SOL1]: 0.001 };
const kutip = async (_c: string, cas: string[]) => new Map(cas.filter((c) => harga[c]).map((c) => [c, { harga: harga[c]!, mc: harga[c]! * 1e9 * 30, simbol: "AAA", pair: "PAIR1", liq: 50_000 }]));
const siar: unknown[] = [];
const lepas = dengarSiaran((p) => { if (p.jenis === "tonggak") siar.push(p); });
await kutipSinyal(d, T, kutip);
const r1 = d.prepare("SELECT * FROM sinyal_performa WHERE ca = ?").get(SOL1) as BarisPerforma;
ok("kutipan pertama ≤ 3 mnt: harga call live, status aktif, x 1", r1.status === "aktif" && r1.call_dari === "live" && r1.harga_call === 0.001 && r1.x_puncak === 1, r1);
harga[SOL1] = 0.0062; await kutipSinyal(d, T + 30_000, kutip);
ok("satu bacaan 6,2×: puncak belum naik, tanpa tonggak", (d.prepare("SELECT x_puncak FROM sinyal_performa WHERE ca = ?").get(SOL1) as { x_puncak: number }).x_puncak === 1 && siar.length === 0);
await kutipSinyal(d, T + 60_000, kutip);
const r3 = d.prepare("SELECT * FROM sinyal_performa WHERE ca = ?").get(SOL1) as BarisPerforma;
const tg = d.prepare("SELECT * FROM sinyal_tonggak").all() as Array<{ kelipatan: number }>;
ok("bacaan kedua 6,2×: puncak 6,2×, tonggak 5 tercatat + disiarkan sekali", Math.abs(r3.x_puncak! - 6.2) < 1e-9 && r3.tonggak === 5 && tg.length === 1 && tg[0]!.kelipatan === 5 && siar.length === 1, { r3, tg, siar });
await kutipSinyal(d, T + 90_000, kutip);
ok("bacaan ketiga sama: tidak ada tonggak/siaran baru", (d.prepare("SELECT COUNT(*) n FROM sinyal_tonggak").get() as { n: number }).n === 1 && siar.length === 1);
lepas();
const p = bacaPerforma({ periode: "24j", limit: 10 }, d, T + 2 * MNT);
const r4 = d.prepare("SELECT status, harga_call FROM sinyal_performa WHERE ca = ?").get(BSC) as { status: string; harga_call: number | null };
ok("CCC terlambat tetap tanpa_data sesudah kutipan (tidak ditebak dari harga kini)", r4.status === "tanpa_data" && r4.harga_call === null, r4);
ok("bacaPerforma 24j: 1 sinyal terukur (tanpa_data tidak dihitung), TOP AAA 6,2×, tonggak 1, semua 1", p.ringkas.nSinyal === 1 && p.top[0]!.simbol === "AAA" && p.tonggak.length === 1 && p.semua.length === 1, p);
ok("filter jenis=conviction (jenis_semua) → hanya AAA", bacaPerforma({ periode: "24j", jenis: "conviction" }, d, T + 2 * MNT).ringkas.nSinyal === 1);
ok("filter chain=bsc → kosong (CCC tidak terukur)", bacaPerforma({ periode: "24j", chain: "bsc" }, d, T + 2 * MNT).ringkas.nSinyal === 0);

// [3] API
const cfg = getConfig();
(cfg.dashboard as { kataSandi?: string | null }).kataSandi = null;
const { kunci, baris: bk } = buatKunciApi("ujiPerf"); cfg.apiLuar.kunci = [bk]; _resetApiLuarUntukUji();
const { buatApp } = await import("../dashboard/server.js");
const app = await buatApp();
const v2 = await app.inject({ method: "GET", url: "/api/v2/performa?periode=24j" });
const luar = await app.inject({ method: "GET", url: "/api/luar/v1/performa?periode=24j&limit=5", headers: { "x-api-key": kunci } });
const jl = JSON.parse(luar.body);
ok("/api/v2/performa 200 + top", v2.statusCode === 200 && JSON.parse(v2.body).top.length === 1);
ok("/api/luar/v1/performa: ringkas, top (tautan referral), tonggak, semua, catatan", luar.statusCode === 200 && jl.ringkas.nSinyal === 1 && jl.top[0].tautan.gmgn.includes("0xalpha_") && jl.tonggak.length === 1 && jl.semua.length === 1 && jl.catatan.includes("bukan saran beli"), jl);
const tgl = await app.inject({ method: "GET", url: "/api/luar/v1/performa/tonggak", headers: { "x-api-key": kunci } });
ok("/api/luar/v1/performa/tonggak → 1 tonggak dengan kelipatan & mcCall", tgl.statusCode === 200 && JSON.parse(tgl.body).n === 1 && JSON.parse(tgl.body).data.every((t: { kelipatan: number; mcCall: unknown }) => t.kelipatan >= 2 && "mcCall" in t), tgl.body.slice(0, 300));
ok("periode salah → 400", (await app.inject({ method: "GET", url: "/api/luar/v1/performa?periode=bulan", headers: { "x-api-key": kunci } })).statusCode === 400);

// 10 Okt 2026: kutipan tidak sah (JUPCAT/CHONK) — pool debu, pair lain melompat, baris lama
const rr = { pair_call: "PAIR1", bacaan_terakhir: 0.000151, harga_call: 0.000151 };
ok("kutipanSah: pair sama + likuiditas cukup → sah", kutipanSah(rr, { harga: 0.0002, mc: 2e5, simbol: null, pair: "PAIR1", liq: 20_000 }).sah);
ok("kutipanSah: likuiditas < $1rb → ditolak", !kutipanSah(rr, { harga: 0.0002, mc: 2e5, simbol: null, pair: "PAIR1", liq: 500 }).sah);
ok("kutipanSah: pair lain melompat 5.711× (JUPCAT) → ditolak, pair tetap", (() => { const h = kutipanSah(rr, { harga: 0.8624, mc: 8.6e8, simbol: null, pair: "PAIR_LAIN", liq: 9_000 }); return !h.sah && h.pairBaru === "PAIR1"; })());
ok("kutipanSah: pair berganti wajar (lulus DEX, harga 1,5×) → sah, pair baru dikunci", (() => { const h = kutipanSah(rr, { harga: 0.000226, mc: 2.3e5, simbol: null, pair: "PAIR_DEX", liq: 30_000 }); return h.sah && h.pairBaru === "PAIR_DEX"; })());
ok("kutipanSah: baris lama tanpa pair_call, lompat > 50× → ditolak", !kutipanSah({ pair_call: null, bacaan_terakhir: 0.0001, harga_call: 0.0001 }, { harga: 0.02, mc: 2e7, simbol: null, pair: "X", liq: 9_000 }).sah);
await app.close();
console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
