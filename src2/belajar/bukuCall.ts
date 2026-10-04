// BUKU CALL PER CALLER (23 Sep 2026, MODE HANYA DATA) — perintah pemilik: "hentikan semua varian, yang
// diperlukan nanti data signal call siapa yang profit per address/caller."
//
// Sumber mentah SUDAH ADA dan terus terisi lewat pembaca sesi Telegram (job ini TIDAK membacanya):
//   • dm_pantau  — semua pesan chat/DM yang dipantau (kolom ca_json = CA yang sudah diekstrak oleh sesiPengguna.ts)
//   • kol_alert  — alert @copyfomo_bot yang SUDAH terurai (handle, arah, chain, ca, size_usd, harga, mcap_usd)
// Grup MEMEBADI (chat "memebadi") DIKECUALIKAN atas perintah pemilik 23 Sep — badi_pesan tidak pernah dibaca di sini.
//
// Yang dilakukan modul ini:
//   1. Pengurai MURNI per format (parseLeaderboardMsg, parseGgxyzRelay, parseGgxyzKartu, isCheckCmd, isWhaleCard) —
//      tanpa akses DB, gampang diuji (lihat src2/alat/uji-buku-call.ts).
//   2. bukuCallTick() — job ringan (tanpa jaringan): baca baris BARU dm_pantau + kol_alert (kursor di kv), urai,
//      simpan ke buku_call. pertama_di_chat/pertama_global dihitung SAAT INSERT.
//   3. bukuCallHasilTick() — job yang memanggil GMGN (fetchKlineOpenRentang), dibatasi jumlah & jeda, untuk mengisi
//      buku_call_hasil (puncak 1/6/24/72 j, kelipatan_pengikut_24j, sentuh_2x/-50%).
//   4. papanCaller() — ringkasan performa per (sumber, caller) dari buku_call + buku_call_hasil.
// ============================================================================
import { getDb, kvGet, kvSet } from "../db/database.js";
import { kunciCa } from "../pipa/identitas.js";
import type { Chain } from "../collectors/types.js";
import { getConfig } from "../config.js";
import { fetchKlineOpenRentang, jumlahHalamanKline, type ResolusiKline } from "../collectors/gmgnOpen.js";
import { logger } from "../util/logger.js";
import { buatNapas } from "../util/napas.js";

// ---------- util kecil ----------
export const normCaller = (s: string | null | undefined): string => String(s ?? "").replace(/^@/, "").trim().toLowerCase();

export const CHAT_MEMEBADI = "memebadi";
/** Bot dikenal (kartu otomatis) — BUKAN caller; hanya penanda jenis_caller='bot'. */
const BOT_USERNAMES = new Set(["mymanus_assistant_bot", "ggxyz_production_bot", "copyfomo_bot", "rick", "tokenscan", "badidog"]);
export const isBotUsername = (s: string | null | undefined): boolean => BOT_USERNAMES.has(normCaller(s));

/** "namaChat/pengirim" (chat dipantau) atau "pengirim" (DM) → { chat, pengirim } (lihat sesiPengguna.ts baris 170). */
export function pecahDari(dari: string | null | undefined): { chat: string; pengirim: string | null } {
  const s = String(dari ?? "");
  const i = s.indexOf("/");
  if (i === -1) return { chat: s.toLowerCase(), pengirim: null };
  return { chat: s.slice(0, i).toLowerCase(), pengirim: s.slice(i + 1) || null };
}

function angkaUsd(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = s.match(/\$?\s*([\d,]+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  const k = (m[2] ?? "").toUpperCase();
  return n * (k === "K" ? 1e3 : k === "M" ? 1e6 : k === "B" ? 1e9 : 1);
}

const PETA_CHAIN: Record<string, Chain> = {
  robinhood: "robinhood", bsc: "bsc", bnb: "bsc", solana: "solana", base: "base", arc: "arc",
};
const RE_CA = /(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/;
/** Chain tebakan dari BENTUK alamat saja (tanpa teks) — EVM tidak bisa ditentukan chain-nya, 'evm' generik. */
export function tebakChainDariCa(ca: string): Chain | null {
  return RE_CA.test(ca) && !/^0x/.test(ca) ? "solana" : null;
}

// ============================================================================
// 1a. @fomoleaderboardfeed — relay bot yang menulis nama KOL di teks.
//   "$CME buy solo6666 (@solo666)\n\nBought: $4,000.00\n...\nMarket cap: $9.9M\nRobinhood: 0x…\ngmgn · fomo"
//   "$plumber thesis angery (@0xangeryy)\n\n...\nMarket cap: $1.53M\nBase: 0x…"
//   "$CATE sell HermitTheThugg (@Aras09l)\n\nSale: $323.30\nRealized PnL: …\nMarket cap: $42.98M\nSolana: <CA>"
// caller = NAMA TAMPILAN sebelum "(@handle)" (bukan @handle itu sendiri — dua sumber pernah memakai nama
// tampilan berbeda dari handle X-nya; nama tampilan yang konsisten dengan identitas KOL di kolFomo/kolPlus).
// ============================================================================
export interface CallLeaderboard {
  simbol: string;
  aksi: "buy" | "sell" | "thesis";
  caller: string;
  chain: Chain;
  ca: string;
  mcTeks: number | null;
  mcJenis: "mcap" | null;
}
export function parseLeaderboardMsg(teksMentah: string): CallLeaderboard | null {
  const baris = teksMentah.replace(/\r/g, "").split("\n").map((b) => b.trim());
  const kepala = (baris[0] ?? "").match(/^\$(\S+)\s+(buy|sell|thesis)\s+(.+?)\s+\(@([A-Za-z0-9_]+)\)/i);
  if (!kepala) return null;
  const [, simbol, aksiRaw, namaTampilan] = kepala;
  const aksi = aksiRaw!.toLowerCase() as "buy" | "sell" | "thesis";
  let chain: Chain | null = null, ca: string | null = null;
  for (const b of baris) {
    const m = b.match(/^([A-Za-z]+)\s*:\s*(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (m && PETA_CHAIN[m[1]!.toLowerCase()]) { chain = PETA_CHAIN[m[1]!.toLowerCase()]!; ca = m[2]!; break; }
  }
  if (!chain || !ca) return null;
  const mcLine = baris.find((b) => /^market cap\s*:/i.test(b));
  return {
    simbol: simbol!,
    aksi,
    caller: normCaller(namaTampilan),
    chain,
    ca,
    mcTeks: angkaUsd(mcLine?.replace(/^market cap\s*:/i, "")),
    mcJenis: mcLine ? "mcap" : null,
  };
}

// ============================================================================
// 1b. ggxyztrading — DUA format berbeda di chat yang sama:
//   relay teks: "🚨 farmerbrowndefi just called $TICK … 💰 Price $0.001234 📊 FDV $234K"
//   kartu bot ggxyz_production_bot: "🪙 Name [$20K / +2045%] ($TICK) ⛓ ROBINHOOD … 🛡 Risk: 🟠 Caution —
//     abnormal buyer pattern 👥 Holders: 83 · Top 10: 49.02% …"
// Kartu BUKAN caller (jenis_caller='bot'); caller ditautkan di prosesBarisDmPantau via cariTriggerManusia().
// ============================================================================
export interface CallGgxyzRelay { caller: string; mcTeks: number | null; mcJenis: "fdv" | "mcap" | null }
export function parseGgxyzRelay(teksMentah: string): CallGgxyzRelay | null {
  const t = teksMentah.replace(/\s+/g, " ").trim();
  const m = t.match(/🚨\s*(.+?)\s+just called\s+\$?\S+/i);
  if (!m) return null;
  const fdv = t.match(/📊\s*FDV\s*\$?([\d.,]+\s*[KMB]?)/i);
  const mc = t.match(/📊\s*(?:MCap|Market\s*Cap)\s*\$?([\d.,]+\s*[KMB]?)/i);
  return {
    caller: normCaller(m[1]),
    mcTeks: angkaUsd(fdv?.[1] ?? mc?.[1] ?? null),
    mcJenis: fdv ? "fdv" : mc ? "mcap" : null,
  };
}
export function isGgxyzKartu(teksMentah: string): boolean {
  return /Risk\s*:/i.test(teksMentah) && /Holders\s*:/i.test(teksMentah);
}
export interface CallGgxyzKartu { labelRisiko: string | null; chain: Chain | null; mcTeks: number | null; mcJenis: "fdv" | "mcap" | null }
export function parseGgxyzKartu(teksMentah: string): CallGgxyzKartu {
  const t = teksMentah.replace(/\r/g, "");
  const riskM = t.match(/Risk\s*:\s*([^\n👥]+)/u);
  let labelRisiko: string | null = null;
  if (riskM) {
    let s = riskM[1]!.trim();
    // "🟠 Caution — abnormal buyer pattern" → label yang bermakna adalah bagian SESUDAH ikon+kata tingkat
    // keparahan ("Caution —"/"Warning:"). Kalau tidak ada pemisah (mis. cuma "🟢 OK"), kata itu SENDIRI label-nya.
    s = s.replace(/^[\p{Extended_Pictographic}️\s]+/u, "");
    s = s.replace(/^(caution|warning|danger|risk)\s*[-—:]+\s*/i, "");
    s = s.trim().toLowerCase().replace(/\s+/g, " ");
    labelRisiko = s || null;
  }
  const chainM = t.match(/⛓\s*([A-Za-z]+)/);
  const chain = chainM ? (PETA_CHAIN[chainM[1]!.toLowerCase()] ?? null) : null;
  const fdv = t.match(/FDV\s*\$?([\d.,]+\s*[KMB]?)/i);
  const mc = t.match(/(?:MCap|Market\s*Cap)\s*\$?([\d.,]+\s*[KMB]?)/i);
  return { labelRisiko, chain, mcTeks: angkaUsd(fdv?.[1] ?? mc?.[1] ?? null), mcJenis: fdv ? "fdv" : mc ? "mcap" : null };
}

// ============================================================================
// 1c. whale_ai_net — manusia mengetik "/check <CA>", bot mymanus_assistant_bot menjawab kartu:
//   "⚡ Powered by WhaleAI $TICK … 💵 Price … 📊 MCap: $11.4K …"
// ============================================================================
export const isCheckCmd = (teksMentah: string): boolean => /^\/check\b/i.test(teksMentah.trim());
export const isWhaleCard = (teksMentah: string): boolean => /Powered by WhaleAI/i.test(teksMentah);
export function parseWhaleCard(teksMentah: string): { mcTeks: number | null; mcJenis: "mcap" | null } {
  const m = teksMentah.match(/MCap\s*:\s*\$?([\d.,]+\s*[KMB]?)/i);
  return { mcTeks: angkaUsd(m?.[1] ?? null), mcJenis: m ? "mcap" : null };
}

// ============================================================================
// 2. bukuCallTick — pengurai + penyimpanan (TANPA jaringan). Kursor per sumber di kv.
// ============================================================================
interface RowDmPantau { id: number; pada: number; dari: string | null; chat_id: string | null; msg_id: number | null; teks: string | null; ca_json: string | null }
interface RowKolAlert { id: number; pada: number; handle: string; arah: string; chain: string | null; ca: string | null; mcap_usd: number | null }

function caJsonList(s: string | null): string[] {
  if (!s) return [];
  try { const v = JSON.parse(s); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : []; } catch { return []; }
}

/** Cari manusia yang memicu kartu bot: pesan terbaru di chat yang sama, ≤90 dtk sebelumnya, bukan dari bot, yang berupa /check atau memuat CA yang sama. */
function cariTriggerManusia(chatId: string | null, sebelumPada: number, caTarget: string | null): string | null {
  if (!chatId) return null;
  const rows = getDb()
    .prepare(`SELECT dari, teks, ca_json FROM dm_pantau WHERE chat_id = ? AND pada < ? AND pada >= ? ORDER BY pada DESC LIMIT 20`)
    .all(chatId, sebelumPada, sebelumPada - 90_000) as Array<{ dari: string | null; teks: string | null; ca_json: string | null }>;
  for (const r of rows) {
    const { pengirim } = pecahDari(r.dari);
    if (!pengirim || isBotUsername(pengirim)) continue;
    const teks = r.teks ?? "";
    const cas = caJsonList(r.ca_json);
    if (isCheckCmd(teks) || (caTarget && cas.some((c) => kunciCa(null, c) === kunciCa(null, caTarget)))) return normCaller(pengirim);
  }
  return null;
}

interface CandidCall {
  sumber: string; chatId: string | null; msgId: number | null; pengirimMentah: string | null;
  caller: string; jenisCaller: "manusia" | "kol_teks" | "bot" | "wallet"; aksi: "call" | "buy" | "sell" | "thesis" | "check" | "kartu_bot";
  chain: string | null; ca: string; pada: number; mcTeks: number | null; mcJenis: string | null; labelRisiko: string | null; teks: string | null;
}

function simpanCandidat(c: CandidCall): number | null {
  const db = getDb();
  const kunci = kunciCa(c.chain, c.ca);
  if (!kunci) return null;
  const sebelumnyaDiChat = c.chatId
    ? (db.prepare(`SELECT 1 FROM buku_call WHERE chat_id IS ? AND ca = ? LIMIT 1`).get(c.chatId, kunci) as unknown) !== undefined
    // 2 Okt 2026 (profil CPU): tanpa INDEXED BY SQLite memakai autoindex (sumber, …) → memindai ±900 rb baris degentape per call baru
    : (db.prepare(`SELECT 1 FROM buku_call INDEXED BY idx_buku_call_ca WHERE ca = ? AND sumber = ? LIMIT 1`).get(kunci, c.sumber) as unknown) !== undefined;
  const sebelumnyaGlobal = (db.prepare(`SELECT 1 FROM buku_call WHERE ca = ? LIMIT 1`).get(kunci) as unknown) !== undefined;
  try {
    const r = db
      .prepare(
        `INSERT INTO buku_call (sumber, chat_id, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, label_risiko, teks)
         VALUES (@sumber, @chatId, @msgId, @pengirimMentah, @caller, @jenisCaller, @aksi, @chain, @ca, @pada, @mcTeks, @mcJenis, @pertamaDiChat, @pertamaGlobal, @labelRisiko, @teks)
         ON CONFLICT(sumber, msg_id, ca) DO NOTHING`,
      )
      .run({
        sumber: c.sumber, chatId: c.chatId, msgId: c.msgId, pengirimMentah: c.pengirimMentah,
        caller: c.caller, jenisCaller: c.jenisCaller, aksi: c.aksi, chain: c.chain, ca: kunci, pada: c.pada,
        mcTeks: c.mcTeks, mcJenis: c.mcJenis, pertamaDiChat: sebelumnyaDiChat ? 0 : 1, pertamaGlobal: sebelumnyaGlobal ? 0 : 1,
        labelRisiko: c.labelRisiko, teks: c.teks ? c.teks.slice(0, 1000) : null,
      });
    return r.changes > 0 ? Number(r.lastInsertRowid) : null;
  } catch (err) {
    logger.debug({ err: String(err), sumber: c.sumber }, "buku_call: gagal simpan");
    return null;
  }
}

/** dm_pantau → kandidat. Return [] bila format tidak dikenali (dicatat, tidak dipaksakan). */
function uraiBarisDmPantau(row: RowDmPantau): CandidCall[] {
  const { chat, pengirim } = pecahDari(row.dari);
  if (chat === CHAT_MEMEBADI || chat === "copyfomo_bot") return []; // memebadi dikecualikan; copyfomo via kol_alert
  // Grup UJI KERTAS (AWSnum, WhatsApp) TERPISAH dari sinyal utama (pemilik 23 Sep): tidak masuk buku call, jadi tidak
  // pernah memicu kartu Early/Top Tier/Conviction di grup GanCrypto. Diproses sendiri oleh belajar/ujiKertas.ts.
  if (getConfig().ujiKertas.grup.some((g) => g.chat.toLowerCase() === chat)) return [];
  const teks = row.teks ?? "";
  const pada = row.pada;
  const out: CandidCall[] = [];

  // 🐦‍🔥 PHOENIX (5 Okt 2026): grup token-mati-bangkit dicatat sebagai sumber "phoenix" — juga bila yang memposting channel itu sendiri
  // (tanpa pengirim manusia), supaya hasil call grup diukur buku-call-hasil.
  if (getConfig().phoenix.chats.some((c) => c.replace(/^@/, "").toLowerCase() === chat)) {
    for (const ca of caJsonList(row.ca_json)) {
      out.push({
        sumber: "phoenix", chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
        caller: pengirim && !isBotUsername(pengirim) ? normCaller(pengirim) : chat, jenisCaller: "manusia", aksi: "call", chain: tebakChainDariCa(ca), ca, pada,
        mcTeks: null, mcJenis: null, labelRisiko: null, teks,
      });
    }
    return out;
  }

  if (chat === "fomoleaderboardfeed") {
    const p = parseLeaderboardMsg(teks);
    if (p) {
      out.push({
        sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
        caller: p.caller, jenisCaller: "kol_teks", aksi: p.aksi, chain: p.chain, ca: p.ca, pada,
        mcTeks: p.mcTeks, mcJenis: p.mcJenis, labelRisiko: null, teks,
      });
    }
    return out;
  }

  if (chat === "ggxyztrading") {
    if (isGgxyzKartu(teks)) {
      const p = parseGgxyzKartu(teks);
      const caller = cariTriggerManusia(row.chat_id, pada, caJsonList(row.ca_json)[0] ?? null);
      for (const ca of caJsonList(row.ca_json)) {
        out.push({
          sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
          caller: caller ?? "ggxyz_production_bot", jenisCaller: caller ? "manusia" : "bot", aksi: "kartu_bot",
          chain: p.chain ?? tebakChainDariCa(ca), ca, pada, mcTeks: p.mcTeks, mcJenis: p.mcJenis, labelRisiko: p.labelRisiko, teks,
        });
      }
      return out;
    }
    const p = parseGgxyzRelay(teks);
    if (p) {
      for (const ca of caJsonList(row.ca_json)) {
        out.push({
          sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
          caller: p.caller, jenisCaller: "kol_teks", aksi: "call", chain: tebakChainDariCa(ca), ca, pada,
          mcTeks: p.mcTeks, mcJenis: p.mcJenis, labelRisiko: null, teks,
        });
      }
    }
    return out;
  }

  if (chat === "whale_ai_net") {
    if (isCheckCmd(teks)) {
      if (!pengirim || isBotUsername(pengirim)) return out;
      for (const ca of caJsonList(row.ca_json)) {
        out.push({
          sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
          caller: normCaller(pengirim), jenisCaller: "manusia", aksi: "check", chain: tebakChainDariCa(ca), ca, pada,
          mcTeks: null, mcJenis: null, labelRisiko: null, teks,
        });
      }
      return out;
    }
    if (isWhaleCard(teks)) {
      const p = parseWhaleCard(teks);
      const caller = cariTriggerManusia(row.chat_id, pada, caJsonList(row.ca_json)[0] ?? null);
      if (!caller) return out; // kartu tanpa pemicu manusia yang jelas — tidak bisa ditautkan, dilewati (bukan tebakan)
      for (const ca of caJsonList(row.ca_json)) {
        out.push({
          sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
          caller, jenisCaller: "manusia", aksi: "kartu_bot", chain: tebakChainDariCa(ca), ca, pada,
          mcTeks: p.mcTeks, mcJenis: p.mcJenis, labelRisiko: null, teks,
        });
      }
      return out;
    }
    return out;
  }

  // fomomulti / fomomultievm / topfomoalerts / chat lain: BELUM ADA CONTOH FORMAT NYATA dengan nama caller.
  // Fallback aman: manusia yang menyebut CA langsung di chat = call oleh dia. Bot yang dikenal dilewati.
  if (pengirim && !isBotUsername(pengirim) && caJsonList(row.ca_json).length > 0) {
    for (const ca of caJsonList(row.ca_json)) {
      out.push({
        sumber: chat, chatId: row.chat_id, msgId: row.msg_id, pengirimMentah: pengirim,
        caller: normCaller(pengirim), jenisCaller: "manusia", aksi: "call", chain: tebakChainDariCa(ca), ca, pada,
        mcTeks: null, mcJenis: null, labelRisiko: null, teks,
      });
    }
  }
  return out;
}

function uraiBarisKolAlert(row: RowKolAlert): CandidCall[] {
  if (!row.ca) return [];
  return [{
    sumber: "copyfomo", chatId: null, msgId: row.id, pengirimMentah: row.handle,
    caller: normCaller(row.handle), jenisCaller: "kol_teks", aksi: row.arah === "beli" ? "buy" : "sell",
    chain: row.chain, ca: row.ca, pada: row.pada, mcTeks: row.mcap_usd, mcJenis: row.mcap_usd !== null ? "mcap" : null,
    labelRisiko: null, teks: null,
  }];
}

// dt_tape (degentape, 23 Sep 2026, migrasi 112) — HANYA kind='swap' & verified=1 dihitung beli/jual; airdrop/
// kartu lain disimpan di dt_tape untuk riwayat tapi tidak masuk buku_call. caller = handle (jenis_caller
// 'wallet' — sumber di sini BUKAN teks yang diketik manusia, melainkan trade on-chain wallet yang dilacak).
interface RowDtTape {
  id: number; ts: number; chain: string; token: string | null; symbol: string | null; handle: string | null;
  wallet_chain: string | null; side: string | null; kind: string | null; verified: number | null;
  usd: number | null; price: number | null; mcap: number | null;
}
function uraiBarisDtTape(row: RowDtTape): CandidCall[] {
  if (row.kind !== "swap" || row.verified !== 1) return [];
  if (!row.token || !row.handle) return [];
  if (row.side !== "buy" && row.side !== "sell") return [];
  return [{
    sumber: "degentape", chatId: null, msgId: row.id, pengirimMentah: row.wallet_chain,
    caller: normCaller(row.handle), jenisCaller: "wallet", aksi: row.side,
    chain: row.chain, ca: row.token, pada: row.ts, mcTeks: row.mcap, mcJenis: row.mcap !== null ? "mcap" : null,
    labelRisiko: null, teks: null,
  }];
}

export interface RingkasBukuCallTick { dmDiproses: number; kolDiproses: number; dtDiproses: number; disimpan: number }

/** Job ringan (tanpa jaringan): urai baris baru dm_pantau + kol_alert + dt_tape (degentape) → buku_call. */
export async function bukuCallTick(): Promise<RingkasBukuCallTick> {
  const cfg = getConfig().bukuCall;
  if (!cfg.aktif) return { dmDiproses: 0, kolDiproses: 0, dtDiproses: 0, disimpan: 0 };
  const db = getDb();
  let disimpan = 0;

  const kursorDm = Number(kvGet("buku_call_kursor_dm") ?? "0");
  const dmRows = db.prepare(`SELECT id, pada, dari, chat_id, msg_id, teks, ca_json FROM dm_pantau WHERE id > ? ORDER BY id ASC LIMIT ?`).all(kursorDm, cfg.batch) as RowDmPantau[];
  for (const row of dmRows) {
    for (const c of uraiBarisDmPantau(row)) if (simpanCandidat(c) !== null) disimpan++;
  }
  if (dmRows.length > 0) kvSet("buku_call_kursor_dm", String(dmRows[dmRows.length - 1]!.id));

  const kursorKol = Number(kvGet("buku_call_kursor_kol") ?? "0");
  const kolRows = db.prepare(`SELECT id, pada, handle, arah, chain, ca, mcap_usd FROM kol_alert WHERE id > ? ORDER BY id ASC LIMIT ?`).all(kursorKol, cfg.batch) as RowKolAlert[];
  for (const row of kolRows) {
    for (const c of uraiBarisKolAlert(row)) if (simpanCandidat(c) !== null) disimpan++;
  }
  if (kolRows.length > 0) kvSet("buku_call_kursor_kol", String(kolRows[kolRows.length - 1]!.id));

  const kursorDt = Number(kvGet("buku_call_kursor_dt_tape") ?? "0");
  const dtRows = db.prepare(`SELECT id, ts, chain, token, symbol, handle, wallet_chain, side, kind, verified, usd, price, mcap FROM dt_tape WHERE id > ? ORDER BY id ASC LIMIT ?`).all(kursorDt, cfg.batch) as RowDtTape[];
  for (const row of dtRows) {
    for (const c of uraiBarisDtTape(row)) if (simpanCandidat(c) !== null) disimpan++;
  }
  if (dtRows.length > 0) kvSet("buku_call_kursor_dt_tape", String(dtRows[dtRows.length - 1]!.id));

  if (dmRows.length > 0 || kolRows.length > 0 || dtRows.length > 0) logger.debug({ dm: dmRows.length, kol: kolRows.length, dt: dtRows.length, disimpan }, "buku-call tick");
  return { dmDiproses: dmRows.length, kolDiproses: kolRows.length, dtDiproses: dtRows.length, disimpan };
}

// ============================================================================
// 3. bukuCallHasilTick — penilaian hasil via GMGN (kline). Dibatasi jumlah & jeda per tick.
// ============================================================================
const tunggu = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));


export interface Kandidat { id: number; chain: string; ca: string; pada: number }

/** Harga pada/sesudah `targetMs` dari lilin (candle.ts dalam DETIK): open lilin yang memuat waktu, tanpa look-ahead. */
// PERBAIKAN 23 Sep 2026 (validasi vs GeckoTerminal): dulu diambil OPEN lilin PERTAMA dengan ts ≥ target — untuk call di
// tengah menit (07:09:54) itu lilin MENIT BERIKUTNYA (07:10), jadi harga call sudah memuat lonjakan sesudah call (contoh
// nyata +33 %). Sekarang: lilin yang MEMUAT waktu itu (ts ≤ target < ts + durasi). "buka" = open (harga call, tanpa
// melihat ke depan); "tutup" = close (harga masuk pengikut di ujung menit +2). Menit tanpa transaksi → close lilin terakhir
// sebelumnya (harga tidak berubah); tidak ada sama sekali sebelumnya → open lilin pertama sesudahnya.
function hargaPada(candles: Array<{ ts: number; open: number; close: number }>, targetMs: number, mode: "buka" | "tutup" = "buka"): number | null {
  if (!candles.length) return null;
  const targetS = Math.floor(targetMs / 1000);
  let i = -1;
  for (let j = 0; j < candles.length; j++) { if (candles[j]!.ts <= targetS) i = j; else break; }
  if (i >= 0) {
    const c = candles[i]!;
    const durasi = i + 1 < candles.length ? Math.min(candles[i + 1]!.ts - c.ts, 3600) : i > 0 ? Math.min(c.ts - candles[i - 1]!.ts, 3600) : 60;
    if (targetS < c.ts + durasi) return mode === "buka" ? c.open : c.close; // lilin memuat target
    return c.close;                                                           // menit sepi: harga terakhir sebelum target
  }
  return candles[0]!.open;
}

function puncakDalam(candles: Array<{ ts: number; high: number; low: number }>, fromMs: number, toMs: number): { puncak: number | null; dasar: number | null } {
  const fromS = Math.floor(fromMs / 1000), toS = Math.floor(toMs / 1000);
  let puncak: number | null = null, dasar: number | null = null;
  for (const c of candles) {
    if (c.ts < fromS || c.ts > toS) continue;
    if (puncak === null || c.high > puncak) puncak = c.high;
    if (dasar === null || c.low < dasar) dasar = c.low;
  }
  return { puncak, dasar };
}

/** Sama seperti puncakDalam, tapi juga mengembalikan ts (detik) lilin yang membentuk puncak — dipakai untuk waktu_ke_puncak_*. */
function puncakDenganWaktu(candles: Array<{ ts: number; high: number; low: number }>, fromMs: number, toMs: number): { puncak: number | null; dasar: number | null; tsPuncak: number | null } {
  const fromS = Math.floor(fromMs / 1000), toS = Math.floor(toMs / 1000);
  let puncak: number | null = null, dasar: number | null = null, tsPuncak: number | null = null;
  for (const c of candles) {
    if (c.ts < fromS || c.ts > toS) continue;
    if (puncak === null || c.high > puncak) { puncak = c.high; tsPuncak = c.ts; }
    if (dasar === null || c.low < dasar) dasar = c.low;
  }
  return { puncak, dasar, tsPuncak };
}

/** −50% dulu sebelum 2× dalam jendela [callPadaMs, callPadaMs+jamJendela j]? Sama-sama di lilin yang sama = ambigu (null). */
function sentuhInfo(candles: Array<{ ts: number; high: number; low: number }>, hargaCall: number | null, callPadaMs: number, jamJendela: number): { sentuh2x: number; sentuhMin50Dulu: number | null } {
  if (!hargaCall) return { sentuh2x: 0, sentuhMin50Dulu: null };
  const fromS = Math.floor(callPadaMs / 1000), toS = Math.floor((callPadaMs + jamJendela * 3_600_000) / 1000);
  let tsMin50: number | null = null, ts2x: number | null = null;
  for (const c of candles) {
    if (c.ts < fromS || c.ts > toS) continue;
    if (tsMin50 === null && c.low <= hargaCall * 0.5) tsMin50 = c.ts;
    if (ts2x === null && c.high >= hargaCall * 2) ts2x = c.ts;
  }
  const sentuh2x = ts2x !== null ? 1 : 0;
  const sentuhMin50Dulu = tsMin50 === null && ts2x === null ? null : tsMin50 === null ? 0 : ts2x === null ? 1 : tsMin50 === ts2x ? null : tsMin50 < ts2x ? 1 : 0;
  return { sentuh2x, sentuhMin50Dulu };
}

export interface HasilLilin {
  hargaCall: number | null; hargaMasukPengikut: number | null;
  puncak1j: number | null; puncak6j: number | null; puncak24j: number | null; puncak72j: number | null;
  dasarSebelumPuncak24j: number | null; kelipatanPengikut24j: number | null;
  ret1j: number | null; ret6j: number | null; ret24j: number | null;
  sentuh2x24j: number; sentuhMin50Dulu: number | null; cakupan: "lengkap" | "parsial" | "tanpa_data";
  // JENDELA 7 HARI (168 j) — pemilik 23 Sep: trader profit memegang berhari-hari (24,5x 1h14j, 7,7x 6h,
  // 154x 32h); jendela 24j saja memotong runner yang baru meledak belakangan. DI SAMPING kolom 24j/72j
  // di atas, bukan menggantikannya.
  puncak7h: number | null; ret7h: number | null; kelipatanPengikut7h: number | null;
  sentuh2x7h: number; sentuhMin50Dulu7h: number | null; waktuKePuncak7hJam: number | null;
  // 5/15 MENIT (23 Sep, Space Ponyin: rata-rata pegang micin Solana ±1 mnt) — hanya bermakna dengan lilin 1 menit.
  puncak5m: number | null; puncak15m: number | null; kelipatanPengikut15m: number | null;
  // Awal pump (ms): lilin TERENDAH sesudah call sebelum sentuh 2× pertama (≤ 168 j). NULL = tidak pernah 2×.
  // Dipakai untuk mencari wallet yang beli 2–15 mnt sebelum pump (Super Smart Wallet) — lihat bukuCallWallet.ts.
  tsMulaiPump: number | null;
}

/**
 * FUNGSI MURNI (mudah diuji dengan lilin sintetis — lihat uji-buku-call.ts): dari lilin mentah + waktu call,
 * hitung semua kolom buku_call_hasil KECUALI call_id/dinilai_pada/sumber_harga/versi. `nowMs` dipisah dari
 * `Date.now()` supaya "cakupan" (lengkap/parsial/tanpa_data, tergantung umur call) bisa diuji deterministik.
 */
export function hitungHasilDariLilin(
  candles: Array<{ ts: number; open: number; high: number; low: number; close: number }>,
  callPadaMs: number,
  nowMs: number,
  opts: { nilaiSetelahJam: number; perbaruiSetelahJam: number },
): HasilLilin {
  if (candles.length === 0) {
    return {
      hargaCall: null, hargaMasukPengikut: null, puncak1j: null, puncak6j: null, puncak24j: null, puncak72j: null,
      dasarSebelumPuncak24j: null, kelipatanPengikut24j: null, ret1j: null, ret6j: null, ret24j: null,
      sentuh2x24j: 0, sentuhMin50Dulu: null, cakupan: "tanpa_data",
      puncak7h: null, ret7h: null, kelipatanPengikut7h: null, sentuh2x7h: 0, sentuhMin50Dulu7h: null, waktuKePuncak7hJam: null,
      puncak5m: null, puncak15m: null, kelipatanPengikut15m: null, tsMulaiPump: null,
    };
  }
  const hargaCall = hargaPada(candles, callPadaMs);
  const hargaMasukPengikut = hargaPada(candles, callPadaMs + 2 * 60_000, "tutup");
  const jamTersedia = (nowMs - callPadaMs) / 3_600_000;
  const p1 = puncakDalam(candles, callPadaMs, callPadaMs + 3_600_000);
  const p6 = puncakDalam(candles, callPadaMs, callPadaMs + 6 * 3_600_000);
  const p24 = puncakDalam(candles, callPadaMs, callPadaMs + 24 * 3_600_000);
  const p72 = puncakDalam(candles, callPadaMs, callPadaMs + 72 * 3_600_000);
  const p168 = puncakDenganWaktu(candles, callPadaMs, callPadaMs + 168 * 3_600_000);
  const kelipatan = (v: number | null) => (v === null || !hargaCall ? null : v / hargaCall);

  // −50% dulu sebelum 2×? Lilin PERTAMA yang low<=call*0.5 vs lilin PERTAMA yang high>=call*2.
  // Sama-sama di lilin yang sama (mis. lilin 5 mnt yang memuat kedua sentuhan) → AMBIGU (null), bukan tebakan.
  let sentuhMin50Dulu: number | null = null;
  let sentuh2x = 0;
  if (hargaCall) {
    const fromS = Math.floor(callPadaMs / 1000), toS = Math.floor((callPadaMs + 24 * 3_600_000) / 1000);
    let tsMin50: number | null = null, ts2x: number | null = null;
    for (const c of candles) {
      if (c.ts < fromS || c.ts > toS) continue;
      if (tsMin50 === null && c.low <= hargaCall * 0.5) tsMin50 = c.ts;
      if (ts2x === null && c.high >= hargaCall * 2) ts2x = c.ts;
    }
    sentuh2x = ts2x !== null ? 1 : 0;
    sentuhMin50Dulu = tsMin50 === null && ts2x === null ? null : tsMin50 === null ? 0 : ts2x === null ? 1 : tsMin50 === ts2x ? null : tsMin50 < ts2x ? 1 : 0;
  }

  const cakupan: HasilLilin["cakupan"] = jamTersedia >= opts.perbaruiSetelahJam ? "lengkap" : jamTersedia >= opts.nilaiSetelahJam ? "parsial" : "tanpa_data";
  const p1k = kelipatan(p1.puncak), p6k = kelipatan(p6.puncak), p24k = kelipatan(p24.puncak);
  const p168k = kelipatan(p168.puncak);
  const s7h = sentuhInfo(candles, hargaCall, callPadaMs, 168);
  const waktuKePuncak7hJam = p168.tsPuncak !== null ? (p168.tsPuncak * 1000 - callPadaMs) / 3_600_000 : null;
  const p5 = puncakDalam(candles, callPadaMs, callPadaMs + 5 * 60_000);
  const p15 = puncakDalam(candles, callPadaMs, callPadaMs + 15 * 60_000);
  let tsMulaiPump: number | null = null;
  if (hargaCall) {
    const fromS = Math.floor(callPadaMs / 1000), toS = Math.floor((callPadaMs + 168 * 3_600_000) / 1000);
    // lilin yang MEMUAT waktu call ikut dihitung (ts lilin ≤ call < ts+durasi) — pakai batas bawah 1 lilin sebelumnya
    const awal = candles.filter((c) => c.ts <= fromS).pop()?.ts ?? fromS;
    let ts2x: number | null = null;
    for (const c of candles) { if (c.ts < awal || c.ts > toS) continue; if (c.high >= hargaCall * 2) { ts2x = c.ts; break; } }
    if (ts2x !== null) {
      let rendah: { ts: number; low: number } | null = null;
      for (const c of candles) { if (c.ts < awal || c.ts > ts2x) continue; if (!rendah || c.low < rendah.low) rendah = { ts: c.ts, low: c.low }; }
      tsMulaiPump = rendah ? rendah.ts * 1000 : null;
    }
  }
  return {
    hargaCall, hargaMasukPengikut,
    puncak1j: p1k, puncak6j: p6k, puncak24j: p24k, puncak72j: kelipatan(p72.puncak),
    dasarSebelumPuncak24j: kelipatan(p24.dasar),
    kelipatanPengikut24j: p24.puncak !== null && hargaMasukPengikut ? p24.puncak / hargaMasukPengikut : null,
    ret1j: p1k !== null ? p1k - 1 : null, ret6j: p6k !== null ? p6k - 1 : null, ret24j: p24k !== null ? p24k - 1 : null,
    sentuh2x24j: sentuh2x, sentuhMin50Dulu, cakupan,
    puncak7h: p168k, ret7h: p168k !== null ? p168k - 1 : null,
    kelipatanPengikut7h: p168.puncak !== null && hargaMasukPengikut ? p168.puncak / hargaMasukPengikut : null,
    sentuh2x7h: s7h.sentuh2x, sentuhMin50Dulu7h: s7h.sentuhMin50Dulu, waktuKePuncak7hJam,
    puncak5m: kelipatan(p5.puncak), puncak15m: kelipatan(p15.puncak),
    kelipatanPengikut15m: p15.puncak !== null && hargaMasukPengikut ? p15.puncak / hargaMasukPengikut : null,
    tsMulaiPump,
  };
}

/** Kandidat penilaian harga (≤ 500, terbaru dulu) — diekspor untuk uji kesetaraan (src2/alat/uji-lag-event-loop.ts). */
export async function kandidatPenilaian(
  db: ReturnType<typeof getDb>, now: number, opt: { nilaiSetelahJam: number; perbaruiSetelahJam: number }, napas: () => Promise<void> = buatNapas(),
): Promise<Kandidat[]> {
  const batasNilai = now - opt.nilaiSetelahJam * 3_600_000;
  const batasPerbarui = now - opt.perbaruiSetelahJam * 3_600_000;

  // PENILAIAN BERTAHAP (pemilik 23 Sep: "call baru kenapa dinilainya 24 jam? kan sudah basi"): nilai pertama sesudah
  // `nilaiSetelahJam` (default 1 j), lalu dinilai ULANG hanya saat melewati patokan berikutnya 6 j / 24 j / 72 j — bukan tiap tick.
  // Call baru (≤ 72 j) didahulukan, tumpukan riwayat lama sesudahnya.
  const H = 3_600_000;
  const lewat = (jam: number) => `(h.dinilai_pada - bc.pada < ${jam * H} AND @now - bc.pada >= ${jam * H})`;
  // LAG EVENT LOOP (4 Okt 2026): satu kueri 10 hari = 0,75–3,3 dtk event loop berhenti tiap 5 mnt (log server). Kueri yang SAMA
  // kini dijalankan per potongan 12 jam MUNDUR dari batasNilai, napas di sela potongan, berhenti begitu 500 terkumpul. Urutan
  // ORDER BY di bawah setara `bc.pada DESC` (jenis_caller selalu ≠ 'wallet' di sini; pada ≥ batasPerbarui ⇔ pada lebih besar),
  // jadi potongan menurun yang disambung = urutan global lama, LIMIT diterapkan kumulatif. Batas bawah asli tetap di SQL.
  const stKandidat = db
    .prepare(
      `SELECT bc.id, bc.chain, bc.ca, bc.pada FROM buku_call bc
       LEFT JOIN buku_call_hasil h ON h.call_id = bc.id
       WHERE (bc.pertama_di_chat = 1
              -- 23 Sep: cukup BELI PERTAMA tiap caller per token (rapor KOL memakai itu); beli ulang & jual tidak dinilai harga
              OR (bc.aksi = 'buy' AND NOT EXISTS (SELECT 1 FROM buku_call b0 WHERE b0.ca = bc.ca AND b0.caller = bc.caller AND b0.aksi = 'buy' AND b0.pada < bc.pada)))
         -- 2 Okt 2026 (profil CPU): tanpa batas bawah kueri ini memindai 918 rb baris + subkueri berkorelasi (±10 dtk CPU tiap 5 mnt,
         -- event loop tersendat). Patokan terakhir 168 j → call > 10 hari tidak akan dinilai lagi.
         AND bc.pada >= @batasBawah AND bc.pada <= @batasNilai AND bc.chain IS NOT NULL
         AND bc.pada > @lo AND bc.pada <= @hi
         -- call jenis wallet (degentape, ±75 rb/hari) tidak pernah terjangkau LIMIT 500 → dikeluarkan dari pemindaian (indeks 164)
         AND bc.jenis_caller IN ('kol_teks', 'manusia', 'bot')
         AND (h.call_id IS NULL OR (h.cakupan != 'lengkap' AND (${lewat(6)} OR ${lewat(24)} OR ${lewat(72)} OR ${lewat(168)})))
       ORDER BY (bc.jenis_caller != 'wallet') DESC, (bc.pada >= @batasPerbarui) DESC, bc.pada DESC LIMIT @sisa`,
    );
  const batasBawah = now - 10 * 86_400_000;
  const kandidat: Kandidat[] = [];
  for (let hi = batasNilai; hi >= batasBawah && kandidat.length < 500;) {
    const lo = Math.max(hi - 12 * H, batasBawah - 1); // (lo, hi]; potongan terakhir dibatasi `pada >= batasBawah` di SQL
    for (const r of stKandidat.all({ now, batasNilai, batasPerbarui, batasBawah, lo, hi, sisa: 500 - kandidat.length }) as Kandidat[]) kandidat.push(r);
    hi = lo;
    await napas();
  }
  return kandidat;
}

export async function bukuCallHasilTick(): Promise<{ dinilai: number; panggilanGmgn: number }> {
  const cfg = getConfig().bukuCall;
  if (!cfg.aktif) return { dinilai: 0, panggilanGmgn: 0 };
  const db = getDb();
  const now = Date.now();
  const kandidat = await kandidatPenilaian(db, now, cfg);
  if (kandidat.length === 0) return { dinilai: 0, panggilanGmgn: 0 };

  const cache = new Map<string, Array<{ ts: number; open: number; high: number; low: number; close: number }>>();
  let panggilanGmgn = 0, dinilai = 0;
  const simpan = db.prepare(
    `INSERT INTO buku_call_hasil (call_id, dinilai_pada, harga_call, harga_masuk_pengikut, puncak_1j, puncak_6j, puncak_24j, puncak_72j,
       dasar_sebelum_puncak_24j, kelipatan_pengikut_24j, ret_1j, ret_6j, ret_24j, sentuh_2x_24j, sentuh_min50_dulu, cakupan, sumber_harga, versi,
       puncak_7h, ret_7h, kelipatan_pengikut_7h, sentuh_2x_7h, sentuh_min50_dulu_7h, waktu_ke_puncak_7h_jam,
       puncak_5m, puncak_15m, kelipatan_pengikut_15m, ts_mulai_pump)
     VALUES (@call_id, @dinilai_pada, @harga_call, @harga_masuk_pengikut, @puncak_1j, @puncak_6j, @puncak_24j, @puncak_72j,
       @dasar, @kelipatan_pengikut_24j, @ret_1j, @ret_6j, @ret_24j, @sentuh_2x, @sentuh_min50, @cakupan, 'gmgn-open', 1,
       @puncak_7h, @ret_7h, @kelipatan_pengikut_7h, @sentuh_2x_7h, @sentuh_min50_7h, @waktu_ke_puncak_7h_jam,
       @puncak_5m, @puncak_15m, @kelipatan_pengikut_15m, @ts_mulai_pump)
     ON CONFLICT(call_id) DO UPDATE SET dinilai_pada=excluded.dinilai_pada, harga_call=excluded.harga_call,
       harga_masuk_pengikut=excluded.harga_masuk_pengikut, puncak_1j=excluded.puncak_1j, puncak_6j=excluded.puncak_6j,
       puncak_24j=excluded.puncak_24j, puncak_72j=excluded.puncak_72j, dasar_sebelum_puncak_24j=excluded.dasar_sebelum_puncak_24j,
       kelipatan_pengikut_24j=excluded.kelipatan_pengikut_24j, ret_1j=excluded.ret_1j, ret_6j=excluded.ret_6j, ret_24j=excluded.ret_24j,
       sentuh_2x_24j=excluded.sentuh_2x_24j, sentuh_min50_dulu=excluded.sentuh_min50_dulu, cakupan=excluded.cakupan, versi=buku_call_hasil.versi+1,
       puncak_7h=excluded.puncak_7h, ret_7h=excluded.ret_7h, kelipatan_pengikut_7h=excluded.kelipatan_pengikut_7h,
       sentuh_2x_7h=excluded.sentuh_2x_7h, sentuh_min50_dulu_7h=excluded.sentuh_min50_dulu_7h, waktu_ke_puncak_7h_jam=excluded.waktu_ke_puncak_7h_jam,
       puncak_5m=excluded.puncak_5m, puncak_15m=excluded.puncak_15m, kelipatan_pengikut_15m=excluded.kelipatan_pengikut_15m,
       ts_mulai_pump=excluded.ts_mulai_pump`,
  );
  for (const k of kandidat) {
    if (panggilanGmgn >= cfg.maksCaPerTick) break;
    const chain = k.chain as Chain;
    // Kunci cache per (CA, menit call): lilin bergantung pada waktu call — call lain pada CA yang sama di jam berbeda
    // TIDAK boleh memakai jendela lilin call ini.
    const kunci = `${chain}|${k.ca}|${Math.floor(k.pada / 60_000)}`;
    let candles = cache.get(kunci);
    if (!candles) {
      // TIGA RENTANG (23 Sep 2026, perbaikan batas 100 lilin GMGN — lihat fetchKlineOpenRentang):
      //   1 m  : call−5 mnt .. +60 mnt   → harga call, harga masuk pengikut (+2 mnt), puncak 5/15 mnt   (1 halaman)
      //   15 m : +60 mnt .. +72 j         → puncak 6/24/72 j, awal pump                                  (≤ 3 halaman)
      //   1 j  : +72 j .. +168 j          → puncak 7 hari                                                 (1 halaman)
      const H1 = 3_600_000;
      const rentang: Array<[ResolusiKline, number, number]> = [
        ["1m", k.pada - 5 * 60_000, Math.min(now, k.pada + H1)],
        ["15m", k.pada + H1, Math.min(now, k.pada + 72 * H1)],
        ["1h", k.pada + 72 * H1, Math.min(now, k.pada + cfg.perbaruiSetelahJam * H1)],
      ];
      const kumpul: Array<{ ts: number; open: number; high: number; low: number; close: number }> = [];
      for (const [res, dari, sampai] of rentang) {
        if (sampai <= dari) continue;
        if (panggilanGmgn >= cfg.maksCaPerTick && kumpul.length) break;
        const c = await fetchKlineOpenRentang(chain, k.ca, res, dari, sampai);
        panggilanGmgn += jumlahHalamanKline(res, dari, sampai);
        // lilin kasar yang tumpang tindih dengan rentang halus sebelumnya dibuang (ts lilin = awal lilin)
        const batas = kumpul.length ? kumpul[kumpul.length - 1]!.ts : -Infinity;
        kumpul.push(...c.filter((x) => x.ts > batas));
        await tunggu(cfg.jedaGmgnMs);
      }
      candles = kumpul;
      cache.set(kunci, candles);
    }
    const h = hitungHasilDariLilin(candles, k.pada, now, { nilaiSetelahJam: cfg.nilaiSetelahJam, perbaruiSetelahJam: cfg.perbaruiSetelahJam });
    simpan.run({
      call_id: k.id, dinilai_pada: now, harga_call: h.hargaCall, harga_masuk_pengikut: h.hargaMasukPengikut,
      puncak_1j: h.puncak1j, puncak_6j: h.puncak6j, puncak_24j: h.puncak24j, puncak_72j: h.puncak72j,
      dasar: h.dasarSebelumPuncak24j, kelipatan_pengikut_24j: h.kelipatanPengikut24j,
      ret_1j: h.ret1j, ret_6j: h.ret6j, ret_24j: h.ret24j,
      sentuh_2x: h.sentuh2x24j, sentuh_min50: h.sentuhMin50Dulu, cakupan: h.cakupan,
      puncak_7h: h.puncak7h, ret_7h: h.ret7h, kelipatan_pengikut_7h: h.kelipatanPengikut7h,
      sentuh_2x_7h: h.sentuh2x7h, sentuh_min50_7h: h.sentuhMin50Dulu7h, waktu_ke_puncak_7h_jam: h.waktuKePuncak7hJam,
      // 5/15 mnt selalu dari lilin 1 menit (rentang pertama).
      puncak_5m: h.puncak5m, puncak_15m: h.puncak15m, kelipatan_pengikut_15m: h.kelipatanPengikut15m, ts_mulai_pump: h.tsMulaiPump,
    });
    dinilai++;
  }
  return { dinilai, panggilanGmgn };
}

// ============================================================================
// 4. Papan caller — ringkasan performa per (sumber, caller)
// ============================================================================
export interface BarisPapan {
  sumber: string; caller: string; nCall: number;
  pctPuncak24Ge2x: number | null; medianKelipatanPengikut24j: number | null; pctMin50Dulu: number | null;
  medianMcSaatCall: number | null; medianJejakGlobalMenit: number | null;
  medianTanpa3Terbaik: number | null;
  // JENDELA 7 HARI (168 j) — DI SAMPING kolom 24j di atas (perintah pemilik 23 Sep: tampilkan keduanya).
  // nCall7h bisa < nCall karena syaratnya lebih ketat (berumur ≥ 168 j, bukan ≥ 24 j).
  nCall7h: number; pctPuncak7hGe2x: number | null; medianKelipatanPengikut7h: number | null; pctMin50Dulu7h: number | null;
  medianTanpa3Terbaik7h: number | null;
}
function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}
export function papanCaller(opts: { sejakHari?: number; chain?: string; minCall?: number; horizon?: "24j" | "7h" } = {}): BarisPapan[] {
  const sejakHari = opts.sejakHari ?? 30;
  const minCall = opts.minCall ?? 5;
  const horizon = opts.horizon ?? "24j";
  const db = getDb();
  const now = Date.now();
  const batas = now - sejakHari * 86_400_000;
  // Baris diambil TANPA batas umur di SQL — kelayakan tiap metrik (24j butuh umur ≥24j, 7h butuh umur ≥168j,
  // sama pola dengan aturan lama) dinilai per baris di bawah, supaya kedua kolom bisa ditampilkan sekaligus.
  const where = ["bc.pada >= ?"];
  const params: unknown[] = [batas];
  if (opts.chain) { where.push("bc.chain = ?"); params.push(opts.chain); }
  const rows = db
    .prepare(
      `SELECT bc.sumber, bc.caller, bc.ca, bc.pada, bc.mc_teks, h.puncak_24j, h.kelipatan_pengikut_24j, h.sentuh_min50_dulu,
              h.puncak_7h, h.kelipatan_pengikut_7h, h.sentuh_min50_dulu_7h
       FROM buku_call bc LEFT JOIN buku_call_hasil h ON h.call_id = bc.id
       WHERE ${where.join(" AND ")} ORDER BY bc.caller`,
    )
    .all(...params) as Array<{
      sumber: string; caller: string; ca: string; pada: number; mc_teks: number | null;
      puncak_24j: number | null; kelipatan_pengikut_24j: number | null; sentuh_min50_dulu: number | null;
      puncak_7h: number | null; kelipatan_pengikut_7h: number | null; sentuh_min50_dulu_7h: number | null;
    }>;

  const usia24j = now - 24 * 3_600_000, usia168j = now - 168 * 3_600_000;
  const rows24j = rows.filter((r) => r.pada <= usia24j);
  const rows7h = rows.filter((r) => r.pada <= usia168j);

  const grup = new Map<string, typeof rows>();
  for (const r of rows24j) {
    const kunci = `${r.sumber}|${r.caller}`;
    const arr = grup.get(kunci) ?? [];
    arr.push(r);
    grup.set(kunci, arr);
  }
  const grup7h = new Map<string, typeof rows>();
  for (const r of rows7h) {
    const kunci = `${r.sumber}|${r.caller}`;
    const arr = grup7h.get(kunci) ?? [];
    arr.push(r);
    grup7h.set(kunci, arr);
  }
  // Jejak global: waktu call pertama global per CA (dari seluruh buku_call, tidak difilter sejakHari/chain)
  const dulu = new Map<string, number>();
  for (const r of db.prepare(`SELECT ca, MIN(pada) p FROM buku_call GROUP BY ca`).all() as Array<{ ca: string; p: number }>) dulu.set(r.ca, r.p);

  const out: BarisPapan[] = [];
  for (const [kunci, arr] of grup) {
    const [sumber, caller] = kunci.split("|") as [string, string];
    const caUnik = new Set(arr.map((r) => r.ca));
    if (caUnik.size < minCall) continue;
    const kelipatans = arr.map((r) => r.kelipatan_pengikut_24j).filter((x): x is number => x !== null);
    const puncaks = arr.map((r) => r.puncak_24j).filter((x): x is number => x !== null);
    const min50 = arr.map((r) => r.sentuh_min50_dulu).filter((x): x is number => x !== null);
    const mcs = arr.map((r) => r.mc_teks).filter((x): x is number => x !== null);
    const jejak = arr.map((r) => { const g = dulu.get(r.ca); return g !== undefined ? (r.pada - g) / 60_000 : null; }).filter((x): x is number => x !== null);
    const urutTerbaik = [...kelipatans].sort((a, b) => b - a);
    const tanpa3 = urutTerbaik.slice(3);

    const arr7h = grup7h.get(kunci) ?? [];
    const caUnik7h = new Set(arr7h.map((r) => r.ca));
    const kelipatans7h = arr7h.map((r) => r.kelipatan_pengikut_7h).filter((x): x is number => x !== null);
    const puncaks7h = arr7h.map((r) => r.puncak_7h).filter((x): x is number => x !== null);
    const min507h = arr7h.map((r) => r.sentuh_min50_dulu_7h).filter((x): x is number => x !== null);
    const urutTerbaik7h = [...kelipatans7h].sort((a, b) => b - a);
    const tanpa37h = urutTerbaik7h.slice(3);

    out.push({
      sumber, caller, nCall: caUnik.size,
      pctPuncak24Ge2x: puncaks.length ? (puncaks.filter((v) => v >= 2).length / puncaks.length) * 100 : null,
      medianKelipatanPengikut24j: median(kelipatans),
      pctMin50Dulu: min50.length ? (min50.filter((v) => v === 1).length / min50.length) * 100 : null,
      medianMcSaatCall: median(mcs),
      medianJejakGlobalMenit: median(jejak),
      medianTanpa3Terbaik: median(tanpa3),
      nCall7h: caUnik7h.size,
      pctPuncak7hGe2x: puncaks7h.length ? (puncaks7h.filter((v) => v >= 2).length / puncaks7h.length) * 100 : null,
      medianKelipatanPengikut7h: median(kelipatans7h),
      pctMin50Dulu7h: min507h.length ? (min507h.filter((v) => v === 1).length / min507h.length) * 100 : null,
      medianTanpa3Terbaik7h: median(tanpa37h),
    });
  }
  const kunciUrut = (b: BarisPapan) => (horizon === "7h" ? b.medianKelipatanPengikut7h : b.medianKelipatanPengikut24j);
  return out.sort((a, b) => (kunciUrut(b) ?? -1) - (kunciUrut(a) ?? -1));
}

export function rincianCaller(caller: string, opts: { sejakHari?: number } = {}): Array<{ sumber: string; ca: string; aksi: string; pada: number; puncak24j: number | null; kelipatanPengikut24j: number | null; cakupan: string | null; puncak7h: number | null; kelipatanPengikut7h: number | null }> {
  const db = getDb();
  const batas = Date.now() - (opts.sejakHari ?? 60) * 86_400_000;
  const rows = db
    .prepare(
      `SELECT bc.sumber, bc.ca, bc.aksi, bc.pada, h.puncak_24j, h.kelipatan_pengikut_24j, h.cakupan, h.puncak_7h, h.kelipatan_pengikut_7h
       FROM buku_call bc LEFT JOIN buku_call_hasil h ON h.call_id = bc.id
       WHERE bc.caller = ? AND bc.pada >= ? ORDER BY bc.pada DESC LIMIT 100`,
    )
    .all(normCaller(caller), batas) as Array<{ sumber: string; ca: string; aksi: string; pada: number; puncak_24j: number | null; kelipatan_pengikut_24j: number | null; cakupan: string | null; puncak_7h: number | null; kelipatan_pengikut_7h: number | null }>;
  // camelCase untuk pemanggil (Telegram/CLI)
  return rows.map((r) => ({ sumber: r.sumber, ca: r.ca, aksi: r.aksi, pada: r.pada, puncak24j: r.puncak_24j, kelipatanPengikut24j: r.kelipatan_pengikut_24j, cakupan: r.cakupan, puncak7h: r.puncak_7h, kelipatanPengikut7h: r.kelipatan_pengikut_7h }));
}
