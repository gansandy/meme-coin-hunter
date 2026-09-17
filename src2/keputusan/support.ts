// DETEKSI ZONA SUPPORT — MODUL MURNI (17 Sep 2026, perintah user pada Riset Q).
//
// Aturan user: "entry di support TIDAK boleh dihitung dari 'turun sekian % dari pucuk/ATH'".
// Support harus muncul dari STRUKTUR chart + TRANSAKSI. Modul ini tidak menyentuh DB, jaringan, maupun config:
// masuk = jalur harga (+volume bila ada) dan tape beli/jual; keluar = daftar zona {lo, hi, skor, bukti}.
// Semua perhitungan hanya memakai bar dengan ts ≤ `pada` — tidak ada look-ahead, titik.
//
// Sepuluh komponen (bobot di BOBOT). Sebuah zona "valid" bila ≥ 2 komponen INDEPENDEN sepakat
// (tekanan beli & EMA dinamis hanya pelengkap: menambah skor, tidak pernah membuat zona valid sendirian).
//   1  swingLow        — fraktal n-bar: bar yang low-nya terendah di antara n bar kiri & kanan; higher-low dapat bonus.
//   2  resistJadiSup   — swing high lama yang DITEMBUS lalu diuji ulang dari atas (previous resistance → support).
//   3  konsolidasi     — rentang sempit ≥ k bar tepat sebelum candle impulsif naik (basis peluncuran).
//   4  volumeNode      — histogram volume per bin harga; bin ≥ 1,5× median = high-volume node.
//   5  vwapJangkar     — VWAP jendela + anchored VWAP (jangkar: bar pertama yang diketahui ≈ lahir pool, dan awal impuls terakhir).
//   6  klasterBeli     — bin harga dengan banyak PEMBELI UNIK & USD beli dari tape (klaster likuiditas historis).
//   7  pantulanUlang   — level dengan ≥ 2 sentuhan yang masing-masing diikuti pantulan ≥ x %.
//   8  tekananBeli     — order flow di zona: rasio USD beli:jual & pembeli unik dalam 5 mnt (PELENGKAP).
//   9  bosChoch        — struktur swing berurutan: BOS naik (HH+HL) menjadikan HL terakhir support; CHOCH turun melemahkan semua zona.
//  10  emaDinamis      — EMA 20/50 pada bar 1 mnt (PELENGKAP).
//
// Ketersediaan data: komponen 4 butuh volume per bar ATAU tape; 6, 7(sebagian), 8 butuh tape. Bila tidak ada,
// komponen itu dilaporkan di `komponenTakTersedia` dan TIDAK diam-diam dianggap nol-bukti.

export interface BarHarga { ts: number; harga: number; vol?: number | null }
export interface TxTapeSup { ts: number; wallet: string; side: "buy" | "sell"; usd: number }

export type NamaKomponen =
  | "swingLow" | "resistJadiSup" | "konsolidasi" | "volumeNode" | "vwapJangkar"
  | "klasterBeli" | "pantulanUlang" | "tekananBeli" | "bosChoch" | "emaDinamis";

export const BOBOT: Record<NamaKomponen, number> = {
  swingLow: 22, resistJadiSup: 18, konsolidasi: 14, volumeNode: 14, vwapJangkar: 10,
  klasterBeli: 16, pantulanUlang: 20, tekananBeli: 10, bosChoch: 12, emaDinamis: 6,
};
/** Komponen pelengkap: menambah skor, tetapi tidak dihitung untuk syarat "≥ 2 komponen independen". */
export const PELENGKAP: NamaKomponen[] = ["tekananBeli", "emaDinamis"];

export interface Bukti { komponen: NamaKomponen; harga: number; bobot: number; catatan: string }
export interface ZonaSupport {
  lo: number; hi: number; tengah: number;
  skor: number;                  // 0–100
  valid: boolean;                // ≥ 2 komponen independen
  komponen: NamaKomponen[];
  bukti: Bukti[];
  jarakPct: number;              // (harga sekarang − tengah) / tengah × 100; negatif = harga DI BAWAH zona
}
export type Struktur = "BOS_NAIK" | "BOS_TURUN" | "CHOCH_NAIK" | "CHOCH_TURUN" | "NETRAL" | "TIDAK_CUKUP_DATA";

export interface HasilSupport {
  pada: number; harga: number | null; nBar: number;
  zona: ZonaSupport[];           // urut skor menurun, hanya zona di/di bawah harga
  struktur: Struktur;
  komponenTersedia: NamaKomponen[];
  komponenTakTersedia: NamaKomponen[];
}

export interface OpsiSupport {
  fraktalN: number;        // lebar fraktal swing (bar di kiri & kanan)
  lebarZonaPct: number;    // level dalam jarak ini digabung jadi satu zona (%)
  binPct: number;          // lebar bin histogram harga (%)
  impulsPct: number;       // kenaikan yang dianggap impulsif
  impulsBar: number;       // dalam berapa bar
  konsolMinBar: number;    // panjang minimum konsolidasi
  konsolMaksRangePct: number;
  pantulPct: number;       // pantulan minimum agar sebuah sentuhan dihitung
  maksZona: number;
  atasHargaTolPct: number; // zona boleh sedikit di atas harga (mis. harga baru menembus ke bawah)
}
export const OPSI_SUPPORT: OpsiSupport = {
  fraktalN: 3, lebarZonaPct: 2.5, binPct: 2, impulsPct: 25, impulsBar: 5,
  konsolMinBar: 6, konsolMaksRangePct: 8, pantulPct: 8, maksZona: 6, atasHargaTolPct: 1.5,
};

const median = (v: number[]): number => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]!; };

/** Pivot fraktal: indeks bar yang harganya terendah/tertinggi di antara n bar kiri dan n bar kanan. */
function pivot(p: number[], n: number): { low: number[]; high: number[] } {
  const low: number[] = [], high: number[] = [];
  for (let i = n; i < p.length - n; i++) {
    let isLo = true, isHi = true;
    for (let k = i - n; k <= i + n; k++) {
      if (k === i) continue;
      if (p[k]! < p[i]!) isLo = false;
      if (p[k]! > p[i]!) isHi = false;
    }
    if (isLo) low.push(i);
    if (isHi) high.push(i);
  }
  return { low, high };
}

/**
 * Deteksi zona support pada waktu `pada` dari bar ≤ pada.
 * @param bar  jalur harga 20 dtk–1 mnt, urut waktu (boleh berisi bar > pada: akan dipotong).
 * @param tape transaksi wallet di token yang sama (boleh kosong → komponen berbasis tape dilaporkan tak tersedia).
 */
export function deteksiSupport(bar: BarHarga[], tape: TxTapeSup[], pada: number, opsiIn?: Partial<OpsiSupport>): HasilSupport {
  const o = { ...OPSI_SUPPORT, ...opsiIn };
  const b = bar.filter((x) => x.ts <= pada && x.harga > 0);
  const tp = tape.filter((x) => x.ts <= pada && x.usd > 0);
  const adaVol = b.some((x) => typeof x.vol === "number" && (x.vol ?? 0) > 0);
  const adaTape = tp.length >= 5;
  const tersedia: NamaKomponen[] = ["swingLow", "resistJadiSup", "konsolidasi", "vwapJangkar", "pantulanUlang", "bosChoch", "emaDinamis"];
  const takTersedia: NamaKomponen[] = [];
  (adaVol || adaTape ? tersedia : takTersedia).push("volumeNode");
  (adaTape ? tersedia : takTersedia).push("klasterBeli");
  (adaTape ? tersedia : takTersedia).push("tekananBeli");

  const kosong: HasilSupport = { pada, harga: b.length ? b[b.length - 1]!.harga : null, nBar: b.length, zona: [], struktur: "TIDAK_CUKUP_DATA", komponenTersedia: tersedia, komponenTakTersedia: takTersedia };
  if (b.length < 4 * o.fraktalN + 4) return kosong;

  const P = b.map((x) => x.harga);
  const harga = P[P.length - 1]!;
  const { low, high } = pivot(P, o.fraktalN);
  const bukti: Bukti[] = [];

  // ── 1. swing low / higher low ───────────────────────────────────────────────────────────
  for (let i = 0; i < low.length; i++) {
    const idx = low[i]!;
    if (P[idx]! > harga * (1 + o.atasHargaTolPct / 100)) continue;
    const hl = i > 0 && P[idx]! > P[low[i - 1]!]!;      // higher low = struktur naik
    const baru = idx / P.length;                         // kebaruan 0–1
    bukti.push({ komponen: "swingLow", harga: P[idx]!, bobot: BOBOT.swingLow * (hl ? 1 : 0.7) * (0.6 + 0.4 * baru), catatan: `${hl ? "higher low" : "swing low"} bar ${idx}` });
  }

  // ── 2. previous resistance → support ────────────────────────────────────────────────────
  for (const h of high) {
    const lvl = P[h]!;
    if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
    // ditembus ke atas sesudahnya?
    let tembus = -1;
    for (let i = h + 1; i < P.length; i++) if (P[i]! > lvl * 1.03) { tembus = i; break; }
    if (tembus < 0) continue;
    // diuji ulang dari atas (turun mendekati level lagi) tanpa menembus jauh ke bawah?
    let uji = 0;
    for (let i = tembus + 1; i < P.length; i++) if (P[i]! <= lvl * 1.02 && P[i]! >= lvl * 0.94) uji++;
    if (uji === 0) continue;
    bukti.push({ komponen: "resistJadiSup", harga: lvl, bobot: BOBOT.resistJadiSup * Math.min(1, 0.6 + 0.2 * uji), catatan: `resistensi bar ${h} ditembus bar ${tembus}, diuji ulang ${uji}×` });
  }

  // ── 3. konsolidasi sebelum impuls naik ──────────────────────────────────────────────────
  // impuls = kenaikan ≥ impulsPct dari TITIK TERENDAH dalam impulsBar bar terakhir (lebih tahan noise
  // daripada membandingkan bar i dengan bar i−impulsBar persis); `impulsMulai` = indeks titik terendah itu.
  const impulsMulai: number[] = [];
  for (let i = o.impulsBar; i < P.length; i++) {
    let jMin = i - o.impulsBar;
    for (let k = i - o.impulsBar; k <= i; k++) if (P[k]! < P[jMin]!) jMin = k;
    if (P[jMin]! > 0 && P[i]! / P[jMin]! - 1 >= o.impulsPct / 100) {
      if (!impulsMulai.length || jMin - impulsMulai[impulsMulai.length - 1]! > o.impulsBar) impulsMulai.push(jMin);
    }
  }
  for (const m of impulsMulai) {
    const a = Math.max(0, m - 40);
    let mulai = -1;
    for (let s = m - o.konsolMinBar; s >= a; s--) {
      const seg = P.slice(s, m + 1);
      const lo = Math.min(...seg), hi = Math.max(...seg);
      if (lo > 0 && hi / lo - 1 <= o.konsolMaksRangePct / 100) mulai = s; else break;
    }
    if (mulai < 0) continue;
    const seg = P.slice(mulai, m + 1);
    const lvl = Math.min(...seg) * 1.01;
    if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
    bukti.push({ komponen: "konsolidasi", harga: lvl, bobot: BOBOT.konsolidasi * Math.min(1, seg.length / (2 * o.konsolMinBar)), catatan: `konsolidasi ${seg.length} bar sebelum impuls bar ${m}` });
  }

  // ── 4. volume profile / high-volume node ────────────────────────────────────────────────
  if (adaVol || adaTape) {
    const lo = Math.min(...P), hi = Math.max(...P);
    if (lo > 0 && hi > lo) {
      const nBin = Math.max(6, Math.min(60, Math.ceil((Math.log(hi / lo) / Math.log(1 + o.binPct / 100)))));
      const binDari = (p: number) => Math.max(0, Math.min(nBin - 1, Math.floor((Math.log(p / lo) / Math.log(hi / lo)) * nBin)));
      const vol = new Array(nBin).fill(0);
      if (adaVol) for (const x of b) vol[binDari(x.harga)] += x.vol ?? 0;
      else { // proksi: USD tape ditempatkan pada harga bar terdekat
        for (const t of tp) { const j = idxTerdekat(b, t.ts); if (j >= 0) vol[binDari(b[j]!.harga)] += t.usd; }
      }
      const med = median(vol.filter((v) => v > 0));
      for (let i = 0; i < nBin; i++) {
        if (med <= 0 || vol[i]! < 1.5 * med) continue;
        const pHarga = lo * (hi / lo) ** ((i + 0.5) / nBin);
        if (pHarga > harga * (1 + o.atasHargaTolPct / 100)) continue;
        bukti.push({ komponen: "volumeNode", harga: pHarga, bobot: BOBOT.volumeNode * Math.min(1, vol[i]! / (2.5 * med)), catatan: `node volume ${(vol[i]! / med).toFixed(1)}× median${adaVol ? "" : " (proksi tape)"}` });
      }
    }
  }

  // ── 5. VWAP jendela + anchored VWAP ─────────────────────────────────────────────────────
  {
    const vw = (dari: number): number | null => {
      let num = 0, den = 0;
      for (let i = dari; i < b.length; i++) { const w = adaVol ? (b[i]!.vol ?? 0) : 1; num += b[i]!.harga * w; den += w; }
      return den > 0 ? num / den : null;
    };
    const kand: Array<[number | null, string]> = [[vw(0), "anchored VWAP (bar pertama ≈ lahir pool)"], [vw(Math.max(0, b.length - 60)), "VWAP 60 bar"]];
    if (impulsMulai.length) kand.push([vw(impulsMulai[impulsMulai.length - 1]!), "anchored VWAP (awal impuls terakhir)"]);
    for (const [v, cat] of kand) {
      if (v === null || v <= 0 || v > harga * (1 + o.atasHargaTolPct / 100)) continue;
      bukti.push({ komponen: "vwapJangkar", harga: v, bobot: BOBOT.vwapJangkar, catatan: cat });
    }
  }

  // ── 6. klaster beli wallet (likuiditas historis) ────────────────────────────────────────
  if (adaTape) {
    const lo = Math.min(...P), hi = Math.max(...P);
    if (lo > 0 && hi > lo) {
      const nBin = Math.max(6, Math.min(40, Math.ceil(Math.log(hi / lo) / Math.log(1 + o.binPct / 100))));
      const usd = new Array(nBin).fill(0); const w: Array<Set<string>> = Array.from({ length: nBin }, () => new Set<string>());
      for (const t of tp) {
        if (t.side !== "buy") continue;
        const j = idxTerdekat(b, t.ts); if (j < 0) continue;
        const bi = Math.max(0, Math.min(nBin - 1, Math.floor((Math.log(b[j]!.harga / lo) / Math.log(hi / lo)) * nBin)));
        usd[bi] += t.usd; w[bi]!.add(t.wallet);
      }
      const medUsd = median(usd.filter((v) => v > 0));
      for (let i = 0; i < nBin; i++) {
        if (w[i]!.size < 3 || medUsd <= 0 || usd[i]! < 1.5 * medUsd) continue;
        const pHarga = lo * (hi / lo) ** ((i + 0.5) / nBin);
        if (pHarga > harga * (1 + o.atasHargaTolPct / 100)) continue;
        bukti.push({ komponen: "klasterBeli", harga: pHarga, bobot: BOBOT.klasterBeli * Math.min(1, w[i]!.size / 8), catatan: `${w[i]!.size} pembeli unik, $${Math.round(usd[i]!)}` });
      }
    }
  }

  // ── 7. pantulan berulang ────────────────────────────────────────────────────────────────
  {
    // maksDepan[i] = harga tertinggi pada 30 bar sesudah i (dihitung sekali, bukan per level).
    const W = 30, maksDepan = new Float64Array(P.length);
    { const dq: number[] = []; let head = 0;
      for (let i = P.length - 1; i >= 0; i--) {
        while (dq.length > head && P[dq[dq.length - 1]!]! <= P[i]!) dq.pop();
        dq.push(i);
        while (dq[head]! > i + W) head++;
        maksDepan[i] = P[dq[head]!]!;
      } }
    const kandidat = [...new Set(low.map((i) => P[i]!))];
    for (const lvl of kandidat) {
      if (lvl > harga * (1 + o.atasHargaTolPct / 100)) continue;
      let sentuh = 0, dalamZona = false;
      for (let i = 0; i < P.length; i++) {
        const di = P[i]! <= lvl * 1.02 && P[i]! >= lvl * 0.96;
        if (di && !dalamZona) { dalamZona = true; if (maksDepan[i]! / lvl - 1 >= o.pantulPct / 100) sentuh++; }
        else if (!di && P[i]! > lvl * 1.02) dalamZona = false;
      }
      if (sentuh >= 2) bukti.push({ komponen: "pantulanUlang", harga: lvl, bobot: BOBOT.pantulanUlang * Math.min(1, sentuh / 3), catatan: `${sentuh} sentuhan dengan pantulan ≥ ${o.pantulPct} %` });
    }
  }

  // ── 9. BOS / CHOCH ──────────────────────────────────────────────────────────────────────
  let struktur: Struktur = "NETRAL";
  if (low.length >= 2 && high.length >= 2) {
    const l1 = P[low[low.length - 2]!]!, l2 = P[low[low.length - 1]!]!;
    const h1 = P[high[high.length - 2]!]!, h2 = P[high[high.length - 1]!]!;
    const naik = h2 > h1 && l2 > l1, turun = h2 < h1 && l2 < l1;
    if (naik) struktur = "BOS_NAIK";
    else if (turun) struktur = "BOS_TURUN";
    else if (h2 > h1 && l2 <= l1) struktur = "CHOCH_NAIK";
    else struktur = "CHOCH_TURUN";
    if (struktur === "BOS_NAIK" && l2 <= harga * (1 + o.atasHargaTolPct / 100)) {
      bukti.push({ komponen: "bosChoch", harga: l2, bobot: BOBOT.bosChoch, catatan: "higher low terakhir dalam BOS naik" });
    }
  }

  // ── 10. EMA dinamis (pelengkap) ─────────────────────────────────────────────────────────
  for (const n of [20, 50]) {
    if (P.length < n) continue;
    const k = 2 / (n + 1);
    let e = P[Math.max(0, P.length - 3 * n)]!;
    for (let i = Math.max(0, P.length - 3 * n) + 1; i < P.length; i++) e = P[i]! * k + e * (1 - k);
    if (e > 0 && e <= harga * (1 + o.atasHargaTolPct / 100)) bukti.push({ komponen: "emaDinamis", harga: e, bobot: BOBOT.emaDinamis, catatan: `EMA(${n})` });
  }

  // ── gabungkan jadi zona ─────────────────────────────────────────────────────────────────
  bukti.sort((x, y) => x.harga - y.harga);
  const zona: ZonaSupport[] = [];
  let grup: Bukti[] = [];
  const tutup = () => {
    if (!grup.length) return;
    const lo = Math.min(...grup.map((g) => g.harga)), hi = Math.max(...grup.map((g) => g.harga));
    const tengah = (lo + hi) / 2;
    const perKomp = new Map<NamaKomponen, number>();
    for (const g of grup) perKomp.set(g.komponen, Math.max(perKomp.get(g.komponen) ?? 0, g.bobot));
    const komponen = [...perKomp.keys()];
    const independen = komponen.filter((c) => !PELENGKAP.includes(c));
    let skor = 0; for (const v of perKomp.values()) skor += v;
    zona.push({
      lo: lo * 0.99, hi: hi * 1.01, tengah, skor: Math.round(Math.min(100, skor)),
      valid: independen.length >= 2, komponen, bukti: [...grup],
      jarakPct: tengah > 0 ? ((harga - tengah) / tengah) * 100 : 0,
    });
    grup = [];
  };
  for (const g of bukti) {
    if (grup.length && g.harga > grup[grup.length - 1]!.harga * (1 + o.lebarZonaPct / 100)) tutup();
    grup.push(g);
  }
  tutup();

  // ── 8. tekanan beli (pelengkap): order flow 5 mnt terakhir di dalam zona ────────────────
  if (adaTape) {
    const t0 = pada - 5 * 60e3;
    for (const z of zona) {
      let beli = 0, jual = 0; const wl = new Set<string>();
      for (const t of tp) {
        if (t.ts < t0) continue;
        const j = idxTerdekat(b, t.ts); if (j < 0) continue;
        const p = b[j]!.harga;
        if (p < z.lo || p > z.hi) continue;
        if (t.side === "buy") { beli += t.usd; wl.add(t.wallet); } else jual += t.usd;
      }
      if (beli > 0 && beli > jual * 1.2 && wl.size >= 2) {
        const bb: Bukti = { komponen: "tekananBeli", harga: z.tengah, bobot: BOBOT.tekananBeli * Math.min(1, wl.size / 4), catatan: `beli $${Math.round(beli)} vs jual $${Math.round(jual)}, ${wl.size} pembeli unik (5 mnt)` };
        z.bukti.push(bb); z.komponen.push("tekananBeli"); z.skor = Math.round(Math.min(100, z.skor + bb.bobot));
      }
    }
  }
  // CHOCH turun = struktur rusak: semua zona dilemahkan 25 %
  if (struktur === "CHOCH_TURUN" || struktur === "BOS_TURUN") for (const z of zona) z.skor = Math.round(z.skor * 0.75);

  zona.sort((x, y) => y.skor - x.skor);
  return { pada, harga, nBar: b.length, zona: zona.slice(0, o.maksZona), struktur, komponenTersedia: tersedia, komponenTakTersedia: takTersedia };
}

/** indeks bar dengan ts terdekat (≤ ts + 90 dtk); −1 bila tidak ada. */
function idxTerdekat(b: BarHarga[], ts: number): number {
  let lo = 0, hi = b.length - 1, out = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (b[m]!.ts <= ts) { out = m; lo = m + 1; } else hi = m - 1; }
  if (out < 0) return b.length && b[0]!.ts - ts <= 90e3 ? 0 : -1;
  return out;
}

/** Zona valid terdekat DI BAWAH/DI harga sekarang dengan skor ≥ minSkor; null bila tidak ada. */
export function zonaAktif(h: HasilSupport, minSkor = 40, tolPct = 2): ZonaSupport | null {
  if (h.harga === null) return null;
  const c = h.zona.filter((z) => z.valid && z.skor >= minSkor && h.harga! <= z.hi * (1 + tolPct / 100) && h.harga! >= z.lo * (1 - tolPct / 100));
  return c.length ? c.sort((a, b) => b.skor - a.skor)[0]! : null;
}
