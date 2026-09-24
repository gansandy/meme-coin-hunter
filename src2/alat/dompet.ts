// CLI BUKU PRA-PUMP & PENILAIAN DOMPET (25 Sep 2026) — lihat src2/belajar/bukuPraPump.ts. BACA SAJA (tanpa jaringan, tanpa tulis).
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/dompet.ts runner [n=20]          → runner terbaru (puncak, menit pump mulai, pembeli)
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/dompet.ts wallet <alamat> [chain] → kelas, skor, riwayat, bukti (runner & penyebut)
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/dompet.ts top [kelas] [n=30]     → dompet teratas (default INSIDER+ALPHA)
//   LOG_LEVEL=error node_modules/.bin/tsx src2/alat/dompet.ts kol <handle>            → kejujuran KOL: skor, riwayat, posting merah
import { getDb } from "../db/database.js";
import { kelasDompet, kejujuranKol, normAlamat } from "../belajar/bukuPraPump.js";

const [perintah, a1, a2] = process.argv.slice(2);
const jam = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "–");
const f2 = (v: number | null | undefined) => (v === null || v === undefined ? "–" : v.toFixed(2));
const db = getDb();

function runner(n: number): void {
  const rows = db.prepare(`SELECT chain, ca, symbol, puncak_x, t_dasar, t_pump_mulai, pump_presisi, t_puncak, n_pembeli, pembeli_dicek_pada FROM pump_runner ORDER BY ditemukan_pada DESC LIMIT ?`).all(n) as Array<Record<string, number | string | null>>;
  if (!rows.length) { console.log("belum ada runner tercatat."); return; }
  for (const r of rows) {
    const pra = db.prepare("SELECT peran, COUNT(*) n FROM pump_pembeli WHERE chain = ? AND ca = ? GROUP BY peran").all(r.chain, r.ca) as Array<{ peran: string; n: number }>;
    console.log(`${r.chain} ${r.symbol ?? "?"} ${r.ca} · puncak ${f2(r.puncak_x as number)}× · dasar ${jam(r.t_dasar as number)} · pump mulai ${jam(r.t_pump_mulai as number)} (${r.pump_presisi}) · puncak ${jam(r.t_puncak as number)}`);
    console.log(`   pembeli: ${r.pembeli_dicek_pada ? pra.map((p) => `${p.peran} ${p.n}`).join(" · ") || "0" : `belum dicek (percobaan ${r.n_pembeli ?? 0})`}`);
  }
}

function wallet(alamat: string, chainArg?: string): void {
  const chains = chainArg ? [chainArg] : ["solana", "bsc", "robinhood", "base"];
  let ada = false;
  for (const chain of chains) {
    const w = normAlamat(chain, alamat);
    const k = kelasDompet(chain, w, db);
    const pp = db.prepare(`SELECT pp.ca, r.symbol, pp.peran, pp.menit_relatif_pump rel, pp.buy_usd, pp.sold_pct, pp.profit_usd, pp.bahaya, pp.alasan_bahaya, r.puncak_x
      FROM pump_pembeli pp JOIN pump_runner r ON r.chain = pp.chain AND r.ca = pp.ca WHERE pp.chain = ? AND pp.wallet = ? ORDER BY r.t_pump_mulai DESC`).all(chain, w) as Array<Record<string, number | string | null>>;
    if (!k && !pp.length) continue;
    ada = true;
    const s = db.prepare("SELECT * FROM dompet_skor WHERE chain = ? AND wallet = ?").get(chain, w) as Record<string, number | string | null> | undefined;
    console.log(`== ${chain} ${w}`);
    if (s) console.log(`kelas ${s.kelas} [${s.flags ?? ""}] · skor ${f2(s.skor as number)} (bawah ${f2(s.skor_bawah as number)}) · hit ${s.hit_n}/${s.trial_n} · bukti berbobot ${f2(s.n_eff as number)} · pra≤15m ${s.n_pra15} · AWAL/PRA ${s.n_awal_pra} · bahaya ${s.n_bahaya} · handle ${s.handle ?? "–"} · funder ${s.funder ?? "–"} · dinilai ${jam(s.as_of as number)}\n  alasan: ${s.alasan}`);
    else console.log("belum dinilai (butuh ≥ 2 runner atau bukti bahaya).");
    const riw = db.prepare("SELECT as_of, kelas_lama, kelas, arah, alasan FROM dompet_skor_riwayat WHERE chain = ? AND wallet = ? ORDER BY as_of DESC LIMIT 15").all(chain, w) as Array<Record<string, number | string | null>>;
    if (riw.length) { console.log("riwayat:"); for (const r of riw) console.log(`  ${jam(r.as_of as number)} ${r.arah} ${r.kelas_lama ?? "–"} → ${r.kelas}: ${r.alasan}`); }
    if (pp.length) { console.log("runner:"); for (const r of pp) console.log(`  ${r.symbol ?? String(r.ca).slice(0, 6)} ${f2(r.puncak_x as number)}× · ${r.peran} ${r.rel === null ? "" : `${Math.round(r.rel as number)} mnt`} · beli $${Math.round((r.buy_usd as number) ?? 0)} · terjual ${r.sold_pct === null ? "?" : Math.round(r.sold_pct as number) + "%"} · profit $${Math.round((r.profit_usd as number) ?? 0)}${r.bahaya ? ` · ⚠️ ${r.alasan_bahaya}` : ""}`); }
    const pc = db.prepare("SELECT hasil, sumber, COUNT(*) n FROM dompet_percobaan WHERE chain = ? AND wallet = ? GROUP BY hasil, sumber ORDER BY hasil").all(chain, w) as Array<{ hasil: string; sumber: string; n: number }>;
    if (pc.length) console.log(`penyebut: ${pc.map((x) => `${x.hasil}/${x.sumber} ${x.n}`).join(" · ")}`);
  }
  if (!ada) console.log("wallet tidak ada di buku pra-pump.");
}

function top(kelas: string | undefined, n: number): void {
  const daftar = kelas ? [kelas.toUpperCase()] : ["INSIDER", "ALPHA"];
  const rows = db.prepare(`SELECT chain, wallet, kelas, flags, skor, hit_n, trial_n, n_pra15, n_awal_pra, handle, alasan FROM dompet_skor WHERE kelas IN (${daftar.map(() => "?").join(",")}) ORDER BY skor DESC LIMIT ?`)
    .all(...daftar, n) as Array<Record<string, number | string | null>>;
  if (!rows.length) { console.log(`belum ada dompet kelas ${daftar.join("/")}.`); return; }
  for (const r of rows) console.log(`${r.kelas} ${r.chain} ${r.wallet} · skor ${f2(r.skor as number)} · hit ${r.hit_n}/${r.trial_n} · pra≤15m ${r.n_pra15} · AWAL/PRA ${r.n_awal_pra}${r.handle ? ` · @${r.handle}` : ""} [${r.flags ?? ""}]`);
}

function kol(handle: string): void {
  const s = kejujuranKol(handle, db);
  console.log(s ? `@${handle}: skor jujur ${f2(s.skor)} · merah ${s.nMerah}/${s.n} posting · dinilai ${jam(s.asOf)}` : `@${handle}: belum ada penilaian kejujuran (butuh wallet terpetakan & posting ≥ 60 mnt lalu).`);
  const riw = db.prepare("SELECT as_of, skor, alasan FROM kol_kejujuran_riwayat WHERE handle = ? ORDER BY as_of DESC LIMIT 10").all(handle) as Array<{ as_of: number; skor: number; alasan: string }>;
  for (const r of riw) console.log(`  ${jam(r.as_of)} skor ${f2(r.skor)} — ${r.alasan}`);
  const p = db.prepare("SELECT chain, ca, t_posting, menit_jual, pengikut_beli_n, merah FROM kol_kejujuran WHERE handle = ? ORDER BY t_posting DESC LIMIT 20").all(handle) as Array<Record<string, number | string | null>>;
  for (const r of p) console.log(`  ${r.merah ? "🔴" : "·"} ${jam(r.t_posting as number)} ${r.chain} ${r.ca} · jual ${r.menit_jual === null ? "–" : `${Math.round(r.menit_jual as number)} mnt`} sesudah posting · pengikut beli ${r.pengikut_beli_n}`);
}

if (perintah === "runner") runner(Number(a1 ?? 20));
else if (perintah === "wallet" && a1) wallet(a1, a2);
else if (perintah === "top") top(a1 && Number.isNaN(Number(a1)) ? a1 : undefined, Number((a1 && !Number.isNaN(Number(a1)) ? a1 : a2) ?? 30));
else if (perintah === "kol" && a1) kol(a1);
else console.log("pakai: dompet.ts runner [n] | wallet <alamat> [chain] | top [kelas] [n] | kol <handle>");
