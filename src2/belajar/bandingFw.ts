import { getConfig } from "../config.js";
import { getDb } from "../db/database.js";
import { walletFomoTerpercaya } from "../db/fomoWallet.js";
import { blokPada, desimalToken, hex, pad, rpc, tsBlok, verifikasiBeli, TOPIK_TRANSFER, type LogRantai } from "./pantauWalletFomo.js";
import { logger } from "../util/logger.js";

// ============================================================================
// UJI PEMBANDING FW vs ALERT COPYFOMO (user 5 Sep 2026 17:00: "harus ada test pembanding … apa betul
// pengambilannya sesuai yang di fomo dan beda jeda berapa detik").
// 1) laporanBandingFw(jam): dari DB — tiap alert BELI copyfomo untuk trader yang wallet-nya terkonfirmasi
//    dicocokkan ke deteksi FW terdekat (token sama, ke salah satu wallet trader, 30 mnt sebelum … 5 mnt
//    sesudah; tiap deteksi dipakai sekali): berapa detik FW lebih dulu, apakah posisi FW dibuka,
//    harga masuk FW vs harga masuk F/F4 untuk token yang sama. Plus deteksi FW yang tidak disusul alert.
// 2) backfillBandingFw(jam): dari CHAIN — untuk alert yang sama, cari tx beli wallet di blok sekitar
//    alert (3 mnt sebelum … 1 mnt sesudah), verifikasi struk, hitung waktu blok vs waktu alert =
//    keunggulan teoretis; bandingkan dengan waktu deteksi FW bila ada.
// ============================================================================

interface AlertRow { id: number; pada: number; handle: string; symbol: string | null; chain: string; ca: string; size_usd: number | null; kelipatan: number | null }
interface TxRow { ts: number; usd: number | null; verifikasi: string | null; posisi_id: number | null; tx_hash: string; wallet: string }

const jamMenit = (ms: number) => new Date(ms).toISOString().slice(11, 19) + "Z";
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)]! : null; };
const fmtDtk = (d: number | null) => (d === null ? "?" : `${d >= 0 ? "+" : ""}${d.toFixed(0)} dtk`);

/** Satu trader bisa punya BEBERAPA wallet (mis. FartmanSacks: EOA 0xd85a5a… untuk Uniswap + alamat aplikasi Robinhood 0x7f6e4e…); copyfomo menggabungkannya. */
function walletTerkonfirmasi(): Map<string, string[]> {
  const cfg = getConfig().fomoWallet;
  const m = new Map<string, string[]>(); // "chain|handle" → wallet[]
  for (const chain of cfg.chains as string[]) {
    for (const w of walletFomoTerpercaya(chain, cfg.minHits)) {
      const k = `${chain}|${w.handle.toLowerCase()}`;
      m.set(k, [...(m.get(k) ?? []), w.wallet.toLowerCase()]);
    }
  }
  return m;
}

/** RPC publik Robinhood menolak burst (429): ulangi sampai 4× dengan jeda bertambah. */
async function coba<T>(fn: () => Promise<T>): Promise<T> {
  let terakhir: unknown = null;
  for (let i = 0; i < 4; i++) {
    try { return await fn(); } catch (err) { terakhir = err; if (!/Too Many|limit|429/i.test(String(err))) throw err; await new Promise((r) => setTimeout(r, 3000 * (i + 1))); }
  }
  throw terakhir;
}

/** Sejak kapan wallet trader ini dipantau (first_seen di fomo_wallet) — alert sebelum itu tidak adil dihitung "tidak terdeteksi". */
function dipantauSejak(): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of getDb().prepare("SELECT chain, handle, min(first_seen) fs FROM fomo_wallet GROUP BY chain, lower(handle)").all() as Array<{ chain: string; handle: string; fs: number }>) m.set(`${r.chain}|${r.handle.toLowerCase()}`, r.fs);
  return m;
}

function alertTrader(jam: number, peta: Map<string, string[]>, hanyaSejakDipantau = false): AlertRow[] {
  const sejak = dipantauSejak();
  return (getDb()
    .prepare("SELECT id, pada, handle, symbol, chain, ca, size_usd, kelipatan FROM kol_alert WHERE arah = 'beli' AND pada > ? AND chain IN ('robinhood','bsc') ORDER BY pada")
    .all(Date.now() - jam * 3600e3) as AlertRow[])
    .filter((a) => peta.has(`${a.chain}|${a.handle.toLowerCase()}`))
    .filter((a) => !hanyaSejakDipantau || a.pada >= (sejak.get(`${a.chain}|${a.handle.toLowerCase()}`) ?? Infinity));
}

function posisiVarian(chain: string, ca: string, varian: string[], dari: number, sampai: number): { id: number; avg_entry_price: number | null; opened_at: number } | undefined {
  const tanda = varian.map(() => "?").join(",");
  return getDb()
    .prepare(
      `SELECT p.id, p.avg_entry_price, p.opened_at FROM positions p JOIN tokens t ON t.id = p.token_id JOIN kv k ON k.key = 'varian_posisi_' || p.id
       WHERE t.chain = ? AND lower(t.address) = lower(?) AND k.value IN (${tanda}) AND p.opened_at BETWEEN ? AND ? ORDER BY p.opened_at LIMIT 1`,
    )
    .get(chain, ca, ...varian, dari, sampai) as { id: number; avg_entry_price: number | null; opened_at: number } | undefined;
}

/** Laporan dari DB (cepat, untuk /fw_banding). */
export function laporanBandingFw(jam: number): string {
  const db = getDb();
  const peta = walletTerkonfirmasi();
  const alerts = alertTrader(jam, peta, true); // hanya alert sejak wallet itu dipantau
  const baris: string[] = [];
  const unggul: number[] = [];
  const selisihHarga: number[] = [];
  let terdeteksi = 0;
  let ditolak = 0;
  let posisiFw = 0;
  const terpakai = new Set<string>(); // satu deteksi hanya boleh dipasangkan ke satu alert (copyfomo kirim alert per beli-tambahan)
  for (const a of alerts) {
    const wallets = peta.get(`${a.chain}|${a.handle.toLowerCase()}`) ?? [];
    const tanda = wallets.map(() => "?").join(",") || "''";
    // Kandidat: transfer token ini ke salah satu wallet trader, 30 mnt sebelum … 5 mnt sesudah alert;
    // pilih yang PALING DEKAT waktunya dan belum dipakai alert lain; utamakan yang lolos verifikasi beli.
    const kandidat = (db
      .prepare(`SELECT ts, usd, verifikasi, posisi_id, tx_hash, wallet FROM fomo_wallet_tx WHERE chain = ? AND lower(token_address) = lower(?) AND lower(wallet) IN (${tanda}) AND ts BETWEEN ? AND ? ORDER BY abs(ts - ?)`)
      .all(a.chain, a.ca, ...wallets, a.pada - 30 * 60_000, a.pada + 5 * 60_000, a.pada) as TxRow[]).filter((t) => !terpakai.has(t.tx_hash));
    const tx = kandidat.find((t) => t.verifikasi === null || t.verifikasi === "beli") ?? null;
    const tolakSaja = !tx ? kandidat[0] ?? null : null;
    const label = `${jamMenit(a.pada)} ${a.handle} $${a.symbol ?? "?"} ${a.chain === "bsc" ? "BSC" : "RH"} alert $${Math.round(a.size_usd ?? 0)}${a.kelipatan ? ` (${a.kelipatan}x)` : ""}`;
    if (!tx) {
      if (tolakSaja) { ditolak++; terpakai.add(tolakSaja.tx_hash); baris.push(`🚫 ${label} → FW melihat transfernya ${fmtDtk((a.pada - tolakSaja.ts) / 1000)} tapi DITOLAK verifikasi: ${tolakSaja.verifikasi}`); }
      else baris.push(`❌ ${label} → FW tidak mendeteksi (wallet lain / belum dipantau)`);
      continue;
    }
    terpakai.add(tx.tx_hash);
    terdeteksi++;
    const d = (a.pada - tx.ts) / 1000;
    unggul.push(d);
    let harga = "";
    if (tx.posisi_id) {
      posisiFw++;
      const pf = db.prepare("SELECT avg_entry_price FROM positions WHERE id = ?").get(tx.posisi_id) as { avg_entry_price: number | null } | undefined;
      // F/F4 buka paling banyak sekali per token — bisa dari alert sebelumnya untuk token yang sama
      const pF = posisiVarian(a.chain, a.ca, ["F", "F4", "F5", "Fb", "F4b", "F5b"], a.pada - 6 * 3600e3, a.pada + 10 * 60_000);
      if (pf?.avg_entry_price && pF?.avg_entry_price) {
        const pct = (pf.avg_entry_price / pF.avg_entry_price - 1) * 100;
        selisihHarga.push(pct);
        harga = ` | masuk FW #${tx.posisi_id} $${pf.avg_entry_price.toPrecision(3)} vs F #${pF.id} $${pF.avg_entry_price.toPrecision(3)} (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%)`;
      } else harga = ` | posisi FW #${tx.posisi_id}${pF ? `, F #${pF.id}` : ", F tidak buka (±6 jam)"}`;
    }
    baris.push(`${d >= 0 ? "✅" : "⚠️"} ${label} → FW ${fmtDtk(d)} ${d >= 0 ? "lebih dulu" : "TERLAMBAT"} (${tx.verifikasi ?? "belum diverifikasi"}, $${Math.round(tx.usd ?? 0)})${harga}`);
  }
  // Ambang sama dengan alert copyfomo (minCatatUsd = $250): beli lebih kecil memang tidak pernah dialert, bukan "terlewat"
  const minCatat = getConfig().fomoWallet.minCatatUsd;
  const tanpaAlert = db
    .prepare("SELECT ts, handle, chain, token_address, usd, posisi_id FROM fomo_wallet_tx WHERE ts > ? AND verifikasi = 'beli' AND alert_pada IS NULL AND ts < ? AND coalesce(usd, 0) >= ? ORDER BY ts")
    .all(Date.now() - jam * 3600e3, Date.now() - 10 * 60_000, minCatat) as Array<{ ts: number; handle: string | null; chain: string; token_address: string; usd: number | null; posisi_id: number | null }>;
  const kepala = [
    `📊 Uji pembanding FW vs alert copyfomo, ${jam} jam terakhir`,
    `Trader terkonfirmasi: ${peta.size} (${[...peta.values()].reduce((n, w) => n + w.length, 0)} wallet). Alert beli mereka SEJAK wallet dipantau: ${alerts.length}; FW mendeteksi & lolos verifikasi ${terdeteksi} (${alerts.length ? Math.round((terdeteksi / alerts.length) * 100) : 0}%), terlihat tapi ditolak verifikasi ${ditolak}, posisi FW dibuka ${posisiFw}.`,
    unggul.length ? `Jeda: FW lebih dulu median ${fmtDtk(median(unggul))} (min ${fmtDtk(Math.min(...unggul))}, maks ${fmtDtk(Math.max(...unggul))}); ${unggul.filter((x) => x < 0).length} kali FW terlambat.` : "Jeda: belum ada pasangan alert↔deteksi.",
    selisihHarga.length ? `Harga masuk FW vs F/F4 (token sama): median ${median(selisihHarga)!.toFixed(0)}% (negatif = FW lebih murah).` : "Harga masuk FW vs F: belum ada pasangan posisi.",
  ];
  const ekor = tanpaAlert.length
    ? [`\n👛 Beli terverifikasi FW ≥ $${minCatat} yang TIDAK disusul alert copyfomo (${tanpaAlert.length}) — bisa berarti copyfomo melewatkan, atau wallet ini bukan milik trader itu:`, ...tanpaAlert.slice(0, 12).map((t) => `• ${jamMenit(t.ts)} ${t.handle ?? "?"} ${t.chain} ${t.token_address.slice(0, 10)}… $${Math.round(t.usd ?? 0)}${t.posisi_id ? ` posisi #${t.posisi_id}` : ""}`)]
    : [`\n👛 Semua beli terverifikasi FW ≥ $${minCatat} disusul alert copyfomo.`];
  return [...kepala, "", ...baris.slice(-30), ...ekor].join("\n");
}

/** Pengecekan mundur dari chain (lambat: ~10 dtk per alert). Dipakai lewat src2/alat/banding-fw.ts. */
export async function backfillBandingFw(jam: number): Promise<string> {
  const db = getDb();
  const peta = walletTerkonfirmasi();
  const alerts = alertTrader(jam, peta);
  const out: string[] = [`🔬 Cek mundur chain: ${alerts.length} alert beli dari ${peta.size} trader terkonfirmasi, ${[...peta.values()].reduce((n, w) => n + w.length, 0)} wallet (${jam} jam)`];
  const unggulBlok: number[] = [];
  const jedaDeteksi: number[] = [];
  const unggulFw: number[] = [];
  let ketemu = 0;
  let verif = 0;
  let cocokUkuran = 0;
  for (const a of alerts) {
    const wallets = peta.get(`${a.chain}|${a.handle.toLowerCase()}`)!;
    const label = `${jamMenit(a.pada)} ${a.handle} $${a.symbol ?? "?"} ${a.chain === "bsc" ? "BSC" : "RH"} alert $${Math.round(a.size_usd ?? 0)}`;
    try {
      const pusat = await coba(() => blokPada(a.chain, a.pada));
      if (!pusat) { out.push(`? ${label}: blok tidak ditemukan`); continue; }
      const lajuBlokPerDetik = a.chain === "bsc" ? 2.2 : 10;
      const dari = Math.max(1, pusat - Math.round(180 * lajuBlokPerDetik));
      const sampai = pusat + Math.round(60 * lajuBlokPerDetik);
      let logs: LogRantai[] = [];
      for (let b = dari; b <= sampai; b += 2000) {
        const potongan = (await coba(() => rpc(a.chain, "eth_getLogs", [{ fromBlock: hex(b), toBlock: hex(Math.min(sampai, b + 1999)), address: a.ca, topics: [TOPIK_TRANSFER, null, wallets.map(pad)] }]))) as LogRantai[] | null;
        if (Array.isArray(potongan)) logs.push(...potongan);
        await new Promise((r) => setTimeout(r, 400));
      }
      logs = logs.sort((x, y) => parseInt(x.blockNumber, 16) - parseInt(y.blockNumber, 16));
      if (logs.length === 0) { out.push(`❌ ${label}: ${wallets.length} wallet (${wallets.map((w) => w.slice(0, 8)).join(",")}) TIDAK menerima token ini 3 mnt sebelum–1 mnt sesudah alert (wallet lain yang belum kita kenal / beli lebih lama)`); continue; }
      ketemu++;
      const l = logs[0]!;
      const wallet = "0x" + String(l.topics[2] ?? "").slice(26).toLowerCase();
      const blok = parseInt(l.blockNumber, 16);
      const tBlok = await coba(() => tsBlok(a.chain, blok));
      if (!tBlok) { out.push(`? ${label}: timestamp blok ${blok} tidak terbaca`); continue; }
      const dec = await desimalToken(a.chain, a.ca);
      const v = await coba(() => verifikasiBeli(a.chain, wallet, a.ca, l.transactionHash, dec));
      const d = (a.pada - tBlok) / 1000;
      unggulBlok.push(d);
      if (v.ok) verif++;
      const rasio = v.usd && a.size_usd ? v.usd / a.size_usd : null;
      if (rasio !== null && rasio >= 0.7 && rasio <= 1.4) cocokUkuran++;
      const fw = db.prepare("SELECT ts, posisi_id FROM fomo_wallet_tx WHERE tx_hash = ?").get(l.transactionHash) as { ts: number; posisi_id: number | null } | undefined;
      let deteksi = "FW belum memantau saat itu";
      if (fw) {
        const jd = (fw.ts - tBlok) / 1000;
        jedaDeteksi.push(jd);
        unggulFw.push((a.pada - fw.ts) / 1000); // keunggulan nyata per kasus: alert − deteksi FW
        deteksi = `FW deteksi ${jd >= 0 ? "+" : ""}${jd.toFixed(1)} dtk setelah blok${fw.posisi_id ? `, posisi #${fw.posisi_id}` : ""}`;
      }
      out.push(`${v.ok ? "✅" : "⚠️"} ${label}: wallet ${wallet.slice(0, 8)} beli di blok ${blok} ${jamMenit(tBlok)}, alert ${fmtDtk(d)} kemudian | ${v.ok ? `beli terverifikasi $${Math.round(v.usd ?? 0)}${rasio !== null ? ` (${(rasio * 100).toFixed(0)}% dari ukuran alert)` : ""}` : `TIDAK lolos: ${v.alasan}`} | ${deteksi}`);
    } catch (err) {
      out.push(`? ${label}: gagal (${String(err).slice(0, 80)})`);
      logger.debug({ err: String(err) }, "backfillBandingFw gagal");
    }
    await new Promise((r) => setTimeout(r, 1500)); // jangan membuat pemantau FW kena 429 di RPC yang sama
  }
  out.push("");
  out.push(`Ringkasan: tx beli ditemukan ${ketemu}/${alerts.length}; lolos verifikasi ${verif}; ukuran cocok dengan alert (70–140%) ${cocokUkuran}.`);
  if (unggulBlok.length) out.push(`Alert copyfomo datang median ${fmtDtk(median(unggulBlok))} setelah blok beli (min ${fmtDtk(Math.min(...unggulBlok))}, maks ${fmtDtk(Math.max(...unggulBlok))}).`);
  if (jedaDeteksi.length) out.push(`Deteksi FW: median ${(median(jedaDeteksi) ?? 0) >= 0 ? "+" : ""}${median(jedaDeteksi)!.toFixed(1)} dtk setelah blok (${jedaDeteksi.length} kasus); keunggulan nyata FW terhadap alert (per kasus): median ${fmtDtk(median(unggulFw))}, min ${fmtDtk(Math.min(...unggulFw))}, maks ${fmtDtk(Math.max(...unggulFw))}.`);
  return out.join("\n");
}
