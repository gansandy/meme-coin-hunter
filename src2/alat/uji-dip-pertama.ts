// ============================================================================
// UJI "DIP PERTAMA vs DIP KEDUA" — hipotesis pemilik (18 Sep 2026).
//
// Pemilik, sesudah ARGUS: *"aturannya berlaku untuk penurunan/dip PERTAMA, bukan dip kedua"*.
// Berkas ini MENGUJI kalimat itu, tidak mengasumsikannya. Semua definisi ditulis DI SINI, SEBELUM angka
// dibaca, dan sengaja TANPA LOOK-AHEAD: setiap keputusan hanya memakai bar dengan ts ≤ saat keputusan.
//
// ── DEFINISI (tetap, tidak disetel ulang sesudah melihat hasil) ──────────────────────────────────────────
//  bar            : 5 menit (harga = snapshot terakhir dalam ember; sumber `token_snapshots`).
//  ATH LOKAL      : bar yang harganya tertinggi di antara `athJendela` bar KIRI dan KANAN. Ia baru
//                   TERKONFIRMASI (boleh dibaca) pada bar ke-(i + athJendela) — inilah yang membuat deteksi
//                   ini tidak curang: pada detik itu kita memang sudah melihat semua bar yang dipakai.
//  DIP PERTAMA    : sesudah ATH lokal terkonfirmasi, kejadian PERTAMA di mana harga
//                     (a) turun ≥ `dipMinPct` % dari harga ATH lokal, DAN
//                     (b) berada di dalam ZONA SUPPORT VALID yang sudah TERSEDIA pada saat itu
//                         (`deteksiSupport` + `zonaBawahPada`, jadi zona yang buktinya baru sah sesudah
//                          reversal tidak dipakai mundur), DAN
//                     (c) DIKONFIRMASI 2 BACAAN berturut-turut di dalam zona (syarat pemilik).
//                   Harga masuk = harga bacaan konfirmasi ke-2.
//  PANTULAN       : kenaikan maksimum dari harga masuk dip pertama dalam `pantulJendelaBar` bar.
//  PANTULAN GAGAL : sesudah dip pertama, harga kembali JATUH DI BAWAH dasar (low) dip pertama.
//  DIP KEDUA      : sentuhan zona support valid BERIKUTNYA (syarat b + c yang sama) SESUDAH pantulan gagal.
//  HASIL          : kenaikan maksimum harga sesudah masuk dalam 6 jam dan 24 jam. "Hit" = ≥ +20 % / ≥ +50 %.
//  BASELINE       : entry pada grid tiap `baselineTiapBar` bar di token yang sama, diukur dengan horizon &
//                   ambang yang sama. Tanpa baseline, angka hit dip tidak berarti apa-apa.
//
// ── TEMUAN YANG HARUS DIBACA SEBELUM PERCAYA ANGKA MANA PUN DI SINI (18 Sep 2026) ────────────────────────
//  `token_snapshots` TIDAK punya volume per bar dan TIDAK punya tape wallet. Di `support.ts` sebuah zona
//  hanya "valid" bila ada ≥ 2 komponen independen dari ≥ 2 KELUARGA berbeda — dan tanpa volume/tape satu-
//  satunya keluarga yang bisa terbentuk adalah `struktur`. Akibatnya, pada dataset 15 hari itu **jumlah zona
//  valid selalu NOL**, jadi definisi ketat di atas menghasilkan n = 0: bukan "hipotesis pemilik salah",
//  melainkan **BELUM CUKUP DATA**. Itu diverifikasi, bukan ditebak (lihat keluaran `--kronologi=ARGUS`).
//  Karena itu tersedia mode `--longgar`: zona diterima bila skor ≥ `minSkorLonggar` dan sudah terkonfirmasi
//  pada saat itu, MESKIPUN belum `valid`. Mode ini memakai support yang LEBIH LEMAH daripada yang dipakai bot
//  saat live, jadi angkanya adalah batas atas kasar — selalu dilabeli LONGGAR di keluaran, tidak pernah
//  dicampur dengan angka mode ketat.
//  Sumber dengan volume per bar (`arc_pool_5m`) bisa memberi zona `valid` sungguhan, tetapi cakupannya baru
//  ±1 hari per pool → tidak cukup untuk uji lintas token.
//
// Jalan: npx tsx src2/alat/uji-dip-pertama.ts --data=<ndjson.gz> [--maks=400] [--longgar] [--json=<berkas>]
//        npx tsx src2/alat/uji-dip-pertama.ts --data=<ndjson.gz> --kronologi=ARGUS [--longgar]
//  Baris data: {"id":<token_id>,"s":"SIMBOL","c":"chain","r":[[ts,harga]|[ts,harga,vol],…]}
// ============================================================================
import { createReadStream, writeFileSync } from "node:fs";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { deteksiSupport, zonaBawahPada, type BarHarga, type ZonaSupport } from "../keputusan/support.js";

export interface OpsiDip {
  barMenit: number;
  athJendela: number;        // bar kiri & kanan untuk ATH lokal (12 bar = 1 jam)
  dipMinPct: number;         // penurunan minimum dari ATH lokal
  konfirmasiBacaan: number;  // berapa bacaan berturut-turut di zona
  tolZonaPct: number;        // toleransi "di dalam zona"
  pantulJendelaBar: number;  // jendela pengukuran pantulan
  horizonJam: number[];      // horizon hasil
  ambangPct: number[];       // ambang hit
  baselineTiapBar: number;   // grid baseline
  minBar: number;            // bar minimum per token
  maksPanggilSupport: number;// pagar biaya per token
  /** LONGGAR: terima zona belum `valid` asal skor >= minSkorLonggar (dipakai saat data tanpa volume & tape). */
  longgar: boolean;
  minSkorLonggar: number;
}
export const OPSI_DIP: OpsiDip = {
  barMenit: 5, athJendela: 12, dipMinPct: 25, konfirmasiBacaan: 2, tolZonaPct: 2,
  pantulJendelaBar: 24, horizonJam: [6, 24], ambangPct: [20, 50],
  baselineTiapBar: 24, minBar: 200, maksPanggilSupport: 240,
  longgar: false, minSkorLonggar: 30,
};

export interface Entri {
  token: string; chain: string; urutan: 1 | 2; ts: number; harga: number;
  turunDariAthPct: number; zonaSkor: number; naikMaksPct: Record<number, number>;
}
export interface Ringkas {
  n: number; hit: Record<string, number>; medianNaik: Record<number, number>; token: number;
}

const kuantil = (v: number[], q: number): number => {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]!;
};

/** Snapshot tak beraturan → bar `barMenit` menit (harga = bacaan terakhir dalam ember). */
export function keBar(rows: Array<[number, number] | [number, number, number]>, barMenit: number): BarHarga[] {
  const lebar = barMenit * 60_000;
  const peta = new Map<number, { harga: number; vol: number; adaVol: boolean }>();
  for (const r of rows) {
    const [ts, p] = r; if (!(p > 0)) continue;
    const k = Math.floor(ts / lebar) * lebar;
    const e = peta.get(k) ?? { harga: p, vol: 0, adaVol: false };
    e.harga = p;                                   // harga = bacaan TERAKHIR dalam ember
    if (r.length > 2 && typeof r[2] === "number") { e.vol += r[2]; e.adaVol = true; }
    peta.set(k, e);
  }
  return [...peta.entries()].sort((a, b) => a[0] - b[0]).map(([ts, e]) => ({ ts, harga: e.harga, vol: e.adaVol ? e.vol : null }));
}

/** Indeks bar yang merupakan ATH LOKAL; nilai = indeks bar saat ia terkonfirmasi (i + jendela). */
export function athLokal(bar: BarHarga[], jendela: number): Array<{ i: number; konf: number; harga: number }> {
  const out: Array<{ i: number; konf: number; harga: number }> = [];
  for (let i = jendela; i < bar.length - jendela; i++) {
    let tertinggi = true;
    for (let k = i - jendela; k <= i + jendela && tertinggi; k++) if (k !== i && bar[k]!.harga > bar[i]!.harga) tertinggi = false;
    if (tertinggi) out.push({ i, konf: i + jendela, harga: bar[i]!.harga });
  }
  return out;
}

const diZona = (h: number, z: ZonaSupport, tolPct: number): boolean =>
  h <= z.hi * (1 + tolPct / 100) && h >= z.lo * (1 - tolPct / 100);

/** Kenaikan maksimum (persen) sesudah indeks `i` dalam `jam` jam. null bila data tidak mencakup horizon. */
function naikMaks(bar: BarHarga[], i: number, jam: number): number | null {
  const batas = bar[i]!.ts + jam * 3_600_000;
  if (bar[bar.length - 1]!.ts < batas) return null;      // horizon belum penuh → jangan dihitung
  const dasar = bar[i]!.harga;
  let mx = dasar;
  for (let j = i + 1; j < bar.length && bar[j]!.ts <= batas; j++) mx = Math.max(mx, bar[j]!.harga);
  return ((mx - dasar) / dasar) * 100;
}

/** Satu token: daftar entri dip pertama & dip kedua + entri baseline. */
export function analisaToken(
  bar: BarHarga[], simbol: string, chain: string, o: OpsiDip,
): { entri: Entri[]; baseline: Entri[]; panggilSupport: number; adaTape: boolean } {
  const entri: Entri[] = [], baseline: Entri[] = [];
  let panggil = 0;
  const cacheZona = new Map<number, ZonaSupport[]>();
  const zonaPada = (i: number): ZonaSupport[] => {
    const kunci = Math.floor(i / 3);                       // hitung ulang tiap 3 bar (15 mnt) — pagar biaya
    const ada = cacheZona.get(kunci);
    if (ada) return ada;
    if (panggil >= o.maksPanggilSupport) return [];
    panggil++;
    const h = deteksiSupport(bar.slice(0, i + 1), [], bar[i]!.ts);
    const z = o.longgar
      // LONGGAR: zona belum `valid` (tanpa volume/tape mustahil valid) tetapi skornya cukup dan buktinya
      // sudah sah dibaca pada saat itu -- ketentuan anti-look-ahead TETAP berlaku lewat `tsKonfirmasi`.
      ? h.zona.filter((x) => x.skor >= o.minSkorLonggar && x.tsKonfirmasi !== null && x.tsKonfirmasi <= bar[i]!.ts)
      : zonaBawahPada(h, bar[i]!.ts);
    cacheZona.set(kunci, z);
    return z;
  };
  /** Sentuhan zona valid terkonfirmasi `konfirmasiBacaan` bacaan, mulai dari indeks `dari`. */
  const sentuh = (dari: number, sampai: number, syarat?: (i: number) => boolean): { i: number; skor: number } | null => {
    for (let i = dari; i < Math.min(sampai, bar.length - 1); i++) {
      if (syarat && !syarat(i)) continue;
      const z = zonaPada(i).filter((x) => diZona(bar[i]!.harga, x, o.tolZonaPct));
      if (!z.length) continue;
      let ok = true;
      for (let k = 1; k < o.konfirmasiBacaan; k++) {
        const j = i + k;
        if (j >= bar.length || !z.some((x) => diZona(bar[j]!.harga, x, o.tolZonaPct))) { ok = false; break; }
      }
      if (ok) return { i: i + o.konfirmasiBacaan - 1, skor: Math.max(...z.map((x) => x.skor)) };
    }
    return null;
  };

  const ath = athLokal(bar, o.athJendela);
  let mulai = 0;
  for (const a of ath) {
    if (a.konf < mulai) continue;                          // satu episode per ATH, tidak tumpang tindih
    const ambang = a.harga * (1 - o.dipMinPct / 100);
    const d1 = sentuh(a.konf, bar.length, (i) => bar[i]!.harga <= ambang);
    if (!d1) continue;
    const buat = (i: number, urutan: 1 | 2, skor: number): Entri => {
      const nm: Record<number, number> = {};
      for (const j of o.horizonJam) { const v = naikMaks(bar, i, j); if (v !== null) nm[j] = v; }
      return { token: simbol, chain, urutan, ts: bar[i]!.ts, harga: bar[i]!.harga,
        turunDariAthPct: ((bar[i]!.harga - a.harga) / a.harga) * 100, zonaSkor: skor, naikMaksPct: nm };
    };
    entri.push(buat(d1.i, 1, d1.skor));
    // dasar dip pertama, lalu cari kegagalan pantulan
    let dasar = bar[d1.i]!.harga;
    const akhirPantul = Math.min(d1.i + o.pantulJendelaBar, bar.length - 1);
    for (let i = d1.i; i <= akhirPantul; i++) dasar = Math.min(dasar, bar[i]!.harga);
    let gagal = -1;
    for (let i = akhirPantul + 1; i < bar.length; i++) if (bar[i]!.harga < dasar) { gagal = i; break; }
    mulai = d1.i + 1;
    if (gagal < 0) continue;                               // pantulan belum gagal → tidak ada dip kedua
    const d2 = sentuh(gagal, bar.length);
    if (d2) { entri.push(buat(d2.i, 2, d2.skor)); mulai = d2.i + 1; }
  }
  for (let i = o.athJendela; i < bar.length - 1; i += o.baselineTiapBar) {
    const nm: Record<number, number> = {};
    for (const j of o.horizonJam) { const v = naikMaks(bar, i, j); if (v !== null) nm[j] = v; }
    if (Object.keys(nm).length) baseline.push({ token: simbol, chain, urutan: 1, ts: bar[i]!.ts, harga: bar[i]!.harga, turunDariAthPct: 0, zonaSkor: 0, naikMaksPct: nm });
  }
  return { entri, baseline, panggilSupport: panggil, adaTape: false };
}

export function ringkas(list: Entri[], o: OpsiDip): Ringkas {
  const hit: Record<string, number> = {}, med: Record<number, number> = {};
  for (const j of o.horizonJam) {
    const v = list.filter((e) => e.naikMaksPct[j] !== undefined).map((e) => e.naikMaksPct[j]!);
    med[j] = v.length ? kuantil(v, 0.5) : 0;
    for (const a of o.ambangPct) hit[`${j}j_${a}`] = v.filter((x) => x >= a).length;
    hit[`${j}j_n`] = v.length;
  }
  return { n: list.length, hit, medianNaik: med, token: new Set(list.map((e) => e.token)).size };
}

/**
 * Kronologi verbose SATU token (dipakai untuk ARGUS): tiap ATH lokal, dip pertama, pantulan, dip kedua —
 * dengan waktu WIB, supaya angkanya bisa dibantah baris per baris.
 * `data` boleh .ndjson (tak dimampatkan) maupun .ndjson.gz.
 */
export async function kronologi(data: string, simbol: string, longgar = false): Promise<void> {
  const o: OpsiDip = { ...OPSI_DIP, longgar };
  const wib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().replace("T", " ").slice(0, 16);
  const aliran = data.endsWith(".gz") ? createReadStream(data).pipe(createGunzip()) : createReadStream(data);
  for await (const baris of createInterface({ input: aliran, crlfDelay: Infinity })) {
    if (!baris.trim()) continue;
    const t = JSON.parse(baris) as { id: number; s: string; c: string; r: Array<[number, number]> };
    if ((t.s ?? "").toUpperCase() !== simbol.toUpperCase() && String(t.id) !== simbol) continue;
    const bar = keBar(t.r, o.barMenit);
    console.log(`=== ${t.s} (${t.c}) — ${bar.length} bar ${o.barMenit} mnt, ${wib(bar[0]!.ts)} → ${wib(bar[bar.length - 1]!.ts)} WIB`);
    const ath = athLokal(bar, o.athJendela);
    console.log(`ATH lokal terkonfirmasi: ${ath.length}`);
    for (const a of ath) console.log(`  ATH ${wib(bar[a.i]!.ts)} WIB  $${a.harga.toPrecision(6)} (mcap ${(a.harga * 1e9 / 1e6).toFixed(2)} jt) — sah dibaca ${wib(bar[a.konf]!.ts)} WIB`);
    const r = analisaToken(bar, t.s, t.c, o);
    console.log(`\nEntri dip (definisi di kepala berkas): ${r.entri.length} (panggil support ${r.panggilSupport})`);
    for (const e of r.entri) {
      const h = o.horizonJam.map((j) => `${j}j ${e.naikMaksPct[j] === undefined ? "data kurang" : `${e.naikMaksPct[j]!.toFixed(1)} %`}`).join(" · ");
      console.log(`  DIP ${e.urutan}: ${wib(e.ts)} WIB  $${e.harga.toPrecision(6)} (mcap ${(e.harga * 1e9 / 1e6).toFixed(2)} jt)  ${e.turunDariAthPct.toFixed(1)} % dari ATH · skor zona ${e.zonaSkor} · naik maks ${h}`);
    }
    return;
  }
  console.log(`token ${simbol} tidak ada di ${data}`);
}

async function utama(): Promise<void> {
  const arg = new Map(process.argv.slice(2).map((a) => { const i = a.indexOf("="); return i < 0 ? [a.replace(/^--/, ""), "1"] : [a.slice(2, i), a.slice(i + 1)]; }));
  const data = arg.get("data");
  if (!data) { console.error("butuh --data=<ndjson.gz>"); process.exit(1); }
  if (arg.get("kronologi")) { await kronologi(data, arg.get("kronologi")!, arg.has("longgar")); return; }
  const maks = Number(arg.get("maks") ?? 100000);
  const o: OpsiDip = { ...OPSI_DIP, longgar: arg.has("longgar") };
  const rl = createInterface({ input: createReadStream(data).pipe(createGunzip()), crlfDelay: Infinity });
  const dip1: Entri[] = [], dip2: Entri[] = [], base: Entri[] = [];
  let nTok = 0, nLewat = 0, panggil = 0;
  for await (const baris of rl) {
    if (!baris.trim()) continue;
    if (nTok >= maks) break;
    const t = JSON.parse(baris) as { id: number; s: string; c: string; r: Array<[number, number]> };
    const bar = keBar(t.r, o.barMenit);
    if (bar.length < o.minBar) { nLewat++; continue; }
    nTok++;
    const r = analisaToken(bar, t.s ?? String(t.id), t.c ?? "?", o);
    panggil += r.panggilSupport;
    for (const e of r.entri) (e.urutan === 1 ? dip1 : dip2).push(e);
    base.push(...r.baseline);
    if (nTok % 100 === 0) console.log(`  … ${nTok} token, dip1 ${dip1.length}, dip2 ${dip2.length}`);
  }
  const R = { opsi: o, token: nTok, tokenDilewat: nLewat, panggilSupport: panggil,
    dip1: ringkas(dip1, o), dip2: ringkas(dip2, o), baseline: ringkas(base, o) };
  console.log(`\n=== UJI DIP PERTAMA vs DIP KEDUA — ${nTok} token (dilewat ${nLewat}: bar < ${o.minBar})`);
  const baris = (nama: string, r: Ringkas) => {
    for (const j of o.horizonJam) {
      const n = r.hit[`${j}j_n`] ?? 0;
      const p = (a: number) => n ? `${r.hit[`${j}j_${a}`]} (${((r.hit[`${j}j_${a}`]! / n) * 100).toFixed(1)} %)` : "—";
      console.log(`${nama.padEnd(12)} ${j}j: n=${String(n).padStart(5)}  ≥+20 % ${p(20).padEnd(16)} ≥+50 % ${p(50).padEnd(16)} median ${r.medianNaik[j]!.toFixed(1)} %`);
    }
    console.log(`${"".padEnd(12)} token unik: ${r.token}, entri: ${r.n}`);
  };
  baris(o.longgar ? "DIP-1 LONGGAR" : "DIP PERTAMA", R.dip1);
  baris(o.longgar ? "DIP-2 LONGGAR" : "DIP KEDUA", R.dip2);
  baris("BASELINE", R.baseline);
  const berkas = arg.get("json");
  if (berkas) { writeFileSync(berkas, JSON.stringify({ ...R, dip1Entri: dip1, dip2Entri: dip2 }, null, 1)); console.log(`\nJSON → ${berkas}`); }
}

if (process.argv[1]?.includes("uji-dip-pertama")) utama().catch((e) => { console.error(e); process.exit(1); });
