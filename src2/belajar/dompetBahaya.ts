// WALLET BAHAYA / RUGGER (3 Okt 2026, boss: "ini wallet rugger juga harus diketahui (danger) 97K6nsFhBWDKwQf6heDDhDtsCRC4779LPHSFZkc2zqK4").
//
// Sumber: kv `dompet_bahaya` = [{ chain, wallet, label, sejak }] (diisi di server; bisa bertambah, bisa chain EVM). Dibaca dengan cache
// ±60 dtk per DB. Alamat dinormalisasi: Solana apa adanya, EVM (0x…) huruf kecil.
//
// Aturan:
//   1. Wallet bahaya TIDAK PERNAH dianggap wallet bagus: dibuang dari roster bagus/kandidat (walletBagus.daftarWalletBagus,
//      penilaiWalletTelegram.rosterKandidat), tidak diantre penilai (nilaiDompetChain.kandidatDompetChain), dan penilaianDompet /
//      bagusDompetChain selalu bagus=false untuknya (berlaku juga untuk kelas INSIDER/ALPHA bukuPraPump.kelasDompet).
//   2. Kartu TIDAK otomatis ditolak (boss: "harus diketahui") — cukup peringatan MENONJOL (baris paling atas setelah judul):
//      "⛔ WALLET RUGGER (daftar boss) ada di token ini — <status>". Data = yang SUDAH diambil jalur itu (top trader/holder GMGN) +
//      bacaan DB (dompet_beli_alpha, dt_tape degentape). TANPA panggilan jaringan baru.
//   3. Pencocokan chain: entri Solana hanya untuk Solana; entri EVM berlaku di SEMUA chain EVM (alamat 0x sama = kunci privat sama;
//      chain asal ditulis bila berbeda); entri chain "semua"/"*" berlaku di semua chain.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";

export const KV_DOMPET_BAHAYA = "dompet_bahaya";
const CACHE_MS = 60_000;
/** Ambang debu — SAMA dengan penilaiWalletTelegram.AMBANG_DEBU (disalin supaya modul ini tidak mengimpor penilai → tanpa impor melingkar;
 *  uji-dompet-bahaya memeriksa keduanya sama). */
export const AMBANG_DEBU_BAHAYA = { porsiSisa: 0.01, nilaiUsd: 1 } as const;

export interface DompetBahaya {
  /** chain entri apa adanya (huruf kecil) — "solana", "bsc", "robinhood", … atau "semua" */
  chain: string;
  /** alamat seperti tertulis di kv */
  wallet: string;
  /** alamat ternormalisasi (Solana apa adanya, EVM huruf kecil) */
  kunci: string;
  evm: boolean;
  label: string;
  sejak: string | null;
}
export type StatusBahaya = "pegang" | "sebagian" | "keluar" | "tak-tahu";
export type SumberTemuanBahaya = "top trader" | "top holder" | "beli terekam bot" | "degentape" | "kartu";
export interface TemuanBahaya {
  /** chain token tempat wallet ditemukan */
  chain: string;
  wallet: string;
  label: string;
  sejak: string | null;
  /** chain entri kv (bisa beda dengan chain token untuk entri EVM) */
  chainDaftar: string;
  status: StatusBahaya;
  sumber: SumberTemuanBahaya[];
  nilaiKiniUsd: number | null;
  beliUsd: number | null;
  jualUsd: number | null;
  /** keterangan bebas yang menggantikan teks status (mis. kartu susulan: "menjual, porsi tak diketahui") */
  keterangan?: string | null;
}

const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const x = Number(v); return Number.isFinite(x) ? x : null; };
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Alamat EVM (0x + heksadesimal)? */
export const alamatEvm = (w: string): boolean => /^0x[0-9a-fA-F]+$/.test(String(w ?? "").trim());
/** Normalisasi alamat: EVM huruf kecil, selain itu (Solana) apa adanya — tanpa spasi. */
export const normBahaya = (w: string | null | undefined): string => { const t = String(w ?? "").trim(); return alamatEvm(t) ? t.toLowerCase() : t; };
/** "97K6nsFh…zqK4" → "97K6…zqK4" */
export const pendekBahaya = (w: string): string => (w.length > 12 ? `${w.slice(0, 4)}…${w.slice(-4)}` : w);

// ---------------------------------------------------------------------------------------------------------------------
// Baca kv (cache ±60 dtk; berganti DB = baca ulang)
// ---------------------------------------------------------------------------------------------------------------------
let cache: { db: Database.Database | null; pada: number; daftar: DompetBahaya[] } | null = null;
/** UJI: lupakan cache (sesudah menulis kv dompet_bahaya). */
export function _resetCacheBahaya(): void { cache = null; }

/** FUNGSI MURNI: isi kv mentah (array atau objek {kunci: baris}) → daftar bersih, unik per (chain, alamat). Baris tanpa alamat dibuang. */
export function uraiDompetBahaya(mentah: unknown): DompetBahaya[] {
  const arr = Array.isArray(mentah) ? mentah : mentah && typeof mentah === "object" ? Object.values(mentah as Record<string, unknown>) : [];
  const out = new Map<string, DompetBahaya>();
  for (const x of arr) {
    if (!x || typeof x !== "object") continue;
    const r = x as Record<string, unknown>;
    const wallet = str(r.wallet) ?? str(r.alamat) ?? str(r.address);
    if (!wallet) continue;
    const evm = alamatEvm(wallet);
    const chainMentah = (str(r.chain) ?? (evm ? "evm" : "solana")).toLowerCase();
    const chain = chainMentah === "sol" ? "solana" : chainMentah; // "sol" (ejaan GMGN) = solana
    const kunci = normBahaya(wallet);
    const k = `${chain}|${kunci}`;
    if (out.has(k)) continue;
    out.set(k, { chain, wallet, kunci, evm, label: str(r.label) ?? str(r.nama) ?? "⛔ wallet bahaya (daftar boss)", sejak: str(r.sejak) });
  }
  return [...out.values()];
}

/** Semua entri kv dompet_bahaya (cache ±60 dtk). Tidak pernah melempar: DB/kv tak terbaca → []. */
export function daftarDompetBahaya(db?: Database.Database, nowMs = Date.now()): DompetBahaya[] {
  let d: Database.Database | null = db ?? null;
  if (!d) { try { d = getDb(); } catch { d = null; } }
  if (cache && cache.db === d && nowMs - cache.pada >= 0 && nowMs - cache.pada < CACHE_MS) return cache.daftar;
  let mentah: unknown = [];
  try {
    const r = d ? d.prepare("SELECT value FROM kv WHERE key = ?").get(KV_DOMPET_BAHAYA) as { value: string } | undefined : undefined;
    mentah = r ? JSON.parse(r.value) : [];
  } catch { mentah = []; }
  const daftar = uraiDompetBahaya(mentah);
  cache = { db: d, pada: nowMs, daftar };
  return daftar;
}

/** Entri ini berlaku di chain token ini? Solana ↔ Solana; EVM ↔ semua chain EVM; "semua"/"*" ↔ semua. */
export function berlakuDiChain(e: Pick<DompetBahaya, "chain" | "evm">, chain: string): boolean {
  const c0 = String(chain ?? "").trim().toLowerCase(), c = c0 === "sol" ? "solana" : c0;
  if (!c) return true; // chain tak diketahui → cocokkan per alamat saja (format Solana & EVM tidak pernah bertabrakan) — lebih aman
  if (e.chain === "semua" || e.chain === "*" || e.chain === c) return true;
  return e.evm && c !== "solana";
}

/** Entri bahaya yang berlaku di chain ini. `daftar` (opsional) = daftar yang sudah dibaca (fungsi murni bila diberikan). */
export function bahayaUntukChain(chain: string, db?: Database.Database, daftar?: DompetBahaya[]): DompetBahaya[] {
  return (daftar ?? daftarDompetBahaya(db)).filter((e) => berlakuDiChain(e, chain));
}

/** Entri bahaya untuk alamat ini di chain ini (null = bukan wallet bahaya). */
export function cariBahaya(chain: string, wallet: string | null | undefined, db?: Database.Database, daftar?: DompetBahaya[]): DompetBahaya | null {
  const k = normBahaya(wallet);
  if (!k) return null;
  return bahayaUntukChain(chain, db, daftar).find((e) => e.kunci === k) ?? null;
}
/** Wallet bahaya di chain ini? (dipakai roster/penilai: wallet bahaya tidak pernah bagus). */
export const adalahBahaya = (chain: string, wallet: string | null | undefined, db?: Database.Database): boolean => cariBahaya(chain, wallet, db) !== null;

/** Entri bahaya (unik) yang alamatnya ada di daftarAlamat, untuk chain ini. */
export function cocokkanBahaya(chain: string, daftarAlamat: Array<string | null | undefined>, db?: Database.Database, daftar?: DompetBahaya[]): DompetBahaya[] {
  const berlaku = bahayaUntukChain(chain, db, daftar);
  if (!berlaku.length) return [];
  const ada = new Set(daftarAlamat.map((w) => normBahaya(w)).filter(Boolean));
  return berlaku.filter((e) => ada.has(e.kunci));
}

// ---------------------------------------------------------------------------------------------------------------------
// Temuan di token: baris GMGN yang sudah diambil + DB (dompet_beli_alpha, dt_tape) — tanpa jaringan
// ---------------------------------------------------------------------------------------------------------------------
/** FUNGSI MURNI: status pegang dari satu baris GMGN mentah (aturan sama dengan penilaiWalletTelegram.posisiDompetDiToken). */
export function statusDariBarisGmgn(t: Record<string, unknown>): { status: StatusBahaya; nilaiKiniUsd: number | null; beliUsd: number | null; jualUsd: number | null } {
  const bal = num(t.amount_cur) ?? num(t.balance) ?? num(t.amount);
  const unitBeli = num(t.history_bought_amount) ?? num(t.buy_amount_cur);
  const nilai = num(t.usd_value);
  const pernahJual = (num(t.sell_tx_count_cur) ?? 0) > 0 || (num(t.sell_tx_count) ?? 0) > 0 || (num(t.sell_volume_cur) ?? 0) > 0
    || (num(t.history_sold_amount) ?? 0) > 0 || (num(t.sell_amount_percentage) ?? 0) > 0;
  const debu = bal !== null && bal > 0 && ((unitBeli !== null && unitBeli > 0 && bal <= AMBANG_DEBU_BAHAYA.porsiSisa * unitBeli) || (nilai !== null && nilai < AMBANG_DEBU_BAHAYA.nilaiUsd));
  const status: StatusBahaya = bal === null ? "tak-tahu" : bal <= 0 || debu ? "keluar" : pernahJual ? "sebagian" : "pegang";
  return { status, nilaiKiniUsd: nilai, beliUsd: num(t.history_bought_cost) ?? num(t.buy_volume_cur), jualUsd: num(t.history_sold_income) ?? num(t.sell_volume_cur) };
}

export interface DataTokenBahaya {
  /** top trader GMGN mentah (sudah diambil jalur pemanggil) */
  top?: Array<Record<string, unknown>> | null;
  /** top holder GMGN mentah (sudah diambil jalur pemanggil) */
  holders?: Array<Record<string, unknown>> | null;
  /** beli terekam bot (dompet_beli_alpha) yang sudah dibaca pemanggil */
  beliBot?: Array<{ wallet: string; t?: number | null; u?: number | null }> | null;
  /** jejak lain dari DB (bacaJejakBahayaDb): beli/jual degentape & dompet_beli_alpha */
  jejakDb?: JejakBahayaDb[] | null;
}
export interface JejakBahayaDb { wallet: string; sumber: "beli terekam bot" | "degentape"; beliUsd: number | null; jualUsd: number | null; nBeli: number; nJual: number }

const URUT_STATUS: Record<StatusBahaya, number> = { pegang: 0, sebagian: 1, "tak-tahu": 2, keluar: 3 };

/**
 * FUNGSI MURNI (bila `daftar` diberikan): wallet bahaya yang ada di token ini beserta status pegang/jual.
 * Baris GMGN (top trader dulu, lalu holder — nilai pertama yang terisi menang per field) menentukan status; jejak bot/degentape tanpa
 * baris GMGN → status "tak-tahu" (jual degentape tanpa saldo terbaca TIDAK disimpulkan keluar; keterangan menyebut jualnya).
 */
export function temuanBahayaDiToken(chain: string, data: DataTokenBahaya, daftar?: DompetBahaya[], db?: Database.Database): TemuanBahaya[] {
  const berlaku = bahayaUntukChain(chain, db, daftar);
  if (!berlaku.length) return [];
  const perKunci = new Map(berlaku.map((e) => [e.kunci, e]));
  const gabung = new Map<string, { baris: Record<string, unknown>; sumber: Set<SumberTemuanBahaya> }>();
  const pasangGmgn = (rows: Array<Record<string, unknown>> | null | undefined, sumber: SumberTemuanBahaya) => {
    for (const t of rows ?? []) {
      const addr = str(t.address) ?? str(t.account_address) ?? str(t.wallet_address);
      if (!addr) continue;
      const k = normBahaya(addr);
      if (!perKunci.has(k)) continue;
      const g = gabung.get(k) ?? { baris: {}, sumber: new Set<SumberTemuanBahaya>() };
      for (const [f, v] of Object.entries(t)) if (g.baris[f] === undefined || g.baris[f] === null || g.baris[f] === "") g.baris[f] = v;
      g.sumber.add(sumber);
      gabung.set(k, g);
    }
  };
  // top trader membawa kolom PnL/jual paling lengkap → didahulukan; holder melengkapi saldo
  pasangGmgn(data.top, "top trader");
  pasangGmgn(data.holders, "top holder");
  const out = new Map<string, TemuanBahaya>();
  for (const [k, g] of gabung) {
    const e = perKunci.get(k)!;
    const s = statusDariBarisGmgn(g.baris);
    out.set(k, { chain, wallet: e.wallet, label: e.label, sejak: e.sejak, chainDaftar: e.chain, status: s.status, sumber: [...g.sumber], nilaiKiniUsd: s.nilaiKiniUsd, beliUsd: s.beliUsd, jualUsd: s.jualUsd });
  }
  const tambahJejak = (wallet: string, sumber: SumberTemuanBahaya, beliUsd: number | null, jualUsd: number | null, nJual: number) => {
    const k = normBahaya(wallet), e = perKunci.get(k);
    if (!e) return;
    const ada = out.get(k);
    if (ada) {
      if (!ada.sumber.includes(sumber)) ada.sumber.push(sumber);
      ada.beliUsd ??= beliUsd; ada.jualUsd ??= jualUsd;
      return;
    }
    out.set(k, { chain, wallet: e.wallet, label: e.label, sejak: e.sejak, chainDaftar: e.chain, status: "tak-tahu", sumber: [sumber], nilaiKiniUsd: null, beliUsd, jualUsd,
      keterangan: nJual > 0 ? `${sumber}: pernah jual${jualUsd ? ` ${usdBahaya(jualUsd)}` : ""}, sisa pegang tak terbaca` : null });
  };
  for (const b of data.beliBot ?? []) tambahJejak(b.wallet, "beli terekam bot", num(b.u), null, 0);
  for (const j of data.jejakDb ?? []) tambahJejak(j.wallet, j.sumber, j.beliUsd, j.jualUsd, j.nJual);
  return [...out.values()].sort((a, b) => URUT_STATUS[a.status] - URUT_STATUS[b.status] || (b.nilaiKiniUsd ?? 0) - (a.nilaiKiniUsd ?? 0));
}

/** Bacaan DB (tanpa jaringan) jejak wallet bahaya di token: dompet_beli_alpha (PK chain+ca+wallet) & dt_tape degentape (idx wallet_chain).
 *  Kosong bila tidak ada wallet bahaya di chain ini (tidak ada kueri). Tabel belum ada → dilewati. */
export function bacaJejakBahayaDb(db: Database.Database, chain: string, ca: string, daftar?: DompetBahaya[]): JejakBahayaDb[] {
  const berlaku = bahayaUntukChain(chain, db, daftar);
  if (!berlaku.length || !ca) return [];
  const varian = [...new Set(berlaku.flatMap((e) => [e.wallet, e.kunci]))];
  const ph = varian.map(() => "?").join(", ");
  const caVar = [...new Set([ca, normBahaya(ca)])];
  const out: JejakBahayaDb[] = [];
  try {
    for (const r of db.prepare(`SELECT wallet, SUM(usd) u, COUNT(*) n FROM dompet_beli_alpha WHERE chain = ? AND ca IN (${caVar.map(() => "?").join(", ")}) AND wallet IN (${ph}) GROUP BY wallet`)
      .all(chain, ...caVar, ...varian) as Array<{ wallet: string; u: number | null; n: number }>) {
      out.push({ wallet: r.wallet, sumber: "beli terekam bot", beliUsd: num(r.u), jualUsd: null, nBeli: r.n, nJual: 0 });
    }
  } catch { /* tabel opsional */ }
  try {
    const per = new Map<string, JejakBahayaDb>();
    for (const r of db.prepare(`SELECT wallet_chain w, side, SUM(usd) u, COUNT(*) n FROM dt_tape WHERE wallet_chain IN (${ph}) AND chain = ? AND token IN (${caVar.map(() => "?").join(", ")}) AND kind = 'swap' GROUP BY wallet_chain, side`)
      .all(...varian, chain, ...caVar) as Array<{ w: string; side: string | null; u: number | null; n: number }>) {
      const j = per.get(r.w) ?? { wallet: r.w, sumber: "degentape" as const, beliUsd: null, jualUsd: null, nBeli: 0, nJual: 0 };
      if (r.side === "sell") { j.jualUsd = num(r.u); j.nJual += r.n; } else { j.beliUsd = num(r.u); j.nBeli += r.n; }
      per.set(r.w, j);
    }
    out.push(...per.values());
  } catch { /* tabel opsional */ }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Teks peringatan
// ---------------------------------------------------------------------------------------------------------------------
/** $ ringkas: $950 · $1,2rb · $1,25jt */
export function usdBahaya(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "$?";
  const a = Math.abs(v), t = (x: number, d: number) => x.toFixed(d).replace(".", ",");
  return `${v < 0 ? "−" : ""}$${a >= 1e6 ? `${t(a / 1e6, 2)}jt` : a >= 1e3 ? `${t(a / 1e3, 1)}rb` : Math.round(a)}`;
}

const TEKS_STATUS: Record<StatusBahaya, string> = {
  pegang: "🟢 MASIH PEGANG",
  sebagian: "🟠 sebagian dijual, MASIH PEGANG",
  keluar: "🔴 sudah keluar (jual habis)",
  "tak-tahu": "❔ status pegang tak terbaca",
};
/** Teks status satu temuan: "97K6…zqK4 🟢 MASIH PEGANG · nilai $1,2rb · top holder". */
export function teksStatusBahaya(t: TemuanBahaya): string {
  const st = t.keterangan ?? TEKS_STATUS[t.status];
  const nilai = (t.status === "pegang" || t.status === "sebagian") && t.nilaiKiniUsd !== null ? ` · nilai ${usdBahaya(t.nilaiKiniUsd)}` : "";
  const beli = t.status === "tak-tahu" && t.beliUsd ? ` · beli ${usdBahaya(t.beliUsd)}` : "";
  const label = /rugger/i.test(t.label) ? "" : ` (${t.label.replace(/^⛔\s*/u, "")})`;
  const asal = t.chainDaftar !== t.chain && t.chainDaftar !== "semua" && t.chainDaftar !== "*" ? ` · terdaftar di ${t.chainDaftar}` : "";
  return `${pendekBahaya(t.wallet)}${label} ${st}${nilai}${beli} · ${t.sumber.join(" + ")}${asal}`;
}

export const JUDUL_PERINGATAN_BAHAYA = "⛔ WALLET RUGGER (daftar boss) ada di token ini";
/**
 * Baris peringatan MENONJOL (dipasang tepat setelah judul kartu / Cek CA) atau null bila tidak ada temuan.
 * html=true (kartu Telegram parse_mode HTML): judul tebal & teks di-escape.
 */
export function teksPeringatanBahaya(temuan: TemuanBahaya[] | null | undefined, opsi: { html?: boolean } = {}): string | null {
  if (!temuan || !temuan.length) return null;
  const isi = temuan.slice(0, 4).map(teksStatusBahaya).join("; ") + (temuan.length > 4 ? `; +${temuan.length - 4} wallet bahaya lain` : "");
  const akhir = " — waspada, bukan wallet bagus";
  return opsi.html ? `<b>${JUDUL_PERINGATAN_BAHAYA}</b> — ${esc(isi)}${akhir}` : `${JUDUL_PERINGATAN_BAHAYA} — ${isi}${akhir}`;
}

/** Sisipkan baris peringatan tepat setelah judul (indeks 0). Tanpa peringatan → array apa adanya. */
export function sisipkanSetelahJudul(baris: string[], peringatan: string | null | undefined): string[] {
  if (!peringatan) return baris;
  return [...baris.slice(0, 1), peringatan, ...baris.slice(1)];
}

/** Satu langkah untuk kartu Telegram: GMGN yang sudah diambil + jejak DB → baris peringatan HTML (null bila tidak ada). Tidak melempar. */
export function peringatanBahayaKartu(db: Database.Database, chain: string, ca: string, data: Omit<DataTokenBahaya, "jejakDb">): string | null {
  try {
    const daftar = bahayaUntukChain(chain, db);
    if (!daftar.length) return null;
    return teksPeringatanBahaya(temuanBahayaDiToken(chain, { ...data, jejakDb: bacaJejakBahayaDb(db, chain, ca, daftar) }, daftar), { html: true });
  } catch { return null; }
}

/** Teks daftar wallet bahaya untuk /wallet Telegram & tab Wallet (teks biasa). */
export function teksDaftarBahaya(daftar: DompetBahaya[]): string[] {
  if (!daftar.length) return [];
  return [`⛔ WALLET BAHAYA (daftar boss, ${daftar.length}) — bukan wallet bagus, diperingatkan di Cek CA & kartu:`,
    ...daftar.map((e) => `  ⛔ ${e.wallet} · ${e.chain}${e.evm && e.chain !== "semua" ? " (berlaku di semua chain EVM)" : ""} · ${e.label.replace(/^⛔\s*/u, "")}${e.sejak ? ` · sejak ${e.sejak}` : ""}`)];
}
