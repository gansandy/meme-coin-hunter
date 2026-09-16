// BANTAHAN VARIAN AP (17 Sep 2026) — agen skeptis. Tugas: mencoba MEMBATALKAN klaim keluarga B / varian AP
// ("masuk pada post pertama sebuah token di grup alpha fomomulti, Solana, token sudah dilacak bot sebelum post";
// exit SL25 TP150/50 tr30 ts60, modal $40, jeda 45 dtk → n 116, total +1046.3, tanpa terbaik +866.8, kedua paruh positif).
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-bantah-ap.ts --modal 40
//   (opsi: --out docs/riset/bantah-ap)
//
// Aturan masuk direplikasi PERSIS seperti kode live `src2/belajar/apPostAlpha.ts::periksaAp`, bukan seperti bt-b.ts:
//   1. ambil post PERTAMA sebuah CA di SELURUH tabel caller_post (semua chat) — post ke-2 dst. ditolak;
//   2. post pertama itu harus terjadi di chat `fomomulti` (config ap.chats);
//   3. token harus sudah ada di tabel `tokens` pada chain solana dengan first_seen_at < waktu post.
// Harga masuk = snapshot pertama ≥ post + jeda (lib-bt, tanpa look-ahead). Fee/slippage/SL & evaluasi dari lib-bt.
//
// Tujuh serangan: (a) token unik & konsentrasi, (b) exit "data putus", (c) jeda 120/180 dtk, (d) apakah saringan
// "token sudah dilacak" menyelundupkan informasi masa depan (first_seen_at berasal dari alert copyfomo?),
// (e) hari terbesar dihitung terhadap NET, (f) sensitivitas SL/TP, (g) panjang jendela caller_post.
import fs from "node:fs";
import path from "node:path";
import { bukaDb, loadJalur, indeksMasuk, simulasiLengkap, evaluasi, namaExit, f1, FEE_DEFAULT, type Exit, type Trade, type Evaluasi } from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = arg("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const MODAL = arg("modal", 40);
const JEDA = 45_000;
const JENDELA_JAM = 6;
const OUT = argS("out", "docs/riset/bantah-ap");
const CHAT_AP = ["fomomulti"];
const CHAIN_AP = "solana";
const EXIT_AP: Exit = { sl: 25, tp1: 150, porsi: 0.5, trail: 30, ts: 60 }; // config.ap.exit
const ISO = (ms: number) => new Date(ms).toISOString().replace("T", " ").slice(0, 16);

// ────────────────────────────── (g) jendela caller_post ──────────────────────────────
const rentangPost = db.prepare("SELECT COUNT(*) n, MIN(pada) mn, MAX(pada) mx FROM caller_post").get() as { n: number; mn: number; mx: number };
const HARI_POST = (KINI - rentangPost.mn) / 86400e3;
const HARI_POST_NYATA = (rentangPost.mx - rentangPost.mn) / 86400e3;
const TENGAH = KINI - (HARI_POST / 2) * 86400e3;
const perChat = db.prepare("SELECT chat, COUNT(*) n, MIN(pada) mn, MAX(pada) mx FROM caller_post GROUP BY chat ORDER BY n DESC").all() as Array<{ chat: string; n: number; mn: number; mx: number }>;

// ────────────────────────────── replikasi aturan AP ──────────────────────────────
interface Titik { ca: string; pada: number; chat: string; tokenId: number; symbol: string | null; firstSeen: number }
const semuaPost = db.prepare("SELECT lower(ca) ca, chat, pada, dm_id dmId FROM caller_post ORDER BY pada").all() as Array<{ ca: string; chat: string; pada: number; dmId: number }>;
const pertamaPerCa = new Map<string, { ca: string; chat: string; pada: number }>();
for (const p of semuaPost) if (!pertamaPerCa.has(p.ca)) pertamaPerCa.set(p.ca, p);

const stmtTok = db.prepare("SELECT id, symbol, first_seen_at fs FROM tokens WHERE lower(address) = ? AND chain = ? ORDER BY first_seen_at ASC LIMIT 1");
const tolak = { bukanChatAp: 0, tokenTakAda: 0, belumDilacak: 0 };
const titikAp: Titik[] = [];
const titikTanpaSaringDilacak: Titik[] = [];
for (const p of pertamaPerCa.values()) {
  if (!CHAT_AP.includes(p.chat)) { tolak.bukanChatAp++; continue; }
  const tok = stmtTok.get(p.ca, CHAIN_AP) as { id: number; symbol: string | null; fs: number } | undefined;
  if (!tok) { tolak.tokenTakAda++; continue; }
  const t: Titik = { ca: p.ca, pada: p.pada, chat: p.chat, tokenId: tok.id, symbol: tok.symbol, firstSeen: tok.fs };
  titikTanpaSaringDilacak.push(t);
  if (!(tok.fs < p.pada)) { tolak.belumDilacak++; continue; }
  titikAp.push(t);
}
titikAp.sort((a, b) => a.pada - b.pada);
titikTanpaSaringDilacak.sort((a, b) => a.pada - b.pada);

// ────────────────────────────── mesin: titik → trade ──────────────────────────────
interface Baris { t: Titik; trade: Trade; jedaMnt: number; nSnap: number }
function jalankan(titik: Titik[], x: Exit, jeda: number, modal = MODAL): Baris[] {
  const out: Baris[] = [];
  for (const t of titik) {
    const s = loadJalur(t.tokenId, t.pada - 60e3, t.pada + JENDELA_JAM * 3600e3);
    const i0 = indeksMasuk(s, t.pada + jeda);
    if (i0 < 0) continue;
    out.push({ t, trade: simulasiLengkap(s, i0, x, modal, FEE_DEFAULT[CHAIN_AP]!), jedaMnt: (s[i0]!.ts - t.pada) / 60e3, nSnap: s.length - i0 });
  }
  return out.sort((a, b) => a.trade.pada - b.trade.pada);
}
const ev = (titik: Titik[], x: Exit, jeda: number, modal = MODAL): Evaluasi =>
  evaluasi(jalankan(titik, x, jeda, modal).map((b) => b.trade), (xx) => jalankan(titik, xx, jeda, modal).map((b) => b.trade), x, TENGAH, 30);
const ringkas = (e: Evaluasi) => ({ n: e.n, menangPct: +(e.menang * 100).toFixed(1), total: +e.total.toFixed(1), tanpaTerbaik: +e.tanpaTerbaik.toFixed(1), paruh1: +e.paruh1.tanpaTerbaik.toFixed(1), paruh2: +e.paruh2.tanpaTerbaik.toFixed(1), n1: e.paruh1.n, n2: e.paruh2.n, dd: +e.dd.toFixed(1), lolos: e.lolos, kenapa: e.kenapa });

const dasar = jalankan(titikAp, EXIT_AP, JEDA);
const evDasar = ev(titikAp, EXIT_AP, JEDA);
const net = dasar.reduce((a, b) => a + b.trade.net, 0);
const kotor = dasar.filter((b) => b.trade.net > 0).reduce((a, b) => a + b.trade.net, 0);

console.log(`\n═══ BANTAHAN AP ═══`);
console.log(`KINI ${ISO(KINI)} | modal $${MODAL} | exit ${namaExit(EXIT_AP)} | jeda ${JEDA / 1000} dtk`);
console.log(`(g) caller_post: ${rentangPost.n} baris, ${ISO(rentangPost.mn)} → ${ISO(rentangPost.mx)} = ${HARI_POST_NYATA.toFixed(2)} hari data, ${HARI_POST.toFixed(2)} hari sampai KINI`);
for (const c of perChat) console.log(`     @${c.chat}: ${c.n} baris, ${ISO(c.mn)} → ${ISO(c.mx)}`);
console.log(`Titik AP (post pertama CA di seluruh caller_post + chat fomomulti + token solana first_seen_at < post): ${titikAp.length}`);
console.log(`   tolak: post pertama bukan di fomomulti ${tolak.bukanChatAp}, token solana tak ada di tabel tokens ${tolak.tokenTakAda}, token baru dikenal saat/sesudah post ${tolak.belumDilacak}`);
console.log(`Dasar: ${JSON.stringify(ringkas(evDasar))}`);

// ────────────────────────────── (a) token unik & konsentrasi ──────────────────────────────
const tokenUnik = new Set(dasar.map((b) => b.t.tokenId)).size;
const caUnik = new Set(dasar.map((b) => b.t.ca)).size;
const urut = [...dasar].sort((a, b) => b.trade.net - a.trade.net);
const pct = (v: number, p: number) => (p === 0 ? 0 : +((v / p) * 100).toFixed(1));
const topN = (k: number) => urut.slice(0, k).reduce((a, b) => a + b.trade.net, 0);
const konsentrasi = {
  nTrade: dasar.length, tokenUnik, caUnik, net: +net.toFixed(1), untungKotor: +kotor.toFixed(1),
  top1: +topN(1).toFixed(1), top1PctNet: pct(topN(1), net), top1PctKotor: pct(topN(1), kotor),
  top2: +topN(2).toFixed(1), top2PctNet: pct(topN(2), net), top3: +topN(3).toFixed(1), top3PctNet: pct(topN(3), net), top3PctKotor: pct(topN(3), kotor),
  top5: +topN(5).toFixed(1), top5PctNet: pct(topN(5), net), top10PctNet: pct(topN(10), net),
  tanpaTop3: +(net - topN(3)).toFixed(1), tanpaTop5: +(net - topN(5)).toFixed(1),
  teratas: urut.slice(0, 5).map((b) => ({ symbol: b.t.symbol, ca: b.t.ca.slice(0, 8), pada: ISO(b.t.pada), net: +b.trade.net.toFixed(1), alasan: b.trade.alasan })),
};
console.log(`\n(a) token unik ${tokenUnik} dari ${dasar.length} trade (${caUnik} CA unik) → 1 trade/token, tidak ada token yang dipakai dua kali.`);
console.log(`    net ${f1(net)} | top1 ${konsentrasi.top1PctNet}% net (${konsentrasi.top1PctKotor}% dari untung kotor) | top3 ${konsentrasi.top3PctNet}% | top5 ${konsentrasi.top5PctNet}% | tanpa top3 ${f1(konsentrasi.tanpaTop3)} | tanpa top5 ${f1(konsentrasi.tanpaTop5)}`);
console.log(`    5 teratas: ${konsentrasi.teratas.map((t) => `$${t.symbol}=${f1(t.net)}(${t.alasan})`).join(", ")}`);

// ────────────────────────────── (b) exit "data putus" ──────────────────────────────
const perAlasan = new Map<string, { n: number; net: number }>();
for (const b of dasar) { const c = perAlasan.get(b.trade.alasan) ?? { n: 0, net: 0 }; c.n++; c.net += b.trade.net; perAlasan.set(b.trade.alasan, c); }
const putus = dasar.filter((b) => b.trade.alasan === "data putus");
const titikTanpaPutus = titikAp.filter((t) => !putus.some((p) => p.t.ca === t.ca));
const evTanpaPutus = ev(titikTanpaPutus, EXIT_AP, JEDA);
// "akhir data" = jendela 6 jam habis dengan posisi masih terbuka → dijual di harga snapshot terakhir; juga rentan.
const akhir = dasar.filter((b) => b.trade.alasan === "akhir data");
const titikTanpaPutusAkhir = titikAp.filter((t) => !putus.some((p) => p.t.ca === t.ca) && !akhir.some((p) => p.t.ca === t.ca));
const evTanpaPutusAkhir = ev(titikTanpaPutusAkhir, EXIT_AP, JEDA);
const dataPutus = {
  perAlasan: Object.fromEntries([...perAlasan].map(([k, v]) => [k, { n: v.n, pctN: pct(v.n, dasar.length), net: +v.net.toFixed(1), pctNet: pct(v.net, net) }])),
  nPutus: putus.length, netPutus: +putus.reduce((a, b) => a + b.trade.net, 0).toFixed(1),
  tanpaPutus: ringkas(evTanpaPutus), tanpaPutusDanAkhirData: ringkas(evTanpaPutusAkhir),
};
console.log(`\n(b) alasan keluar: ${[...perAlasan].map(([k, v]) => `${k} ${v.n} (${pct(v.n, dasar.length)}% n, ${f1(v.net)} = ${pct(v.net, net)}% net)`).join(" | ")}`);
console.log(`    buang trade "data putus" (${putus.length}): ${JSON.stringify(ringkas(evTanpaPutus))}`);
console.log(`    buang "data putus" + "akhir data" (${putus.length + akhir.length}): ${JSON.stringify(ringkas(evTanpaPutusAkhir))}`);

// ────────────────────────────── (c) jeda masuk 45 / 120 / 180 dtk ──────────────────────────────
const sweepJeda = [45e3, 60e3, 90e3, 120e3, 180e3, 300e3, 600e3].map((j) => ({ jedaDtk: j / 1000, ...ringkas(ev(titikAp, EXIT_AP, j)) }));
console.log(`\n(c) jeda masuk (exit DIKUNCI ${namaExit(EXIT_AP)}):`);
for (const s of sweepJeda) console.log(`    ${String(s.jedaDtk).padStart(3)} dtk | n ${s.n} menang ${s.menangPct}% total ${f1(s.total)} tanpaTerbaik ${f1(s.tanpaTerbaik)} paruh ${f1(s.paruh1)}/${f1(s.paruh2)} | ${s.kenapa}`);

// ────────────────────────────── (d) apakah "token sudah dilacak" = informasi masa depan? ──────────────────────────────
// first_seen_at hanya ditulis saat INSERT (repos.ts: ON CONFLICT tidak menyentuhnya) → nilainya waktu masa lalu, kausal.
// Pertanyaan sebenarnya: DARI MANA token itu dikenal? Kalau mayoritas karena alert copyfomo lebih dulu, maka AP diam-diam
// = "alert copyfomo lalu post alpha" — pola yang menurut hasil-b RUGI (B7-SOL: n 35, tanpa terbaik −161.8).
const stmtAlertSebelum = db.prepare("SELECT COUNT(*) n, MAX(pada) mx FROM kol_alert WHERE lower(ca) = ? AND pada < ?");
const stmtAlertSesudah = db.prepare("SELECT MIN(pada) mn FROM kol_alert WHERE lower(ca) = ? AND pada > ?");
const anotasi = titikAp.map((t) => {
  const a = stmtAlertSebelum.get(t.ca, t.pada) as { n: number; mx: number | null };
  const b = stmtAlertSesudah.get(t.ca, t.pada) as { mn: number | null };
  return { t, nAlertSebelum: a.n, alertTerakhirMnt: a.mx === null ? null : (t.pada - a.mx) / 60e3, alertBerikutMnt: b.mn === null ? null : (b.mn - t.pada) / 60e3, dilacakJam: (t.pada - t.firstSeen) / 3600e3 };
});
const med = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]! : 0);
const adaAlertSebelum = anotasi.filter((x) => x.nAlertSebelum > 0);
const alert6j = anotasi.filter((x) => x.alertTerakhirMnt !== null && x.alertTerakhirMnt <= 360);
const tanpaAlert = anotasi.filter((x) => x.nAlertSebelum === 0);
const setCa = (xs: typeof anotasi) => titikAp.filter((t) => xs.some((x) => x.t.ca === t.ca));
const evAdaAlert = ev(setCa(adaAlertSebelum), EXIT_AP, JEDA), evAlert6j = ev(setCa(alert6j), EXIT_AP, JEDA), evTanpaAlert = ev(setCa(tanpaAlert), EXIT_AP, JEDA);
const evTanpaSaringDilacak = ev(titikTanpaSaringDilacak, EXIT_AP, JEDA);
// Post mendahului alert copyfomo? (arah panah waktu — inti klaim "atensi grup alpha lebih dulu")
const mendahului = anotasi.filter((x) => x.alertBerikutMnt !== null && x.alertBerikutMnt <= 360).length;
const lookahead = {
  dilacakSebelumPostJamMedian: +med(anotasi.map((x) => x.dilacakJam)).toFixed(2),
  dilacakKurang1Jam: anotasi.filter((x) => x.dilacakJam < 1).length,
  nAdaAlertSebelumPost: adaAlertSebelum.length, pctAdaAlertSebelumPost: pct(adaAlertSebelum.length, anotasi.length),
  nAlertKurang6Jam: alert6j.length, pctAlertKurang6Jam: pct(alert6j.length, anotasi.length),
  jedaAlertKePostMntMedian: +med(alert6j.map((x) => x.alertTerakhirMnt!)).toFixed(1),
  nPostMendahuluiAlert6j: mendahului, pctPostMendahuluiAlert6j: pct(mendahului, anotasi.length),
  subsetAdaAlertSebelum: ringkas(evAdaAlert), subsetAlert6jSebelum: ringkas(evAlert6j), subsetTanpaAlertSebelum: ringkas(evTanpaAlert),
  tanpaSaringSudahDilacak: ringkas(evTanpaSaringDilacak), nTitikTanpaSaring: titikTanpaSaringDilacak.length,
};
console.log(`\n(d) first_seen_at ditulis hanya saat INSERT (repos.ts) → kausal. Token sudah dilacak median ${lookahead.dilacakSebelumPostJamMedian} jam sebelum post (< 1 jam: ${lookahead.dilacakKurang1Jam}).`);
console.log(`    ada alert copyfomo SEBELUM post: ${adaAlertSebelum.length}/${anotasi.length} (${lookahead.pctAdaAlertSebelumPost}%); ≤ 6 jam sebelum: ${alert6j.length} (${lookahead.pctAlertKurang6Jam}%, median ${lookahead.jedaAlertKePostMntMedian} mnt sebelum post)`);
console.log(`    post mendahului alert copyfomo ≤ 6 jam: ${mendahului} (${lookahead.pctPostMendahuluiAlert6j}%)`);
console.log(`    subset "ada alert sebelum post" : ${JSON.stringify(ringkas(evAdaAlert))}`);
console.log(`    subset "alert ≤ 6 jam sebelum"  : ${JSON.stringify(ringkas(evAlert6j))}`);
console.log(`    subset "tak ada alert sebelum"  : ${JSON.stringify(ringkas(evTanpaAlert))}`);
console.log(`    tanpa saringan "sudah dilacak" (${titikTanpaSaringDilacak.length} titik): ${JSON.stringify(ringkas(evTanpaSaringDilacak))}`);

// Bias liputan snapshot: titik yang TIDAK punya jalur harga sama sekali diam-diam dibuang oleh mesin uji.
const tanpaJalur = titikAp.length - dasar.length;
console.log(`    liputan: ${dasar.length}/${titikAp.length} titik punya snapshot ≥ post+45 dtk; ${tanpaJalur} dibuang diam-diam (di live posisi tetap dibuka) — jeda masuk nyata median ${med(dasar.map((b) => b.jedaMnt)).toFixed(2)} mnt, p90 ${[...dasar.map((b) => b.jedaMnt)].sort((a, b) => a - b)[Math.floor(dasar.length * 0.9)]!.toFixed(2)} mnt`);

// ────────────────────────────── (e) hari terbesar terhadap NET ──────────────────────────────
const perHari = evDasar.perHari;
const hariUntung = Object.entries(perHari).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
const hariTerbesarNet = net > 0 ? pct(hariUntung[0]?.[1] ?? 0, net) : 0;
const dua = (hariUntung[0]?.[1] ?? 0) + (hariUntung[1]?.[1] ?? 0);
const hari = {
  nHari: Object.keys(perHari).length, hariTerbesarPctLib: +evDasar.hariTerbesarPct.toFixed(1), hariTerbesarPctNet: hariTerbesarNet,
  hariTerbaik: hariUntung[0]?.[0] ?? null, hariTerbaikNet: +(hariUntung[0]?.[1] ?? 0).toFixed(1),
  dua_hariTerbaikPctNet: pct(dua, net), tanpaHariTerbaik: +(net - (hariUntung[0]?.[1] ?? 0)).toFixed(1),
  perHari: Object.fromEntries(Object.entries(perHari).map(([k, v]) => [k, +v.toFixed(1)])),
};
console.log(`\n(e) hari terbesar: lib hitung ${hari.hariTerbesarPctLib}% (dari JUMLAH HARI UNTUNG saja) — terhadap NET sesungguhnya ${hariTerbesarNet}% (${hari.hariTerbaik} = ${f1(hari.hariTerbaikNet)} dari net ${f1(net)}); 2 hari terbaik ${hari.dua_hariTerbaikPctNet}% net; tanpa hari terbaik ${f1(hari.tanpaHariTerbaik)}`);
console.log(`    per hari: ${Object.entries(hari.perHari).map(([k, v]) => `${k.slice(5)} ${f1(v)}`).join(" | ")}`);

// ────────────────────────────── (f) sensitivitas SL 20/25/30 × TP1 100/150/200 ──────────────────────────────
const sens: Array<{ sl: number; tp1: number } & ReturnType<typeof ringkas>> = [];
for (const sl of [20, 25, 30]) for (const tp1 of [100, 150, 200]) sens.push({ sl, tp1, ...ringkas(ev(titikAp, { sl, tp1, porsi: 0.5, trail: 30, ts: 60 }, JEDA)) });
console.log(`\n(f) sensitivitas SL × TP1 (trail 30, ts 60, porsi 50 %):`);
for (const s of sens) console.log(`    SL${s.sl} TP${s.tp1} | n ${s.n} menang ${s.menangPct}% total ${f1(s.total)} tanpaTerbaik ${f1(s.tanpaTerbaik)} paruh ${f1(s.paruh1)}/${f1(s.paruh2)} | ${s.lolos ? "LOLOS" : s.kenapa}`);
const sensPositif = sens.filter((s) => s.tanpaTerbaik > 0).length, sensLolos = sens.filter((s) => s.lolos).length;

// ────────────────────────────── tambahan: plasebo & bootstrap ──────────────────────────────
// Plasebo: titik yang sama, masuk 3 jam sesudah post (kalau tetap untung, yang diukur bukan post melainkan "token Solana panas").
const evPlasebo = ev(titikAp, EXIT_AP, 3 * 3600e3);
// Bootstrap 2000 resample dari 116 trade → berapa sering totalnya ≤ 0.
let rng = 123456789;
const rand = () => { rng = (rng * 1103515245 + 12345) & 0x7fffffff; return rng / 0x7fffffff; };
const nets = dasar.map((b) => b.trade.net);
let negatif = 0; const sampel: number[] = [];
for (let it = 0; it < 2000; it++) { let s = 0; for (let i = 0; i < nets.length; i++) s += nets[Math.floor(rand() * nets.length)]!; if (s <= 0) negatif++; sampel.push(s); }
sampel.sort((a, b) => a - b);
const boot = { p_total_kurang_0: +(negatif / 2000).toFixed(3), ci5: +sampel[100]!.toFixed(1), ci50: +sampel[1000]!.toFixed(1), ci95: +sampel[1900]!.toFixed(1) };
console.log(`\n(+) plasebo masuk 3 jam sesudah post: ${JSON.stringify(ringkas(evPlasebo))}`);
console.log(`(+) bootstrap 2000×: P(total ≤ 0) = ${boot.p_total_kurang_0}, CI 5/50/95 % = ${f1(boot.ci5)} / ${f1(boot.ci50)} / ${f1(boot.ci95)}`);

// ────────────────────────────── putusan ──────────────────────────────
const cacat: string[] = [];
if (konsentrasi.top3PctNet > 50) cacat.push(`3 token teratas = ${konsentrasi.top3PctNet} % net`);
if (!evTanpaPutus.lolos) cacat.push(`tanpa trade "data putus" GAGAL (${evTanpaPutus.kenapa})`);
if (!sweepJeda.find((s) => s.jedaDtk === 120)?.lolos) cacat.push("jeda 120 dtk GAGAL");
if (!sweepJeda.find((s) => s.jedaDtk === 180)?.lolos) cacat.push("jeda 180 dtk GAGAL");
if (hariTerbesarNet > 60) cacat.push(`satu hari ${hariTerbesarNet} % NET`);
if (sensLolos < 5) cacat.push(`hanya ${sensLolos}/9 kombinasi SL×TP lolos`);
if (HARI_POST_NYATA < 10) cacat.push(`caller_post hanya ${HARI_POST_NYATA.toFixed(1)} hari`);
const putusan = !evDasar.lolos || konsentrasi.tanpaTop3 <= 0 || evTanpaPutus.total <= 0 ? "TERBANTAH" : cacat.length ? "BERTAHAN DENGAN CATATAN" : "BERTAHAN";
console.log(`\n═══ PUTUSAN: ${putusan} ═══`);
for (const c of cacat) console.log(`   • ${c}`);

// ────────────────────────────── tulis hasil ──────────────────────────────
const hasil = {
  kini: KINI, modal: MODAL, jedaMs: JEDA, exit: namaExit(EXIT_AP), chatAp: CHAT_AP, chainAp: CHAIN_AP,
  jendelaPost: { nBaris: rentangPost.n, mulai: new Date(rentangPost.mn).toISOString(), akhir: new Date(rentangPost.mx).toISOString(), hariData: +HARI_POST_NYATA.toFixed(2), hariSampaiKini: +HARI_POST.toFixed(2), perChat: perChat.map((c) => ({ ...c, mulai: new Date(c.mn).toISOString(), akhir: new Date(c.mx).toISOString() })) },
  titikAp: titikAp.length, tolak, dasar: ringkas(evDasar), konsentrasi, dataPutus, sweepJeda, lookahead, hari,
  sensitivitas: { grid: sens, positif: sensPositif, lolos: sensLolos, dari: sens.length },
  plasebo3jam: ringkas(evPlasebo), bootstrap: boot, cacat, putusan,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(`${OUT}.json`, JSON.stringify(hasil, null, 2));

const nf = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(1);
const md: string[] = [];
md.push(`# Bantahan varian AP — post pertama grup alpha (${new Date().toISOString().slice(0, 10)})`);
md.push("");
md.push(`Agen skeptis. Tugas: **mencoba membatalkan** klaim \`src2/belajar/apPostAlpha.ts\` (n 116, total +1046.3, tanpa terbaik +866.8, kedua paruh positif).`);
md.push(`Perintah: \`BT_DB=<bt-data.db> npx tsx src2/alat/bt-bantah-ap.ts --modal ${MODAL}\`. KINI ${ISO(KINI)}, exit ${namaExit(EXIT_AP)}, modal $${MODAL}, jeda masuk ${JEDA / 1000} dtk, jendela pengamatan ${JENDELA_JAM} jam, fee/slippage/evaluasi dari \`lib-bt.ts\`.`);
md.push("");
md.push(`## Putusan: **${putusan}**`);
md.push("");
md.push(`Aturan masuk direplikasi dari kode live (\`periksaAp\`), bukan dari \`bt-b.ts\`: post PERTAMA sebuah CA di SELURUH \`caller_post\` + post itu di chat \`fomomulti\` + token solana dengan \`first_seen_at\` < waktu post → **${titikAp.length} titik**, ${dasar.length} punya jalur harga. Hasil: n ${evDasar.n}, menang ${(evDasar.menang * 100).toFixed(1)} %, total ${nf(evDasar.total)}, tanpa terbaik ${nf(evDasar.tanpaTerbaik)}, paruh ${nf(evDasar.paruh1.tanpaTerbaik)}/${nf(evDasar.paruh2.tanpaTerbaik)} (n ${evDasar.paruh1.n}/${evDasar.paruh2.n}), DD ${nf(evDasar.dd)} — **klaim tereproduksi** (selisih 1 trade & $20 dari kunci token per-chain di bt-b).`);
md.push("");
md.push("| serangan | hasil | membatalkan klaim? |");
md.push("|---|---|---|");
md.push(`| (a) token unik & konsentrasi | ${konsentrasi.tokenUnik} token unik / ${konsentrasi.nTrade} trade (1 trade per token); top1 ${konsentrasi.top1PctNet} % net, top3 ${konsentrasi.top3PctNet} %, top5 ${konsentrasi.top5PctNet} %; tanpa 3 teratas ${nf(konsentrasi.tanpaTop3)}, tanpa 5 teratas ${nf(konsentrasi.tanpaTop5)} | **tidak** — bandingkan rugdalio (58 posisi / 10 token, 71 % dari 1 token) |`);
md.push(`| (b) exit "data putus" | ${dataPutus.nPutus} trade (${pct(dataPutus.nPutus, dasar.length)} % n) menyumbang ${nf(dataPutus.netPutus)} = ${pct(putus.reduce((a, b) => a + b.trade.net, 0), net)} % net; dibuang → ${nf(evTanpaPutus.total)} / tanpa terbaik ${nf(evTanpaPutus.tanpaTerbaik)} (${evTanpaPutus.lolos ? "tetap LOLOS" : evTanpaPutus.kenapa}) | **tidak** — tapi "akhir data" (${akhir.length} trade, ${pct(akhir.reduce((a, b) => a + b.trade.net, 0), net)} % net) lebih mengganggu: buang keduanya → ${nf(evTanpaPutusAkhir.total)} / ${nf(evTanpaPutusAkhir.tanpaTerbaik)} |`);
md.push(`| (c) jeda masuk 120 & 180 dtk | 45 dtk ${nf(sweepJeda[0]!.tanpaTerbaik)} (LOLOS) → 60 dtk ${nf(sweepJeda[1]!.tanpaTerbaik)} → 120 dtk ${nf(sweepJeda[3]!.tanpaTerbaik)} → 180 dtk ${nf(sweepJeda[4]!.tanpaTerbaik)}; **semua ≥ 60 dtk gagal paruh 2** | **sebagian YA** — margin hanya ada di jeda 45 dtk |`);
md.push(`| (d) look-ahead "token sudah dilacak" | \`first_seen_at\` hanya ditulis saat INSERT → kausal. Hanya ${lookahead.pctAdaAlertSebelumPost} % titik punya alert copyfomo lebih dulu, dan subset itu RUGI (${nf(evAdaAlert.tanpaTerbaik)}); yang untung justru subset TANPA alert sebelumnya (n ${evTanpaAlert.n}, ${nf(evTanpaAlert.tanpaTerbaik)}). ${lookahead.pctPostMendahuluiAlert6j} % post mendahului alert ≤ 6 jam | **tidak** — AP bukan "alert copyfomo lalu post" yang rugi di hasil-b (B7 −161.8) |`);
md.push(`| (e) hari terbesar thd NET | lib ${hari.hariTerbesarPctLib} % (penyebut = hari untung saja); terhadap NET ${hari.hariTerbesarPctNet} % (${hari.hariTerbaik} ${nf(hari.hariTerbaikNet)}); ke-7 hari positif, 2 hari terbaik ${hari.dua_hariTerbaikPctNet} % | **tidak** |`);
md.push(`| (f) SL 20/25/30 × TP1 100/150/200 | ${sensLolos}/9 LOLOS, ${sensPositif}/9 tanpa-terbaik > 0; rentang ${nf(Math.min(...sens.map((s) => s.tanpaTerbaik)))} … ${nf(Math.max(...sens.map((s) => s.tanpaTerbaik)))} | **tidak** — tidak bergantung pada pilihan exit |`);
md.push(`| (g) panjang data caller_post | ${ISO(rentangPost.mn)} → ${ISO(rentangPost.mx)} = **${HARI_POST_NYATA.toFixed(2)} hari**; tiap paruh ≈ ${(HARI_POST_NYATA / 2).toFixed(1)} hari, paruh 2 hanya ${nf(evDasar.paruh2.tanpaTerbaik)} | **sebagian YA** — terlalu pendek untuk disebut terbukti |`);
md.push(`| (+) plasebo masuk 3 jam sesudah post | n ${evPlasebo.n}, total ${nf(evPlasebo.total)}, tanpa terbaik ${nf(evPlasebo.tanpaTerbaik)} | mendukung klaim (yang diukur memang postnya) |`);
md.push(`| (+) bootstrap 2000× | P(total ≤ 0) = ${boot.p_total_kurang_0}; CI 5/50/95 % ${nf(boot.ci5)} / ${nf(boot.ci50)} / ${nf(boot.ci95)} | mendukung, tapi mengandaikan trade saling bebas |`);
md.push("");
md.push("## Catatan yang harus ikut dibaca");
md.push("");
md.push(`1. **Umur edge lebih pendek dari yang ditulis.** Menggeser jeda masuk dari 45 → 60 dtk saja (n tetap ${dasar.length}, hanya snapshot masuk yang berubah) mengubah total ${nf(sweepJeda[0]!.total)} → ${nf(sweepJeda[1]!.total)} dan membuat paruh 2 negatif. \`ap.maksLatensiDetik = 60\` berarti live boleh masuk di zona yang paruh-2-nya sudah negatif di backtest.`);
md.push(`2. **Paruh 2 tipis.** ${nf(evDasar.paruh2.tanpaTerbaik)} atas n ${evDasar.paruh2.n} ≈ $${(evDasar.paruh2.tanpaTerbaik / evDasar.paruh2.n).toFixed(2)}/trade. Kriteria "kedua paruh > 0" lolos, tetapi nyaris.`);
md.push(`3. **${tanpaJalur} dari ${titikAp.length} sinyal (${pct(tanpaJalur, titikAp.length)} %) tidak punya snapshot dan dibuang diam-diam oleh mesin uji** — di live posisi tetap dibuka. Token yang jarang di-snapshot = token yang kurang diperhatikan bot; arah biasnya tidak diketahui.`);
md.push(`4. **Saringan "token sudah dilacak" tidak menciptakan untung** — tanpa saringan itu hasilnya justru lebih besar (n ${evTanpaSaringDilacak.n}, ${nf(evTanpaSaringDilacak.total)}). Saringan itu konservatif (membuang bias "ditemukan karena pump"), jadi boleh dipertahankan; median lead-nya hanya ${lookahead.dilacakSebelumPostJamMedian} jam.`);
md.push(`5. **${pct(akhir.reduce((a, b) => a + b.trade.net, 0), net)} % net berasal dari ${akhir.length} posisi yang "dijual" karena jendela 6 jam habis** — itu aturan pengukuran, bukan aturan dagang. Live memakai trailing + time stop 60 mnt, jadi bagian ini tidak otomatis terulang.`);
md.push("");
md.push(`Angka mentah: \`${path.basename(OUT)}.json\`.`);
fs.writeFileSync(`${OUT}.md`, md.join("\n") + "\n");
console.log(`\nditulis: ${OUT}.json, ${OUT}.md`);
