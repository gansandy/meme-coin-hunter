// AGEN SARAN ENTRY DARI NARASI ALPHA (10 Sep 2026 malam, permintaan user: "itu dijadikan sebagai narasi alpha apa yang
// sedang jalan, dan digunakan untuk entry ke token apa — kamu bisa menyarankan entry token xxx karena narasi sesuai,
// thesis masuk dll").
//
// Alur tiap saranAlpha.intervalMenit (30 mnt):
//   1. BAHAN (DB saja, deterministik): tema narasi 24 jam vs 6 jam (momentum), lalu KANDIDAT token dari watchlist runner,
//      sinyal 24 jam (conviction / konfluensi alpha / runner-watch KANDIDAT-ENTRY), narasi call/thesis 6 jam ber-CA,
//      alert KOL 2 jam ≥2 handle. Tiap kandidat diberi fakta: pasar, runner (state/skor/hard filter), walletQ, thesis
//      (caller, konfluensi, conviction, berapa caller sudah jual), narasi alpha, scam transfer-in. Kandidat yang scam /
//      rugged / gagal hard filter / liq kecil DIBUANG SEBELUM model melihatnya (model tidak boleh "menyelamatkan" sampah).
//   2. MODEL (NVIDIA NIM, jalur yang sama dengan pembaca alpha): menyimpulkan narasi yang sedang jalan dan memilih ≤ maksSaran
//      token dengan aksi ENTRY / PANTAU / HINDARI + alasan + risiko. Hanya CA dari daftar kandidat yang diterima.
//   3. SIMPAN: kv agen_pembaca_saran (dashboard Utama & tab Alpha), tabel saran_alpha (riwayat), catatSinyal sumber
//      "saran-alpha" (hasil 1/6/24 jam dinilai otomatis → nanti bisa dinilai apakah sarannya berguna).
//   4. KIRIM kartu ke chat utama + penerima sinyal bila ada saran baru (CA belum disarankan 2 jam terakhir) — bukan tiap tick.
// Saran = bahan keputusan, BUKAN eksekusi: tidak membuka posisi apa pun.
import type Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { getDb, kvGet, kvGetJson, kvSet, kvSetJson } from "../db/database.js";
import { getTokenById } from "../db/repos.js";
import { notify, notifySinyal } from "../events.js";
import { logger } from "../util/logger.js";
import { panggilNim } from "./pembacaAlphaInti.js";
import { narasiTerbaruUntukCa, type NarasiCa } from "./narasiAlpha.js";
import { thesisToken } from "./thesisKol.js";
import { kualitasWalletToken } from "./walletKonfirmasi.js";
import { alasanScamDariGmgnJsonStr } from "../keputusan/scamTransferIn.js";
import { catatSinyal } from "./sinyal.js";
import { cocokKeluarga, hitungMetaTema, type MetaTema } from "./metaTema.js";

import { REF_GMGN } from "../util/gmgnTautan.js";
// ---------------------------------------------------------------------------------------------
// Tipe
// ---------------------------------------------------------------------------------------------
export interface TemaMomentum { tema: string; n24j: number; n6j: number; momentum: number; simbol: string[]; chats: string[]; sentimen: { positif: number; negatif: number; netral: number } }
export interface KandidatSaran {
  tokenId: number; simbol: string; chain: string; ca: string;
  mcapUsd: number | null; liqUsd: number | null; umurJam: number | null; holder: number | null; harga: number | null;
  runner: { state: string; skor: number | null; hardFilter: string[] } | null;
  walletQ: number | null; walletAB: number;
  thesis: { nCaller: number; konfluensi: number; conviction: string[]; callerSudahJual: number; ringkas: string };
  narasi: NarasiCa[];
  sumber: string[];
  alertKol2j: { nHandle: number; nBeli: number };
  praSkor: number;
}
export interface BahanSaran { pada: number; tema: TemaMomentum[]; meta: MetaTema[]; kandidat: KandidatSaran[]; dibuang: Array<{ simbol: string; alasan: string }> }
export interface SaranToken { ca: string; simbol: string; chain: string; aksi: "ENTRY" | "PANTAU" | "HINDARI"; keyakinan: number; alasan: string; risiko: string }
export interface HasilSaran { pada: number; model: string | null; ms: number; narasi: Array<{ tema: string; status: "naik" | "stabil" | "turun"; ringkas: string; token: string[] }>; saran: SaranToken[]; catatan: string; nKandidat: number; gagal: string | null }

const adaTabel = (db: Database.Database, nama: string) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(nama);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const URUT_STATE: Record<string, number> = { ENTRY: 4, KANDIDAT: 3, SETUP: 2, WATCH: 1 };

// ---------------------------------------------------------------------------------------------
// 1. Bahan
// ---------------------------------------------------------------------------------------------
/** Chat yang isinya umpan alert bot (bukan diskusi) → temanya generik ("alert beli wallet fomo"), bukan narasi pasar. */
export const CHAT_UMPAN_ALERT_DEFAULT = ["copyfomo_bot", "fomomulti", "fomomultievm", "fomomultirobinhood", "topfomoalerts"];
/** Label tema yang sebenarnya kategori pesan, bukan narasi (putaran pertama 10 Sep: "alert beli wallet fomo", "thesis trader robinhood"). */
export const TEMA_GENERIK = /alert|wallet fomo|thesis trader|alamat kontrak|tanpa konteks|tanpa tema|transaksi|pembelian|penjualan/i;
export function temaMomentum(db: Database.Database, now: number, opsi: { chatAbaikan?: string[] } = {}): TemaMomentum[] {
  if (!adaTabel(db, "narasi_pesan")) return [];
  const abaikan = new Set((opsi.chatAbaikan ?? CHAT_UMPAN_ALERT_DEFAULT).map((c) => c.toLowerCase()));
  const rows = db.prepare("SELECT pada, tema, simbol, chat, sentimen FROM narasi_pesan WHERE pada > ? AND status = 'ok' AND jenis IN ('call','thesis','news')").all(now - 86_400_000) as Array<{ pada: number; tema: string | null; simbol: string | null; chat: string | null; sentimen: string | null }>;
  const m = new Map<string, TemaMomentum>();
  for (const r of rows) {
    if (r.chat && abaikan.has(r.chat.toLowerCase())) continue;
    const k = (r.tema ?? "").trim().toLowerCase() || "(tanpa tema)";
    if (TEMA_GENERIK.test(k)) continue;
    const g = m.get(k) ?? { tema: k, n24j: 0, n6j: 0, momentum: 0, simbol: [], chats: [], sentimen: { positif: 0, negatif: 0, netral: 0 } };
    g.n24j++; if (now - r.pada <= 6 * 3_600_000) g.n6j++;
    if (r.simbol && !g.simbol.includes(r.simbol) && g.simbol.length < 8) g.simbol.push(r.simbol);
    if (r.chat && !g.chats.includes(r.chat)) g.chats.push(r.chat);
    const s = r.sentimen === "positif" || r.sentimen === "negatif" ? r.sentimen : "netral"; g.sentimen[s]++;
    m.set(k, g);
  }
  for (const g of m.values()) g.momentum = g.n24j > 0 ? Math.round(((g.n6j * 4) / g.n24j) * 100) / 100 : 0; // 1 = rata; >1 naik
  return [...m.values()].filter((g) => g.tema !== "(tanpa tema)").sort((a, b) => b.n6j - a.n6j || b.n24j - a.n24j).slice(0, 15);
}

export function kumpulkanBahan(db: Database.Database = getDb(), now = Date.now()): BahanSaran {
  const cfg = getConfig().saranAlpha;
  const j24 = now - 86_400_000, j6 = now - 6 * 3_600_000, j2 = now - 2 * 3_600_000;
  const sumberPer = new Map<number, Set<string>>();
  const tambah = (id: number | null | undefined, s: string) => { if (!id) return; if (!sumberPer.has(id)) sumberPer.set(id, new Set()); sumberPer.get(id)!.add(s); };
  const aman = (fn: () => void) => { try { fn(); } catch { /* tabel belum ada */ } };
  aman(() => { for (const r of db.prepare("SELECT token_id, state_pra FROM mikro_watch WHERE keluar_pada IS NULL AND state_pra IN ('SETUP','KANDIDAT','ENTRY')").all() as Array<{ token_id: number; state_pra: string }>) tambah(r.token_id, `watchlist:${r.state_pra}`); });
  aman(() => { for (const r of db.prepare("SELECT DISTINCT token_id, sumber FROM sinyal WHERE pada > ? AND (sumber IN ('conviction','alpha-konfluensi','fomo-konfluensi','absorpsi') OR sumber IN ('runner-watch:KANDIDAT','runner-watch:ENTRY'))").all(j24) as Array<{ token_id: number; sumber: string }>) tambah(r.token_id, r.sumber); });
  aman(() => {
    for (const r of db.prepare("SELECT ca_json, chain FROM narasi_pesan WHERE pada > ? AND status = 'ok' AND jenis IN ('call','thesis') AND ca_json IS NOT NULL").all(j6) as Array<{ ca_json: string; chain: string | null }>) {
      let cas: string[] = []; try { cas = (JSON.parse(r.ca_json) as unknown[]).filter((x): x is string => typeof x === "string"); } catch { cas = []; }
      for (const ca of cas.slice(0, 2)) {
        const t = (r.chain ? db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1").get(r.chain, ca) : db.prepare("SELECT id FROM tokens WHERE lower(address) = lower(?) ORDER BY id LIMIT 1").get(ca)) as { id: number } | undefined;
        tambah(t?.id, "narasi-alpha");
      }
    }
  });
  aman(() => {
    for (const r of db.prepare("SELECT ca, chain, COUNT(DISTINCT handle) n FROM kol_alert WHERE pada > ? AND arah = 'beli' AND ca IS NOT NULL GROUP BY ca, chain HAVING n >= 2").all(j2) as Array<{ ca: string; chain: string | null; n: number }>) {
      const t = (r.chain ? db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1").get(r.chain, r.ca) : db.prepare("SELECT id FROM tokens WHERE lower(address) = lower(?) ORDER BY id LIMIT 1").get(r.ca)) as { id: number } | undefined;
      tambah(t?.id, `kol-alert:${r.n}handle`);
    }
  });

  // META DARI NAMA TOKEN (11 Sep 2026): token kecil di chain live dari keluarga meta yang sedang ramai ikut jadi kandidat
  let meta: MetaTema[] = [];
  try { meta = hitungMetaTema(db, now); } catch { meta = []; }
  const metaRamai = new Set(meta.filter((m) => m.nAlert6j >= 5 && m.momentum >= 1.2).map((m) => m.keluarga));
  for (const m of meta) if (metaRamai.has(m.keluarga)) for (const t of m.kecilChainLive) {
    const r = db.prepare("SELECT id FROM tokens WHERE chain = ? AND lower(address) = lower(?) LIMIT 1").get(t.chain, t.ca) as { id: number } | undefined;
    tambah(r?.id, `meta:${m.keluarga}`);
  }
  // LEAK.ME (12 Sep 2026): proyek yang di-follow ≥ minKol KOL dalam 24 jam dan sudah terpetakan ke token → kandidat (sinyal atensi)
  aman(() => { const lm = getConfig().leakMe; for (const r of db.prepare("SELECT token_id, n_kol FROM leakme_sinyal WHERE token_id IS NOT NULL AND pada > ? AND COALESCE(n_kol, 0) >= ?").all(j24, lm.minKol) as Array<{ token_id: number; n_kol: number | null }>) tambah(r.token_id, `leakme:${r.n_kol ?? "?"}kol`); });
  const kandidat: KandidatSaran[] = []; const dibuang: BahanSaran["dibuang"] = [];
  const qRst = adaTabel(db, "runner_state_token") ? db.prepare("SELECT state_pra, skor_masuk, komponen_json FROM runner_state_token WHERE token_id = ? ORDER BY ts DESC LIMIT 1") : null;
  const qKol = adaTabel(db, "kol_alert") ? db.prepare("SELECT COUNT(DISTINCT handle) h, COUNT(*) n FROM kol_alert WHERE lower(ca) = lower(?) AND arah = 'beli' AND pada > ?") : null;
  for (const [tokenId, sumber] of sumberPer) {
    const t = getTokenById(tokenId);
    if (!t) continue;
    const simbol = t.symbol ?? "?";
    const buang = (alasan: string) => dibuang.push({ simbol, alasan });
    if (t.status === "RUGGED") { buang("rugged"); continue; }
    const scam = alasanScamDariGmgnJsonStr(t.gmgn_json);
    if (scam) { buang(scam.slice(0, 80)); continue; }
    const liq = num(t.liquidity_usd); const mcap = num(t.mcap_usd);
    if (liq !== null && liq < cfg.liqMinUsd) { buang(`liq $${Math.round(liq)} < $${cfg.liqMinUsd}`); continue; }
    let runner: KandidatSaran["runner"] = null;
    if (qRst) {
      const r = qRst.get(tokenId) as { state_pra: string | null; skor_masuk: number | null; komponen_json: string | null } | undefined;
      if (r) { let hf: string[] = []; try { hf = ((JSON.parse(r.komponen_json ?? "{}") as { hardFilter?: { alasan?: string[] } }).hardFilter?.alasan) ?? []; } catch { hf = []; } runner = { state: r.state_pra ?? "?", skor: num(r.skor_masuk), hardFilter: hf }; }
    }
    if (runner && runner.hardFilter.length > 0) { buang(`hard filter: ${runner.hardFilter[0]}`); continue; }
    let walletQ: number | null = null, walletAB = 0;
    try { const w = kualitasWalletToken(tokenId); walletQ = w.skor; walletAB = w.walletDikenal.filter((d) => d.tier === "A" || d.tier === "B").length; } catch { /* stub */ }
    let thesis: KandidatSaran["thesis"] = { nCaller: 0, konfluensi: 0, conviction: [], callerSudahJual: 0, ringkas: "" };
    try { const th = thesisToken(t.address, t.chain); thesis = { nCaller: th.jumlahCaller, konfluensi: th.konfluensi.total, conviction: th.conviction.filter((c) => c.belumJual).map((c) => `${c.handle} ke-${c.keN}`), callerSudahJual: th.perCaller.filter((c) => c.nJual > 0).length, ringkas: th.ringkasan.slice(0, 160) }; } catch { /* tabel belum ada */ }
    const narasi = (() => { try { return narasiTerbaruUntukCa(t.address, 24, db, 3); } catch { return []; } })();
    const kol = qKol ? (qKol.get(t.address, j2) as { h: number; n: number }) : { h: 0, n: 0 };
    const umurJam = t.pair_created_at ? Math.round(((now - t.pair_created_at) / 3_600_000) * 10) / 10 : null;
    // pra-skor deterministik: urutan yang dilihat model (bukan keputusan)
    const kelMeta = cocokKeluarga(t.symbol, t.name);
    const bonusMeta = kelMeta && metaRamai.has(kelMeta) ? 10 : 0;
    const bonusLeak = [...sumber].some((s) => s.startsWith("leakme:")) ? 6 : 0;
    const praSkor = bonusMeta + bonusLeak + (runner ? (URUT_STATE[runner.state] ?? 0) * 8 + (runner.skor ?? 0) / 5 : 0) + thesis.conviction.length * 12 + Math.min(3, thesis.konfluensi) * 6 + Math.min(3, narasi.length) * 5 + (walletQ ?? 0) / 10 + kol.h * 4 - thesis.callerSudahJual * 3;
    kandidat.push({ tokenId, simbol, chain: t.chain, ca: t.address, mcapUsd: mcap, liqUsd: liq, umurJam, holder: num(t.holder_count), harga: num(t.price_usd), runner, walletQ, walletAB, thesis, narasi, sumber: [...sumber], alertKol2j: { nHandle: kol.h, nBeli: kol.n }, praSkor: Math.round(praSkor * 10) / 10 });
  }
  kandidat.sort((a, b) => b.praSkor - a.praSkor);
  return { pada: now, tema: temaMomentum(db, now, { chatAbaikan: cfg.chatUmpanAlert }), meta, kandidat: kandidat.slice(0, cfg.maksKandidat), dibuang };
}

// ---------------------------------------------------------------------------------------------
// 2. Prompt & pembacaan jawaban (murni)
// ---------------------------------------------------------------------------------------------
const usdK = (n: number | null) => (n === null ? "?" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}jt` : n >= 1e3 ? `$${Math.round(n / 1e3)}rb` : `$${Math.round(n)}`);

export function buatPromptSaran(b: BahanSaran, maksSaran: number): string {
  const tema = b.tema.map((t) => `- "${t.tema}": ${t.n24j} pesan/24j, ${t.n6j} dalam 6j (momentum ${t.momentum}), sentimen +${t.sentimen.positif}/−${t.sentimen.negatif}, token: ${t.simbol.map((s) => "$" + s).join(", ") || "-"}, grup: ${t.chats.join(", ")}`).join("\n");
  const kandidat = b.kandidat.map((k, i) => {
    const n = k.narasi.map((r) => `${r.jenis}:"${(r.narasi ?? "").slice(0, 110)}" (${r.caller ?? "?"}@${r.chat ?? "?"}, tema ${r.tema ?? "-"}, ${r.sentimen ?? "netral"})`).join(" | ") || "-";
    return `${i + 1}. $${k.simbol} [${k.chain}] CA=${k.ca}\n   pasar: mcap ${usdK(k.mcapUsd)}, liq ${usdK(k.liqUsd)}, umur ${k.umurJam ?? "?"} jam, holder ${k.holder ?? "?"}\n   runner: ${k.runner ? `${k.runner.state} skor ${k.runner.skor ?? "?"}` : "belum dinilai"} · walletQ ${k.walletQ ?? "?"} (${k.walletAB} wallet A/B) · alert KOL 2j: ${k.alertKol2j.nHandle} handle/${k.alertKol2j.nBeli} beli\n   thesis: ${k.thesis.nCaller} caller, konfluensi ${k.thesis.konfluensi}, conviction [${k.thesis.conviction.join(", ") || "-"}], caller sudah jual ${k.thesis.callerSudahJual}${k.thesis.ringkas ? ` · ${k.thesis.ringkas}` : ""}\n   narasi alpha: ${n}\n   sumber: ${k.sumber.join(", ")}`;
  }).join("\n");
  return [
    "Kamu analis trenching meme coin yang skeptis. Tugas: (1) simpulkan NARASI/tema yang sedang jalan di grup alpha 24 jam terakhir (mana yang naik, stabil, turun) — narasi = tema pasar (mis. AI agent, meme hewan, politik, tokoh, sektor), BUKAN kategori pesan seperti \"alert beli\" atau \"thesis trader\", (2) pilih token dari DAFTAR KANDIDAT yang paling layak ENTRY sekarang karena narasinya sesuai tema yang naik, thesis/conviction masuk, dan datanya mendukung; token yang datanya bagus tapi belum waktunya → PANTAU; token yang narasinya sudah basi / caller sudah jual / mcap sudah terlalu tinggi → HINDARI.",
    "Aturan keras: HANYA boleh memakai CA dari daftar kandidat (salin persis). Maksimal " + maksSaran + " saran. Jangan mengarang data. Keyakinan 0–100 jujur (ENTRY hanya bila ≥ 60). Alasan dan risiko masing-masing 1–2 kalimat Indonesia, sebut fakta konkret (tema, conviction, state runner, walletQ, mcap).",
    "Jawab HANYA JSON dengan bentuk: {\"narasi\":[{\"tema\":\"...\",\"status\":\"naik|stabil|turun\",\"ringkas\":\"1 kalimat\",\"token\":[\"$SYM\"]}],\"saran\":[{\"ca\":\"...\",\"simbol\":\"...\",\"chain\":\"...\",\"aksi\":\"ENTRY|PANTAU|HINDARI\",\"keyakinan\":0,\"alasan\":\"...\",\"risiko\":\"...\"}],\"catatan\":\"1 kalimat: kondisi pasar/grup secara umum\"}",
    "", "TEMA NARASI 24 JAM (n24j = jumlah pesan, momentum >1 = makin ramai 6 jam terakhir):", tema || "- (belum ada narasi)",
    "", "META DARI NAMA TOKEN (hitungan pasti dari alert beli KOL 24 jam; momentum >1 = makin ramai 6 jam terakhir). Ini bukti keras, pakai untuk menilai narasi dan memilih token:",
    (b.meta ?? []).slice(0, 6).map((m) => `- ${m.keluarga}: ${m.nToken24j} token, ${m.nAlert24j} alert/24j (${m.nAlert6j} dalam 6j, momentum ${m.momentum}), ${m.nHandle24j} KOL; chain ${Object.entries(m.perChain).map(([c, n]) => `${c} ${n}`).join(", ")}; teratas ${m.token.slice(0, 5).map((t) => "$" + t.simbol).join(", ")}; kecil di chain live: ${m.kecilChainLive.slice(0, 4).map((t) => "$" + t.simbol + "[" + t.chain + "]").join(", ") || "-"}`).join("\n") || "- (tidak ada)",
    "", "DAFTAR KANDIDAT (urut pra-skor, sudah disaring: bukan scam, hard filter lolos):", kandidat || "(kosong)",
    "", `Waktu sekarang: ${new Date(b.pada).toISOString()}.`,
  ].join("\n");
}

export function bacaJawabanSaran(teks: string, kandidat: KandidatSaran[], maksSaran: number): { narasi: HasilSaran["narasi"]; saran: SaranToken[]; catatan: string } | null {
  const a = teks.indexOf("{"), z = teks.lastIndexOf("}");
  if (a < 0 || z <= a) return null;
  let j: { narasi?: unknown; saran?: unknown; catatan?: unknown };
  try { j = JSON.parse(teks.slice(a, z + 1)) as typeof j; } catch { return null; }
  const byCa = new Map(kandidat.map((k) => [k.ca.toLowerCase(), k]));
  const saran: SaranToken[] = [];
  for (const s of Array.isArray(j.saran) ? (j.saran as Array<Record<string, unknown>>) : []) {
    const k = byCa.get(String(s.ca ?? "").trim().toLowerCase());
    if (!k) continue; // CA karangan → dibuang
    const aksi = String(s.aksi ?? "").toUpperCase();
    if (aksi !== "ENTRY" && aksi !== "PANTAU" && aksi !== "HINDARI") continue;
    const key = Math.max(0, Math.min(100, Math.round(Number(s.keyakinan) || 0)));
    saran.push({ ca: k.ca, simbol: k.simbol, chain: k.chain, aksi: aksi === "ENTRY" && key < 60 ? "PANTAU" : (aksi as SaranToken["aksi"]), keyakinan: key, alasan: String(s.alasan ?? "").slice(0, 400), risiko: String(s.risiko ?? "").slice(0, 300) });
    if (saran.length >= maksSaran) break;
  }
  const narasi: HasilSaran["narasi"] = [];
  for (const n of Array.isArray(j.narasi) ? (j.narasi as Array<Record<string, unknown>>) : []) {
    const st = String(n.status ?? "stabil").toLowerCase();
    narasi.push({ tema: String(n.tema ?? "").slice(0, 60), status: st === "naik" || st === "turun" ? st : "stabil", ringkas: String(n.ringkas ?? "").slice(0, 240), token: (Array.isArray(n.token) ? n.token : []).map(String).slice(0, 8) });
    if (narasi.length >= 8) break;
  }
  return { narasi, saran, catatan: String(j.catatan ?? "").slice(0, 300) };
}

// ---------------------------------------------------------------------------------------------
// 3. Kartu & simpan
// ---------------------------------------------------------------------------------------------
const gmgnPath = (chain: string) => ({ solana: "sol", bsc: "bsc", base: "base", robinhood: "robinhood" } as Record<string, string>)[chain] ?? chain;
const wib = (ms: number) => new Date(ms + 7 * 3_600_000).toISOString().slice(11, 16) + " WIB";

export function formatKartuSaran(h: HasilSaran, hanyaBaru?: Set<string>): string {
  const baris: string[] = [`🧭 NARASI ALPHA & SARAN ENTRY (${wib(h.pada)})`];
  if (h.narasi.length) {
    baris.push("Narasi yang sedang jalan:");
    for (const n of h.narasi.slice(0, 5)) baris.push(`• ${n.tema} — ${n.status === "naik" ? "📈 naik" : n.status === "turun" ? "📉 turun" : "➡️ stabil"}: ${n.ringkas}${n.token.length ? ` [${n.token.join(", ")}]` : ""}`);
  }
  const daftar = h.saran.filter((s) => s.aksi !== "HINDARI");
  const hindari = h.saran.filter((s) => s.aksi === "HINDARI");
  if (daftar.length) {
    baris.push("", "Saran:");
    daftar.forEach((s, i) => {
      const baru = hanyaBaru ? (hanyaBaru.has(s.ca.toLowerCase()) ? " 🆕" : "") : "";
      baris.push(`${i + 1}. $${s.simbol} (${s.chain.toUpperCase()}) ${s.aksi === "ENTRY" ? "🟢 ENTRY" : "👀 PANTAU"} ${s.keyakinan}%${baru}`, `   ${s.alasan}`, `   ⚠ ${s.risiko}`, `   CA: ${s.ca}`, `   https://gmgn.ai/${gmgnPath(s.chain)}/token/${REF_GMGN}_${s.ca}`);
    });
  } else baris.push("", "Saran: tidak ada token yang layak ENTRY/PANTAU saat ini.");
  if (hindari.length) baris.push("", `Hindari: ${hindari.map((s) => `$${s.simbol} (${s.alasan.slice(0, 80)})`).join("; ")}`);
  if (h.catatan) baris.push("", `Catatan: ${h.catatan}`);
  baris.push("", "Ini saran agen (bahan keputusan), bukan eksekusi — tidak ada posisi yang dibuka otomatis.");
  return baris.join("\n");
}

function simpanHasil(db: Database.Database, h: HasilSaran, kandidat: KandidatSaran[]): void {
  kvSetJson("agen_pembaca_saran", h);
  if (!adaTabel(db, "saran_alpha")) return;
  const ins = db.prepare("INSERT INTO saran_alpha (pada, token_id, chain, ca, simbol, aksi, keyakinan, alasan, risiko, narasi_json, model) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const byCa = new Map(kandidat.map((k) => [k.ca.toLowerCase(), k]));
  const tx = db.transaction(() => {
    for (const s of h.saran) {
      const k = byCa.get(s.ca.toLowerCase());
      ins.run(h.pada, k?.tokenId ?? null, s.chain, s.ca, s.simbol, s.aksi, s.keyakinan, s.alasan, s.risiko, JSON.stringify(h.narasi), h.model);
      if (k && s.aksi !== "HINDARI") catatSinyal({ tokenId: k.tokenId, sumber: `saran-alpha:${s.aksi}`, kekuatan: s.keyakinan, detail: s.alasan.slice(0, 200) });
    }
  });
  tx.immediate();
}

// ---------------------------------------------------------------------------------------------
// 4. Job
// ---------------------------------------------------------------------------------------------
let sedangJalan = false;
export async function jalankanSaranAlpha(opsi: { kirim?: boolean; paksa?: boolean } = {}): Promise<HasilSaran> {
  const cfg = getConfig();
  const sa = cfg.saranAlpha;
  const now = Date.now();
  const db = getDb();
  const bahan = kumpulkanBahan(db, now);
  const kosong: HasilSaran = { pada: now, model: null, ms: 0, narasi: [], saran: [], catatan: "", nKandidat: bahan.kandidat.length, gagal: null };
  if (bahan.kandidat.length === 0 && bahan.tema.length === 0) { kosong.gagal = "tidak ada bahan (narasi & kandidat kosong)"; kvSetJson("agen_pembaca_saran", kosong); return kosong; }
  const apiKey = cfg.dewanAi.nvidiaApiKey;
  if (!apiKey) { kosong.gagal = "dewanAi.nvidiaApiKey kosong"; return kosong; }
  const model = sa.model ?? cfg.pembacaAlpha.model;
  const prompt = buatPromptSaran(bahan, sa.maksSaran);
  let jawab = await panggilNim(apiKey, model, prompt, { maxTokens: 3000, timeoutMs: sa.timeoutDetik * 1000, matiPikir: cfg.pembacaAlpha.matiPikir });
  let dipakai = model;
  if ((!jawab.ok || !bacaJawabanSaran(jawab.content, bahan.kandidat, sa.maksSaran)) && cfg.pembacaAlpha.modelCadangan && cfg.pembacaAlpha.modelCadangan !== model) {
    dipakai = cfg.pembacaAlpha.modelCadangan;
    jawab = await panggilNim(apiKey, dipakai, prompt, { maxTokens: 3000, timeoutMs: sa.timeoutDetik * 1000, matiPikir: cfg.pembacaAlpha.matiPikir });
  }
  const baca = jawab.ok ? bacaJawabanSaran(jawab.content, bahan.kandidat, sa.maksSaran) : null;
  if (!baca) { const h: HasilSaran = { ...kosong, model: dipakai, ms: jawab.ms, gagal: jawab.galat ?? "jawaban model bukan JSON sahih" }; kvSetJson("agen_pembaca_saran", h); return h; }
  const h: HasilSaran = { pada: now, model: dipakai, ms: jawab.ms, narasi: baca.narasi, saran: baca.saran, catatan: baca.catatan, nKandidat: bahan.kandidat.length, gagal: null };
  simpanHasil(db, h, bahan.kandidat);
  // kirim hanya bila ada saran ENTRY/PANTAU yang belum disarankan dalam jendelaDedupJam
  const baru = new Set<string>();
  for (const s of h.saran) {
    if (s.aksi === "HINDARI") continue;
    const k = `saran_alpha_terakhir_${s.ca.toLowerCase()}`;
    if (opsi.paksa || now - Number(kvGet(k) ?? 0) >= sa.jendelaDedupJam * 3_600_000) { baru.add(s.ca.toLowerCase()); kvSet(k, String(now)); }
  }
  if ((opsi.kirim ?? sa.kirimTelegram) && (baru.size > 0 || opsi.paksa)) {
    const kartu = formatKartuSaran(h, baru);
    notify(kartu); notifySinyal(kartu);
  }
  logger.info(`saran alpha: ${bahan.kandidat.length} kandidat (${bahan.dibuang.length} dibuang), tema ${bahan.tema.length}, saran ${h.saran.length} (${h.saran.filter((s) => s.aksi === "ENTRY").length} ENTRY), baru ${baru.size}, ${dipakai} ${jawab.ms} ms`);
  return h;
}

export async function saranAlphaTick(): Promise<void> {
  if (sedangJalan) return;
  sedangJalan = true;
  try { await jalankanSaranAlpha(); } catch (err) { logger.warn({ err: String(err) }, "saran alpha gagal"); } finally { sedangJalan = false; }
}

export function saranTerakhir(): HasilSaran | null { return kvGetJson<HasilSaran | null>("agen_pembaca_saran", null); }
