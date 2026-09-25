// PEMANTAU DOMPET SWING PEMENANG (25 Sep 2026, pemilik: "cari wallet2 unggulan pemenang, bandingkan cara dia entry exit").
// Riset docs/riset/metode-trader/pemenang-entry-exit-25sep.md: ±1 dari 4 dompet pemenang token Robinhood mapan bermain SWING
// SUPPORT–RESISTANCE (beli di dasar rentang 7 hari, jual di atap, berulang) — gaya Lord Jewawut (tangkapan PONS 4H). Daftar dompet
// (kv "swing_pemenang_daftar", diisi dari transaksi nyata GMGN) dipantau lewat perekam on-chain rh_swap: setiap BELI/JUAL mereka
// dicatat ke swing_sinyal (dasar penilaian "ikut beli saat dia beli, jual saat dia jual" — exit = keputusan dompet itu, bukan angka
// karangan) + kartu info saat mereka BELI. TANPA eksekusi.
import { getDb, kvGet, kvSet, kvGetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { notify } from "../events.js";
import { logger } from "../util/logger.js";

export interface DompetSwing { w: string; sym: string; ca: string; pB: number; pJ: number; untung: number; sik: number }

/** FUNGSI MURNI: peta wallet(lower) → rekam jejak (satu dompet bisa pemenang di beberapa token). */
export function petaDompet(daftar: DompetSwing[]): Map<string, DompetSwing[]> {
  const m = new Map<string, DompetSwing[]>();
  for (const d of daftar) { const k = d.w.toLowerCase(); (m.get(k) ?? m.set(k, []).get(k)!).push(d); }
  return m;
}

/** FUNGSI MURNI: teks kartu beli. */
export function teksKartuSwing(o: { wallet: string; token: string; simbol: string | null; usd: number | null; rekam: DompetSwing[]; nDompetToken: number }): string {
  const r = o.rekam.slice(0, 3).map((d) => `${d.sym} untung $${Math.round(d.untung / 1000)}K (beli di posisi ${d.pB.toFixed(2)}, jual ${d.pJ.toFixed(2)}, ${d.sik} siklus)`).join("; ");
  return [
    `🐺 <b>SWING PEMENANG BELI${o.simbol ? ` $${o.simbol}` : ""}</b> · ROBINHOOD${o.usd ? ` · $${Math.round(o.usd).toLocaleString("en-US")}` : ""}`,
    `Dompet <code>${o.wallet}</code> — rekam jejak: ${r}`,
    o.nDompetToken > 1 ? `👥 ${o.nDompetToken} dompet swing pemenang membeli token ini dalam 24 jam` : "",
    `Pola mereka: beli di SUPPORT (dasar rentang), jual di RESISTANCE. Info saja — bot tidak membeli.`,
    `<code>${o.token}</code>`,
  ].filter(Boolean).join("\n");
}

export async function swingPemenangTick(nowMs = Date.now()): Promise<number> {
  const cfg = getConfig().swingPemenang;
  if (!cfg.aktif) return 0;
  const daftar = kvGetJson<DompetSwing[]>("swing_pemenang_daftar", []);
  if (!daftar.length) return 0;
  const peta = petaDompet(daftar);
  const db = getDb();
  let kursor = Number(kvGet("swing_pemenang_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kursor = (db.prepare("SELECT MAX(rowid) m FROM rh_swap").get() as { m: number | null }).m ?? 0; kvSet("swing_pemenang_kursor", String(kursor)); return 0; }
  const ins = db.prepare("INSERT OR IGNORE INTO swing_sinyal (rh_rowid, pada, wallet, token, arah, usd, jumlah_token, dicatat_pada) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  let n = 0;
  for (let putaran = 0; putaran < 4; putaran++) {
    const rows = db.prepare("SELECT rowid rid, pada, token, arah, wallet, usd, jumlah_token FROM rh_swap WHERE rowid > ? ORDER BY rowid LIMIT 5000").all(kursor) as Array<{ rid: number; pada: number; token: string | null; arah: number | null; wallet: string | null; usd: number | null; jumlah_token: string | null }>;
    if (!rows.length) break;
    kursor = rows[rows.length - 1]!.rid;
    for (const r of rows) {
      if (!r.wallet || !r.token || r.arah === null) continue;
      const rekam = peta.get(r.wallet.toLowerCase());
      if (!rekam) continue;
      if (ins.run(r.rid, r.pada, r.wallet.toLowerCase(), r.token.toLowerCase(), r.arah, r.usd, r.jumlah_token, nowMs).changes === 0) continue;
      n++;
      if (r.arah !== 1 || !cfg.kirimKartu) continue;
      // kartu: satu per (token) per jedaJam; batas per jam
      const kTok = `swing_kartu_${r.token.toLowerCase()}`;
      if (nowMs - Number(kvGet(kTok) ?? 0) < cfg.jedaKartuJam * 3_600_000) continue;
      const jam = kvGetJson<number[]>("swing_kartu_jam", []).filter((t) => nowMs - t < 3_600_000);
      if (jam.length >= cfg.maksKartuPerJam) continue;
      const nDompet = (db.prepare("SELECT COUNT(DISTINCT wallet) n FROM swing_sinyal WHERE token = ? AND arah = 1 AND pada > ?").get(r.token.toLowerCase(), nowMs - 86_400_000) as { n: number }).n;
      const simbol = (db.prepare("SELECT symbol FROM tokens WHERE chain = 'robinhood' AND lower(address) = lower(?)").get(r.token) as { symbol: string | null } | undefined)?.symbol ?? null;
      notify(teksKartuSwing({ wallet: r.wallet, token: r.token, simbol, usd: r.usd, rekam, nDompetToken: nDompet }));
      kvSet(kTok, String(nowMs)); jam.push(nowMs); kvSet("swing_kartu_jam", JSON.stringify(jam));
    }
    if (rows.length < 5000) break;
  }
  kvSet("swing_pemenang_kursor", String(kursor));
  if (n) logger.info({ n }, "swing pemenang: sinyal dompet tercatat");
  return n;
}
