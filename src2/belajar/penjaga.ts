// 🛡 PENJAGA HARGA (14 Okt 2026, boss: "aku mau fitur ini" — tool @cryptoiz_IDN: wallet penjaga per koin + riwayat + papan penjaga).
// Penjaga = wallet top holder yang MASUK/TAMBAH (≥ $100) saat harga ≤ 50 % dari puncak yang sudah tercatat (ambang dari cryptoiz:
// "pihak yang sengaja membeli dan berani menahan rugi di awal dan setelah koin jatuh di atas 50 % harga memantul"), lalu MENAHAN.
// Bertahan = tas kini ≥ 50 % tas terbesarnya sejak jadi penjaga. Wallet yang keluar dari top 50 snapshot dianggap tas 0 (tidak
// terlihat ≠ pasti jual — ditandai "di luar top 50").
// DATA: menumpang arus dompet (arus_snapshot top holder GMGN, harga = usd/jumlah) — token di penjaga_pantau ikut daftar pantau
// arusDompet (sumber "penjaga", tanpa kartu arus). Pantau otomatis: token sinyal 48 jam (sinyal_performa) + /penjaga <CA>.
// Data riset/pantauan, BUKAN sinyal beli; belum diuji balik.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { logger } from "../util/logger.js";

const JAM = 3_600_000;
// maksSnapshot (21 Okt): token penjaga yang ikut snapshot holder arusDompet dibatasi (perintah dulu, lalu sinyal terbaru). Dulu 484 token
// aktif berebut anggaran 10 panggilan/mnt, token "belum pernah" selalu didahulukan → tiap token cuma 1 snapshot, tidak pernah diulang.
export const PENJAGA = { turunMinPct: 50, minUsd: 100, bertahanPct: 50, pantauJam: 48, maksOtomatis: 25, topik: "conviction", maksKartuJam: 6, maksSnapshot: 30 };

export interface Penjaga { wallet: string; masukTs: number; hargaMasuk: number; maks: number; kini: number; sisa: number; usdKini: number; kelas: string | null; diLuarTop: boolean }
export interface StatusPenjaga { chain: string; ca: string; nPenjaga: number; nBertahan: number; usdBertahan: number; sisaPct: number | null; harga: number | null; puncak: number | null; skor: number; penjaga: Penjaga[]; tsTerakhir: number | null }

/** FUNGSI MURNI: hitung penjaga dari deret snapshot holder (ts menaik) + kelas per wallet. */
export function hitungPenjaga(snap: Array<{ ts: number; rows: Array<{ wallet: string; j: number; usd: number | null }> }>, kelas: Map<string, string | null>, puncakAwal: number | null = null): Omit<StatusPenjaga, "chain" | "ca"> {
  let puncak = puncakAwal ?? 0;
  const pj = new Map<string, Penjaga>();
  let lalu = new Map<string, number>();
  let harga: number | null = null;
  let pertama = true; // 21 Okt: snapshot pertama = patokan saja (dulu semua holder snapshot pertama terhitung "masuk" → penjaga palsu, sisa 100 %)
  for (const s of snap) {
    const hargaS = (() => { const v = s.rows.filter((r) => r.j > 0 && r.usd && r.usd > 0).map((r) => (r.usd as number) / r.j).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)]! : null; })();
    if (hargaS) { harga = hargaS; puncak = Math.max(puncak, hargaS); }
    const kini = new Map(s.rows.map((r) => [r.wallet, r.j]));
    for (const r of s.rows) {
      const sebelum = lalu.get(r.wallet) ?? 0;
      const naik = r.j - sebelum;
      const usdNaik = hargaS ? naik * hargaS : 0;
      if (!pertama && naik > 0 && usdNaik >= PENJAGA.minUsd && hargaS && puncak > 0 && hargaS <= puncak * (1 - PENJAGA.turunMinPct / 100) && !pj.has(r.wallet)) {
        pj.set(r.wallet, { wallet: r.wallet, masukTs: s.ts, hargaMasuk: hargaS, maks: r.j, kini: r.j, sisa: 1, usdKini: r.j * hargaS, kelas: kelas.get(r.wallet) ?? null, diLuarTop: false });
      }
    }
    for (const p of pj.values()) {
      const j = kini.get(p.wallet);
      p.diLuarTop = j === undefined; p.kini = j ?? 0; p.maks = Math.max(p.maks, p.kini);
      p.sisa = p.maks > 0 ? p.kini / p.maks : 0; p.usdKini = hargaS ? p.kini * hargaS : p.usdKini;
    }
    lalu = kini;
    pertama = false;
  }
  const arr = [...pj.values()].sort((a, b) => b.usdKini - a.usdKini);
  const bertahan = arr.filter((p) => p.sisa * 100 >= PENJAGA.bertahanPct);
  const totMaks = arr.reduce((s, p) => s + p.maks, 0), totKini = arr.reduce((s, p) => s + p.kini, 0);
  const usdBertahan = bertahan.reduce((s, p) => s + p.usdKini, 0);
  const sisaPct = totMaks > 0 ? (totKini / totMaks) * 100 : null;
  // skor papan: penjaga bertahan × sisa tas × log(USD) — makin banyak & makin utuh & makin besar dana, makin tinggi
  const skor = bertahan.length * ((sisaPct ?? 0) / 100) * Math.log10(1 + usdBertahan);
  return { nPenjaga: arr.length, nBertahan: bertahan.length, usdBertahan, sisaPct, harga, puncak: puncak || null, skor: +skor.toFixed(3), penjaga: arr, tsTerakhir: snap.at(-1)?.ts ?? null };
}

function muatDeret(db: Database.Database, chain: string, ca: string): Array<{ ts: number; rows: Array<{ wallet: string; j: number; usd: number | null }> }> {
  const rows = db.prepare("SELECT ts, wallet, jumlah_token j, usd, tags FROM arus_snapshot WHERE chain = ? AND ca = ? ORDER BY ts").all(chain, ca) as Array<{ ts: number; wallet: string; j: number; usd: number | null; tags: string | null }>;
  const per = new Map<number, Array<{ wallet: string; j: number; usd: number | null }>>();
  for (const r of rows) { if ((r.tags ?? "").split(",").includes("lp")) continue; (per.get(r.ts) ?? per.set(r.ts, []).get(r.ts)!).push({ wallet: r.wallet, j: r.j, usd: r.usd }); }
  return [...per].map(([ts, rows]) => ({ ts, rows }));
}

/** Puncak harga sebelum pemantauan dimulai (token_snapshots 7 hari) — supaya token yang SUDAH jatuh sebelum dipantau terbaca benar. */
function puncakSebelum(db: Database.Database, chain: string, ca: string): number | null {
  const t = db.prepare("SELECT id FROM tokens WHERE chain = ? AND address = ?").get(chain, ca) as { id: number } | undefined;
  if (!t) return null;
  return (db.prepare("SELECT max(price_usd) p FROM token_snapshots WHERE token_id = ? AND ts > ?").get(t.id, Date.now() - 7 * 24 * JAM) as { p: number | null }).p;
}

export function statusPenjaga(chain: string, ca: string, db: Database.Database = getDb()): StatusPenjaga {
  const deret = muatDeret(db, chain, ca);
  const wallets = [...new Set(deret.flatMap((s) => s.rows.map((r) => r.wallet)))];
  const kelas = new Map<string, string | null>();
  const q = db.prepare("SELECT kelas FROM dompet_skor WHERE chain = ? AND wallet = ?");
  for (const w of wallets) kelas.set(w, (q.get(chain, w) as { kelas: string } | undefined)?.kelas ?? null);
  return { chain, ca, ...hitungPenjaga(deret, kelas, puncakSebelum(db, chain, ca)) };
}

export const CHAIN_PENJAGA = ["solana", "bsc", "robinhood", "base"];
export const MAKS_PANTAU_PERINTAH = 30;
/** FUNGSI MURNI: alamat sah untuk chain (Solana base58 32–44, EVM 0x + 40 hex). */
export function alamatSah(chain: string, ca: string): boolean {
  return chain === "solana" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(ca) : /^0x[0-9a-f]{40}$/.test(ca);
}
/** Tambah token ke pantauan. Perintah: chain diizinkan, alamat sah, maks MAKS_PANTAU_PERINTAH aktif (keamanan 14 Okt). */
export function pantauPenjaga(chain: string, ca: string, sumber: string, nowMs = Date.now(), db: Database.Database = getDb()): void {
  if (!CHAIN_PENJAGA.includes(chain) || !alamatSah(chain, ca)) throw new Error("alamat/chain tidak sah");
  if (sumber === "perintah") {
    const ada = db.prepare("SELECT 1 FROM penjaga_pantau WHERE chain = ? AND ca = ? AND sampai > ?").get(chain, ca, nowMs);
    const n = (db.prepare("SELECT count(*) n FROM penjaga_pantau WHERE sumber = 'perintah' AND sampai > ?").get(nowMs) as { n: number }).n;
    if (!ada && n >= MAKS_PANTAU_PERINTAH) throw new Error(`batas ${MAKS_PANTAU_PERINTAH} token pantauan perintah tercapai`);
  }
  db.prepare(`INSERT INTO penjaga_pantau (chain, ca, sumber, mulai, sampai) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(chain, ca) DO UPDATE SET sampai = max(sampai, excluded.sampai)`).run(chain, ca, sumber, nowMs, nowMs + PENJAGA.pantauJam * JAM);
}

/** Token aktif penjaga untuk arusDompet.daftarPosisiTerbuka. */
export function tokenPantauPenjaga(nowMs = Date.now(), db: Database.Database = getDb()): Array<{ chain: string; ca: string; mulai: number }> {
  try { return db.prepare("SELECT chain, ca, mulai FROM penjaga_pantau WHERE sampai > ? ORDER BY (sumber = 'perintah') DESC, mulai DESC LIMIT ?").all(nowMs, PENJAGA.maksSnapshot) as Array<{ chain: string; ca: string; mulai: number }>; } catch { return []; }
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (x: number): string => x >= 1e6 ? `$${(x / 1e6).toFixed(2)} jt` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;
const lalu = (ts: number, now: number): string => { const m = Math.round((now - ts) / 60_000); return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.round(m / 60)} jam` : `${Math.round(m / 1440)} hari`; };

export function susunKartuPenjaga(s: StatusPenjaga, sym: string | null, nowMs = Date.now(), judul = "🛡 <b>PENJAGA HARGA</b>"): string {
  const turun = s.harga && s.puncak ? (1 - s.harga / s.puncak) * 100 : null;
  const baris = [
    `${judul} · ${esc(sym ?? "?")} · ${esc(s.chain)}`,
    `<code>${esc(s.ca)}</code>`,
    s.nPenjaga === 0 ? (s.tsTerakhir ? "Belum ada penjaga: belum ada wallet top holder yang membeli ≥ $100 saat harga ≤ 50 % puncak." : "Belum ada data holder — mulai dipantau, data terkumpul ±10 mnt.") :
      `Penjaga bertahan <b>${s.nBertahan}/${s.nPenjaga}</b> · sisa tas ${s.sisaPct?.toFixed(0) ?? "?"} % · dana bertahan ${usd(s.usdBertahan)}`,
    turun !== null ? `Harga kini ${turun.toFixed(0)} % di bawah puncak yang tercatat` : "",
    ...s.penjaga.slice(0, 8).map((p) => `${p.sisa * 100 >= PENJAGA.bertahanPct ? "🟢" : p.diLuarTop ? "⚪" : "🔴"} <code>${p.wallet}</code> · masuk ${lalu(p.masukTs, nowMs)} lalu · sisa ${(p.sisa * 100).toFixed(0)} % · ${usd(p.usdKini)}${p.kelas ? ` · ${p.kelas}` : ""}${p.diLuarTop ? " · di luar top 50" : ""}`),
    s.tsTerakhir ? `<i>Snapshot holder terakhir ${lalu(s.tsTerakhir, nowMs)} lalu · data pantauan, bukan saran beli</i>` : "",
  ];
  return baris.filter(Boolean).join("\n");
}

/** Papan penjaga: token dipantau diurut skor. */
export function papanPenjaga(n = 10, db: Database.Database = getDb()): string {
  const rows = db.prepare(`SELECT s.chain, s.ca, s.n_penjaga, s.n_bertahan, s.usd_bertahan, s.sisa_pct, s.harga, s.puncak, s.skor, p.simbol FROM penjaga_status s
    LEFT JOIN penjaga_pantau p ON p.chain = s.chain AND p.ca = s.ca WHERE s.n_penjaga > 0 AND s.dihitung_pada > ? ORDER BY s.skor DESC LIMIT ?`).all(Date.now() - 6 * JAM, n) as
    Array<{ chain: string; ca: string; n_penjaga: number; n_bertahan: number; usd_bertahan: number; sisa_pct: number | null; harga: number | null; puncak: number | null; skor: number; simbol: string | null }>;
  if (!rows.length) return "🛡 Papan penjaga kosong — belum ada token dipantau yang punya penjaga.";
  return ["🛡 <b>PAPAN PENJAGA</b> (token dipantau, urut skor)", ...rows.map((r, i) => `${i + 1}. <b>${esc(r.simbol ?? "?")}</b> (${r.chain}) · bertahan ${r.n_bertahan}/${r.n_penjaga} · sisa ${r.sisa_pct?.toFixed(0) ?? "?"} % · ${usd(r.usd_bertahan)}${r.harga && r.puncak ? ` · −${((1 - r.harga / r.puncak) * 100).toFixed(0)} % dari puncak` : ""}\n<code>${r.ca}</code>`),
    "<i>Data pantauan, bukan saran beli</i>"].join("\n");
}

// 14 Okt: penghitung kartu di memori (dulu kv + DELETE … LIKE = SQL lambat 2,7 dtk memblokir event loop)
let logKartu: number[] = [];

/** Job penjaga (5 mnt): perbarui daftar pantau otomatis dari sinyal 48 jam, hitung status, simpan riwayat, kartu bila penjaga masuk/keluar. */
export async function penjagaTick(_signal?: AbortSignal): Promise<{ token: number; kartu: number }> {
  const db = getDb(), now = Date.now();
  logKartu = logKartu.filter((t) => now - t < JAM);
  try {
    const sinyal = db.prepare(`SELECT chain, ca, simbol, jenis FROM sinyal_performa WHERE pada > ? AND chain IN ('solana','robinhood','bsc') ORDER BY pada DESC LIMIT ?`)
      .all(now - PENJAGA.pantauJam * JAM, PENJAGA.maksOtomatis) as Array<{ chain: string; ca: string; simbol: string | null; jenis: string }>;
    for (const s of sinyal) {
      db.prepare(`INSERT INTO penjaga_pantau (chain, ca, sumber, mulai, sampai, simbol) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(chain, ca) DO UPDATE SET simbol = COALESCE(simbol, excluded.simbol)`)
        .run(s.chain, s.ca, `sinyal:${s.jenis}`, now, now + PENJAGA.pantauJam * JAM, s.simbol);
    }
  } catch (err) { logger.debug(`penjaga: sinyal gagal — ${String(err).slice(0, 80)}`); }
  const pantau = db.prepare("SELECT chain, ca, simbol FROM penjaga_pantau WHERE sampai > ? OR mulai > ?").all(now, now - 72 * JAM) as Array<{ chain: string; ca: string; simbol: string | null }>;
  const lama = db.prepare("SELECT n_bertahan, n_penjaga FROM penjaga_status WHERE chain = ? AND ca = ?");
  const simpan = db.prepare(`INSERT OR REPLACE INTO penjaga_status (chain, ca, dihitung_pada, n_penjaga, n_bertahan, usd_bertahan, sisa_pct, harga, puncak, skor, json) VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  const riwayat = db.prepare("INSERT OR IGNORE INTO penjaga_riwayat (chain, ca, ts, n_penjaga, n_bertahan, usd_bertahan, sisa_pct, harga) VALUES (?,?,?,?,?,?,?,?)");
  let kartu = logKartu.length;
  for (const p of pantau) {
    const s = statusPenjaga(p.chain, p.ca, db);
    if (!s.tsTerakhir) continue;
    const l = lama.get(p.chain, p.ca) as { n_bertahan: number; n_penjaga: number } | undefined;
    simpan.run(p.chain, p.ca, now, s.nPenjaga, s.nBertahan, s.usdBertahan, s.sisaPct, s.harga, s.puncak, s.skor, JSON.stringify(s.penjaga.slice(0, 30)));
    riwayat.run(p.chain, p.ca, s.tsTerakhir, s.nPenjaga, s.nBertahan, s.usdBertahan, s.sisaPct, s.harga);
    if (l && kartu < PENJAGA.maksKartuJam) {
      const keluar = s.nBertahan < l.n_bertahan, masuk = s.nPenjaga > l.n_penjaga;
      if (keluar || masuk) {
        notifyPipa(PENJAGA.topik, susunKartuPenjaga(s, p.simbol, now, keluar ? `🛡🔴 <b>PENJAGA KELUAR</b> (${l.n_bertahan}→${s.nBertahan} bertahan)` : `🛡🟢 <b>PENJAGA BARU MASUK</b> (${l.n_penjaga}→${s.nPenjaga})`));
        logKartu.push(now);
        kartu++;
      }
    }
  }
  return { token: pantau.length, kartu };
}
