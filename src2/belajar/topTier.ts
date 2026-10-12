// TOPIK 🏆 TOP TIER TRADER (23 Sep 2026, pemilik: "trader inti dan bagus kemenangannya dimasukkan ke sini semua call-nya").
// Setiap BELI PERTAMA (per trader × chain × token) dari trader top tier di copyfomo / fomoleaderboardfeed / degentape
// (semuanya sudah masuk buku_call) → saringan pertama yang sama dengan Conviction → kartu ke topik topTier.
// Top tier = kv trader_inti ∪ config conviction.kolBagus ∪ config topTier.tambahan ∪ rapor KOL berlabel "bagus".
// Token yang ditolak saringan tidak dikirim (hanya dihitung, sama seperti Conviction).
// 3 Okt 2026 (boss: "top tier trader itu wallet bagus kalo beli yang dikirim ke sana"): hanya beli trader yang WALLET-nya BAGUS di chain
// token itu (penilaiWalletTelegram.rosterBagus: vonis UNTUNG NILAI-POSISI-1 per chain, atau pilihan boss; handle lewat fomo_wallet
// "dipercaya", degentape lewat wallet_chain baris itu) atau topTier.tambahan (pilihan pemilik). Kelas A / inti = keterangan statistik. Trader daftar lama tanpa wallet roster TIDAK memanggil GMGN — dihitung kv toptier_bukan_roster_<tgl>.
// Kartu: kategori & sumber wallet, $ beli, MC beli → kini (floating), identitas (kelas/inti/X/Fomo), posisi GMGN, wallet bagus lain, KOL
// lain hanya yang dikenal. Sesudah kirim: anti-dobel dengan kartu ⭐ (tandaiTopTier) + 🔔 UPDATE TRADER (conviction_aktif topik topTier).
// daftarTopTier() TIDAK diubah (gerbang degentape ⚡ EARLY bergantung padanya).
import { getDb, kvGet, kvSet, kvGetJson, kvSetJson } from "../db/database.js";
import { getConfig } from "../config.js";
import { notifyPipa } from "../events.js";
import { diblokirDiChain } from "./blokirChain.js";
import { cekHoneypotEvm, sisipHoneypot } from "./honeypotRh.js";
import { denganTautan } from "../pipa/kartu.js";
import { saring, teksStatusSaringan, type AktifConviction, type HasilSaringan } from "./conviction.js";
import { bacaRaporKol } from "./kolRapor.js";
import { logger } from "../util/logger.js";
import { ambilPosisi, teksPosisi, ukuranBeliUsd } from "./posisiKol.js";
import {
  bagianProfil, bandingkanMc, floatingPct, handleKeRoster, ikonStatus, labelSumberRoster, labelVonis, mcTeks, muatKonteks, normDompet, pctTeks, pendekW, posisiWalletBagus, profilHandle, rosterBagus,
  sudahTopTier, suplaiDari, tambahDariBot, tandaiTopTier, teksIdentitas, teksPosisiWallet, urutPosisi, usdId, vonisHandle,
  type AnggotaBagus, type PosisiWallet, type ProfilHandle, type VonisHandle,
} from "./penilaiWalletTelegram.js";
import { peringatanBahayaKartu } from "./dompetBahaya.js";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const k$ = (v: number | null | undefined) => (v === null || v === undefined ? "?" : v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : `${Math.round(v / 1e3)}k`);

/** Daftar top tier (huruf kecil) beserta alasan masuknya. */
export function daftarTopTier(): Map<string, string> {
  const cfg = getConfig();
  const m = new Map<string, string>();
  for (const h of kvGetJson<string[]>("trader_inti", [])) m.set(h.toLowerCase(), "trader inti");
  for (const h of cfg.conviction.kolBagus) m.set(h.toLowerCase(), "KOL terbukti (backtest)");
  for (const h of cfg.topTier.tambahan) m.set(h.toLowerCase(), "pilihan pemilik");
  if (cfg.topTier.pakaiRaporBagus) for (const [h, r] of Object.entries(bacaRaporKol())) if (r.label === "bagus" && !m.has(h)) m.set(h, "rapor ⭐bagus");
  for (const h of cfg.topTier.keluarkan) m.delete(h.toLowerCase());
  return m;
}

interface Baris { id: number; sumber: string; msg_id: number | null; caller: string; chain: string; ca: string; pada: number; mc_teks: number | null; teks: string | null }

export interface DataKartuTopTier {
  sym: string; chain: string; ca: string; mcKini: number | null; umurMenit: number | null; newPair: boolean;
  handle: string; wallet: AnggotaBagus | null; pilihanPemilik: boolean; /** 7 Okt 2026: trader inti ★ tanpa wallet ternilai */ traderInti?: boolean; usdBeli: number | null; mcBeli: number | null; menitLalu: number; sumber: string;
  vonis: VonisHandle; profil: ProfilHandle | null; gmgn: PosisiWallet | null;
  /** takTerbaca/tradersGagal (3 Okt 2026): bagian saringan tak terbaca & galat top trader GMGN — "belum diketahui", bukan "tidak ada"; galat = saringan melempar */
  saringan: { dijalankan: boolean; label: string[]; takTerbaca?: string[]; tradersGagal?: string | null; galat?: string | null }; batasSelisihPct: number;
  lainDompet: PosisiWallet[]; kolLainBaris: string[]; nKolLainTakDikenal: number; thesis: string[];
  /** 3 Okt 2026: baris "⛔ WALLET RUGGER (daftar boss) ada di token ini — …" (dompetBahaya) — tepat sesudah judul; absen/null = tidak ada */
  peringatanBahaya?: string | null;
}

/** FUNGSI MURNI — kartu 🏆 TOP TIER satu beli pertama wallet bagus (diuji alat/uji-top-tier-roster.ts). */
export function susunKartuTopTier(d: DataKartuTopTier): string {
  const umur = d.umurMenit != null ? ` · umur ${d.umurMenit < 120 ? `${Math.round(d.umurMenit)} mnt` : `${(d.umurMenit / 60).toFixed(1).replace(".", ",")} j`}` : "";
  const w = d.wallet;
  const fl = floatingPct(d.mcBeli, d.mcKini);
  const asalW = w ? `${w.kategori ? `${w.kategori} ` : ""}(${labelSumberRoster(w.sumber)} · wallet ${pendekW(w.wallet)})` : d.traderInti ? "★ TRADER INTI (wallet belum dinilai)" : "📌 (pilihan pemilik, wallet belum dikenal)";
  // kualitas per chain = penilaian wallet itu (NILAI-POSISI-1); lolos lewat pengecualian pemilik ditulis terang
  const kualitas = w?.penilaian ? w.penilaian.label : w ? `❔ belum dinilai di ${d.chain}` : labelVonis(d.vonis);
  const lewat = w?.alasanBagus?.startsWith("pilihan boss") ? ` · lolos sebagai ${w.alasanBagus}` : "";
  // wallet yang lolos lewat pengecualian pemilik dan vonisnya BUKAN untung (mis. RUGI) tidak boleh berjudul "WALLET BAGUS"
  const judulW = w ? (lewat && !w.penilaian?.bagus ? "PILIHAN BOSS" : "WALLET BAGUS") : "PILIHAN PEMILIK";
  const baris = [
    `🏆 <b>TOP TIER · ${judulW} · $${esc(d.sym)}</b> · ${d.chain.toUpperCase()} · MC ${k$(d.mcKini)}${umur}${d.newPair ? " · NEW PAIR" : ""}`,
    ...(d.peringatanBahaya ? [d.peringatanBahaya] : []),
    `🟢 <b>${esc(d.handle)}</b> ${asalW} BELI PERTAMA${d.usdBeli !== null ? ` <b>${usdId(d.usdBeli)}</b>` : ""}${d.mcBeli ? ` di MC ${k$(d.mcBeli)}` : ""} · ${d.menitLalu} mnt lalu · via ${esc(d.sumber)}${fl !== null ? ` · floating ${pctTeks(fl)}` : ""}`,
    `   kualitas ${d.chain}: ${esc(kualitas)}${lewat ? esc(lewat) : ""}`,
    `   identitas: ${[...(d.vonis.keterangan ?? []).map(esc), ...bagianProfil(d.profil)].join(" · ") || "tanpa keterangan lain"}`,
  ];
  if (d.gmgn) {
    const g = d.gmgn, beda = bandingkanMc(d.mcBeli, g.mcMasuk, d.batasSelisihPct);
    baris.push(`   GMGN: ${[g.mcMasuk !== null ? `masuk MC ${mcTeks(g.mcMasuk)}` : null, g.floatingPct !== null ? `floating ${pctTeks(g.floatingPct)}` : null, ikonStatus(g.status)].filter(Boolean).join(" · ")}${beda ? `   [${beda}]` : ""}`);
  } else if (w && d.saringan.dijalankan) baris.push(d.saringan.tradersGagal ? `   GMGN: ❔ belum diketahui (top trader GMGN gagal: ${esc(d.saringan.tradersGagal)})` : "   GMGN: wallet tak di top 100");
  baris.push(d.saringan.dijalankan ? teksStatusSaringan({ lolos: true, label: d.saringan.label, takTerbaca: d.saringan.takTerbaca })
    : `❔ saringan tidak dijalankan${d.saringan.galat ? ` (gagal: ${esc(d.saringan.galat)})` : ""}`);
  if (d.lainDompet.length) {
    baris.push(`⭐ wallet bagus lain di token ini: ${d.lainDompet.length}`);
    for (const p of d.lainDompet.slice(0, 5)) baris.push(`   ${teksPosisiWallet(p)}`);
  }
  if (d.kolLainBaris.length || d.nKolLainTakDikenal) {
    baris.push("<b>KOL lain di token ini (3 hari):</b>", ...d.kolLainBaris);
    if (d.nKolLainTakDikenal) baris.push(`❓ ${d.nKolLainTakDikenal} lainnya belum terbukti di ${d.chain} (belum dinilai / bukan wallet bagus)`);
  }
  if (d.thesis.length) baris.push(`📝 thesis: ${d.thesis.join(" | ")}`);
  baris.push(`<code>${d.ca}</code>`);
  return baris.join("\n");
}

type SaringFn = (chain: string, ca: string, nowMs: number) => Promise<HasilSaringan>;

/** Job top-tier (10 dtk). `deps.saring` = DI untuk uji (registerJob memanggil tanpa argumen). */
// Baris buku_call baru sesudah kursor (diekspor untuk uji EXPLAIN, src2/alat/uji-lag-event-loop.ts).
// `+sumber` (4 Okt 2026, lag event loop): tanpa "+" perencana memakai idx_buku_call_sumber → memindai SEMUA baris tiga
// sumber itu (ratusan ribu) lalu mengurutkan ulang, tiap 10 dtk (0,1 dtk hangat, 1,7–2,8 dtk dingin). Dengan "+" kursor id
// memakai rowid (id > ?) dan berhenti di LIMIT — hasil sama (diukur 138 ms → 1 ms).
export const SQL_TOP_TIER_BARU =
  `SELECT id, sumber, msg_id, caller, chain, ca, pada, mc_teks, teks FROM buku_call
     WHERE id > ? AND aksi = 'buy' AND chain IS NOT NULL AND +sumber IN ('copyfomo','fomoleaderboardfeed','degentape') ORDER BY id LIMIT 2000`;

export async function topTierTick(nowMs = Date.now(), deps: { saring?: SaringFn } = {}): Promise<{ baru: number; kartu: number; ditolak: number; bukanRoster: number }> {
  const cfg = getConfig().topTier;
  const out = { baru: 0, kartu: 0, ditolak: 0, bukanRoster: 0 };
  if (!cfg.aktif) return out;
  const db = getDb();
  const kursor = Number(kvGet("toptier_kursor") ?? NaN);
  if (!Number.isFinite(kursor)) { kvSet("toptier_kursor", String((db.prepare("SELECT MAX(id) m FROM buku_call").get() as { m: number | null }).m ?? 0)); return out; }
  const rows = db.prepare(SQL_TOP_TIER_BARU).all(kursor) as Baris[];
  if (!rows.length) return out;
  kvSet("toptier_kursor", String(rows[rows.length - 1]!.id));
  const top = daftarTopTier();
  const keluarkan = new Set(cfg.keluarkan.map((x) => x.toLowerCase()));
  const tambahan = new Set(cfg.tambahan.map((x) => x.toLowerCase()));
  const inti = new Set(kvGetJson<string[]>("trader_inti", []).map((x) => x.toLowerCase()));
  const konteks = muatKonteks(db, nowMs);
  const sar = deps.saring ?? saring;
  const tgl = new Date(nowMs + 7 * 3_600_000).toISOString().slice(0, 10);
  const jam = kvGetJson<number[]>("toptier_kirim_jam", []).filter((t) => nowMs - t < 3_600_000);
  const lebihAwal = db.prepare("SELECT 1 FROM buku_call WHERE ca = ? AND chain = ? AND lower(caller) = ? AND aksi = 'buy' AND pada < ? LIMIT 1");
  const dtWallet = db.prepare("SELECT wallet_chain w FROM dt_tape WHERE id = ?");
  for (const r of rows) {
    const h = r.caller.toLowerCase();
    if (!cfg.chains.includes(r.chain) || nowMs - r.pada > 30 * 60_000 || keluarkan.has(h)) continue;
    if (diblokirDiChain(h, r.chain)) continue; // 13 Okt 2026: trader rugi di chain ini (GMGN) bukan sinyal
    const kunci = `toptier_${h}|${r.chain}|${r.ca}`;
    if (kvGet(kunci)) continue;                                       // sudah diproses (feed lain untuk transaksi yang sama)
    // ---- wallet bagus SEBELUM saringan (DB saja, tanpa GMGN) ----
    const roster = rosterBagus(r.chain);
    const hRoster = handleKeRoster(db, r.chain);
    const wallets: AnggotaBagus[] = [];
    if (r.sumber === "degentape" && r.msg_id !== null) {
      try { const w = (dtWallet.get(r.msg_id) as { w: string | null } | undefined)?.w; const ag = w ? roster.get(normDompet(r.chain, w)) : undefined; if (ag) wallets.push(ag); } catch { /* tabel opsional */ }
    }
    for (const ag of hRoster.get(h) ?? []) if (!wallets.some((x) => x.wallet === ag.wallet)) wallets.push(ag);
    // 7 Okt 2026 (boss: "trader inti itu ya dialah wallet bagusnya"): trader inti ★ (kv trader_inti) selalu lolos walau wallet-nya belum
    // ternilai — dulu 117–130 beli pertama/hari terbuang "bukan roster" (wallet Fomo EVM/relayer tak bisa dinilai)
    const traderInti = !wallets.length && inti.has(h);
    const pilihanPemilik = !wallets.length && (tambahan.has(h) || traderInti);
    if (!wallets.length && !pilihanPemilik && (cfg.hanyaRoster || !top.has(h))) {
      // trader daftar lama tanpa wallet roster: beli pertamanya dihitung (bukan dikirim) — tanpa panggilan GMGN
      if (top.has(h) && !lebihAwal.get(r.ca, r.chain, h, r.pada - 120_000)) {
        out.bukanRoster++; kvSet(kunci, "bukan roster");
        const k = `toptier_bukan_roster_${tgl}`; kvSet(k, String(Number(kvGet(k) ?? 0) + 1));
      }
      continue;
    }
    if (lebihAwal.get(r.ca, r.chain, h, r.pada - 120_000)) { kvSet(kunci, "lama"); continue; } // bukan beli pertama
    if (wallets.some((w) => sudahTopTier(r.chain, w.wallet, r.ca, nowMs))) { kvSet(kunci, "sudah ⭐"); continue; } // sudah dikirim jalur ⭐
    // 12 Okt 2026 (boss: "judge hanya terbaca tx out bukan beli"): degentape bisa mencatat transaksi SPAM orang lain yang menyebut wallet
    // trader (Judge: penanda tangan Fhbh1D…, saldo pr6spr tak berubah) sebagai beli. Solana: saldo token semua wallet trader = 0 → bukan beli.
    if (r.chain === "solana" && r.sumber === "degentape" && wallets.length) {
      const { saldoTokenSolana } = await import("../dagang/solanaRpc.js");
      const saldo = await Promise.all(wallets.map((w) => saldoTokenSolana(w.wallet, r.ca).catch(() => null)));
      if (saldo.every((x) => x === 0n)) { kvSet(kunci, "bukan beli on-chain"); continue; }
    }
    kvSet(kunci, String(nowMs));
    out.baru++;
    if (jam.length >= cfg.maksKartuPerJam) continue;
    let s: HasilSaringan | null = null;
    let galatSaring: string | null = null;
    if (cfg.saringan) {
      try { s = await sar(r.chain, r.ca, nowMs); } catch (err) { galatSaring = String(err).slice(0, 120); logger.warn({ err: String(err) }, "top tier: saringan gagal"); }
      if (s && !s.lolos) { out.ditolak++; const k = `toptier_tolak_${tgl}`; kvSet(k, String(Number(kvGet(k) ?? 0) + 1)); continue; }
    }
    // 11 Okt 2026 (boss: "kok ga ada nama token"): GMGN gagal/di-ban → simbol dari alert KOL, tabel tokens, lalu DexScreener
    let sym = (r.teks ?? "").match(/\$([A-Za-z0-9_.\-]{1,20})/)?.[1] ?? s?.symbol ?? null;
    if (!sym) {
      try {
        sym = (db.prepare("SELECT symbol FROM kol_alert WHERE ca = ? AND symbol IS NOT NULL AND symbol <> '' LIMIT 1").get(r.ca) as { symbol: string } | undefined)?.symbol
          ?? (db.prepare("SELECT symbol FROM tokens WHERE chain = ? AND address = ? AND symbol IS NOT NULL LIMIT 1").get(r.chain, r.ca) as { symbol: string } | undefined)?.symbol ?? null;
      } catch { /* tabel opsional */ }
    }
    if (!sym && r.chain === "solana") {
      // langsung dari node (Helius DAS getAsset: metadata on-chain Metaplex/Token-2022)
      try {
        const { urlRpcSolana } = await import("../dagang/solanaRpc.js");
        const url = urlRpcSolana().find((u) => u.includes("helius")) ?? urlRpcSolana()[0];
        if (url) {
          const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAsset", params: { id: r.ca } }), signal: AbortSignal.timeout(8000) });
          const j = (await res.json()) as { result?: { content?: { metadata?: { symbol?: string } }; token_info?: { symbol?: string } } };
          sym = j.result?.content?.metadata?.symbol?.trim() || j.result?.token_info?.symbol?.trim() || null;
        }
      } catch { /* node gagal */ }
    }
    if (!sym) {
      try { const { fetchPairsForTokens } = await import("../collectors/dexscreener.js"); sym = (await fetchPairsForTokens(r.chain as never, [r.ca], 60_000))[0]?.symbol ?? null; } catch { /* DexScreener gagal */ }
    }
    sym = sym ?? "?";
    const mcKini = s?.mcap ?? r.mc_teks;
    const suplai = s ? s.suplai ?? suplaiDari(s.mcap, s.harga ?? null, null) : null;
    const petaW = new Map(wallets.map((w) => [normDompet(r.chain, w.wallet), w]));
    const gm = s ? urutPosisi(posisiWalletBagus(r.chain, petaW, s.traders, suplai, s.harga ?? null))[0] ?? null : null;
    const lainDompet = urutPosisi(tambahDariBot(db, r.chain, r.ca, roster, s ? posisiWalletBagus(r.chain, roster, s.traders, suplai, s.harga ?? null) : [])
      .filter((p) => !petaW.has(normDompet(r.chain, p.wallet))));
    // Posisi KOL lain di token ini (3 hari, semua feed, dedup) — hanya yang dikenal (BAGUS/B) dirinci
    const posisi = ambilPosisi(db, r.chain, r.ca, nowMs - 3 * 86_400_000);
    const vLain = [...posisi.values()].filter((p) => p.handle.toLowerCase() !== h && (p.nBeli > 0 || p.resmi)).sort((a, b) => b.usdBeli - a.usdBeli)
      .map((p) => ({ p, v: vonisHandle(p.handle, r.chain, konteks, hRoster) }));
    const dikenal = vLain.filter((x) => x.v.vonis === "BAGUS" || x.v.vonis === "B");
    const profil = profilHandle(db, [r.caller, ...dikenal.slice(0, 6).map((x) => x.p.handle)]);
    const thesis = (db.prepare("SELECT caller, teks FROM buku_call WHERE ca = ? AND chain = ? AND aksi = 'thesis' ORDER BY pada DESC LIMIT 3").all(r.ca, r.chain) as Array<{ caller: string; teks: string | null }>)
      .map((t) => ({ caller: t.caller, teks: (t.teks ?? "").split(/\r?\n/).slice(1).map((l) => l.trim()).filter((l) => l && !/^(Position|Unrealized|Market cap)/.test(l))[0] ?? "" }))
      .filter((t) => t.teks);
    const teks = susunKartuTopTier({
      sym, chain: r.chain, ca: r.ca, mcKini, umurMenit: s?.umurMenit ?? null, newPair: !!s?.newPair,
      handle: r.caller, wallet: wallets[0] ?? null, pilihanPemilik, traderInti, usdBeli: ukuranBeliUsd(db, r.sumber, r.msg_id, r.teks), mcBeli: r.mc_teks,
      menitLalu: Math.max(0, Math.round((nowMs - r.pada) / 60_000)), sumber: r.sumber,
      vonis: vonisHandle(r.caller, r.chain, konteks, hRoster), profil: profil.get(h) ?? null, gmgn: gm,
      saringan: { dijalankan: !!s, label: s?.label ?? [], takTerbaca: s?.takTerbaca ?? [], tradersGagal: s?.tradersGagal ?? null, galat: galatSaring }, batasSelisihPct: getConfig().conviction.batasSelisihGmgnPct,
      lainDompet, kolLainBaris: dikenal.slice(0, 6).map((x) => `• ${teksIdentitas(x.p.handle, x.v, profil.get(x.p.handle.toLowerCase()))}: ${teksPosisi(x.p, mcKini, nowMs)}`),
      nKolLainTakDikenal: vLain.length - dikenal.length, thesis: thesis.map((t) => `${esc(t.caller)}: "${esc(t.teks.slice(0, 90))}"`),
      // ⛔ wallet rugger daftar boss (3 Okt 2026): top trader GMGN dari saringan (bila jalan) + jejak DB — peringatan, bukan penolakan
      peringatanBahaya: peringatanBahayaKartu(db, r.chain, r.ca, { top: s?.traders ?? [] }),
    });
    // 12 Okt 2026 (boss: UNS/LUCIA honeypot): cek on-chain Robinhood sebelum kartu dikirim
    const hp = await cekHoneypotEvm(r.chain, r.ca, nowMs).catch(() => null);
    notifyPipa("topTier", denganTautan(r.chain, r.ca, sisipHoneypot(teks, hp)));
    // 4 Okt 2026: antre analisis 🧭 FUNDAMENTAL (job `fundamental`, ≤ maksPerJam). 5 Okt: lewat pemilih (MC ≥ $50 rb, prioritas, terbaru dulu)
    try {
      const p = (await import("./fundamentalPilih.js")).antreFundamentalPilih({ chain: r.chain, ca: r.ca, mc: mcKini ?? null, pilihanBoss: !!pilihanPemilik || wallets.some((w) => w.sumber === "pilihan"),
        nPembeliBagus: dikenal.length + lainDompet.length, adaThesis: thesis.length > 0 }, nowMs);
      logger.debug({ ca: r.ca, ...p }, "top tier: pemilih fundamental");
    } catch (err) { logger.debug({ err: String(err) }, "top tier: antre fundamental gagal"); }
    jam.push(nowMs); out.kartu++;
    for (const w of wallets) tandaiTopTier(r.chain, w.wallet, r.ca, nowMs);
    // 🔔 UPDATE TRADER: token didaftarkan ke conviction_aktif (bila belum) → convictionUpdateTick dengan susunUpdate bervonis
    const aktif = kvGetJson<Record<string, AktifConviction>>("conviction_aktif", {});
    const kA = `${r.chain}|${r.ca}`;
    if (!aktif[kA]) { aktif[kA] = { chain: r.chain, ca: r.ca, sym, kartuPada: nowMs, updatePada: nowMs, topik: "topTier" }; kvSetJson("conviction_aktif", aktif); }
  }
  kvSetJson("toptier_kirim_jam", jam);
  if (out.baru || out.bukanRoster) logger.info(out, "top tier");
  return out;
}

