// KELUARGA D (17 Sep 2026) — "tape wallet lebih awal": wb_tape (Solana, whobought) & rh_tape (Robinhood).
// Pertanyaan brief: (1) berapa jeda tape → alert copyfomo untuk wallet yang sama, (2) apakah MASUK PADA BELI TAPE
// (bukan pada alert) menghasilkan edge, (3) edge per wallet dengan uji ketat lib, (4) wallet yang belinya
// mendahului alert ≥ 60 dtk.
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-d.ts --modal 40
//
// Aturan kejujuran yang dipakai di sini:
//   • Titik masuk = ts beli tape; harga masuk = snapshot pertama ≥ ts + 45 dtk (lib), fee+slippage nyata (lib).
//   • Semua penyaring memakai informasi yang ADA SAAT ITU saja (mis. "token belum pernah ada alert" dilihat dari
//     alert dengan pada < ts beli). Kohor yang pemilihan wallet-nya memakai seluruh periode DITANDAI in-sample.
//   • Jendela tape hanya ~6,5 hari (lebih pendek dari 14 hari alert) dan wb_tape Solana baru padat sejak 14 Sep →
//     pecah-waktu memakai jendela PADAT per chain (mulai = persentil 5 waktu beli chain itu), supaya paruh 1/paruh 2
//     benar-benar membelah sampel (bukan salah satunya kosong).
import fs from "node:fs";
import path from "node:path";
import { bukaDb, ujiKeluarga, ringkasEv, namaExit, type TitikMasuk, type Exit, type Evaluasi } from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const MODAL = arg("modal", 40), JEDA = 45_000, DEDUP_MS = 60 * 60e3, MIN_N_WALLET = 30;
const db = bukaDb();
const KINI = (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m;

// ---------- data mentah ----------
interface Beli { ts: number; wallet: string; handle: string; tok: string; tokenId: number; usd: number; chain: string }
const qBeli = (sql: string) => db.prepare(sql).all() as Beli[];
const wb = qBeli(`SELECT w.ts_ms ts, w.wallet wallet, lower(w.handle) handle, lower(w.token_address) tok, t.id tokenId,
    COALESCE(w.usd,0) usd, 'solana' chain
  FROM wb_tape w JOIN tokens t ON t.chain='solana' AND lower(t.address)=lower(w.token_address)
  WHERE w.side='BUY' AND EXISTS(SELECT 1 FROM token_snapshots s WHERE s.token_id=t.id AND s.ts BETWEEN w.ts_ms AND w.ts_ms+3600000 AND s.price_usd>0)
  ORDER BY w.ts_ms`);
const rh = qBeli(`SELECT w.ts_ms ts, w.wallet wallet, lower(w.handle) handle, lower(w.token) tok, t.id tokenId,
    COALESCE(w.usd,0) usd, 'robinhood' chain
  FROM rh_tape w JOIN tokens t ON t.chain='robinhood' AND lower(t.address)=lower(w.token)
  WHERE w.side='buy' AND w.is_stock=0 AND EXISTS(SELECT 1 FROM token_snapshots s WHERE s.token_id=t.id AND s.ts BETWEEN w.ts_ms AND w.ts_ms+3600000 AND s.price_usd>0)
  ORDER BY w.ts_ms`);

// rentang tape (untuk pecah-waktu yang jujur)
const rentang = db.prepare(`SELECT MIN(m) a, MAX(x) b FROM (SELECT MIN(ts_ms) m, MAX(ts_ms) x FROM wb_tape UNION ALL SELECT MIN(ts_ms), MAX(ts_ms) FROM rh_tape)`).get() as { a: number; b: number };
// volume tape per hari (konteks kejujuran: wb_tape baru padat sejak 14 Sep)
const perHariTape = db.prepare(`SELECT chain, d, SUM(c) c FROM (
    SELECT 'solana' chain, date(ts_ms/1000,'unixepoch') d, COUNT(*) c FROM wb_tape WHERE side='BUY' GROUP BY 2
    UNION ALL SELECT 'robinhood', date(ts_ms/1000,'unixepoch'), COUNT(*) FROM rh_tape WHERE side='buy' AND is_stock=0 GROUP BY 2)
  GROUP BY 1,2 ORDER BY 2`).all() as Array<{ chain: string; d: string; c: number }>;

// alert beli copyfomo, dikelompokkan per token dan per token+handle
const alerts = db.prepare("SELECT pada, lower(handle) h, chain, lower(ca) ca FROM kol_alert WHERE arah='beli' ORDER BY pada").all() as Array<{ pada: number; h: string; chain: string; ca: string }>;
const perToken = new Map<string, number[]>(), perTokenHandle = new Map<string, number[]>();
for (const a of alerts) {
  const k = `${a.chain}|${a.ca}`, k2 = `${k}|${a.h}`;
  (perToken.get(k) ?? perToken.set(k, []).get(k)!).push(a.pada);
  (perTokenHandle.get(k2) ?? perTokenHandle.set(k2, []).get(k2)!).push(a.pada);
}
const alertPertamaSesudah = (m: Map<string, number[]>, k: string, t: number) => m.get(k)?.find((p) => p >= t) ?? null;
const adaAlertSebelum = (m: Map<string, number[]>, k: string, t: number) => (m.get(k) ?? []).some((p) => p < t);

// ---------- (1) DIAGNOSTIK: jeda tape → alert copyfomo untuk WALLET/HANDLE YANG SAMA ----------
interface Diag { chain: string; beli: number; cocok: number; lag: number[]; lead60: number; negatif: number; perHandle: Map<string, { n: number; lead: number; medLag: number }> }
function diagnosa(rows: Beli[], chain: string): Diag {
  const lag: number[] = []; let cocok = 0, lead60 = 0, negatif = 0;
  const per = new Map<string, number[]>();
  for (const r of rows) {
    const a = alertPertamaSesudah(perTokenHandle, `${chain}|${r.tok}|${r.handle}`, r.ts - 3600e3);
    if (a == null) continue;
    cocok++; const L = (a - r.ts) / 1000; lag.push(L); if (L >= 60) lead60++; if (L < 0) negatif++;
    (per.get(r.handle) ?? per.set(r.handle, []).get(r.handle)!).push(L);
  }
  const perHandle = new Map<string, { n: number; lead: number; medLag: number }>();
  for (const [h, xs] of per) { const s = [...xs].sort((a, b) => a - b); perHandle.set(h, { n: xs.length, lead: xs.filter((v) => v >= 60).length, medLag: s[Math.floor(s.length / 2)]! }); }
  return { chain, beli: rows.length, cocok, lag: lag.sort((a, b) => a - b), lead60, negatif, perHandle };
}
// diagnosa dijalankan pada SEMUA baris tape (bukan hanya yang punya jalur harga) supaya jeda tidak bias
const wbSemua = qBeli("SELECT ts_ms ts, wallet wallet, lower(handle) handle, lower(token_address) tok, 0 tokenId, COALESCE(usd,0) usd, 'solana' chain FROM wb_tape WHERE side='BUY'");
const rhSemua = qBeli("SELECT ts_ms ts, wallet wallet, lower(handle) handle, lower(token) tok, 0 tokenId, COALESCE(usd,0) usd, 'robinhood' chain FROM rh_tape WHERE side='buy' AND is_stock=0");
const diagS = diagnosa(wbSemua, "solana"), diagR = diagnosa(rhSemua, "robinhood");
const kuantil = (xs: number[], p: number) => (xs.length ? Math.round(xs[Math.floor(xs.length * p)]!) : NaN);
for (const d of [diagS, diagR]) {
  console.log(`[diag ${d.chain}] beli tape ${d.beli} | cocok alert handle sama ${d.cocok} | lag dtk p10 ${kuantil(d.lag, 0.1)} p25 ${kuantil(d.lag, 0.25)} med ${kuantil(d.lag, 0.5)} p75 ${kuantil(d.lag, 0.75)} p90 ${kuantil(d.lag, 0.9)} | mendahului ≥60 dtk: ${d.lead60} | alert duluan (lag<0): ${d.negatif}`);
}

// ---------- (2) titik masuk: dedup 1 posisi per wallet+token per 60 mnt ----------
function dedup(rows: Beli[]): Beli[] {
  const seen = new Map<string, number>(), out: Beli[] = [];
  for (const r of rows) { const k = `${r.wallet}|${r.tok}`; const p = seen.get(k); if (p != null && r.ts - p < DEDUP_MS) continue; seen.set(k, r.ts); out.push(r); }
  return out;
}
const belSmentah = dedup(wb), belRmentah = dedup(rh);
// jendela PADAT per chain: mulai = persentil 5 waktu beli chain itu (wb_tape Solana baru padat sejak 14 Sep;
// tanpa ini seluruh sampel Solana jatuh di paruh 2 dan kriteria pecah-waktu jadi palsu)
const awalPadat = (rows: Beli[]) => (rows.length ? rows.map((r) => r.ts).sort((a, b) => a - b)[Math.floor(rows.length * 0.05)]! : rentang.a);
const AWAL_S = awalPadat(belSmentah), AWAL_R = awalPadat(belRmentah);
const belS = belSmentah.filter((r) => r.ts >= AWAL_S), belR = belRmentah.filter((r) => r.ts >= AWAL_R);
const HARI_S = (KINI - AWAL_S) / 86400e3, HARI_R = (KINI - AWAL_R) / 86400e3;
const TENGAH_S = KINI - (HARI_S / 2) * 86400e3, TENGAH_R = KINI - (HARI_R / 2) * 86400e3;
console.log(`[titik] solana ${wb.length} beli tape berjalur harga → ${belSmentah.length} dedup 60 mnt → ${belS.length} di jendela padat (mulai ${new Date(AWAL_S).toISOString().slice(0, 16)}, ${HARI_S.toFixed(2)} hari)`);
console.log(`[titik] robinhood ${rh.length} → ${belRmentah.length} → ${belR.length} (mulai ${new Date(AWAL_R).toISOString().slice(0, 16)}, ${HARI_R.toFixed(2)} hari)`);

// konteks per beli (hanya informasi yang ada saat itu, kecuali `leadPertama` yang dipakai untuk KLASIFIKASI wallet)
interface Konteks extends Beli { sudahAlert: boolean; leadPertama: number | null }
const konteks = (rows: Beli[], chain: string): Konteks[] => rows.map((r) => {
  const k = `${chain}|${r.tok}`, nxt = alertPertamaSesudah(perToken, k, r.ts);
  return { ...r, sudahAlert: adaAlertSebelum(perToken, k, r.ts), leadPertama: nxt == null ? null : (nxt - r.ts) / 1000 };
});
const kS = konteks(belS, "solana"), kR = konteks(belR, "robinhood");

// wallet "pemimpin" = ≥2 beli yang mendahului alert PERTAMA token ≥60 dtk (dan belum ada alert saat dia beli)
const pemimpin = (rows: Konteks[], sampai = Infinity, minKali = 2): Set<string> => {
  const c = new Map<string, number>();
  for (const r of rows) if (r.ts < sampai && !r.sudahAlert && r.leadPertama != null && r.leadPertama >= 60 && r.leadPertama <= 6 * 3600) c.set(r.wallet, (c.get(r.wallet) ?? 0) + 1);
  return new Set([...c].filter(([, n]) => n >= minKali).map(([w]) => w));
};
// wallet yang mendahului ALERT-NYA SENDIRI ≥60 dtk (bacaan harfiah brief)
const pemimpinSendiri = (rowsSemua: Beli[], chain: string): Set<string> => {
  const c = new Map<string, number>();
  for (const r of rowsSemua) {
    const a = alertPertamaSesudah(perTokenHandle, `${chain}|${r.tok}|${r.handle}`, r.ts - 3600e3);
    if (a != null && (a - r.ts) / 1000 >= 60) c.set(r.wallet, (c.get(r.wallet) ?? 0) + 1);
  }
  return new Set(c.keys());
};
const pmS = pemimpin(kS), pmR = pemimpin(kR);
const pmS1 = pemimpin(kS.filter((r) => r.ts < TENGAH_S), TENGAH_S), pmR1 = pemimpin(kR.filter((r) => r.ts < TENGAH_R), TENGAH_R);
const psS = pemimpinSendiri(wbSemua, "solana"), psR = pemimpinSendiri(rhSemua, "robinhood");

// konfluensi tape: ≥2 wallet berbeda beli token yang sama dalam 10 mnt → masuk pada beli wallet KE-2
function konfluensi(rows: Konteks[], jendela = 10 * 60e3): Konteks[] {
  const perTok = new Map<string, Konteks[]>();
  for (const r of rows) (perTok.get(r.tok) ?? perTok.set(r.tok, []).get(r.tok)!).push(r);
  const out: Konteks[] = [];
  for (const xs of perTok.values()) {
    const urut = [...xs].sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < urut.length; i++) {
      const r = urut[i]!, w = new Set<string>();
      for (let j = i - 1; j >= 0 && r.ts - urut[j]!.ts <= jendela; j--) w.add(urut[j]!.wallet);
      if (w.size >= 1 && !w.has(r.wallet)) { out.push(r); break; } // hanya pemicu pertama per token
    }
  }
  return out.sort((a, b) => a.ts - b.ts);
}

// ---------- (3) uji ----------
interface Kandidat {
  nama: string; chain: string; aturanMasuk: string; exit: string; n: number; menangPct: number; total: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; paruh1N: number; paruh2N: number; tetangga: number[]; tetanggaPositif: number; hariTerbesarPct: number;
  dd: number; tanpaFee: number; exitPositif: number; exitTotal: number; lolos: boolean; kenapa: string; catatan: string;
}
const kandidat: Kandidat[] = [];
function uji(nama: string, chain: string, aturan: string, rows: Konteks[], catatan = "", hariEval = HARI_S): void {
  if (rows.length === 0) { console.log(`— ${nama} | n 0 (tidak ada titik masuk)`); return; }
  const titik: TitikMasuk[] = rows.map((r) => ({ chain: r.chain, tokenId: r.tokenId, waktu: r.ts }));
  const hasil = ujiKeluarga(titik, { modal: MODAL, jeda: JEDA, kini: KINI, hari: hariEval });
  const best = hasil[0]!;
  const e: Evaluasi = best.ev, x: Exit = best.exit;
  const exitPositif = hasil.filter((h) => h.ev.tanpaTerbaik > 0).length;
  console.log(ringkasEv(nama, best) + ` | exit>0: ${exitPositif}/${hasil.length}`);
  kandidat.push({
    nama, chain, aturanMasuk: aturan, exit: namaExit(x), n: e.n, menangPct: +(e.menang * 100).toFixed(1), total: +e.total.toFixed(2),
    tanpaTerbaik: +e.tanpaTerbaik.toFixed(2), paruh1: +e.paruh1.tanpaTerbaik.toFixed(2), paruh2: +e.paruh2.tanpaTerbaik.toFixed(2),
    paruh1N: e.paruh1.n, paruh2N: e.paruh2.n, tetangga: e.tetangga.map((v) => +v.toFixed(2)), tetanggaPositif: e.tetangga.filter((v) => v > 0).length,
    hariTerbesarPct: +e.hariTerbesarPct.toFixed(1), dd: +e.dd.toFixed(2), tanpaFee: +e.tanpaFee.toFixed(2),
    exitPositif, exitTotal: hasil.length, lolos: e.lolos, kenapa: e.kenapa, catatan,
  });
}

console.log(`\nKINI ${new Date(KINI).toISOString()} | tape ${new Date(rentang.a).toISOString().slice(0, 16)} → ${new Date(rentang.b).toISOString().slice(0, 16)} | tengah sol ${new Date(TENGAH_S).toISOString().slice(0, 16)} / rh ${new Date(TENGAH_R).toISOString().slice(0, 16)} | modal $${MODAL}\n`);

for (const [tag, rows, pm, pm1, ps, hari, tengah] of [["sol", kS, pmS, pmS1, psS, HARI_S, TENGAH_S] as const, ["rh", kR, pmR, pmR1, psR, HARI_R, TENGAH_R] as const]) {
  const chain = tag === "sol" ? "solana" : "robinhood";
  uji(`D1-${tag}-semua-beli-tape`, chain, "setiap beli di tape (dedup 1 posisi/wallet/token/60 mnt)", rows, "", hari);
  uji(`D2-${tag}-token-belum-dialert`, chain, "beli tape pada token yang BELUM pernah kena alert copyfomo (pada < ts)", rows.filter((r) => !r.sudahAlert), "", hari);
  uji(`D3-${tag}-token-sudah-dialert`, chain, "beli tape pada token yang SUDAH kena alert copyfomo sebelumnya", rows.filter((r) => r.sudahAlert), "", hari);
  uji(`D4-${tag}-beli-besar-1k`, chain, "beli tape ≥ $1.000", rows.filter((r) => r.usd >= 1000), "", hari);
  uji(`D5-${tag}-beli-kecil-300`, chain, "beli tape < $300", rows.filter((r) => r.usd > 0 && r.usd < 300), "", hari);
  uji(`D6-${tag}-konfluensi-2wallet-10m`, chain, "≥2 wallet tape berbeda pada token sama dalam 10 mnt → masuk pada wallet ke-2", konfluensi(rows), "", hari);
  uji(`D7-${tag}-pemimpin-insample`, chain, "beli tape dari wallet yang ≥2× mendahului alert PERTAMA token ≥60 dtk (seluruh periode)", rows.filter((r) => pm.has(r.wallet)), "PEMILIHAN WALLET IN-SAMPLE (memakai seluruh periode) — bukan bukti prospektif", hari);
  uji(`D8-${tag}-pemimpin-walkforward`, chain, "wallet pemimpin ditetapkan dari paruh 1 saja; hanya beli paruh 2 yang diambil", rows.filter((r) => r.ts >= tengah && pm1.has(r.wallet)), "pecah-waktu memakai tengah PARUH 2 (sampel hanya paruh 2)", hari / 2);
  uji(`D9-${tag}-mendahului-alert-sendiri`, chain, "beli tape dari wallet yang pernah mendahului alert copyfomo-nya SENDIRI ≥60 dtk", rows.filter((r) => ps.has(r.wallet)), "PEMILIHAN WALLET IN-SAMPLE", hari);
  // per wallet
  const c = new Map<string, Konteks[]>();
  for (const r of rows) (c.get(r.wallet) ?? c.set(r.wallet, []).get(r.wallet)!).push(r);
  const besar = [...c].filter(([, xs]) => xs.length >= MIN_N_WALLET).sort((a, b) => b[1].length - a[1].length);
  console.log(`[per wallet ${tag}] ${besar.length} wallet dengan ≥${MIN_N_WALLET} beli tape berjalur harga`);
  for (const [w, xs] of besar) uji(`DW-${tag}-${xs[0]!.handle}-${w.slice(0, 6)}`, chain, `semua beli tape wallet ${w} (handle ${xs[0]!.handle})`, xs, "edge per wallet", hari);
}

// ---------- (4) tulis hasil ----------
kandidat.sort((a, b) => (Number(b.lolos) - Number(a.lolos)) || b.tanpaTerbaik - a.tanpaTerbaik);
const dir = path.join(process.cwd(), "docs", "riset");
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, "hasil-d.json"), JSON.stringify({
  keluarga: "D", dibuat: new Date().toISOString(), kini: KINI, modal: MODAL, jedaMs: JEDA, dedupMs: DEDUP_MS,
  tapeDari: rentang.a, tapeSampai: rentang.b,
  jendelaSolana: { mulai: AWAL_S, hari: +HARI_S.toFixed(3), tengah: TENGAH_S, titik: belS.length },
  jendelaRobinhood: { mulai: AWAL_R, hari: +HARI_R.toFixed(3), tengah: TENGAH_R, titik: belR.length },
  volumeTapeHarian: perHariTape,
  diagnostik: [diagS, diagR].map((d) => ({
    chain: d.chain, beliTape: d.beli, cocokAlertHandleSama: d.cocok, lagP10: kuantil(d.lag, 0.1), lagP25: kuantil(d.lag, 0.25),
    lagMedian: kuantil(d.lag, 0.5), lagP75: kuantil(d.lag, 0.75), lagP90: kuantil(d.lag, 0.9), mendahului60dtk: d.lead60, alertDuluan: d.negatif,
    perHandle: [...d.perHandle].filter(([, v]) => v.n >= 5).sort((a, b) => b[1].lead - a[1].lead).map(([h, v]) => ({ handle: h, n: v.n, lead60: v.lead, medLagDtk: Math.round(v.medLag) })),
  })),
  kandidat,
}, null, 2));

const f = (n: number) => (n >= 0 ? "+" : "") + n.toFixed(1);
const KOSONG: Kandidat = { nama: "-", chain: "-", aturanMasuk: "-", exit: "-", n: 0, menangPct: 0, total: 0, tanpaTerbaik: 0, paruh1: 0, paruh2: 0, paruh1N: 0, paruh2N: 0, tetangga: [], tetanggaPositif: 0, hariTerbesarPct: 0, dd: 0, tanpaFee: 0, exitPositif: 0, exitTotal: 0, lolos: false, kenapa: "tidak ada", catatan: "" };
const K = (nama: string): Kandidat => kandidat.find((k) => k.nama === nama) ?? KOSONG;
const baris = (k: Kandidat) => `| ${k.nama} | ${k.aturanMasuk} | ${k.exit} | ${k.n} | ${k.menangPct.toFixed(0)} % | ${f(k.total)} | ${f(k.tanpaTerbaik)} | ${f(k.paruh1)}/${f(k.paruh2)} (n ${k.paruh1N}/${k.paruh2N}) | ${k.tetanggaPositif}/4 | ${k.hariTerbesarPct.toFixed(0)} % | ${f(k.dd)} | ${f(k.tanpaFee)} | ${k.exitPositif}/${k.exitTotal} | ${k.lolos ? "**LOLOS**" : "GAGAL"} — ${k.kenapa}${k.catatan ? ` _(${k.catatan})_` : ""} |`;
const kepala = `| nama | aturan masuk PERSIS | exit | n | menang | total $ | tanpa terbaik $ | paruh 1/2 $ (n) | tetangga | hari terbesar | DD $ | tanpa fee $ | exit grid positif | status |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`;
const lolos = kandidat.filter((k) => k.lolos);
const md = `# Hasil keluarga D — tape wallet lebih awal (wb_tape Solana, rh_tape Robinhood)

_Dibuat ${new Date().toISOString()} · modal $${MODAL} · jeda masuk 45 dtk · KINI = MAX(kol_alert.pada) = ${new Date(KINI).toISOString()}_
_Perintah: \`BT_DB=<bt-data.db> npx tsx src2/alat/bt-d.ts --modal ${MODAL}\`_

## Ringkasan

Keluarga D menguji apakah tape wallet (whobought Solana, Robinhood trenches) memberi sinyal **lebih awal** daripada alert copyfomo, dan apakah masuk pada beli tape (bukan pada alert) punya edge. Jawabannya dua kali tidak.
Temuan utama: **tape dan alert copyfomo praktis adalah peristiwa yang sama** — untuk wallet/handle yang sama, jeda tape → alert median ${kuantil(diagS.lag, 0.5)} dtk di Solana dan ${kuantil(diagR.lag, 0.5)} dtk di Robinhood; hanya ${diagS.lead60} dari ${diagS.cocok} kecocokan Solana dan ${diagR.lead60} dari ${diagR.cocok} kecocokan Robinhood yang mendahului alert ≥ 60 dtk, sementara ${diagS.negatif} resp. ${diagR.negatif} kecocokan justru datang SESUDAH alert. Premis keluarga D (“tape mendahului alert ≥ 60 dtk”) karena itu **tidak terbukti**: tidak ada latensi yang bisa dipanen.
Masuk pada setiap beli tape juga rugi besar: D1-sol ${f(kandidat.find((k) => k.nama === "D1-sol-semua-beli-tape")?.total ?? 0)} atas n ${kandidat.find((k) => k.nama === "D1-sol-semua-beli-tape")?.n ?? 0} dan D1-rh ${f(kandidat.find((k) => k.nama === "D1-rh-semua-beli-tape")?.total ?? 0)} atas n ${kandidat.find((k) => k.nama === "D1-rh-semua-beli-tape")?.n ?? 0} pada exit TERBAIK dari grid — dan pada kedua kohor itu **0 dari ${kandidat.find((k) => k.nama === "D1-sol-semua-beli-tape")?.exitTotal ?? 36} kombinasi exit** yang positif.
${lolos.length ? `Yang LOLOS uji ketat: ${lolos.map((k) => k.nama).join(", ")}.` : `**Tidak ada satu pun dari ${kandidat.length} kandidat yang LOLOS uji ketat** (tanpa-terbaik > 0, kedua paruh > 0 dengan n ≥ 8, ≥ 3/4 tetangga > 0, satu hari ≤ 60 %, n ≥ 30). Yang paling dekat (hanya 1–2 kriteria gagal): ${kandidat.filter((k) => !k.lolos && k.tanpaTerbaik > 0).map((k) => `${k.nama} (${f(k.tanpaTerbaik)}, gagal: ${k.kenapa})`).join("; ") || "tidak ada"}.`}

## Jendela data (WAJIB dibaca sebelum memakai angka mana pun)

Tape tersedia ${new Date(rentang.a).toISOString().slice(0, 16)} → ${new Date(rentang.b).toISOString().slice(0, 16)}, tapi **wb_tape Solana baru padat sejak 14 Sep**:

| tanggal | ${[...new Set(perHariTape.map((r) => r.chain))].join(" | ")} |
| --- | --- | --- |
${[...new Set(perHariTape.map((r) => r.d))].map((d) => `| ${d} | ${[...new Set(perHariTape.map((r) => r.chain))].map((c) => perHariTape.find((r) => r.d === d && r.chain === c)?.c ?? 0).join(" | ")} |`).join("\n")}

Karena itu pecah-waktu memakai **jendela padat per chain** (mulai = persentil 5 waktu beli chain itu): Solana mulai ${new Date(AWAL_S).toISOString().slice(0, 16)} (${HARI_S.toFixed(2)} hari, tengah ${new Date(TENGAH_S).toISOString().slice(0, 16)}), Robinhood mulai ${new Date(AWAL_R).toISOString().slice(0, 16)} (${HARI_R.toFixed(2)} hari, tengah ${new Date(TENGAH_R).toISOString().slice(0, 16)}). Tanpa koreksi ini seluruh sampel Solana jatuh di paruh 2 dan kriteria pecah-waktu jadi palsu. Konsekuensinya: **sampel Solana hanya ~${HARI_S.toFixed(1)} hari** — bahkan kalau ada kandidat yang lolos, bukti waktunya terlalu pendek untuk dipakai live.

## Diagnostik jeda tape → alert copyfomo (wallet/handle yang sama)

| chain | beli tape | cocok alert handle sama | p10 | p25 | median | p75 | p90 | mendahului ≥ 60 dtk | alert duluan (lag < 0) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${[diagS, diagR].map((d) => `| ${d.chain} | ${d.beli} | ${d.cocok} | ${kuantil(d.lag, 0.1)} | ${kuantil(d.lag, 0.25)} | ${kuantil(d.lag, 0.5)} | ${kuantil(d.lag, 0.75)} | ${kuantil(d.lag, 0.9)} | ${d.lead60} | ${d.negatif} |`).join("\n")}

Handle dengan ≥ 5 kecocokan, diurutkan dari yang paling sering mendahului:

| chain | handle | kecocokan | mendahului ≥ 60 dtk | median lag (dtk) |
| --- | --- | --- | --- | --- |
${[diagS, diagR].map((d) => [...d.perHandle].filter(([, v]) => v.n >= 5).sort((a, b) => b[1].lead - a[1].lead).slice(0, 12).map(([h, v]) => `| ${d.chain} | ${h} | ${v.n} | ${v.lead} | ${Math.round(v.medLag)} |`).join("\n")).join("\n")}

## Kandidat (semua diuji, lolos maupun gagal)

${kepala}
${kandidat.map(baris).join("\n")}

## Pelajaran

1. **Tape bukan sinyal lebih awal.** Median jeda ~0 dtk berarti tape whobought/Robinhood dan copyfomo memakai peristiwa on-chain yang sama dan sampai ke kita dalam hitungan detik yang sama; tidak ada 60 dtk yang bisa dicuri. Peristiwa “beli tape mendahului alert-nya sendiri ≥ 60 dtk” hanya ${diagS.lead60} kali di Solana dan ${diagR.lead60} kali di Robinhood selama seluruh jendela — terlalu sedikit untuk jadi aturan dagang sendiri (dan sebagian besar berasal dari satu-dua handle). Yang bisa diuji, D9 (semua beli dari wallet yang PERNAH mendahului), rugi di kedua chain: ${f(K("D9-sol-mendahului-alert-sendiri").total)} / ${f(K("D9-rh-mendahului-alert-sendiri").total)}.
2. **Nilai tape yang tersisa bukan kecepatan, tapi cakupan wallet**: ${new Set(wb.map((r) => r.wallet)).size} wallet Solana dan ${new Set(rh.map((r) => r.wallet)).size} wallet Robinhood berjalur harga, sebagian besar tidak pernah muncul sebagai handle alert copyfomo. Itulah yang diuji di D1–D9/DW — dan hasilnya rugi di hampir semua kohor.
3. **Satu-satunya arah yang tidak langsung mati: token yang BELUM pernah dialert** (D2). Di Solana ${f(K("D2-sol-token-belum-dialert").tanpaTerbaik)} tanpa terbaik atas n ${K("D2-sol-token-belum-dialert").n} pada exit terbaik, tapi hanya ${K("D2-sol-token-belum-dialert").tetanggaPositif}/4 exit tetangga positif dan ${K("D2-sol-token-belum-dialert").exitPositif}/${K("D2-sol-token-belum-dialert").exitTotal} kombinasi exit yang positif → kemungkinan besar kebetulan pemilihan exit, bukan edge. Kebalikannya (D3, token yang sudah dialert) rugi besar di kedua chain (${f(K("D3-sol-token-sudah-dialert").total)} Solana, ${f(K("D3-rh-token-sudah-dialert").total)} Robinhood): mengikuti tape pada token yang sudah panas = membeli dari tangan yang sedang keluar.
4. **Bias semesta token (WAJIB dibaca).** Titik masuk hanya bisa disimulasikan bila token punya token_snapshots — dan snapshot sebagian besar hanya ada untuk token yang dipantau bot (umumnya karena kena alert). Dari beli tape Solana hanya ${wb.length}/${wbSemua.length} punya jalur harga, Robinhood ${rh.length}/${rhSemua.length}. Jadi semua angka di sini berlaku untuk “beli tape pada token yang sudah dipantau bot”, bukan untuk seluruh tape. Untuk menguji tape pada token yang sama sekali baru, perlu ekspor harga per menit untuk token tape (belum ada).
5. Kohor bertanda IN-SAMPLE (D7, D9) memilih wallet dengan melihat seluruh periode; angkanya tidak boleh dipakai sebagai bukti prospektif — dan tetap rugi, jadi tidak ada yang disembunyikan. D8 adalah versi walk-forward-nya: sampelnya hanya paruh 2, dievaluasi dengan tengah paruh 2 sendiri, dan juga rugi.
6. **Fee memakan hampir semua**: hampir setiap kohor punya \`tanpa fee\` positif tetapi \`total\` negatif (D1-sol: tanpa fee ${f(K("D1-sol-semua-beli-tape").tanpaFee)} → dengan fee ${f(K("D1-sol-semua-beli-tape").total)} atas n ${K("D1-sol-semua-beli-tape").n}; D1-rh: ${f(K("D1-rh-semua-beli-tape").tanpaFee)} → ${f(K("D1-rh-semua-beli-tape").total)}). Pada modal \$${MODAL}, biaya tetap + slippage 1,5 % dua arah menelan seluruh rata-rata edge tape. Konsisten dengan temuan copyfomo umum di brief.

## Bug / catatan pustaka

- \`evaluasi()\` memakai \`tengah\` dari \`kini − hari/2\`. Untuk keluarga yang datanya lebih pendek dari \`hari\` (tape 6,5 hari vs alert 14 hari), memakai \`hari = 14\` membuat SELURUH sampel jatuh di paruh 2 dan kriteria pecah-waktu jadi palsu. Di sini \`hari\` disetel = rentang tape. Saran: lib menghitung \`tengah\` dari median waktu trade, bukan dari \`kini − hari/2\`.
- \`simulasi()\` mengisi TP1 pada harga TP1 persis (\`hargaMasuk * (1 + tp1/100)\`) walau snapshot melompat jauh di atasnya; ini konservatif untuk TP, tapi tidak simetris dengan SL yang memakai \`min(p, slH)\`. Tidak diubah (lib beku), hanya dicatat.
- \`tetanggaDari()\` untuk \`sl\` mengembalikan 35 bila sl ≥ 50 dan sl+15 bila < 50; untuk sl = 35 tetangganya 50 — sehingga grid tetangga tidak pernah menguji SL lebih ketat dari 25. Dicatat saja.
`;
fs.writeFileSync(path.join(dir, "hasil-d.md"), md);
console.log(`\ndisimpan: docs/riset/hasil-d.md & hasil-d.json | kandidat ${kandidat.length} | lolos ${lolos.length}`);
