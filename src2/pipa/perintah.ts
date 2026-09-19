// PIPA FASE 1 — perintah Telegram: /pipa, /pipa <CA>, /entry <CA> [harga] [chain], /keluar <CA> [harga].
// Entry manual di fase ini HANYA MENCATAT (ledger `keputusan_manual` migrasi 085 + baris `pipa_token` jalur MANUAL)
// lalu mengirim kartu konfirmasi ke topik pascaEntry. Pemantauan state pasca-entry = Fase 2. Tidak ada order.
import type Database from "better-sqlite3";
import { getDb } from "../db/database.js";
import { VERSI_PIPA, cariToken } from "./alphaMasuk.js";
import { kirimKartuPipa, type TopikPipa } from "./kartu.js";
import { kunciCa } from "./identitas.js";

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const wib = (ms: number): string => new Date(ms + 7 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " WIB";
const utc = (ms: number): string => new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const RE_EVM = /^0x[a-fA-F0-9]{40}$/;
const RE_SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CHAIN_DIKENAL = ["solana", "bsc", "base", "robinhood", "arc"];
const awalHariWib = (now: number): number => Math.floor((now + 7 * 3600e3) / 86400e3) * 86400e3 - 7 * 3600e3;

// ═══════════════════════════ /pipa ═══════════════════════════

/** Ringkasan corong HARI INI (WIB): n alpha → lolos T0 → T1 → T2 → T3. */
export function teksPipa(db: Database.Database = getDb(), now = Date.now()): string {
  const dari = awalHariWib(now);
  const satu = (sql: string, ...a: unknown[]): number => aman(() => (db.prepare(sql).get(...(a as never[])) as { n: number }).n, 0);
  const nTercatat = satu("SELECT COUNT(*) n FROM pipa_alpha WHERE diperbarui_pada >= ?", dari);
  const nLayak = satu("SELECT COUNT(*) n FROM pipa_alpha WHERE layak = 1 AND diperbarui_pada >= ?", dari);
  const nMasuk = satu("SELECT COUNT(*) n FROM pipa_token WHERE asal = 'alpha' AND dibuat_pada >= ?", dari);
  const v = (kol: string, nilai: string): number => satu(`SELECT COUNT(*) n FROM pipa_token WHERE asal = 'alpha' AND dibuat_pada >= ? AND ${kol} = ?`, dari, nilai);
  const baris = (t: string): string => `${t.toUpperCase()}: ✅ ${v(`vonis_${t}`, "LOLOS")} · ❌ ${v(`vonis_${t}`, "TOLAK")} · ❔ ${v(`vonis_${t}`, "UNKNOWN")}`;
  // T3D (PIPA-2: deep analysis SESUDAH T3, sebelum T4) tidak punya kolom vonis sendiri → dibaca dari pipa_nilai (indeks `pada`)
  const d3 = (vonis: string): number => satu("SELECT COUNT(*) n FROM pipa_nilai WHERE pada >= ? AND tahap = 'T3D' AND vonis = ?", dari, vonis);
  const antre = aman(() => db.prepare("SELECT status, COUNT(*) n FROM pipa_token WHERE status LIKE 'T%' AND dibuat_pada >= ? GROUP BY status").all(dari) as Array<{ status: string; n: number }>, []);
  const siap = aman(() => db.prepare("SELECT symbol, chain, ca FROM pipa_token WHERE status IN ('PLAN', 'T4_ANTRE', 'SIAP') AND dibuat_pada >= ? ORDER BY diperbarui_pada DESC LIMIT 6").all(dari) as Array<{ symbol: string | null; chain: string; ca: string }>, []);
  const manual = satu("SELECT COUNT(*) n FROM pipa_token WHERE asal = 'manual' AND dibuat_pada >= ?", dari);
  return [
    `🧪 PIPA ${VERSI_PIPA} — corong hari ini (sejak 00:00 WIB)`,
    `Alpha tercatat ${nTercatat} → layak ${nLayak} → masuk corong ${nMasuk}`,
    baris("t0"), baris("t1"), baris("t2"), baris("t3"),
    `T3D (deep, hanya token ber-plan): ✅ ${d3("LOLOS")} · ❌ ${d3("TOLAK")} · ❔ ${d3("UNKNOWN")} (maju bertanda) · menunggu kuota/antre: ${v("status", "T3D_ANTRE") + v("status", "T3D_JALAN")}`,
    `RUNNER DETECTION dipantau (PLAN/T4): ${v("status", "PLAN") + v("status", "T4_ANTRE") + v("status", "T4_JALAN")} · 📐 SIAP (RD ≥ 75): ${v("status", "SIAP")} · jendela habis: ${v("status", "T4_HABIS")} · di luar lingkup standar, MC < $40k (berhenti tanpa kartu): ${v("status", "OUTSIDE_STANDARD_SCOPE") + v("status", "NEW_PAIR_BELUM_ADA")} · entry manual: ${manual}`,
    `SIAP legacy (PIPA-1, sebelum RD — bukan hasil RD, tanpa antre paper): ${satu("SELECT COUNT(*) n FROM pipa_token WHERE status = 'SIAP_LEGACY'")} · chain ditunda: ${v("status", "CHAIN_DITUNDA")} · menunggu antre ulang: ${satu("SELECT COUNT(*) n FROM pipa_token WHERE status LIKE 'T%_ANTRE' AND coba_lagi_pada > ?", now)} · EXPIRED: ${v("status", "EXPIRED")}`,
    ...(antre.length ? [`Antre: ${antre.map((a) => `${a.status} ${a.n}`).join(" · ")}`] : []),
    ...siap.map((s) => `📐 $${s.symbol ?? "?"} (${s.chain}) \`${s.ca}\``),
    "UNKNOWN ≠ lolos. Jejak satu token: /pipa <CA>",
  ].join("\n");
}

/** Jejak satu token: sumber alpha + vonis & alasan tiap tahap. */
export function teksPipaCa(caIn: string, db: Database.Database = getDb()): string {
  const ca = caIn.trim();
  const kunci = kunciCa(null, ca);   // chain belum diketahui: bentuk alamat menentukan (0x… → huruf kecil; Solana apa adanya)
  const alpha = aman(() => db.prepare("SELECT chain, ca, symbol, n_sumber, n_keluarga, keluarga, kuat, layak, alasan_layak, pertama_terlihat, sumber_json FROM pipa_alpha WHERE ca_kunci = ? ORDER BY diperbarui_pada DESC LIMIT 1").get(kunci) as
    { chain: string; ca: string; symbol: string | null; n_sumber: number; n_keluarga: number; keluarga: string; kuat: string | null; layak: number; alasan_layak: string | null; pertama_terlihat: number; sumber_json: string } | undefined, undefined);
  const tok = aman(() => db.prepare("SELECT id, chain, ca, symbol, asal, jalur, umur_jam, status, tahap_berhenti, alasan, dibuat_pada FROM pipa_token WHERE ca_kunci = ? ORDER BY dibuat_pada DESC LIMIT 3").all(kunci) as
    Array<{ id: number; chain: string; ca: string; symbol: string | null; asal: string; jalur: string | null; umur_jam: number | null; status: string; tahap_berhenti: string | null; alasan: string | null; dibuat_pada: number }>, []);
  if (!alpha && tok.length === 0) return `Pipa belum pernah melihat \`${ca}\` (tidak ada di sumber alpha 24 jam & belum pernah /entry).`;
  const out: string[] = [`🧪 PIPA — jejak $${alpha?.symbol ?? tok[0]?.symbol ?? "?"} (${alpha?.chain ?? tok[0]?.chain})`, `\`${alpha?.ca ?? tok[0]!.ca}\``];
  if (alpha) {
    const sumber = aman(() => JSON.parse(alpha.sumber_json) as Array<{ sumber: string; keluarga: string; n: number }>, []);
    out.push(`🛰 Alpha: ${alpha.n_sumber} sumber / ${alpha.n_keluarga} keluarga (${alpha.keluarga}) · pertama ${wib(alpha.pertama_terlihat)}`);
    out.push(`   ${sumber.map((s) => `[${s.keluarga}] ${s.sumber}×${s.n}`).join(" · ")}`);
    out.push(`   ${alpha.layak ? "✅ layak" : "— tidak berkartu"}: ${alpha.alasan_layak ?? "-"}`);
  }
  for (const t of tok) {
    out.push(`— ${t.asal} · ${wib(t.dibuat_pada)} · status ${t.status}${t.tahap_berhenti ? ` @${t.tahap_berhenti}` : ""} · jalur ${t.jalur ?? "❔"}`);
    const nilai = aman(() => db.prepare("SELECT tahap, vonis, alasan FROM pipa_nilai WHERE pipa_token_id = ? ORDER BY id").all(t.id) as Array<{ tahap: string; vonis: string; alasan: string | null }>, []);
    for (const n of nilai) out.push(`   ${n.vonis === "LOLOS" ? "✅" : n.vonis === "TOLAK" ? "❌" : n.vonis === "UNKNOWN" ? "❔" : "📝"} ${n.tahap}: ${(n.alasan ?? "-").slice(0, 220)}`);
  }
  return out.join("\n").slice(0, 3900);
}

// ═══════════════════════════ /entry & /keluar ═══════════════════════════

export interface HasilPerintah { ok: boolean; pesan: string; keputusanId: number | null; pipaTokenId: number | null }
export interface OpsiManual { kartu?: (db: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number) => boolean }

function uraiArg(arg: string): { ca: string | null; harga: number | null; chain: string | null; galat: string | null } {
  const p = arg.trim().split(/\s+/).filter(Boolean);
  const ca = p[0] ?? null;
  if (!ca || !(RE_EVM.test(ca) || RE_SOL.test(ca))) return { ca: null, harga: null, chain: null, galat: "CA tidak sah" };
  let harga: number | null = null, chain: string | null = null;
  for (const x of p.slice(1)) {
    if (CHAIN_DIKENAL.includes(x.toLowerCase())) chain = x.toLowerCase();
    else { const n = Number(x.replace(",", ".").replace(/^\$/, "")); if (Number.isFinite(n) && n > 0) harga = n; else return { ca, harga: null, chain: null, galat: `argumen "${x}" tidak dikenali` }; }
  }
  return { ca, harga, chain, galat: null };
}

/** Chain dari jejak pipa; Solana dari bentuk alamat. EVM tanpa jejak → pemilik harus menyebut chain (tidak ditebak). */
function chainUntuk(db: Database.Database, ca: string): string | null {
  const k = kunciCa(null, ca);
  const a = aman(() => db.prepare("SELECT chain FROM pipa_token WHERE ca_kunci = ? ORDER BY dibuat_pada DESC LIMIT 1").get(k) as { chain: string } | undefined, undefined)
    ?? aman(() => db.prepare("SELECT chain FROM pipa_alpha WHERE ca_kunci = ? ORDER BY diperbarui_pada DESC LIMIT 1").get(k) as { chain: string } | undefined, undefined);
  if (a) return a.chain;
  return RE_EVM.test(ca) ? null : "solana";
}

/** `/entry <CA> [harga] [chain]` — catat keputusan masuk pemilik. Harga yang tidak dilaporkan = UNKNOWN (tidak dikarang). */
export function entryManual(arg: string, db: Database.Database = getDb(), now = Date.now(), opsi: OpsiManual = {}): HasilPerintah {
  const u = uraiArg(arg);
  if (u.galat || !u.ca) return { ok: false, keputusanId: null, pipaTokenId: null, pesan: `Pakai: /entry <CA> [harga USD] [chain] — ${u.galat ?? ""}` };
  const chain = u.chain ?? chainUntuk(db, u.ca);
  if (!chain) return { ok: false, keputusanId: null, pipaTokenId: null, pesan: "Chain tidak diketahui untuk alamat EVM ini. Tambahkan chain: /entry <CA> [harga] <bsc|robinhood|base|arc>" };
  const tok = cariToken(db, chain, u.ca);
  const ca = tok?.address ?? u.ca;
  const masihBuka = aman(() => db.prepare("SELECT id FROM keputusan_manual WHERE chain = ? AND ca = ? AND keluar_pada IS NULL AND proses = 'manual' ORDER BY masuk_pada DESC LIMIT 1").get(chain, ca) as { id: number } | undefined, undefined);
  if (masihBuka) return { ok: false, keputusanId: masihBuka.id, pipaTokenId: null, pesan: `Entry manual untuk \`${ca}\` masih terbuka (ledger #${masihBuka.id}). Tutup dulu dengan /keluar ${ca}` };
  const jejak = aman(() => db.prepare("SELECT status, n_sumber, n_keluarga FROM pipa_token WHERE chain = ? AND ca_kunci = ? AND asal = 'alpha' ORDER BY dibuat_pada DESC LIMIT 1").get(chain, kunciCa(chain, ca)) as { status: string; n_sumber: number; n_keluarga: number } | undefined, undefined);
  const sumberSinyal = jejak ? `pipa (${jejak.status}, ${jejak.n_sumber} sumber/${jejak.n_keluarga} keluarga)` : "pemilik sendiri (tanpa jejak pipa)";
  const kunci = `${tok?.symbol ?? "?"}|${chain}|${ca}|${utc(now)}`;
  try {
    const hasil = db.transaction(() => {
      const k = db.prepare(
        `INSERT INTO keputusan_manual (kunci, dicatat_pada, symbol, chain, ca, masuk_pada, masuk_wib, masuk_utc, masuk_harga, masuk_harga_status,
                                       alasan_masuk, ukuran_usd, ukuran_status, sumber_sinyal, proses, catatan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'UNKNOWN', ?, 'manual', ?)`,
      ).run(kunci, now, tok?.symbol ?? null, chain, ca, now, wib(now), utc(now), u.harga, u.harga === null ? "UNKNOWN" : "dilaporkan",
        "perintah /entry (alasan tidak dilaporkan)", sumberSinyal, `dicatat lewat /entry pipa ${VERSI_PIPA}; harga ${u.harga === null ? "tidak dilaporkan pemilik" : "dilaporkan pemilik di perintah"}; ukuran tidak dilaporkan`);
      const kid = Number(k.lastInsertRowid);
      const p = db.prepare(
        `INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, token_id, symbol, asal, jalur, n_sumber, n_keluarga, status, keputusan_manual_id, dibuat_pada, diperbarui_pada, versi_aturan)
         VALUES (?, ?, ?, ?, ?, ?, 'manual', 'MANUAL', ?, ?, 'MANUAL_MASUK', ?, ?, ?, ?)`,
      ).run(`manual|${chain}|${kunciCa(chain, ca)}|${now}`, chain, ca, kunciCa(chain, ca), tok?.id ?? null, tok?.symbol ?? null, jejak?.n_sumber ?? 0, jejak?.n_keluarga ?? 0, kid, now, now, VERSI_PIPA);
      const pid = Number(p.lastInsertRowid);
      db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'MANUAL', ?, ?, 'CATAT', ?, ?, ?)")
        .run(pid, now, now, "entry manual pemilik", JSON.stringify({ aksi: "masuk", harga: u.harga, hargaStatus: u.harga === null ? "UNKNOWN" : "dilaporkan", jejakPipa: jejak ?? null }), VERSI_PIPA);
      return { kid, pid };
    })();
    const teks = [
      `🧭 ENTRY MANUAL DICATAT — $${tok?.symbol ?? "?"} (${chain})`, `\`${ca}\``,
      `Masuk ${wib(now)} · harga ${u.harga === null ? "❔ UNKNOWN (tidak dilaporkan)" : `$${u.harga}`} · ukuran ❔ UNKNOWN`,
      `Sumber: ${sumberSinyal}`, `Ledger #${hasil.kid}. Runner State (kartu SARAN tiap perubahan state, tanpa order) memantau entry ini sampai /keluar. Tutup: /keluar ${ca}`,
    ].join("\n");
    (opsi.kartu ?? ((d, t, c, a, x, n) => kirimKartuPipa(d, t, c, a, x, n, { tanpaDedup: true })))(db, "pascaEntry", chain, ca, teks, now);
    return { ok: true, keputusanId: hasil.kid, pipaTokenId: hasil.pid, pesan: `✅ Entry manual dicatat (ledger #${hasil.kid}). Kartu konfirmasi dikirim ke topik PASCA-ENTRY.` };
  } catch (err) {
    return { ok: false, keputusanId: null, pipaTokenId: null, pesan: `Gagal mencatat entry: ${String(err).slice(0, 200)}` };
  }
}

/** `/keluar <CA> [harga]` — tutup keputusan manual yang masih terbuka. hasil_pct HANYA bila kedua harga dilaporkan. */
export function keluarManual(arg: string, db: Database.Database = getDb(), now = Date.now(), opsi: OpsiManual = {}): HasilPerintah {
  const u = uraiArg(arg);
  if (u.galat || !u.ca) return { ok: false, keputusanId: null, pipaTokenId: null, pesan: `Pakai: /keluar <CA> [harga USD] — ${u.galat ?? ""}` };
  const p = aman(() => db.prepare("SELECT id, chain, ca, symbol, keputusan_manual_id kid FROM pipa_token WHERE ca_kunci = ? AND asal = 'manual' AND status = 'MANUAL_MASUK' ORDER BY dibuat_pada DESC LIMIT 1").get(kunciCa(null, u.ca!)) as
    { id: number; chain: string; ca: string; symbol: string | null; kid: number | null } | undefined, undefined);
  if (!p || p.kid === null) return { ok: false, keputusanId: null, pipaTokenId: null, pesan: `Tidak ada entry manual terbuka untuk \`${u.ca}\`.` };
  try {
    const hasil = db.transaction(() => {
      // klaim atomik: hanya satu proses yang boleh menutup
      const k = db.prepare("UPDATE pipa_token SET status = 'MANUAL_KELUAR', diperbarui_pada = ? WHERE id = ? AND status = 'MANUAL_MASUK'").run(now, p.id);
      if (k.changes !== 1) return null;
      const m = db.prepare("SELECT masuk_harga FROM keputusan_manual WHERE id = ?").get(p.kid) as { masuk_harga: number | null } | undefined;
      const pctHasil = u.harga !== null && m?.masuk_harga ? ((u.harga - m.masuk_harga) / m.masuk_harga) * 100 : null;
      db.prepare(
        `UPDATE keputusan_manual SET keluar_pada = ?, keluar_wib = ?, keluar_utc = ?, keluar_harga = ?, keluar_harga_status = ?, alasan_keluar = ?,
                hasil_pct = ?, hasil_status = ?, lacak_anchor = ? WHERE id = ? AND keluar_pada IS NULL`,
      ).run(now, wib(now), utc(now), u.harga, u.harga === null ? "UNKNOWN" : "dilaporkan", "perintah /keluar (alasan tidak dilaporkan)", pctHasil, pctHasil === null ? "UNKNOWN" : "perkiraan", now, p.kid);
      db.prepare("INSERT INTO pipa_nilai (pipa_token_id, tahap, pada, as_of, vonis, alasan, nilai_json, versi_aturan) VALUES (?, 'MANUAL', ?, ?, 'CATAT', ?, ?, ?)")
        .run(p.id, now, now, "keluar manual pemilik", JSON.stringify({ aksi: "keluar", harga: u.harga, hasilPct: pctHasil }), VERSI_PIPA);
      return { pctHasil };
    })();
    if (!hasil) return { ok: false, keputusanId: p.kid, pipaTokenId: p.id, pesan: "Entry ini sudah ditutup oleh perintah lain." };
    const teks = [
      `🧭 KELUAR MANUAL DICATAT — $${p.symbol ?? "?"} (${p.chain})`, `\`${p.ca}\``,
      `Keluar ${wib(now)} · harga ${u.harga === null ? "❔ UNKNOWN" : `$${u.harga}`} · hasil ${hasil.pctHasil === null ? "❔ UNKNOWN (harga masuk/keluar tidak lengkap)" : `${hasil.pctHasil >= 0 ? "+" : ""}${hasil.pctHasil.toFixed(1)} % (dari harga yang dilaporkan)`}`,
      `Ledger #${p.kid}. (Pelacakan pasca-exit otomatis butuh alamat pool — belum diisi oleh /entry; lacak_aktif tetap 0.)`,
    ].join("\n");
    (opsi.kartu ?? ((d, t, c, a, x, n) => kirimKartuPipa(d, t, c, a, x, n, { tanpaDedup: true })))(db, "pascaEntry", p.chain, p.ca, teks, now);
    return { ok: true, keputusanId: p.kid, pipaTokenId: p.id, pesan: `✅ Keluar dicatat (ledger #${p.kid}).` };
  } catch (err) {
    return { ok: false, keputusanId: p.kid, pipaTokenId: p.id, pesan: `Gagal mencatat keluar: ${String(err).slice(0, 200)}` };
  }
}

// ═══════════════════════════ /rd & /rs ═══════════════════════════

/** `/rd` — 5 evaluasi T4 terakhir + antrean paper PA. */
export function teksRd(db: Database.Database = getDb()): string {
  const ev = aman(() => db.prepare(`SELECT r.pada, r.skor, r.aksi, r.cakupan_pct, r.wajib_hilang, r.lads, r.arah, t.symbol, t.chain, t.ca FROM pipa_rd r JOIN pipa_token t ON t.id = r.pipa_token_id ORDER BY r.pada DESC LIMIT 5`).all() as
    Array<{ pada: number; skor: number | null; aksi: string; cakupan_pct: number; wajib_hilang: string | null; lads: number | null; arah: string | null; symbol: string | null; chain: string; ca: string }>, []);
  const pa = aman(() => db.prepare("SELECT symbol, chain, status, skenario, entry_mc, sl_mc, mc_isi, pnl_pct, pada_antre FROM pipa_antre ORDER BY pada_antre DESC LIMIT 8").all() as
    Array<{ symbol: string | null; chain: string; status: string; skenario: string; entry_mc: number; sl_mc: number; mc_isi: number | null; pnl_pct: number | null; pada_antre: number }>, []);
  const u = (n: number | null): string => (n === null ? "❔" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
  return [
    "🏃 RUNNER DETECTION — 5 evaluasi T4 terakhir",
    ...(ev.length ? ev.map((e) => `${wib(e.pada).slice(11)} $${e.symbol ?? "?"} (${e.chain}) skor ${e.skor ?? "❔"}${e.arah ?? ""} · ${e.aksi} · cakupan ${e.cakupan_pct} %${e.wajib_hilang ? ` · wajib hilang: ${e.wajib_hilang}` : ""} · LADS ${e.lads ?? "❔"}`) : ["(belum ada evaluasi)"]),
    "", "🧾 Antrean paper PA (8 terbaru)",
    ...(pa.length ? pa.map((a) => `$${a.symbol ?? "?"} (${a.chain}) ${a.status} · skenario ${a.skenario} · entry ${u(a.entry_mc)} · SL ${u(a.sl_mc)}${a.mc_isi !== null ? ` · isi ${u(a.mc_isi)}` : ""}${a.pnl_pct !== null ? ` · ${a.pnl_pct >= 0 ? "+" : ""}${a.pnl_pct.toFixed(1)} %` : ""}`) : ["(kosong)"]),
    "UNKNOWN ≠ lolos. Skor = titik awal walk-forward, bukan probabilitas.",
  ].join("\n");
}

/** `/rs` — posisi yang dipantau Runner State + state terakhir. */
export function teksRs(db: Database.Database = getDb()): string {
  const pos = aman(() => db.prepare(`SELECT p.id, p.jenis, p.symbol, p.chain, p.ca, p.entry_mc, p.stop_mc, p.qty_sisa_pct, p.pnl_usd, p.state_terakhir,
      (SELECT skor FROM pipa_rs r WHERE r.pos_id = p.id ORDER BY pada DESC LIMIT 1) skor, (SELECT pita FROM pipa_rs r WHERE r.pos_id = p.id ORDER BY pada DESC LIMIT 1) pita,
      (SELECT saran FROM pipa_rs r WHERE r.pos_id = p.id ORDER BY pada DESC LIMIT 1) saran, (SELECT mc FROM pipa_rs r WHERE r.pos_id = p.id ORDER BY pada DESC LIMIT 1) mc
    FROM pipa_rs_pos p WHERE p.status = 'PANTAU' ORDER BY p.entry_ts`).all() as
    Array<{ id: number; jenis: string; symbol: string | null; chain: string; ca: string; entry_mc: number | null; stop_mc: number | null; qty_sisa_pct: number; pnl_usd: number; state_terakhir: string | null; skor: number | null; pita: string | null; saran: string | null; mc: number | null }>, []);
  const u = (n: number | null): string => (n === null ? "❔" : n >= 1e6 ? `$${(n / 1e6).toFixed(2)} jt` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`);
  const label: Record<string, string> = { PA: "paper PA (diterapkan)", BP: "LIVE BP (saran saja)", MANUAL: "manual (saran saja)" };
  return [
    `🧭 RUNNER STATE — ${pos.length} posisi dipantau (maks 6)`,
    ...(pos.length ? pos.map((p) => `$${p.symbol ?? "?"} (${p.chain}) · ${label[p.jenis] ?? p.jenis}\n   ${p.state_terakhir ?? "❔ belum dievaluasi"} · skor ${p.skor ?? "❔"} ${p.pita ?? ""} · saran ${p.saran ?? "❔"}\n   entry ${u(p.entry_mc)} → ${u(p.mc)} · TSL ${u(p.stop_mc)} · sisa ${p.qty_sisa_pct.toFixed(0)} %${p.jenis === "PA" ? ` · PnL paper $${p.pnl_usd.toFixed(2)}` : ""}\n   ${p.ca}`) : ["(tidak ada posisi — PA TERISI, BP live terbuka, atau /entry manual akan muncul di sini)"]),
    "BP live & manual: kartu SARAN saja, bot tidak mengirim order dari Runner State.",
  ].join("\n");
}
