// KELUARGA B — Konfluensi & atensi (17 Sep 2026). Pertanyaan: apakah "beberapa trader membeli token yang sama dalam
// jendela pendek" (atau atensi grup alpha caller_post) menghasilkan titik masuk yang untung bersih setelah fee?
//
// Jalankan:
//   BT_DB=C:/Users/Sandy/AppData/Local/Temp/claude/C--Users-Sandy-Meme-Coin-Hunter/72395f4d-7953-4914-b55e-b765b288bfcf/scratchpad/bt-data.db \
//     npx tsx src2/alat/bt-b.ts --modal 40
//   (opsi: --hari 14 --kini <ms> --modal 10 --out docs/riset/hasil-b)
//
// Tanpa look-ahead: setiap titik masuk hanya memakai alert/post yang waktunya <= waktu sinyal; harga masuk = snapshot
// pertama >= sinyal + 45 dtk (lib-bt). Fee/slippage/SL dari lib-bt. Evaluasi & aturan LOLOS dari evaluasi() lib-bt.
import fs from "node:fs";
import path from "node:path";
import { bukaDb, loadAlerts, loadJalur, indeksMasuk, ujiKeluarga, simulasiLengkap, namaExit, f1, FEE_DEFAULT, type Alert, type TitikMasuk, type Evaluasi, type Exit } from "./lib-bt.js";

const arg = (k: string, d: number) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const argS = (k: string, d: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? String(process.argv[i + 1]) : d; };

const db = bukaDb();
const KINI = arg("kini", (db.prepare("SELECT MAX(pada) m FROM kol_alert").get() as { m: number }).m);
const HARI = arg("hari", 14);
const MODAL = arg("modal", 40);
const JEDA = 45_000;
const OUT = argS("out", "docs/riset/hasil-b");
const CHAINS = ["solana", "robinhood"];

const alerts = loadAlerts(CHAINS, HARI, KINI, "beli");
const kunci = (a: { chain: string; ca: string }) => `${a.chain}|${a.ca.toLowerCase()}`;
const perToken = new Map<string, Alert[]>();
for (const a of alerts) perToken.set(kunci(a), [...(perToken.get(kunci(a)) ?? []), a]);
for (const v of perToken.values()) v.sort((x, y) => x.pada - y.pada);

interface Post { pada: number; chain: string; ca: string; caller: string; chat: string; dmId: number; tokenId: number }
const posts = db.prepare(
  `SELECT p.pada, p.chain, p.ca, p.caller, p.chat, p.dm_id dmId, t.id tokenId
     FROM caller_post p JOIN tokens t ON t.chain = p.chain AND lower(t.address) = lower(p.ca)
    WHERE p.pada > ? AND p.pada <= ? AND p.chain IN (${CHAINS.map(() => "?").join(",")}) ORDER BY p.pada`,
).all(KINI - HARI * 86400e3, KINI, ...CHAINS) as Post[];
const perTokenPost = new Map<string, Post[]>();
for (const p of posts) perTokenPost.set(kunci(p), [...(perTokenPost.get(kunci(p)) ?? []), p]);

// ────────────────────────────── generator titik masuk (semua kausal) ──────────────────────────────
const MNT = 60e3;
type Filter = (chain: string) => boolean;
const chFilter = (cs: string[]): Filter => (c) => cs.includes(c);

/** Konfluensi: masuk pada alert ke-k dengan handle BERBEDA di dalam jendela W (satu kali per token). */
function titikKonfluensi(k: number, wMnt: number, ch: Filter, bedaHandle = true): TitikMasuk[] {
  const out: TitikMasuk[] = [];
  for (const arr of perToken.values()) {
    if (!arr.length || !ch(arr[0]!.chain)) continue;
    for (let i = 0; i < arr.length; i++) {
      const t = arr[i]!.pada, batas = t - wMnt * MNT;
      let n: number;
      if (bedaHandle) { const s = new Set<string>(); for (let j = i; j >= 0 && arr[j]!.pada >= batas; j--) s.add(arr[j]!.handle.toLowerCase()); n = s.size; }
      else { n = 0; for (let j = i; j >= 0 && arr[j]!.pada >= batas; j--) n++; }
      if (n >= k) { out.push({ chain: arr[i]!.chain, tokenId: arr[i]!.tokenId, waktu: t, label: arr[i]!.symbol ?? undefined }); break; }
    }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Kecepatan atensi: masuk saat jumlah alert token dalam 60 mnt terakhir mencapai N (satu kali per token). */
const titikKecepatan = (n: number, ch: Filter) => titikKonfluensi(n, 60, ch, false);

/** Grup alpha caller_post → masuk pada alert copyfomo pertama yang didahului post dalam `jamSebelum`. */
function titikPostLaluAlert(jamSebelum: number, ch: Filter): TitikMasuk[] {
  const out: TitikMasuk[] = [];
  for (const [k, arr] of perToken) {
    if (!arr.length || !ch(arr[0]!.chain)) continue;
    const ps = perTokenPost.get(k) ?? [];
    if (!ps.length) continue;
    const a = arr.find((x) => ps.some((p) => p.pada < x.pada && p.pada >= x.pada - jamSebelum * 3600e3));
    if (a) out.push({ chain: a.chain, tokenId: a.tokenId, waktu: a.pada, label: a.symbol ?? undefined });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Masuk pada post grup alpha ke-k (post = dm_id unik) dalam jendela W; k = 1 berarti post pertama. */
function titikPost(k: number, wMnt: number, ch: Filter, chat?: string): TitikMasuk[] {
  const out: TitikMasuk[] = [];
  for (const arr0 of perTokenPost.values()) {
    const arr = chat ? arr0.filter((p) => p.chat === chat) : arr0;
    if (!arr.length || !ch(arr[0]!.chain)) continue;
    const uniq: Post[] = []; const seen = new Set<number>();
    for (const p of arr) if (!seen.has(p.dmId)) { seen.add(p.dmId); uniq.push(p); }
    for (let i = 0; i < uniq.length; i++) {
      const t = uniq[i]!.pada, batas = t - wMnt * MNT;
      let n = 0; for (let j = i; j >= 0 && uniq[j]!.pada >= batas; j--) n++;
      if (n >= k) { out.push({ chain: uniq[i]!.chain, tokenId: uniq[i]!.tokenId, waktu: t }); break; }
    }
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Alert copyfomo lebih dulu, post grup alpha menyusul dalam `jamSesudah` → masuk pada post (konfirmasi). */
function titikAlertLaluPost(jamSesudah: number, ch: Filter): TitikMasuk[] {
  const out: TitikMasuk[] = [];
  for (const [k, arr] of perToken) {
    if (!arr.length || !ch(arr[0]!.chain)) continue;
    const ps = perTokenPost.get(k) ?? [];
    if (!ps.length) continue;
    const p = ps.find((x) => arr.some((a) => a.pada < x.pada && a.pada >= x.pada - jamSesudah * 3600e3));
    if (p) out.push({ chain: p.chain, tokenId: p.tokenId, waktu: p.pada });
  }
  return out.sort((a, b) => a.waktu - b.waktu);
}

/** Konfluensi ≥ k handle DAN token pernah diposting grup alpha sebelum masuk. */
function titikKonfluensiPlusPost(k: number, wMnt: number, ch: Filter): TitikMasuk[] {
  const dasar = titikKonfluensi(k, wMnt, ch);
  const byTok = new Map<number, Post[]>();
  for (const p of posts) byTok.set(p.tokenId, [...(byTok.get(p.tokenId) ?? []), p]);
  return dasar.filter((t) => (byTok.get(t.tokenId) ?? []).some((p) => p.pada < t.waktu));
}

/** Jeda nyata sinyal → snapshot masuk (menit); dipakai untuk jujur soal "masuk telat" dan untuk menyaring. */
const JENDELA_JAM = 6;
function jedaMasukMnt(t: TitikMasuk): number | null {
  const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + JENDELA_JAM * 3600e3);
  const i = indeksMasuk(s, t.waktu + JEDA);
  return i < 0 ? null : (s[i]!.ts - t.waktu) / 60e3;
}
const saringJeda = (titik: TitikMasuk[], maksMnt: number) => titik.filter((t) => { const j = jedaMasukMnt(t); return j !== null && j <= maksMnt; });
/** Hanya token yang SUDAH dilacak bot sebelum sinyal (tokens.first_seen_at < sinyal) → buang bias survivorship. */
const fsToken = new Map<number, number>();
for (const r of db.prepare("SELECT id, first_seen_at fs FROM tokens").all() as Array<{ id: number; fs: number }>) fsToken.set(r.id, r.fs);
const saringSudahDilacak = (titik: TitikMasuk[]) => titik.filter((t) => (fsToken.get(t.tokenId) ?? Infinity) < t.waktu);

// ────────────────────────────── daftar aturan ──────────────────────────────
// hariEval: jendela waktu untuk membelah paruh. caller_post hanya ada 10–16 Sep, jadi aturan berbasis post dibelah di
// tengah jendela post-nya sendiri (kalau dibelah di tengah 14 hari, seluruh paruh 1 kosong dan uji jadi tidak berarti).
interface Aturan { nama: string; aturan: string; titik: TitikMasuk[]; hariEval?: number; jeda?: number; grid?: Exit[] }
const R: Aturan[] = [];
const setChain: Array<[string, string[]]> = [["SOL", ["solana"]], ["RH", ["robinhood"]], ["SOL+RH", CHAINS]];

for (const [tag, cs] of setChain) {
  const f = chFilter(cs);
  // kendali (baseline): alert beli pertama per token, tanpa syarat konfluensi
  R.push({ nama: `B0-${tag} alert pertama`, aturan: `${tag}: masuk pada alert beli copyfomo PERTAMA token (kendali, tanpa konfluensi)`, titik: titikKonfluensi(1, 5, f) });
  for (const k of [2, 3]) for (const w of [5, 10, 30]) {
    R.push({ nama: `B1-${tag} k${k}/${w}m`, aturan: `${tag}: masuk pada alert saat jumlah HANDLE BERBEDA yang beli token itu dalam ${w} mnt terakhir mencapai ${k} (satu kali per token)`, titik: titikKonfluensi(k, w, f) });
  }
  for (const k of [2, 3]) R.push({ nama: `B2-${tag} alert ke-${k}/10m`, aturan: `${tag}: masuk pada alert ke-${k} token dalam 10 mnt (handle boleh sama)`, titik: titikKonfluensi(k, 10, f, false) });
  for (const n of [3, 5]) R.push({ nama: `B3-${tag} laju ${n}/jam`, aturan: `${tag}: masuk saat jumlah alert beli token dalam 60 mnt terakhir mencapai ${n}`, titik: titikKecepatan(n, f) });
  R.push({ nama: `B4-${tag} post→alert 6j`, aturan: `${tag}: masuk pada alert copyfomo pertama yang didahului post grup alpha (caller_post) dalam 6 jam sebelumnya`, titik: titikPostLaluAlert(6, f) });
  R.push({ nama: `B5-${tag} post pertama`, aturan: `${tag}: masuk pada post grup alpha (caller_post) PERTAMA untuk token itu`, titik: titikPost(1, 30, f) });
  R.push({ nama: `B6-${tag} post ke-2/30m`, aturan: `${tag}: masuk pada post grup alpha ke-2 (dm_id unik) dalam 30 mnt`, titik: titikPost(2, 30, f) });
  R.push({ nama: `B7-${tag} alert→post 6j`, aturan: `${tag}: masuk pada post grup alpha pertama yang didahului alert copyfomo dalam 6 jam`, titik: titikAlertLaluPost(6, f) });
  R.push({ nama: `B8-${tag} k2/10m+post`, aturan: `${tag}: konfluensi 2 handle berbeda dalam 10 mnt DAN token sudah pernah diposting grup alpha sebelum masuk`, titik: titikKonfluensiPlusPost(2, 10, f) });
}

// ── B9: uji ketat untuk aturan berbasis caller_post, dibelah di tengah jendela post (10–16 Sep), bukan tengah 14 hari ──
const POST_MULAI = posts.length ? Math.min(...posts.map((p) => p.pada)) : KINI;
const HARI_POST = (KINI - POST_MULAI) / 86400e3;
for (const [tag, cs] of setChain) {
  const f = chFilter(cs);
  const dasar = titikPost(1, 30, f);
  R.push({ nama: `B9-${tag} post pertama (jendela post)`, aturan: `${tag}: masuk pada post grup alpha PERTAMA token; paruh dibelah di tengah jendela caller_post (${HARI_POST.toFixed(1)} hari)`, titik: dasar, hariEval: HARI_POST });
  for (const m of [5, 10]) R.push({ nama: `B9-${tag} post pertama, jeda ≤${m}m`, aturan: `${tag}: post pertama, HANYA bila snapshot masuk tersedia ≤ ${m} mnt sesudah post (buang masuk telat); paruh di jendela post`, titik: saringJeda(dasar, m), hariEval: HARI_POST });
  R.push({ nama: `B9-${tag} post pertama, token sudah dilacak`, aturan: `${tag}: post pertama, HANYA token yang sudah ada di tabel tokens sebelum post (buang bias "ditemukan karena pump"); paruh di jendela post`, titik: saringSudahDilacak(dasar), hariEval: HARI_POST });
  R.push({ nama: `B9-${tag} post pertama, ketat (≤5m + sudah dilacak)`, aturan: `${tag}: post pertama + snapshot masuk ≤ 5 mnt + token sudah dilacak sebelum post; paruh di jendela post`, titik: saringSudahDilacak(saringJeda(dasar, 5)), hariEval: HARI_POST });
}
for (const [chat, cs] of [["fomomulti", ["solana"]], ["whale_ai_net", ["robinhood"]], ["fomomulti", CHAINS]] as Array<[string, string[]]>) {
  const tag = cs.length > 1 ? "SOL+RH" : cs[0] === "solana" ? "SOL" : "RH";
  R.push({ nama: `B10-${tag} post pertama @${chat}`, aturan: `${tag}: masuk pada post PERTAMA token di grup ${chat} saja; paruh di jendela post`, titik: titikPost(1, 30, chFilter(cs), chat), hariEval: HARI_POST });
}

// ── B11: latensi pipa NYATA. pembacaAlpha.intervalMenit = 5 (config) + panggilan LLM → dari pesan Telegram sampai bot
// tahu isinya butuh 1–6 mnt, bukan 45 dtk. Exit DIKUNCI di pemenang jeda 45 dtk supaya tidak dioptimasi ulang per jeda. ──
const EXIT_KUNCI: Exit = { sl: 50, tp1: 150, porsi: 0.5, trail: 30, ts: 240 };
for (const [tag, cs] of [["SOL", ["solana"]], ["SOL+RH", CHAINS]] as Array<[string, string[]]>) {
  const dasar = saringSudahDilacak(titikPost(1, 30, chFilter(cs)));
  for (const mnt of [0.75, 3, 5]) {
    R.push({
      nama: `B11-${tag} post pertama, latensi ${mnt} mnt`,
      aturan: `${tag}: masuk pada post grup alpha PERTAMA token (token sudah dilacak sebelum post), latensi masuk ${mnt} mnt, exit DIKUNCI ${namaExit(EXIT_KUNCI)} (tanpa optimasi ulang); paruh di jendela post`,
      titik: dasar, hariEval: HARI_POST, jeda: mnt * 60e3, grid: [EXIT_KUNCI],
    });
  }
}

// ────────────────────────────── jalankan ──────────────────────────────
interface Baris {
  nama: string; aturan: string; exit: string; titik: number; n: number; menangPct: number; total: number; tanpaTerbaik: number;
  paruh1: number; paruh2: number; paruh1N: number; paruh2N: number; tetangga: number[]; hariTerbesarPct: number; dd: number;
  tanpaFee: number; exitPositif: number; exitTotal: number; medianTrade: number; alasanKeluar: Record<string, number>;
  lolos: boolean; kenapa: string; modal: number; hariEval: number; jedaMedianMnt: number; jedaP90Mnt: number;
}
const persentil = (a: number[], p: number) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!.toFixed(2) : 0);
const baris: Baris[] = [];
console.log(`KINI ${new Date(KINI).toISOString()} | hari ${HARI} | modal $${MODAL} | alert beli ${alerts.length} | caller_post(join tokens) ${posts.length}`);

for (const r of R) {
  if (r.titik.length < 8) { console.log(`— ${r.nama} | titik ${r.titik.length} (terlalu sedikit, dilewati)`); continue; }
  const hariEval = r.hariEval ?? HARI, jedaR = r.jeda ?? JEDA;
  const semua = ujiKeluarga(r.titik, { modal: MODAL, jeda: jedaR, kini: KINI, hari: hariEval, grid: r.grid });
  const best = semua[0]!;
  const e: Evaluasi = best.ev;
  const exitPositif = semua.filter((x) => x.ev.total > 0 && x.ev.tanpaTerbaik > 0).length;
  const jed = r.titik.map(jedaMasukMnt).filter((v): v is number => v !== null);
  baris.push({
    hariEval: +hariEval.toFixed(2), jedaMedianMnt: persentil(jed, 0.5), jedaP90Mnt: persentil(jed, 0.9),
    nama: r.nama, aturan: r.aturan, exit: namaExit(best.exit), titik: r.titik.length, n: e.n, menangPct: +(e.menang * 100).toFixed(1),
    total: +e.total.toFixed(2), tanpaTerbaik: +e.tanpaTerbaik.toFixed(2), paruh1: +e.paruh1.tanpaTerbaik.toFixed(2), paruh2: +e.paruh2.tanpaTerbaik.toFixed(2),
    paruh1N: e.paruh1.n, paruh2N: e.paruh2.n, tetangga: e.tetangga.map((v) => +v.toFixed(2)), hariTerbesarPct: +e.hariTerbesarPct.toFixed(1),
    dd: +e.dd.toFixed(2), tanpaFee: +e.tanpaFee.toFixed(2), exitPositif, exitTotal: semua.length, medianTrade: +e.median.toFixed(2),
    alasanKeluar: e.alasan, lolos: e.lolos, kenapa: e.kenapa, modal: MODAL,
  });
  const b = baris[baris.length - 1]!;
  console.log(`${e.lolos ? "✅" : "—"} ${r.nama} | ${b.exit} | titik ${b.titik} n ${b.n} menang ${b.menangPct}% total ${f1(b.total)} tanpaTerbaik ${f1(b.tanpaTerbaik)} paruh ${f1(b.paruh1)}/${f1(b.paruh2)} (n ${b.paruh1N}/${b.paruh2N}) tetangga [${b.tetangga.map(f1).join(" ")}] hariTerbesar ${b.hariTerbesarPct}% tanpaFee ${f1(b.tanpaFee)} DD ${f1(b.dd)} exit+ ${exitPositif}/${b.exitTotal} jeda med ${b.jedaMedianMnt}m p90 ${b.jedaP90Mnt}m | ${e.kenapa}`);
}

baris.sort((a, b) => b.tanpaTerbaik - a.tanpaTerbaik);
const lolos = baris.filter((b) => b.lolos);
console.log(`\nLOLOS: ${lolos.length ? lolos.map((b) => b.nama).join(", ") : "tidak ada"}`);

// ────────────────────────────── uji tahan banting kandidat utama ──────────────────────────────
// Sinyal caller_post hanya berguna kalau tahan LATENSI pipa (pesan Telegram → LLM batch → keputusan). Kalau edge hilang
// saat masuk ditunda beberapa menit, itu artefak data, bukan alpha yang bisa dipakai.
const utama = saringSudahDilacak(titikPost(1, 30, chFilter(["solana"])));
console.log(`\n— tahan banting: B9-SOL post pertama (token sudah dilacak), titik ${utama.length}`);
const sweepJeda = [45e3, 120e3, 180e3, 300e3, 420e3, 600e3, 900e3, 1800e3, 3600e3].map((j) => {
  const r = ujiKeluarga(utama, { modal: MODAL, jeda: j, kini: KINI, hari: HARI_POST, grid: [EXIT_KUNCI] })[0]!;
  const o = { jedaDtk: j / 1000, exit: namaExit(r.exit), n: r.ev.n, total: +r.ev.total.toFixed(1), tanpaTerbaik: +r.ev.tanpaTerbaik.toFixed(1), paruh1: +r.ev.paruh1.tanpaTerbaik.toFixed(1), paruh2: +r.ev.paruh2.tanpaTerbaik.toFixed(1), lolos: r.ev.lolos, kenapa: r.ev.kenapa };
  console.log(`   jeda ${(j / 60e3).toFixed(1)} mnt | ${o.exit} | n ${o.n} total ${f1(o.total)} tanpaTerbaik ${f1(o.tanpaTerbaik)} paruh ${f1(o.paruh1)}/${f1(o.paruh2)} | ${o.kenapa}`);
  return o;
});
const sweepModal = [10, 40].map((m) => {
  const r = ujiKeluarga(utama, { modal: m, jeda: JEDA, kini: KINI, hari: HARI_POST })[0]!;
  const o = { modal: m, exit: namaExit(r.exit), n: r.ev.n, total: +r.ev.total.toFixed(1), tanpaTerbaik: +r.ev.tanpaTerbaik.toFixed(1), lolos: r.ev.lolos };
  console.log(`   modal $${m} | ${o.exit} | n ${o.n} total ${f1(o.total)} tanpaTerbaik ${f1(o.tanpaTerbaik)} lolos ${o.lolos}`);
  return o;
});
// Konsentrasi untung + cek harga masuk aneh (snapshot masuk jauh di bawah harga 10 mnt sebelumnya = umpan rusak, bukan alpha)
const exitUtama = EXIT_KUNCI;
const detail = utama.map((t) => {
  const s = loadJalur(t.tokenId, t.waktu - 60e3, t.waktu + JENDELA_JAM * 3600e3), i0 = indeksMasuk(s, t.waktu + JEDA);
  if (i0 < 0) return null;
  const sebelum = loadJalur(t.tokenId, t.waktu - 10 * 60e3, t.waktu).map((x) => x.p).sort((a, b) => a - b);
  const ref = sebelum.length ? sebelum[Math.floor(sebelum.length / 2)]! : null;
  const tr = simulasiLengkap(s, i0, exitUtama, MODAL, FEE_DEFAULT[t.chain] ?? FEE_DEFAULT.solana!);
  return { net: tr.net, rasioMasuk: ref ? s[i0]!.p / ref : null, alasan: tr.alasan };
}).filter((v): v is NonNullable<typeof v> => v !== null);
const totUtama = detail.reduce((a, b) => a + b.net, 0);
const urut = [...detail].sort((a, b) => b.net - a.net);
const top5 = urut.slice(0, 5).reduce((a, b) => a + b.net, 0);
const aneh = detail.filter((d) => d.rasioMasuk !== null && d.rasioMasuk < 0.7);
const konsentrasi = {
  n: detail.length, total: +totUtama.toFixed(1), top1Pct: +((urut[0]!.net / totUtama) * 100).toFixed(1), top5Pct: +((top5 / totUtama) * 100).toFixed(1),
  tanpaTop5: +(totUtama - top5).toFixed(1), nHargaMasukAneh: aneh.length, untungDariHargaAneh: +aneh.reduce((a, b) => a + b.net, 0).toFixed(1),
  tanpaHargaAneh: +(totUtama - aneh.reduce((a, b) => a + b.net, 0)).toFixed(1),
};
console.log(`   konsentrasi: total ${f1(konsentrasi.total)} | top1 ${konsentrasi.top1Pct}% top5 ${konsentrasi.top5Pct}% | tanpa top5 ${f1(konsentrasi.tanpaTop5)} | harga masuk < 0,7× median 10 mnt sebelumnya: ${konsentrasi.nHargaMasukAneh} posisi (${f1(konsentrasi.untungDariHargaAneh)}), tanpa itu ${f1(konsentrasi.tanpaHargaAneh)}`);

// ────────────────────────────── tulis hasil ──────────────────────────────
const nf = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(1);
const cari = (n: string) => baris.find((b) => b.nama === n)!;
const u45 = cari("B11-SOL post pertama, latensi 0.75 mnt"), u5 = cari("B11-SOL post pertama, latensi 5 mnt"), u3 = cari("B11-SOL post pertama, latensi 3 mnt");
const kK = cari("B1-SOL+RH k2/10m"), kB = cari("B0-SOL+RH alert pertama"), kL = cari("B3-SOL+RH laju 3/jam"), kP = cari("B4-SOL+RH post→alert 6j");
const md: string[] = [];
md.push(`# Hasil keluarga B — konfluensi & atensi (${new Date().toISOString().slice(0, 10)})`);
md.push("");
md.push(`Dataset \`BT_DB\`, KINI = MAX(kol_alert.pada) = ${KINI} (${new Date(KINI).toISOString()}), jendela ${HARI} hari, modal $${MODAL}/posisi, jeda masuk 45 dtk, fee+slippage lib-bt.`);
md.push(`Perintah: \`BT_DB=<path bt-data.db> npx tsx src2/alat/bt-b.ts --modal ${MODAL}\``);
md.push("");
md.push("## Ringkasan");
md.push("");
md.push(
  `**Konfluensi alert copyfomo tidak punya edge sama sekali; atensi grup alpha (caller_post) punya, tapi umurnya hanya beberapa menit.** ` +
  `Semua bentuk konfluensi yang diminta brief RUGI: 2–3 handle berbeda dalam 5/10/30 mnt (mis. SOL+RH k2/10m: n ${kK.n}, tanpa terbaik ${nf(kK.tanpaTerbaik)}), ` +
  `alert ke-2/ke-3 per token, laju alert ≥ 3–5/jam (SOL+RH: n ${kL.n}, ${nf(kL.tanpaTerbaik)}), dan "post grup alpha lalu tunggu alert copyfomo" (n ${kP.n}, ${nf(kP.tanpaTerbaik)}) — ` +
  `semuanya lebih buruk atau setara dengan kendali "alert pertama tanpa syarat" (n ${kB.n}, ${nf(kB.tanpaTerbaik)}). Menunggu konfirmasi handle kedua justru membayar harga yang sudah naik. ` +
  `Satu-satunya yang lolos: **masuk pada post PERTAMA sebuah token di grup alpha fomomulti (Solana)** — n ${u45.n}, menang ${u45.menangPct} %, total ${nf(u45.total)}, tanpa posisi terbaik ${nf(u45.tanpaTerbaik)}, ` +
  `kedua paruh positif (${nf(u45.paruh1)}/${nf(u45.paruh2)}, n ${u45.paruh1N}/${u45.paruh2N}), 4/4 exit tetangga positif, hari terbesar ${u45.hariTerbesarPct} %, DD ${nf(u45.dd)}, ${u45.exitPositif === u45.exitTotal ? "semua" : u45.exitPositif + "/" + u45.exitTotal} exit grid positif. ` +
  `TAPI edge itu habis kalau masuk telat: dengan exit yang sama, tanpa-terbaik jatuh dari ${nf(u45.tanpaTerbaik)} (45 dtk) ke ${nf(u3.tanpaTerbaik)} (3 mnt, paruh 2 negatif) dan jadi NEGATIF pada 10 mnt ke atas. ` +
  `Pipa pembaca alpha sekarang (\`pembacaAlpha.intervalMenit\` = 5 + panggilan LLM) berada persis di tepi zona itu, jadi angka $40 di atas TIDAK akan terulang tanpa jalur cepat (regex CA langsung dari Telegram, tanpa menunggu tick LLM).`,
);
md.push("");
md.push("## Tabel kandidat (semua aturan yang diuji, termasuk yang gagal)");
md.push("");
md.push("| kandidat | aturan masuk PERSIS | exit | titik | n | menang % | total $ | tanpa terbaik $ | paruh1 $ | paruh2 $ | n paruh | tetangga $ | hari terbesar % | DD $ | tanpa fee $ | exit + | jeda med/p90 mnt | LOLOS | alasan |");
md.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
for (const b of baris) {
  md.push(`| ${b.nama} | ${b.aturan} | ${b.exit} | ${b.titik} | ${b.n} | ${b.menangPct} | ${nf(b.total)} | ${nf(b.tanpaTerbaik)} | ${nf(b.paruh1)} | ${nf(b.paruh2)} | ${b.paruh1N}/${b.paruh2N} | ${b.tetangga.map(nf).join(" ")} | ${b.hariTerbesarPct} | ${nf(b.dd)} | ${nf(b.tanpaFee)} | ${b.exitPositif}/${b.exitTotal} | ${b.jedaMedianMnt}/${b.jedaP90Mnt} | ${b.lolos ? "LOLOS" : "GAGAL"} | ${b.kenapa} |`);
}
md.push("");
md.push(`LOLOS: ${lolos.length ? lolos.map((b) => b.nama).join(", ") : "**tidak ada**"}`);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
md.push("");
md.push(`Tahan banting kandidat utama (B9-SOL post pertama, token sudah dilacak; exit DIKUNCI ${namaExit(EXIT_KUNCI)} untuk semua jeda):`);
md.push("");
md.push("| jeda masuk (mnt) | exit | n | total $ | tanpa terbaik $ | paruh1 $ | paruh2 $ | LOLOS |");
md.push("|---|---|---|---|---|---|---|---|");
for (const s of sweepJeda) md.push(`| ${(s.jedaDtk / 60).toFixed(1)} | ${s.exit} | ${s.n} | ${nf(s.total)} | ${nf(s.tanpaTerbaik)} | ${nf(s.paruh1)} | ${nf(s.paruh2)} | ${s.lolos ? "LOLOS" : "GAGAL: " + s.kenapa} |`);
md.push("");
md.push(`Konsentrasi untung (exit SL50 TP150/50 tr30 ts240, modal $${MODAL}): n ${konsentrasi.n}, total ${nf(konsentrasi.total)}, posisi terbaik ${konsentrasi.top1Pct} % dari untung, 5 terbaik ${konsentrasi.top5Pct} %, tanpa 5 terbaik ${nf(konsentrasi.tanpaTop5)}. Harga masuk < 0,7× median 10 mnt sebelumnya (dugaan umpan rusak): ${konsentrasi.nHargaMasukAneh} posisi menyumbang ${nf(konsentrasi.untungDariHargaAneh)}; tanpa posisi itu ${nf(konsentrasi.tanpaHargaAneh)}.`);
md.push("");
md.push(`Sizing: ${sweepModal.map((s) => `modal $${s.modal} → total ${nf(s.total)} (tanpa terbaik ${nf(s.tanpaTerbaik)}, ${s.lolos ? "LOLOS" : "GAGAL"})`).join("; ")}.`);
md.push("");
md.push("## Pelajaran");
md.push("");
md.push(`1. **Konfluensi alert copyfomo = sinyal NEGATIF, bukan konfirmasi.** Makin banyak syarat konfluensi, makin buruk: kendali "alert pertama" SOL+RH ${nf(kB.tanpaTerbaik)} → k2/10m ${nf(kK.tanpaTerbaik)} → laju 3/jam ${nf(kL.tanpaTerbaik)}. Alasannya mekanis: handle ke-2 datang rata-rata setelah harga sudah lari, jadi kita beli di harga yang sudah dinaikkan handle ke-1. Ini menutup jalur "tunggu 2 KOL" yang selama ini dipakai kartu konfluensi.`);
md.push(`2. **Urutan pembeli tidak menolong.** Masuk pada alert ke-2 vs ke-3 dalam 10 mnt sama-sama rugi (SOL+RH: ${nf(cari("B2-SOL+RH alert ke-2/10m").tanpaTerbaik)} dan ${nf(cari("B2-SOL+RH alert ke-3/10m").tanpaTerbaik)}). Yang terlihat positif di kolom "total" (mis. B2-SOL alert ke-2/10m ${nf(cari("B2-SOL alert ke-2/10m").total)}) habis begitu satu posisi terbaik dibuang (${nf(cari("B2-SOL alert ke-2/10m").tanpaTerbaik)}) — satu hari menyumbang ${cari("B2-SOL alert ke-2/10m").hariTerbesarPct} % untung.`);
md.push(`3. **Yang punya edge adalah ATENSI grup alpha, bukan konfluensi KOL.** Post pertama sebuah token di fomomulti mendahului alert copyfomo. Buktinya simetris: masuk di post = untung; menunggu alert copyfomo yang menyusul post = ${nf(kP.tanpaTerbaik)} (rugi); masuk di post yang menyusul alert copyfomo = ${nf(cari("B7-SOL+RH alert→post 6j").tanpaTerbaik)} (rugi). Jadi nilainya ada di urutan waktu, bukan pada tokennya.`);
md.push(`4. **Umur edge ≈ 5 menit.** Lihat tabel tahan banting: 45 dtk ${nf(u45.tanpaTerbaik)} → 3 mnt ${nf(u3.tanpaTerbaik)} (paruh 2 negatif) → 10 mnt ${nf(sweepJeda.find((s) => s.jedaDtk === 600)!.tanpaTerbaik)} → 60 mnt ${nf(sweepJeda.find((s) => s.jedaDtk === 3600)!.tanpaTerbaik)}. Hasil "LOLOS" pada latensi 5 mnt (${nf(u5.tanpaTerbaik)}) berada di antara dua kegagalan (2, 3 dan 7 mnt), jadi itu derau, bukan bukti bahwa 5 mnt aman. Yang bisa dipercaya: hanya masuk < 2 mnt yang punya margin.`);
md.push(`5. **Robinhood tidak ikut.** Post pertama di RH/whale_ai_net: n ${cari("B10-RH post pertama @whale_ai_net").n}, tanpa terbaik ${nf(cari("B10-RH post pertama @whale_ai_net").tanpaTerbaik)}, 0/36 exit positif. Edge ini khusus fomomulti × Solana (${cari("B10-SOL post pertama @fomomulti").titik} token; grup lain terlalu sedikit untuk diuji).`);
md.push(`6. **Bukan artefak harga.** Hanya ${konsentrasi.nHargaMasukAneh} posisi punya harga masuk < 0,7× median 10 mnt sebelumnya dan menyumbang ${nf(konsentrasi.untungDariHargaAneh)} dari ${nf(konsentrasi.total)}. Untung juga tidak bertumpu pada 1 posisi (terbaik ${konsentrasi.top1Pct} %), walau 5 posisi terbaik = ${konsentrasi.top5Pct} %; tanpa 5 itu masih ${nf(konsentrasi.tanpaTop5)}.`);
md.push(`7. **Keterbatasan yang harus diingat:** caller_post hanya ada ${HARI_POST.toFixed(1)} hari (10–16 Sep), jadi semua aturan berbasis post dibelah paruh di dalam jendelanya sendiri — bukan uji 14 hari penuh seperti aturan alert. Dan hanya ${posts.length} baris post yang punya token di tabel \`tokens\`; varian "token sudah dilacak" dipakai sebagai kandidat utama justru untuk membuang token yang baru ditemukan bot GARA-GARA post itu.`);
md.push("");
md.push("## Catatan mesin uji (lib-bt)");
md.push("");
md.push("- Bukan bug, tapi jebakan: `indeksMasuk` menerima snapshot pertama ≥ waktu+jeda **sampai 6 jam** ke depan, tanpa batas atas. Untuk sinyal yang tokennya jarang di-snapshot, ini diam-diam mengubah \"masuk 45 dtk sesudah sinyal\" jadi \"masuk 3 jam sesudah sinyal\" (p90 jeda nyata di aturan post RH = 221 mnt). Kolom `jeda med/p90` di tabel ini ada untuk itu; saran: tambahkan `maksJedaMasuk` di `ujiKeluarga` dan buang titik yang lewat.");
md.push("- `evaluasi()` memakai `tengah = kini − hari/2` — kalau sumber data sinyal lebih pendek dari jendela `hari`, seluruh paruh 1 kosong dan hasil otomatis GAGAL dengan alasan \"paruh terlalu kecil\" walau datanya sebenarnya bagus (kasus B5 vs B9 di tabel). Perlu opsi `tengah` eksplisit, atau `tengah` dihitung dari rentang titik, bukan dari `kini`.");
md.push("- `ujiKeluarga` mengurutkan hasil per `tanpaTerbaik`, jadi mengambil `[0]` = memilih exit terbaik dari 36. Kolom `exit +` (berapa dari 36 exit yang total DAN tanpa-terbaiknya positif) sengaja ditampilkan supaya tidak menyembunyikan itu: aturan konfluensi rata-rata 0/36, kandidat post 36/36.");
md.push("- `simulasi()` memakai `porsi` tetap untuk TP1 dan tidak punya TP2/tangga — untuk keluarga E yang merekayasa exit, `Exit` perlu diperluas; di sini tidak jadi masalah.");
fs.writeFileSync(`${OUT}.json`, JSON.stringify({ kini: KINI, hari: HARI, hariPost: +HARI_POST.toFixed(2), modal: MODAL, jedaMs: JEDA, chains: CHAINS, alertBeli: alerts.length, callerPostJoin: posts.length, kandidat: baris, tahanBanting: { sweepJeda, sweepModal, konsentrasi } }, null, 2));
fs.writeFileSync(`${OUT}.md`, md.join("\n") + "\n");
console.log(`\nditulis: ${OUT}.json, ${OUT}.md`);
