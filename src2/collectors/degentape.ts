// PEREKAM DEGENTAPE (23 Sep 2026, MODE HANYA DATA) — tape publik trade wallet yang dilacak degentape.com
// (±1.046 wallet, semua chain, tanpa login). REST GET https://degentape.com/api/tape?chains=...&limit=...&window=30d
// [&before=<id>] → { rows:[...] } urut id MENURUN; before= untuk mundur (riwayat ±30 hari bisa ditarik).
//
// PENTING (diverifikasi dari contoh nyata API 23 Sep 2026): untuk baris chain='solana', kolom `wallet` mentah
// berisi alamat EVM akun Fomo — alamat Solana SEBENARNYA ada di kolom `solana`. Untuk chain EVM (robinhood, bsc,
// base, arc), kolom `wallet` SUDAH alamat yang benar di chain itu. Simpan KEDUANYA (wallet_akun mentah,
// wallet_chain = alamat benar di chain baris ini) — lihat kunciAlamatChain() di bawah.
//
// Disimpan APA ADANYA (semua kind: swap/airdrop/...) — hanya kind='swap' yang dihitung beli/jual di pemakai
// hilir (src2/belajar/bukuCall.ts). Job `degentape` (src2/index.ts) polling tiap config.degentape.pollDetik.
import { getJson } from "../util/http.js";
import { getDb, kvGet, kvSet } from "../db/database.js";
import { kunciCa } from "../pipa/identitas.js";
import { getConfig } from "../config.js";
import { logger } from "../util/logger.js";

const HOST = "https://degentape.com";

export interface DtTapeRowMentah {
  id: number;
  chain: string;
  tx: string | null;
  wallet: string | null;   // akun Fomo (EVM meski chain solana)
  solana: string | null;   // alamat Solana akun ini (ada di SEMUA baris, terlepas dari chain)
  handle: string | null;
  followers: number | null;
  platform: string | null;
  side: string | null;
  kind: string | null;
  token: string | null;
  symbol: string | null;
  usd: number | null;
  price: number | null;
  mcap: number | null;
  first_buy: number | null;
  is_stock: number | null;
  verified: number | null;
  flags: string[] | null;
  ts: number | null; // DETIK epoch
}

/** Alamat yang BENAR untuk chain baris ini: `solana` untuk chain solana, `wallet` (mentah) untuk EVM. */
export function alamatChainBenar(row: Pick<DtTapeRowMentah, "chain" | "wallet" | "solana">): string | null {
  return row.chain === "solana" ? row.solana : row.wallet;
}

export function buildTapeUrl(chains: string[], limit: number, beforeId?: number): string {
  const url = new URL(HOST + "/api/tape");
  url.searchParams.set("chains", chains.join(","));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("window", "30d");
  if (beforeId !== undefined) url.searchParams.set("before", String(beforeId));
  return url.toString();
}

export async function fetchTape(chains: string[], limit = 300, beforeId?: number): Promise<DtTapeRowMentah[]> {
  try {
    const d = await getJson<{ rows?: DtTapeRowMentah[] }>(buildTapeUrl(chains, limit, beforeId), {
      timeoutMs: 12_000,
      retries: 1,
    });
    return Array.isArray(d.rows) ? d.rows : [];
  } catch (err) {
    logger.debug({ err: String(err) }, "degentape: fetchTape gagal");
    return [];
  }
}

/** Simpan baris mentah ke dt_tape (idempoten, PRIMARY KEY id). Return jumlah baris BARU (bukan duplikat). */
export function simpanBarisTape(rows: DtTapeRowMentah[]): number {
  if (rows.length === 0) return 0;
  const db = getDb();
  const ins = db.prepare(
    `INSERT INTO dt_tape (id, chain, tx, wallet_akun, wallet_chain, handle, followers, platform, side, kind, token, symbol,
       usd, price, mcap, first_buy, is_stock, verified, flags_json, ts, diterima_pada)
     VALUES (@id, @chain, @tx, @wallet_akun, @wallet_chain, @handle, @followers, @platform, @side, @kind, @token, @symbol,
       @usd, @price, @mcap, @first_buy, @is_stock, @verified, @flags_json, @ts, @diterima_pada)
     ON CONFLICT(id) DO NOTHING`,
  );
  const now = Date.now();
  let disimpan = 0;
  const tx = db.transaction((list: DtTapeRowMentah[]) => {
    for (const r of list) {
      if (!Number.isFinite(r.id) || !r.chain) continue;
      const alamatBenar = alamatChainBenar(r);
      const r2 = ins.run({
        id: r.id,
        chain: r.chain,
        tx: r.tx ?? null,
        wallet_akun: r.wallet ?? null,
        wallet_chain: alamatBenar ? kunciCa(r.chain, alamatBenar) : null,
        handle: r.handle ?? null,
        followers: r.followers ?? null,
        platform: r.platform ?? null,
        side: r.side ?? null,
        kind: r.kind ?? null,
        token: r.token ? kunciCa(r.chain, r.token) : null,
        symbol: r.symbol ?? null,
        usd: r.usd ?? null,
        price: r.price ?? null,
        mcap: r.mcap ?? null,
        first_buy: r.first_buy ?? null,
        is_stock: r.is_stock ?? null,
        verified: r.verified ?? null,
        flags_json: Array.isArray(r.flags) ? JSON.stringify(r.flags) : null,
        ts: r.ts ? Math.round(r.ts * 1000) : now,
        diterima_pada: now,
      });
      if (r2.changes > 0) disimpan++;
    }
  });
  tx(rows);
  return disimpan;
}

export interface RingkasDegentapeTick { ditarik: number; disimpan: number; putaran: number }

/**
 * Polling tick (job `degentape`, tiap config.degentape.pollDetik): ambil 300 baris terbaru per chain; kalau
 * SEMUA baris di halaman masih baru (kursor global belum tercapai) mundur lagi dengan `before` — supaya lonjakan
 * volume (>300 baris dalam satu interval) tidak membuat baris di tengah terlewat. Kursor GLOBAL (id degentape
 * naik lintas semua chain, dari contoh nyata API), disimpan per gabungan chain yang dipantau agar tidak
 * tertukar kalau config.chains berubah.
 */
export async function degentapeTick(): Promise<RingkasDegentapeTick> {
  const cfg = getConfig().degentape;
  if (!cfg.aktif || cfg.chains.length === 0) return { ditarik: 0, disimpan: 0, putaran: 0 };
  const kunciKursor = `degentape_kursor_${[...cfg.chains].sort().join("_")}`;
  const kursor = Number(kvGet(kunciKursor) ?? "0");
  let before: number | undefined;
  let ditarik = 0, disimpan = 0, putaran = 0;
  let idTertinggi = kursor;
  for (;;) {
    const rows = await fetchTape(cfg.chains, 300, before);
    if (rows.length === 0) break;
    ditarik += rows.length;
    disimpan += simpanBarisTape(rows);
    putaran++;
    for (const r of rows) if (r.id > idTertinggi) idTertinggi = r.id;
    const minId = Math.min(...rows.map((r) => r.id));
    const semuaBaru = rows.every((r) => r.id > kursor);
    // Habis (halaman < limit) atau sudah mencapai kursor lama → berhenti. Batasi putaran (jaga CPU 1 core).
    if (rows.length < 300 || !semuaBaru || putaran >= 10) break;
    before = minId - 1;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (idTertinggi > kursor) kvSet(kunciKursor, String(idTertinggi));
  if (ditarik > 0) logger.debug({ ditarik, disimpan, putaran }, "degentape tick");
  return { ditarik, disimpan, putaran };
}
