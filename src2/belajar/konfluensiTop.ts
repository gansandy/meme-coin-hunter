// 🤝 KONFLUENSI TOP TRADER (5 Okt 2026, boss: "aku perlu daftar konfluensi jika ada top trader yang beli … harus di pin di group di atas,
// dikasih list di group khusus … misal frankdegod dan siapa beli token. buatkan group 1 lagi di sinyal terbaru … ini penting").
// Top trader = trader inti ★ (kv trader_inti) ∪ konfluensiTop.tambahan (pantauan boss, mis. rodotfun, cryptojuggler3). Sumber = alert
// copyfomo tersimpan (kol_alert) — SEMUA chain, termasuk yang belum didukung (Ethereum dsb., chain dari teks alert). Konfluensi = ≥ minTrader
// top trader berbeda beli CA yang sama dalam jamJendela. Tampil di: pesan TER-PIN di topik konfluensiTop (diedit saat berubah), kartu
// notifikasi saat konfluensi baru / top trader bertambah, endpoint /api/v2/konfluensi-top (tab "🤝 Top Trader" dashboard). Hanya data.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSetJson } from "../db/database.js";
import { notifyPipa } from "../events.js";
import { diblokirDiChain } from "./blokirChain.js";
import { gerbangBeli, tandaiKartu } from "./gerbangBeli.js";
import { logger } from "../util/logger.js";
import { REF_GMGN, slugGmgn } from "../util/gmgnTautan.js";
import { infoJualAlert, sisaBagKol } from "./conviction.js";
import { chainDariTeksAlert } from "./chainLain.js";

export interface PembeliTop { handle: string; inti: boolean; pertama: number; usd: number; mc: number | null; sisa: number | null; jual: boolean }
export interface KonfluensiTop {
  ca: string; chain: string | null; chainTeks: string | null; sym: string | null;
  pertama: number; terakhir: number; pembeli: PembeliTop[]; mcAwal: number | null; mcKini: number | null; ubahPct: number | null;
}
interface BarisAlert { pada: number; handle: string; arah: string; symbol: string | null; chain: string | null; ca: string; size_usd: number | null; mcap_usd: number | null; teks: string | null; tape?: boolean }

/** Top trader: trader inti ∪ tambahan (huruf kecil). */
export function setTopTrader(inti: string[], tambahan: string[]): Set<string> {
  return new Set([...inti, ...tambahan].map((h) => h.replace(/^@/, "").toLowerCase()).filter(Boolean));
}

/** FUNGSI MURNI: alert (urut waktu) → daftar konfluensi top trader. `mcKini(chain, ca)` mengisi MC sekarang bila diketahui. */
export function susunKonfluensiTop(alert: BarisAlert[], top: { has(handleKecil: string): boolean }, inti: Set<string>, minTrader: number, mcKini: (chain: string | null, ca: string) => number | null = () => null): KonfluensiTop[] {
  const per = new Map<string, BarisAlert[]>();
  for (const a of alert) {
    if (!a.ca || !top.has(a.handle.toLowerCase()) || diblokirDiChain(a.handle, a.chain)) continue; // 13 Okt 2026: rugi di chain ini
    const k = a.ca.startsWith("0x") ? a.ca.toLowerCase() : a.ca;
    (per.get(k) ?? per.set(k, []).get(k)!).push(a);
  }
  const out: KonfluensiTop[] = [];
  for (const [ca, rows] of per) {
    const beli = rows.filter((r) => r.arah === "beli" || r.arah === "buy");
    const pembeliMap = new Map<string, PembeliTop>();
    for (const r of beli) {
      const h = r.handle.toLowerCase();
      const p = pembeliMap.get(h);
      // tape RH (rh_tape) mengulang baris posisi tiap ±50 mnt → hanya beli PERTAMA dihitung, tidak dijumlah
      if (p) { if (!r.tape) p.usd += r.size_usd ?? 0; }
      else pembeliMap.set(h, { handle: r.handle, inti: inti.has(h), pertama: r.pada, usd: r.size_usd ?? 0, mc: r.mcap_usd, sisa: 1, jual: false });
    }
    if (pembeliMap.size < minTrader) continue;
    const sisa = sisaBagKol(rows.filter((r) => (r.arah === "jual" || r.arah === "sell") && !r.tape).map((r) => ({ handle: r.handle, pada: r.pada, porsi: infoJualAlert(r.teks).porsi })));
    for (const [h, p] of pembeliMap) if (sisa.has(h)) { p.jual = true; p.sisa = sisa.get(h) ?? null; }
    for (const r of rows) if (r.tape && (r.arah === "jual" || r.arah === "sell")) { const p = pembeliMap.get(r.handle.toLowerCase()); if (p && !sisa.has(r.handle.toLowerCase())) { p.jual = true; p.sisa = null; } }
    const pembeli = [...pembeliMap.values()].sort((a, b) => a.pertama - b.pertama);
    const pertamaRow = beli[0]!;
    const chain = rows.find((r) => r.chain)?.chain ?? null;
    const chainTeks = chain ?? chainDariTeksAlert(rows.find((r) => r.teks)?.teks ?? "") ?? null;
    const mcAwal = pembeli.find((p) => p.mc)?.mc ?? null; // 13 Okt 2026: baris tape pertama sering tanpa MC → "First buy MC ?"
    const kini = mcKini(chain, ca);
    out.push({ ca, chain, chainTeks, sym: [...rows].reverse().find((r) => r.symbol)?.symbol ?? null, pertama: pertamaRow.pada, terakhir: pembeli[pembeli.length - 1]!.pertama, pembeli,
      mcAwal, mcKini: kini, ubahPct: mcAwal && kini ? (kini / mcAwal - 1) * 100 : null });
  }
  // 7 Okt 2026 (boss: "yang terbaru kenapa tidak di atas? membingungkan"): TERBARU di atas; jumlah trader hanya pemecah seri
  return out.sort((a, b) => b.terakhir - a.terakhir || b.pembeli.length - a.pembeli.length);
}

/** Hitung dari DB (alert jamJendela terakhir; MC kini dari tabel tokens bila chain dikenal). `o.semuaKol` (5 Okt 2026, API luar): semua
 *  KOL copyfomo dihitung, bukan hanya top trader; `o.jam` / `o.minTrader` menimpa config. */
export function hitungKonfluensiTop(db: Database.Database = getDb(), now = Date.now(), o: { semuaKol?: boolean; jam?: number; minTrader?: number } = {}): { daftar: KonfluensiTop[]; topTrader: string[]; jam: number; minTrader: number } {
  const cfg = getConfig().konfluensiTop;
  const jam = o.jam ?? cfg.jamJendela, minTrader = o.minTrader ?? cfg.minTrader;
  const inti = kvGetJson<string[]>("trader_inti", []);
  const top = setTopTrader(inti, cfg.tambahan), setInti = new Set(inti.map((h) => h.toLowerCase()));
  const alert = db.prepare("SELECT pada, handle, arah, symbol, chain, ca, size_usd, mcap_usd, teks FROM kol_alert WHERE pada > ? AND ca IS NOT NULL ORDER BY pada").all(now - jam * 3_600_000) as BarisAlert[];
  // 11 Okt 2026 (boss: "Lord arbiter dan soby beli token yang sama kenapa tidak terlihat di confluence?"): copyfomo berhenti mengirim
  // alert lordarbiter sejak 8 Okt, padahal tape Fomo Robinhood (rh_tape, wallet + tx) mencatat keduanya beli CLAUSCAT/PAPER/LOAN →
  // beli & jual dari tape ikut dihitung (bertanda tape; alert copyfomo tetap diutamakan untuk ukuran & sisa bag).
  let tape: BarisAlert[] = [];
  try {
    tape = (db.prepare("SELECT ts_ms pada, handle, side, symbol, chain, token ca, usd size_usd, mcap mcap_usd FROM rh_tape WHERE ts_ms > ? AND handle IS NOT NULL AND token IS NOT NULL").all(now - jam * 3_600_000) as Array<BarisAlert & { side: string }>)
      .filter((t) => /^0x[0-9a-fA-F]{40}$/.test(t.ca) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t.ca)).map((t) => ({ ...t, arah: t.side === "sell" ? "jual" : "beli", chain: t.chain || "robinhood", teks: null, tape: true }));
  } catch { /* tabel rh_tape opsional (uji) */ }
  // 12 Okt 2026 (boss: "ini keduanya scam kamu ga cek?" — YIELD 21 / CLOUDPAD 3 top trader): tape RH TIDAK bisa dipercaya per trader —
  // satu tx CLAUSCAT tercatat atas 25 handle berbeda, YIELD 49 handle dalam 22 mnt tanpa pembayaran dari wallet mereka, dan copyfomo
  // tidak mengirim alert untuk keduanya. Tape DIMATIKAN di konfluensi (konfluensiTop.pakaiTape=false); hanya alert copyfomo.
  if (!getConfig().konfluensiTop.pakaiTape) tape = [];
  // 12 Okt 2026 (boss: "Lucia ini scam"): beli tape LUCIA SAH on-chain (relayer Fomo yang sama dengan beli asli soby ORBIO), tetapi polanya
  // KAWANAN FOMO: 50 handle beli $100–200 dalam 11 mnt (YIELD 49 handle / 22 mnt) tanpa satu pun alert copyfomo. Aturan: (1) beli tape
  // < $450 tidak dihitung (sama dengan batas alert F/F4); (2) CA dengan ≥ 10 handle tape dalam 15 mnt dan median beli < $300 = kawanan →
  // seluruh baris tape CA itu dibuang.
  {
    const perCa = new Map<string, BarisAlert[]>();
    for (const t of tape) if (t.arah === "beli") { const k = t.ca.toLowerCase(); (perCa.get(k) ?? perCa.set(k, []).get(k)!).push(t); }
    const kawanan = new Set<string>();
    for (const [k, rs] of perCa) {
      rs.sort((x, y) => x.pada - y.pada);
      for (let i = 0, j = 0; j < rs.length; j++) {
        while (rs[j]!.pada - rs[i]!.pada > 15 * 60_000) i++;
        const jendela = rs.slice(i, j + 1);
        if (new Set(jendela.map((r) => r.handle.toLowerCase())).size >= 10) {
          const u = jendela.map((r) => r.size_usd ?? 0).sort((x, y) => x - y);
          if (u[Math.floor(u.length / 2)]! < 300) { kawanan.add(k); break; }
        }
      }
    }
    tape = tape.filter((t) => !kawanan.has(t.ca.toLowerCase())); // 12 Okt 2026 (boss: "kembalikan"): batas $450 dicabut
  }
  if (tape.length) alert.push(...tape), alert.sort((a, b) => a.pada - b.pada || (a.tape ? 1 : 0) - (b.tape ? 1 : 0));
  const stTok = db.prepare("SELECT mcap_usd FROM tokens WHERE chain = ? AND address = ?");
  const mcKini = (chain: string | null, ca: string): number | null => {
    if (!chain) return null;
    const r = (stTok.get(chain, ca) ?? stTok.get(chain, ca.toLowerCase())) as { mcap_usd: number | null } | undefined;
    return r?.mcap_usd && r.mcap_usd > 0 ? r.mcap_usd : null;
  };
  return { daftar: susunKonfluensiTop(alert, o.semuaKol ? { has: () => true } : top, setInti, minTrader, mcKini), topTrader: [...top].sort(), jam, minTrader };
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usdK = (x: number | null | undefined): string => x === null || x === undefined || !Number.isFinite(x) || x <= 0 ? "?" : x >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(2)}M` : x >= 1e3 ? `$${(x / 1e3).toFixed(1)}K` : `$${Math.round(x)}`;
const jamWib = (t: number): string => new Date(t + 7 * 3_600_000).toISOString().slice(11, 16).replace(":", ".");
const tautan = (k: KonfluensiTop): string => {
  const gm = k.chain ? slugGmgn(k.chain) : k.chainTeks === "ethereum" ? "eth" : null;
  return gm ? `https://gmgn.ai/${gm}/token/${REF_GMGN}_${k.ca}` : `https://dexscreener.com/${(k.chainTeks ?? "").replace(/\s+/g, "")}/${k.ca}`;
};
const barisPembeli = (p: PembeliTop): string => `${esc(p.handle)}${p.inti ? "★" : ""} ${jamWib(p.pertama)} ${usdK(p.usd)}${p.mc ? ` @${usdK(p.mc)}` : ""}${p.jual ? (p.sisa !== null && p.sisa <= 0.02 ? " 🔴keluar" : ` 🟠jual${p.sisa !== null ? ` sisa ${Math.round(p.sisa * 100)}%` : ""}`) : ""}`;

/** FUNGSI MURNI: pesan TER-PIN (≤ 3900 huruf). */
export function susunDaftarPin(daftar: KonfluensiTop[], o: { now: number; jam: number; minTrader: number; nTop: number }): string {
  const kepala = [`📌 <b>KONFLUENSI TOP TRADER · ${o.jam} jam</b> — diperbarui ${jamWib(o.now)} WIB`, `${o.nTop} top trader (★ inti + pantauan boss) · ≥ ${o.minTrader} trader beli CA yang sama · yang TERBARU di atas`, ""];
  if (!daftar.length) return [...kepala, "Belum ada konfluensi dalam jendela ini."].join("\n");
  const baris: string[] = [];
  let i = 0, terpakai = kepala.join("\n").length + 80;
  for (const k of daftar) {
    i++;
    const blok = [
      `${i}. <b>$${esc(String(k.sym ?? "?").toUpperCase())}</b> · ${esc(String(k.chainTeks ?? k.chain ?? "?").toUpperCase())} · ${k.pembeli.length} trader · MC ${usdK(k.mcAwal)} → ${usdK(k.mcKini)}${k.ubahPct !== null ? ` (${k.ubahPct >= 0 ? "+" : ""}${Math.round(k.ubahPct)}%)` : ""}`,
      `   ${k.pembeli.map(barisPembeli).join(" · ")}`,
      `   <code>${k.ca}</code>`,
    ].join("\n");
    if (terpakai + blok.length > 3900) { baris.push(`… +${daftar.length - i + 1} token lain — lihat tab 🤝 Top Trader di dashboard`); break; }
    baris.push(blok); terpakai += blok.length + 1;
  }
  return [...kepala, ...baris, "", "<i>DATA, bukan saran beli.</i>"].join("\n");
}

/** FUNGSI MURNI: kartu notifikasi (konfluensi baru / top trader bertambah). */
export function susunKartuKonfluensiTop(k: KonfluensiTop, nLama: number): string {
  return [
    `🤝 <b>KONFLUENSI TOP TRADER · $${esc(String(k.sym ?? "?").toUpperCase())}</b> · ${esc(String(k.chainTeks ?? k.chain ?? "?").toUpperCase())} — ${nLama ? `${nLama} → ${k.pembeli.length}` : k.pembeli.length} top trader`,
    ...k.pembeli.map((p) => `• ${barisPembeli(p)}`),
    `MC beli pertama ${usdK(k.mcAwal)}${k.mcKini ? ` → kini ${usdK(k.mcKini)}${k.ubahPct !== null ? ` (${k.ubahPct >= 0 ? "+" : ""}${Math.round(k.ubahPct)}%)` : ""}` : ""}`,
    `<code>${k.ca}</code>`,
    tautan(k),
    "<i>DATA, bukan saran beli.</i>",
  ].join("\n");
}

export interface PengirimPin {
  kirimPin: (chatId: number, threadId: number, html: string) => Promise<number | null>;
  edit: (chatId: number, msgId: number, html: string) => Promise<"ok" | "sama" | "gagal">;
}
/** Job `konfluensi-top` (60 dtk): kartu saat konfluensi baru / trader bertambah + pesan ter-pin di topik diperbarui. */
export async function konfluensiTopTick(p: PengirimPin | null, now = Date.now()): Promise<{ kartu: number; pin: string }> {
  const cfg = getConfig().konfluensiTop;
  if (!cfg.aktif) return { kartu: 0, pin: "mati" };
  const db = getDb();
  const h = hitungKonfluensiTop(db, now);
  // kartu: hanya perubahan sesudah job pertama kali jalan (status awal diisi tanpa kirim)
  const KUNCI = "konfluensi_top_status";
  const awal = kvGet(KUNCI) === null;
  const status = kvGetJson<Record<string, number>>(KUNCI, {});
  let kartu = 0;
  for (const k of h.daftar) {
    const lama = status[k.ca] ?? 0;
    if (!awal && k.pembeli.length > lama) {
      const gb = k.chain ? await gerbangBeli({ chain: k.chain, ca: k.ca }, now) : null; // 13 Okt 2026: satu gerbang beli (honeypot RH)
      const kartuTeks = susunKartuKonfluensiTop(k, lama);
      notifyPipa(cfg.topik, gb ? tandaiKartu(kartuTeks, gb) : kartuTeks); kartu++;
    }
    status[k.ca] = Math.max(lama, k.pembeli.length);
  }
  const ada = new Set(h.daftar.map((k) => k.ca));
  kvSetJson(KUNCI, Object.fromEntries(Object.entries(status).filter(([ca]) => ada.has(ca))));
  // pesan ter-pin di topik (perlu thread topik & bot admin dengan hak pin)
  let pin = "tanpa-topik";
  const g = getConfig().telegram.grupPipa;
  const thread = (g.topik as Record<string, number>)[cfg.topik] ?? 0;
  if (p && g.chatId && thread) {
    const teks = susunDaftarPin(h.daftar, { now, jam: h.jam, minTrader: h.minTrader, nTop: h.topTrader.length });
    const isi = teks.replace(/ — diperbarui \d\d\.\d\d WIB/, "");
    const st = kvGetJson<{ chatId: number; thread: number; msgId: number; isi: string; pada: number } | null>("konfluensi_top_pin", null);
    if (st && st.chatId === g.chatId && st.thread === thread && st.isi === isi) pin = "sama";
    else if (st && st.chatId === g.chatId && st.thread === thread && now - st.pada < cfg.editJedaDetik * 1000) pin = "tunggu-jeda";
    else {
      const r = st && st.chatId === g.chatId && st.thread === thread ? await p.edit(g.chatId, st.msgId, teks) : "gagal";
      if (r === "ok" || r === "sama") { kvSetJson("konfluensi_top_pin", { ...st!, isi, pada: now }); pin = "diedit"; }
      else {
        const id = await p.kirimPin(g.chatId, thread, teks);
        if (id) { kvSetJson("konfluensi_top_pin", { chatId: g.chatId, thread, msgId: id, isi, pada: now }); pin = "baru-dipin"; }
        else pin = "gagal-kirim";
      }
    }
  }
  if (kartu || pin === "baru-dipin" || pin === "gagal-kirim") logger.info({ kartu, pin, n: h.daftar.length }, "konfluensi top trader");
  return { kartu, pin };
}
