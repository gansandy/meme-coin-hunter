// DOMPET PEMENANG PEGANG LAMA (26 Sep 2026, pemilik: "data wallet pemenang yang hold lama. Pemain ini biasanya pemenang dan
// profit. Yang harus didata"). HANYA DATA — tidak membuka posisi, tidak mengirim kartu. Tabel: migrasi 151.
//
// TOKEN PEMENANG (sumber DB yang sudah ada, murah — tanpa panggilan jaringan):
//   1. buku_call + buku_call_hasil — per (chain, ca) call PERTAMA dalam hariMundur hari yang sudah dinilai (harga_call > 0,
//      aksi ≠ 'sell'); kelipatan = maks(puncak_24j, puncak_72j, puncak_7h) — semuanya kelipatan terhadap harga_call.
//   2. nadir_status — puncak ÷ harga_a (harga snapshot pertama sesudah alert BELI KOL pertama). Catatan: puncak nadir
//      DIKUNCI begitu nadir terpicu, jadi nilainya batas bawah (tidak pernah melebih-lebihkan).
//   Kelipatan token = maks antar sumber; lolos bila ≥ kelipatanMin. Hanya solana & robinhood.
// ANTREAN: token lolos yang belum diambil dalam ambilUlangJam (pengambilan KOSONG dicoba lagi sesudah min(6 j, ambilUlangJam))
//   diurutkan (chain|ca) lalu diputar mulai sesudah kv "pemenang_lama_kursor" → ≤ maksTokenPerPutaran token/putaran, jeda
//   ≥ 1,2 dtk antar panggilan GMGN (2 panggilan/token: token info untuk supply & ATH, lalu top trader 100).
// SARINGAN AGREGAT (baris tetap disimpan, ditandai dibuang=1): addr_type ≠ 0 / exchange terisi (pool/program), transfer masuk TANPA
//   modal diketahui (> 2 % unit; 3 Okt 2026 — transfer ber-modal = perolehan, mis. beli Fomo Robinhood), is_suspicious, label sniper/bundler/bot/dev.
// KATEGORI "pegang lama berulang" (DESKRIPTIF, bukan aturan dagang) — rumus:
//   lamaWallet   = median lama_pegang_jam seluruh baris bersih wallet itu
//   acuan(chain) = median lamaWallet atas semua wallet dengan total profit > 0 di chain itu (dihitung dari data)
//   kategori     = nUntung (baris profit_usd > 0) ≥ 2  DAN  lamaWallet ≥ acuan
import { getDb, kvGet, kvSet } from "../db/database.js";
import { getConfig } from "../config.js";
import { kunciCa } from "../pipa/identitas.js";
import type { Chain } from "../collectors/types.js";
import { logger } from "../util/logger.js";
import { buatNapas } from "../util/napas.js";
import { TOLERANSI_UNIT } from "./nilaiDompetChain.js";

export const CHAIN_PEMENANG = ["solana", "robinhood"] as const;
const JEDA_GMGN_MS = 1_200;
const ULANG_KOSONG_MS = 6 * 3_600_000;
const num = (v: unknown): number | null => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const detikKeMs = (v: unknown): number | null => { const n = num(v); return n && n > 0 ? n * 1000 : null; };
const RE_BOT = /sniper|bundler|bot|^dev$|dev_team|creator/i;
export const gmgnPath = (chain: string): string => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood", arc: "arc" } as Record<string, string>)[chain] ?? chain;

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

// ============================================================================
// Fungsi murni: satu trader GMGN → baris tabel
// ============================================================================
export interface KonteksToken { hargaPuncak: number | null; supply: number | null }
export interface BarisDompet {
  chain: string; wallet: string; ca: string; diambil_pada: number;
  profit_usd: number | null; realized_usd: number | null; unrealized_usd: number | null; modal_usd: number | null;
  avg_cost: number | null; mc_masuk: number | null; rasio_puncak: number | null;
  mulai_pegang: number | null; selesai_pegang: number | null; lama_pegang_jam: number | null;
  n_beli: number | null; n_jual: number | null; persen_terjual: number | null; dari_transfer: number;
  label: string | null; twitter: string | null; sumber_dana: string | null;
  addr_type: number | null; pool: number; mencurigakan: number; label_bot: number; dibuang: number; alasan_buang: string | null;
}

const daftarTag = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : typeof v === "string" && v.trim() ? [v.trim()] : []);

/** Ubah satu trader mentah GMGN token_top_traders menjadi baris. Kembalikan null bila tanpa alamat. Arti field dicek pada
 *  respons nyata 26 Sep (SWARM & SPCX): sell_amount_percentage PECAHAN 0..1; buy_amount_cur = token dibeli; waktu dalam DETIK. */
export function barisDariTrader(t: Record<string, unknown>, chain: string, ca: string, nowMs: number, k: KonteksToken): BarisDompet | null {
  const addr = String(t.address ?? "").trim();
  if (!addr) return null;
  const addrType = num(t.addr_type);
  const pool = (addrType ?? 0) !== 0 || !!String(t.exchange ?? "").trim() ? 1 : 0;
  const modalBeli = num(t.history_bought_cost);
  const jmlBeli = num(t.buy_amount_cur);
  let avg = num(t.avg_cost);
  if ((avg === null || avg <= 0) && modalBeli && modalBeli > 0 && jmlBeli && jmlBeli > 0) avg = modalBeli / jmlBeli;
  if (avg !== null && avg <= 0) avg = null;
  // 3 Okt 2026 (boss: data wallet harus cocok aplikasi Fomo; SATU aturan dengan nilaiDompetChain NILAI-POSISI-1): transfer masuk = PEROLEHAN
  // (di Robinhood semua beli lewat Fomo tercatat transfer dari relayer) dengan modal history_transfer_in_cost. Yang tak bisa dinilai hanya
  // transfer masuk TANPA biaya diketahui (transfer_in_cost 0/kosong) yang lebih dari TOLERANSI_UNIT unit masuk — airdrop/kiriman dev:
  // untung GMGN menggelembung (unit tanpa modal). Kolom dari_transfer = 1 HANYA untuk kasus itu.
  const tfIn = Math.max(num(t.history_transfer_in_amount) ?? 0, num(t.current_transfer_in_amount) ?? 0);
  const biayaTin = num(t.history_transfer_in_cost);
  const dariTransfer = tfIn > 0 && !(biayaTin !== null && biayaTin > 0) && tfIn > TOLERANSI_UNIT * (tfIn + Math.max(0, jmlBeli ?? 0)) ? 1 : 0;
  const modalGabung = (modalBeli && modalBeli > 0 ? modalBeli + Math.max(0, num(t.history_bought_fee) ?? 0) : 0) + (biayaTin !== null && biayaTin > 0 ? biayaTin : 0);

  const mulai = detikKeMs(t.start_holding_at);
  const saldo = num(t.balance) ?? num(t.amount_cur);
  let selesai = detikKeMs(t.end_holding_at);
  // saldo habis tapi end_holding_at kosong → aktif terakhir sebagai waktu keluar (konservatif, tidak memanjangkan lama pegang)
  if (selesai === null && saldo !== null && saldo <= 0) selesai = detikKeMs(t.last_active_timestamp);
  const lama = mulai !== null ? Math.max(0, ((selesai ?? nowMs) - mulai) / 3_600_000) : null;

  let pj = num(t.sell_amount_percentage);
  if (pj !== null) pj = pj <= 1.000001 ? pj * 100 : pj;
  if (pj === null && selesai !== null) pj = 100;

  const tags = [...new Set([...daftarTag(t.tags), ...daftarTag(t.maker_token_tags)].filter((x) => x !== "top_holder"))];
  const tv2 = String(t.wallet_tag_v2 ?? "").trim();
  if (tv2 && !/^TOP\d+$/i.test(tv2)) tags.push(tv2);
  const labelBot = tags.some((x) => RE_BOT.test(x)) ? 1 : 0;
  const mencurigakan = t.is_suspicious === true || num(t.is_suspicious) === 1 ? 1 : 0;

  const nt = (t.native_transfer && typeof t.native_transfer === "object" ? t.native_transfer : null) as { name?: unknown; from_address?: unknown; amount?: unknown } | null;
  const sumberDana = nt ? [String(nt.name ?? "").trim(), String(nt.from_address ?? "").trim(), String(nt.amount ?? "").trim()].join("|") : null;

  const alasan: string[] = [];
  if (pool) alasan.push("pool/program");
  if (dariTransfer) alasan.push("transfer masuk tanpa modal");
  if (mencurigakan) alasan.push("mencurigakan");
  if (labelBot) alasan.push("label sniper/bundler/bot/dev");

  return {
    chain, wallet: kunciCa(chain, addr), ca: kunciCa(chain, ca), diambil_pada: nowMs,
    profit_usd: num(t.profit), realized_usd: num(t.realized_profit), unrealized_usd: num(t.unrealized_profit),
    modal_usd: modalGabung > 0 ? modalGabung : num(t.total_cost) ?? num(t.cost),
    avg_cost: avg, mc_masuk: avg !== null && k.supply ? avg * k.supply : null,
    rasio_puncak: avg !== null && k.hargaPuncak && k.hargaPuncak > 0 ? avg / k.hargaPuncak : null,
    mulai_pegang: mulai, selesai_pegang: selesai, lama_pegang_jam: lama,
    n_beli: num(t.buy_tx_count_cur), n_jual: num(t.sell_tx_count_cur), persen_terjual: pj, dari_transfer: dariTransfer,
    label: tags.length ? tags.join(",").slice(0, 160) : null,
    twitter: String(t.twitter_username ?? "").trim() || null, sumber_dana: sumberDana,
    addr_type: addrType, pool, mencurigakan, label_bot: labelBot, dibuang: alasan.length ? 1 : 0, alasan_buang: alasan.join(", ") || null,
  };
}

/** Upsert baris (PK chain, wallet, ca) — ambil ulang menimpa, tidak menggandakan. */
export function simpanBaris(rows: BarisDompet[]): void {
  if (!rows.length) return;
  const db = getDb();
  const kol = Object.keys(rows[0]!) as Array<keyof BarisDompet>;
  const st = db.prepare(`INSERT OR REPLACE INTO dompet_pemenang_token (${kol.join(", ")}) VALUES (${kol.map((c) => "@" + c).join(", ")})`);
  db.transaction(() => { for (const r of rows) st.run(r); })();
}

// ============================================================================
// Pemilihan token pemenang & antrean berputar
// ============================================================================
export interface TokenPemenang { chain: string; ca: string; kelipatan: number; pertamaPada: number; hargaAcuan: number | null; sumber: string }

/** Token Solana/Robinhood yang puncaknya ≥ kelipatanMin × harga call/alert pertama dalam hariMundur hari (lihat kepala berkas). */
export function pilihTokenPemenang(nowMs: number, opt: { kelipatanMin: number; hariMundur: number }): TokenPemenang[] {
  const g = langkahPemenang(nowMs, opt);
  let r = g.next();
  while (!r.done) r = g.next();
  return r.value;
}

/** Sama persis dengan pilihTokenPemenang, tetapi menyerahkan event loop di sela potongan waktu (dipakai job). */
export async function pilihTokenPemenangBertahap(nowMs: number, opt: { kelipatanMin: number; hariMundur: number }, napas: () => Promise<void>): Promise<TokenPemenang[]> {
  const g = langkahPemenang(nowMs, opt);
  let r = g.next();
  while (!r.done) { await napas(); r = g.next(); }
  return r.value;
}

// LAG EVENT LOOP (4 Okt 2026): satu GROUP BY atas 14 hari buku_call ⋈ buku_call_hasil menghentikan event loop 5–9 dtk tiap
// 30 mnt. Kueri yang SAMA kini dijalankan per potongan 6 jam (naik), `yield` di sela potongan. Potongan tidak tumpang-tindih,
// jadi baris call pertama (MIN(pada)) per (chain, ca) = baris dari potongan PALING AWAL tempat (chain, ca) muncul; kolom
// telanjang tetap dari baris MIN(pada) potongan itu. Hasil diurutkan (chain, ca) seperti keluaran GROUP BY lama, sebab
// dedup kunciCa di bawah memilih yang pertama.
function* langkahPemenang(nowMs: number, opt: { kelipatanMin: number; hariMundur: number }): Generator<void, TokenPemenang[], void> {
  const db = getDb();
  const sejak = nowMs - opt.hariMundur * 86_400_000;
  const peta = new Map<string, TokenPemenang>();
  const tambah = (t: TokenPemenang) => {
    const k = `${t.chain}|${t.ca}`;
    const lama = peta.get(k);
    if (!lama) { peta.set(k, t); return; }
    const sumber = lama.sumber.includes(t.sumber) ? lama.sumber : `${lama.sumber}+${t.sumber}`;
    peta.set(k, t.kelipatan > lama.kelipatan ? { ...t, sumber } : { ...lama, sumber });
  };
  const chainSql = CHAIN_PEMENANG.map((c) => `'${c}'`).join(",");
  // 1. buku_call: call pertama (per chain, ca) yang sudah dinilai — MIN(pada) + kolom telanjang SQLite = nilai dari baris call pertama itu.
  type BarisBc = { chain: string; ca: string; pada: number; harga_call: number; k: number };
  const sqlBc = (atas: boolean) =>
    `SELECT bc.chain, bc.ca, MIN(bc.pada) pada, h.harga_call,
            MAX(COALESCE(h.puncak_24j, 0), COALESCE(h.puncak_72j, 0), COALESCE(h.puncak_7h, 0)) k
     FROM buku_call bc JOIN buku_call_hasil h ON h.call_id = bc.id
     WHERE bc.pada >= ? ${atas ? "AND bc.pada < ?" : ""} AND bc.chain IN (${chainSql}) AND bc.aksi <> 'sell' AND h.harga_call > 0
     GROUP BY bc.chain, bc.ca`;
  const potong = db.prepare(sqlBc(true)), ekor = db.prepare(sqlBc(false));
  const pertamaBc = new Map<string, BarisBc>();
  const serap = (rows: BarisBc[]) => { for (const r of rows) { const k = `${r.chain}|${r.ca}`; if (!pertamaBc.has(k)) pertamaBc.set(k, r); } };
  const LANGKAH = 6 * 3_600_000; // 14 hari dulu 5–9 dtk dalam satu kueri → ±150 ms per potongan 6 j
  let a = sejak;
  for (; a + LANGKAH <= nowMs; a += LANGKAH) { serap(potong.all(a, a + LANGKAH) as BarisBc[]); yield; }
  serap(ekor.all(a) as BarisBc[]);
  const rowsBc = [...pertamaBc.values()].sort((x, y) => (x.chain < y.chain ? -1 : x.chain > y.chain ? 1 : x.ca < y.ca ? -1 : x.ca > y.ca ? 1 : 0));
  const dilihat = new Set<string>();
  for (const r of rowsBc) {
    const ca = kunciCa(r.chain, r.ca), key = `${r.chain}|${ca}`;
    if (dilihat.has(key)) continue;
    dilihat.add(key);
    if (r.k >= opt.kelipatanMin) tambah({ chain: r.chain, ca, kelipatan: r.k, pertamaPada: r.pada, hargaAcuan: r.harga_call, sumber: "buku_call" });
  }
  // 2. nadir_status: puncak ÷ harga_a sejak alert BELI KOL pertama.
  const rowsN = db.prepare(
    `SELECT chain, ca, pertama_alert_pada, harga_a, puncak FROM nadir_status
     WHERE pertama_alert_pada >= ? AND chain IN (${chainSql}) AND harga_a > 0 AND puncak >= ? * harga_a`,
  ).all(sejak, opt.kelipatanMin) as Array<{ chain: string; ca: string; pertama_alert_pada: number; harga_a: number; puncak: number }>;
  for (const r of rowsN) tambah({ chain: r.chain, ca: kunciCa(r.chain, r.ca), kelipatan: r.puncak / r.harga_a, pertamaPada: r.pertama_alert_pada, hargaAcuan: r.harga_a, sumber: "nadir" });
  return [...peta.values()];
}

/** FUNGSI MURNI: saring yang sudah diambil baru-baru ini, urutkan (chain|ca), putar mulai sesudah kursor, ambil ≤ maks. */
export function antreanPutar(
  kandidat: TokenPemenang[], ambilTerakhir: Map<string, { pada: number; nTrader: number }>, kursor: string | null,
  nowMs: number, opt: { ambilUlangJam: number; maks: number },
): TokenPemenang[] {
  const ulangMs = opt.ambilUlangJam * 3_600_000;
  const layak = kandidat.filter((t) => {
    const a = ambilTerakhir.get(`${t.chain}|${t.ca}`);
    if (!a) return true;
    return nowMs - a.pada >= (a.nTrader > 0 ? ulangMs : Math.min(ulangMs, ULANG_KOSONG_MS));
  }).sort((a, b) => { const x = `${a.chain}|${a.ca}`, y = `${b.chain}|${b.ca}`; return x < y ? -1 : x > y ? 1 : 0; });
  if (!layak.length) return [];
  let mulai = 0;
  if (kursor) { const i = layak.findIndex((t) => `${t.chain}|${t.ca}` > kursor); mulai = i < 0 ? 0 : i; }
  return [...layak.slice(mulai), ...layak.slice(0, mulai)].slice(0, opt.maks);
}

// ============================================================================
// Job pemenang-lama (tiap 30 mnt)
// ============================================================================
export interface DepsPemenang {
  ambilTrader: (chain: Chain, ca: string) => Promise<Array<Record<string, unknown>>>;
  ambilInfo: (chain: Chain, ca: string) => Promise<{ price: number | null; athPrice: number | null; supply: number | null; simbol: string | null } | null>;
  bolehPanggil: () => boolean;
  tunggu: (ms: number) => Promise<void>;
}

async function depsAsli(): Promise<DepsPemenang> {
  const [{ fetchTopTradersMentah, fetchTokenInfo, kunciOpenApi }, { isHostBanned }, { dataGmgnDitahan }] = await Promise.all([
    import("../collectors/gmgnOpen.js"), import("../util/http.js"), import("../util/jalurLive.js"),
  ]);
  return {
    ambilTrader: (chain, ca) => fetchTopTradersMentah(chain, ca, 100),
    ambilInfo: async (chain, ca) => {
      const i = await fetchTokenInfo(chain, ca, 0);
      if (!i) return null;
      const raw = (i.raw ?? {}) as Record<string, unknown>;
      const supply = num(raw.circulating_supply) ?? num(raw.total_supply) ?? (i.mcap && i.price ? i.mcap / i.price : null);
      return { price: i.price, athPrice: i.athPrice, supply, simbol: raw.symbol ? String(raw.symbol) : null };
    },
    bolehPanggil: () => !!kunciOpenApi() && !isHostBanned("openapi.gmgn.ai") && !dataGmgnDitahan(),
    tunggu: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
  };
}

export async function pemenangLamaTick(signal?: AbortSignal, nowMs = Date.now(), deps?: DepsPemenang): Promise<{ token: number; baris: number; panggilan: number }> {
  const out = { token: 0, baris: 0, panggilan: 0 };
  const cfg = getConfig().pemenangLama;
  if (!cfg.aktif) return out;
  const db = getDb();
  const kandidat = await pilihTokenPemenangBertahap(nowMs, cfg, buatNapas());
  if (!kandidat.length) return out;
  const ambil = new Map<string, { pada: number; nTrader: number }>();
  for (const r of db.prepare("SELECT chain, ca, diambil_pada, n_trader FROM dompet_pemenang_ambil").all() as Array<{ chain: string; ca: string; diambil_pada: number; n_trader: number | null }>) {
    ambil.set(`${r.chain}|${r.ca}`, { pada: r.diambil_pada, nTrader: r.n_trader ?? 0 });
  }
  const antre = antreanPutar(kandidat, ambil, kvGet("pemenang_lama_kursor"), nowMs, { ambilUlangJam: cfg.ambilUlangJam, maks: cfg.maksTokenPerPutaran });
  if (!antre.length) return out;
  const d = deps ?? (await depsAsli());
  const simpanAmbil = db.prepare(
    `INSERT OR REPLACE INTO dompet_pemenang_ambil (chain, ca, diambil_pada, sumber, kelipatan, pertama_pada, harga_acuan, harga_puncak, supply, simbol, n_trader, n_bersih)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let pertama = true;
  const jeda = async () => { if (!pertama) await d.tunggu(JEDA_GMGN_MS); pertama = false; };
  for (const t of antre) {
    if (signal?.aborted || !d.bolehPanggil()) break;
    await jeda();
    let info: Awaited<ReturnType<DepsPemenang["ambilInfo"]>> = null;
    try { info = await d.ambilInfo(t.chain as Chain, t.ca); } catch (err) { logger.debug({ err: String(err), ca: t.ca }, "pemenang-lama: token info gagal"); }
    out.panggilan++;
    if (signal?.aborted) break;
    await jeda();
    let traders: Array<Record<string, unknown>> = [];
    try { traders = await d.ambilTrader(t.chain as Chain, t.ca); } catch (err) { logger.warn({ err: String(err), ca: t.ca }, "pemenang-lama: top trader gagal"); }
    out.panggilan++;
    const tWaktu = nowMs;
    const puncakAcuan = t.hargaAcuan && t.hargaAcuan > 0 ? t.hargaAcuan * t.kelipatan : null;
    const hargaPuncak = Math.max(puncakAcuan ?? 0, info?.athPrice ?? 0) || null;
    const rows = traders.map((x) => barisDariTrader(x, t.chain, t.ca, tWaktu, { hargaPuncak, supply: info?.supply ?? null })).filter((x): x is BarisDompet => !!x);
    simpanBaris(rows);
    simpanAmbil.run(t.chain, t.ca, tWaktu, t.sumber, t.kelipatan, t.pertamaPada, t.hargaAcuan, hargaPuncak, info?.supply ?? null, info?.simbol ?? null, traders.length, rows.filter((r) => !r.dibuang).length);
    kvSet("pemenang_lama_kursor", `${t.chain}|${t.ca}`);
    out.token++; out.baris += rows.length;
  }
  if (out.token) logger.info(out, "pemenang-lama: top trader token pemenang tersimpan");
  return out;
}

// ============================================================================
// Agregat & papan
// ============================================================================
export interface DompetAgregat {
  wallet: string; nToken: number; nUntung: number; totalProfit: number; medianLamaJam: number | null;
  medianRasioPuncak: number | null; medianPersenTerjual: number | null; twitter: string | null;
  contoh: Array<{ ca: string; simbol: string | null; profit: number }>; kategori: boolean;
}
export interface PapanPemenang { chain: string; acuanMedianJam: number | null; nWallet: number; nBaris: number; dompet: DompetAgregat[] }

/** Agregat per wallet (baris bersih saja). opsi.hanyaKategori → hanya "pegang lama berulang". Urutan bawaan: nUntung turun,
 *  lalu totalProfit turun, lalu wallet naik (stabil); opsi.urut "profit" → totalProfit dulu. */
export function papanDompetPemenang(chain: string, opsi: { hanyaKategori?: boolean; batas?: number; urut?: "untung" | "profit" } = {}): PapanPemenang {
  const db = getDb();
  const rows = db.prepare(
    `SELECT t.wallet, t.ca, t.profit_usd, t.lama_pegang_jam, t.rasio_puncak, t.persen_terjual, t.twitter, a.simbol
     FROM dompet_pemenang_token t LEFT JOIN dompet_pemenang_ambil a ON a.chain = t.chain AND a.ca = t.ca
     WHERE t.chain = ? AND t.dibuang = 0`,
  ).all(chain) as Array<{ wallet: string; ca: string; profit_usd: number | null; lama_pegang_jam: number | null; rasio_puncak: number | null; persen_terjual: number | null; twitter: string | null; simbol: string | null }>;
  const per = new Map<string, typeof rows>();
  for (const r of rows) (per.get(r.wallet) ?? per.set(r.wallet, []).get(r.wallet)!).push(r);
  const semua: DompetAgregat[] = [];
  for (const [wallet, rs] of per) {
    const ada = (xs: Array<number | null>) => xs.filter((x): x is number => x !== null);
    semua.push({
      wallet, nToken: rs.length, nUntung: rs.filter((r) => (r.profit_usd ?? 0) > 0).length,
      totalProfit: rs.reduce((s, r) => s + (r.profit_usd ?? 0), 0),
      medianLamaJam: median(ada(rs.map((r) => r.lama_pegang_jam))),
      medianRasioPuncak: median(ada(rs.map((r) => r.rasio_puncak))),
      medianPersenTerjual: median(ada(rs.map((r) => r.persen_terjual))),
      twitter: rs.find((r) => r.twitter)?.twitter ?? null,
      contoh: rs.filter((r) => (r.profit_usd ?? 0) > 0).sort((a, b) => (b.profit_usd ?? 0) - (a.profit_usd ?? 0)).slice(0, 3).map((r) => ({ ca: r.ca, simbol: r.simbol, profit: r.profit_usd ?? 0 })),
      kategori: false,
    });
  }
  const acuan = median(semua.filter((w) => w.totalProfit > 0 && w.medianLamaJam !== null).map((w) => w.medianLamaJam!));
  for (const w of semua) w.kategori = w.nUntung >= 2 && acuan !== null && w.medianLamaJam !== null && w.medianLamaJam >= acuan;
  const urutProfit = opsi.urut === "profit";
  const dompet = semua.filter((w) => !opsi.hanyaKategori || w.kategori).sort((a, b) =>
    urutProfit ? b.totalProfit - a.totalProfit || b.nUntung - a.nUntung || (a.wallet < b.wallet ? -1 : 1)
      : b.nUntung - a.nUntung || b.totalProfit - a.totalProfit || (a.wallet < b.wallet ? -1 : 1));
  return { chain, acuanMedianJam: acuan, nWallet: semua.length, nBaris: rows.length, dompet: opsi.batas ? dompet.slice(0, opsi.batas) : dompet };
}

const usd = (x: number) => `${x < 0 ? "−" : ""}$${Math.abs(x) >= 1000 ? `${(Math.abs(x) / 1000).toFixed(1)}K` : Math.abs(x).toFixed(0)}`;
const jam = (h: number | null) => (h === null ? "?" : h >= 48 ? `${(h / 24).toFixed(1)} hr` : `${h.toFixed(1)} j`);

/** Teks /pemenang [chain] — 15 dompet teratas "pegang lama berulang". Polos (tanpa parse_mode). */
export function teksPemenang(chain: string, batas = 15): string {
  const p = papanDompetPemenang(chain, { hanyaKategori: true, batas });
  const nTok = (getDb().prepare("SELECT COUNT(*) n FROM dompet_pemenang_ambil WHERE chain = ?").get(chain) as { n: number }).n;
  const kepala = [
    `🏅 DOMPET PEMENANG PEGANG LAMA · ${chain.toUpperCase()}`,
    `Data: ${nTok} token ≥ ${getConfig().pemenangLama.kelipatanMin}× · ${p.nWallet} dompet bersih · acuan median lama pegang dompet untung: ${jam(p.acuanMedianJam)}`,
    `Kategori = ≥ 2 token untung DAN median lama pegang ≥ acuan. Info saja — bukan aturan dagang.`,
  ];
  if (!p.dompet.length) return [...kepala, "", "Belum ada dompet yang masuk kategori (data masih dikumpulkan tiap 30 mnt)."].join("\n");
  const baris = p.dompet.map((w, i) => {
    const pendek = `${w.wallet.slice(0, 4)}…${w.wallet.slice(-4)}`;
    const contoh = w.contoh.map((c) => `${c.simbol ?? c.ca.slice(0, 6)} ${usd(c.profit)}`).join(", ");
    return `${i + 1}. ${pendek}${w.twitter ? ` @${w.twitter}` : ""} · ${w.nUntung}/${w.nToken} untung · ${usd(w.totalProfit)} · pegang ${jam(w.medianLamaJam)}` +
      `${w.medianRasioPuncak !== null ? ` · masuk ${(w.medianRasioPuncak * 100).toFixed(1)} % puncak` : ""}` +
      `${w.medianPersenTerjual !== null ? ` · terjual ${w.medianPersenTerjual.toFixed(0)} %` : ""}\n` +
      `   ${contoh}\n   https://gmgn.ai/${gmgnPath(chain)}/address/${w.wallet}`;
  });
  return [...kepala, "", ...baris].join("\n");
}
