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
  const antre = aman(() => db.prepare("SELECT status, COUNT(*) n FROM pipa_token WHERE status LIKE 'T%' AND dibuat_pada >= ? GROUP BY status").all(dari) as Array<{ status: string; n: number }>, []);
  const siap = aman(() => db.prepare("SELECT symbol, chain, ca FROM pipa_token WHERE status IN ('PLAN', 'T4_ANTRE', 'SIAP') AND dibuat_pada >= ? ORDER BY diperbarui_pada DESC LIMIT 6").all(dari) as Array<{ symbol: string | null; chain: string; ca: string }>, []);
  const manual = satu("SELECT COUNT(*) n FROM pipa_token WHERE asal = 'manual' AND dibuat_pada >= ?", dari);
  return [
    `🧪 PIPA ${VERSI_PIPA} — corong hari ini (sejak 00:00 WIB)`,
    `Alpha tercatat ${nTercatat} → layak ${nLayak} → masuk corong ${nMasuk}`,
    baris("t0"), baris("t1"), baris("t2"), baris("t3"),
    `RUNNER DETECTION dipantau (PLAN/T4): ${v("status", "PLAN") + v("status", "T4_ANTRE") + v("status", "T4_JALAN")} · 📐 SIAP (RD ≥ 75): ${v("status", "SIAP")} · jendela habis: ${v("status", "T4_HABIS")} · NEW_PAIR menunggu jalur Ponyin: ${v("status", "NEW_PAIR_BELUM_ADA")} · entry manual: ${manual}`,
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
      `Sumber: ${sumberSinyal}`, `Ledger #${hasil.kid}. Pemantauan state pasca-entry menyusul di Fase 2 — sekarang HANYA dicatat. Tutup: /keluar ${ca}`,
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
