// ============================================================================
// INTAKE-1 — REKONSILIASI BACA-SAJA pesan MEMEBADI → CA → resolusi → kandidat pipa → tahap/alasan terakhir (19 Sep 2026).
//   npx tsx src2/alat/intake-rekonsiliasi.ts [--db=<path>] [--jam=24] [--json] [--semua]
//
// Permintaan PM Astra ("integrasi intake ke profit", INTAKE-1): untuk N jam terakhir, tiap msg_id → ada teks/media → CA
// ditemukan → resolved → kandidat pipa → tahap/alasan terakhir; hitung CA-chain UNIK terpisah dari banyaknya pesan; daftar
// pesan RELEVAN yang hilang beserta penyebab. HANYA MEMBACA: DB dibuka `readonly`, tidak ada jaringan, tidak ada tulis, tidak
// ada backfill order. Tabel/kolom yang belum ada (migrasi 108 belum jalan) → dilaporkan "tidak tersedia", tidak melempar.
//
// RELEVAN = pesan yang (a) jenisnya call (sinyal / ca-member / x-shill), atau (b) memuat CA di teks/konteks, atau (c) media
// TANPA teks (rencana entri pemilik grup sering hanya gambar), atau (d) balasan ke pesan lain di topik ber-call. Ringkasan
// harian & kartu pamer (klaim-hasil) dicatat tetapi BUKAN kandidat.
// ============================================================================
import Database from "better-sqlite3";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { kunciCa, kunciLonggar } from "../pipa/identitas.js";

export type PenyebabHilang =
  | "MEDIA_TANPA_TEKS"          // gambar tanpa caption & tanpa konteks CA — isi gambar belum dibaca (OCR belum ada)
  | "TANPA_CA"                  // jenis call tetapi tidak ada CA di teks/konteks (ticker saja / tidak ada apa-apa)
  | "CA_KONTEKS_TIDAK_DIWARISI" // CA ada di pesan yang dibalas/tautan, pengirim bukan bot/pemilik → sengaja tidak jadi call
  | "UNRESOLVED"                // di antrean resolusi (menunggu retry)
  | "RESOLUSI_FINAL_GAGAL"      // AMBIGU / GAGAL_FINAL / EXPIRED
  | "TANPA_CALL"                // CA ada, tidak ada badi_call & tidak ada di antrean (celah lama: gagal resolusi sebelum INTAKE-1)
  | "CHAIN_TAK_DIKENAL"         // badi_call tanpa chain (token tidak ditemukan sumber mana pun)
  | "BELUM_DI_SEMESTA_ALPHA"    // badi_call ada, belum ada baris pipa_alpha (putaran alpha belum jalan / backfill / klaim)
  | "ALPHA_TIDAK_LAYAK"         // di pipa_alpha, layak = 0 (mis. hanya 1 keluarga sumber) → tidak pernah masuk corong
  | "LAYAK_BELUM_DI_CORONG";    // layak = 1 tetapi belum ada pipa_token

export interface BarisCaIntake { ca: string; asal: string; chain: string | null; call: boolean; antre: string | null; alpha: { layak: number; alasan: string | null; nKeluarga: number; longgar: boolean } | null; pipa: { status: string; tahap: string | null; alasan: string | null } | null; penyebab: PenyebabHilang | null }
export interface BarisPesanIntake { msgId: number; pada: number; kanal: string | null; jenis: string; pengirim: string | null; adaTeks: boolean; media: boolean; nVersi: number; balasKe: number | null; ca: BarisCaIntake[]; relevan: boolean; penyebab: PenyebabHilang | null }
export interface LaporanIntake {
  jam: number; dari: number; sampai: number; tersedia: { antre: boolean; konteks: boolean; pipa: boolean };
  nPesan: number; nRelevan: number; nPesanBerCa: number; nCaUnik: number; nCaUnikResolved: number; nCaUnikKandidat: number; nCaUnikDiCorong: number;
  perPenyebab: Partial<Record<PenyebabHilang, number>>; tahapTerakhir: Record<string, number>; pesan: BarisPesanIntake[];
}

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const JENIS_CALL = new Set(["sinyal", "ca-member", "x-shill"]);

export function rekonsiliasiIntake(db: Database.Database, now: number, jam: number): LaporanIntake {
  const ada = (t: string): boolean => aman(() => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t), false);
  const kolom = (t: string, k: string): boolean => aman(() => !!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = ?`).get(k), false);
  const dari = now - jam * 3600e3;
  const tersedia = { antre: ada("badi_resolusi_antre"), konteks: kolom("badi_pesan", "ca_konteks_json"), pipa: ada("pipa_alpha") && ada("pipa_token") };
  const lap: LaporanIntake = { jam, dari, sampai: now, tersedia, nPesan: 0, nRelevan: 0, nPesanBerCa: 0, nCaUnik: 0, nCaUnikResolved: 0, nCaUnikKandidat: 0, nCaUnikDiCorong: 0, perPenyebab: {}, tahapTerakhir: {}, pesan: [] };
  if (!ada("badi_pesan")) return lap;
  const kolMedia = kolom("badi_pesan", "punya_media");
  const pesan = db.prepare(
    `SELECT id, msg_id, pada_pesan, kanal, jenis, pengirim, teks, ca_json, ${kolMedia ? "punya_media" : "0 punya_media"}, ${tersedia.konteks ? "ca_konteks_json, balas_ke_msg_id" : "NULL ca_konteks_json, NULL balas_ke_msg_id"}
     FROM badi_pesan WHERE pada_pesan >= ? AND pada_pesan <= ? ORDER BY pada_pesan`,
  ).all(dari, now) as Array<{ id: number; msg_id: number; pada_pesan: number; kanal: string | null; jenis: string; pengirim: string | null; teks: string | null; ca_json: string | null; punya_media: number; ca_konteks_json: string | null; balas_ke_msg_id: number | null }>;
  const qVersi = ada("badi_pesan_versi") ? db.prepare("SELECT COUNT(*) n FROM badi_pesan_versi WHERE pesan_id = ?") : null;
  const qCall = ada("badi_call") ? db.prepare(`SELECT ca, chain, ${kolom("badi_call", "asal_ca") ? "asal_ca" : "NULL asal_ca"} FROM badi_call WHERE pesan_id = ?`) : null;
  const qAntre = tersedia.antre ? db.prepare("SELECT kunci, ca, status, kode, percobaan FROM badi_resolusi_antre WHERE pesan_id = ?") : null;
  // chain token TANPA badi_call: lewat indeks (chain, address) — tidak pernah memindai tokens per address / lower(kolom) (VPS 1 core)
  const qTok = ada("tokens") ? db.prepare("SELECT 1 FROM tokens WHERE chain = ? AND address = ?") : null;
  const CHAIN_EVM = ["robinhood", "bsc", "base", "ethereum", "arc"];
  const chainDariTokens = (ca: string): string | null => {
    if (!qTok) return null;
    for (const ch of /^0x/i.test(ca) ? CHAIN_EVM : ["solana"]) for (const ejaan of new Set([ca, kunciCa(ch, ca)])) if (aman(() => !!qTok.get(ch, ejaan), false)) return ch;
    return null;
  };
  const qAlpha = tersedia.pipa ? db.prepare("SELECT layak, alasan_layak, n_keluarga FROM pipa_alpha WHERE chain = ? AND ca_kunci = ?") : null;
  const qPipa = tersedia.pipa ? db.prepare("SELECT status, tahap_berhenti, alasan FROM pipa_token WHERE chain = ? AND ca_kunci = ? ORDER BY diperbarui_pada DESC LIMIT 1") : null;

  const unik = new Map<string, { resolved: boolean; kandidat: boolean; corong: boolean }>();
  for (const p of pesan) {
    lap.nPesan++;
    const caTeks = aman(() => JSON.parse(p.ca_json ?? "[]") as string[], []);
    const caKonteks = aman(() => JSON.parse(p.ca_konteks_json ?? "[]") as Array<{ ca: string; asal: string }>, []);
    const calls = (qCall ? aman(() => qCall.all(p.id) as Array<{ ca: string | null; chain: string | null; asal_ca: string | null }>, []) : []).filter((c) => c.ca !== null) as Array<{ ca: string; chain: string | null; asal_ca: string | null }>;
    const antre = qAntre ? aman(() => qAntre.all(p.id) as Array<{ kunci: string; ca: string | null; status: string; kode: string | null; percobaan: number }>, []) : [];
    const daftar = new Map<string, { ca: string; asal: string }>();
    for (const ca of caTeks) daftar.set(kunciCa(null, ca), { ca, asal: "teks" });
    for (const k of caKonteks) if (!daftar.has(kunciCa(null, k.ca))) daftar.set(kunciCa(null, k.ca), { ca: k.ca, asal: k.asal });
    for (const c of calls) if (!daftar.has(kunciCa(null, c.ca))) daftar.set(kunciCa(null, c.ca), { ca: c.ca, asal: c.asal_ca ?? "ticker→CA" });

    const baris: BarisCaIntake[] = [];
    for (const [k, x] of daftar) {
      const call = calls.find((c) => kunciCa(null, c.ca) === k) ?? null;
      const a = antre.find((r) => r.kunci === k) ?? null;
      const chain = call?.chain ?? chainDariTokens(x.ca);
      let alpha: BarisCaIntake["alpha"] = null; let pipa: BarisCaIntake["pipa"] = null;
      if (chain && qAlpha && qPipa) {
        const kunci = kunciCa(chain, x.ca);
        let ra = aman(() => qAlpha.get(chain, kunci) as { layak: number; alasan_layak: string | null; n_keluarga: number } | undefined, undefined); let longgar = false;
        if (!ra && kunciLonggar(x.ca) !== kunci) { ra = aman(() => qAlpha.get(chain, kunciLonggar(x.ca)) as typeof ra, undefined); longgar = !!ra; }   // baris lama (kunci huruf kecil) — berlabel, bukan identitas
        if (ra) alpha = { layak: ra.layak, alasan: ra.alasan_layak, nKeluarga: ra.n_keluarga, longgar };
        const rp = aman(() => (qPipa.get(chain, kunci) ?? (longgar ? qPipa.get(chain, kunciLonggar(x.ca)) : undefined)) as { status: string; tahap_berhenti: string | null; alasan: string | null } | undefined, undefined);
        if (rp) pipa = { status: rp.status, tahap: rp.tahap_berhenti, alasan: rp.alasan };
      }
      const diwarisi = x.asal === "teks" || !!call || !!a;
      const penyebab: PenyebabHilang | null = pipa ? null
        : !call && a ? (a.status === "UNRESOLVED" ? "UNRESOLVED" : a.status === "RESOLVED" ? "TANPA_CALL" : "RESOLUSI_FINAL_GAGAL")
          : !call ? (diwarisi ? "TANPA_CALL" : "CA_KONTEKS_TIDAK_DIWARISI")
            : !chain ? "CHAIN_TAK_DIKENAL" : !alpha ? "BELUM_DI_SEMESTA_ALPHA" : alpha.layak !== 1 ? "ALPHA_TIDAK_LAYAK" : "LAYAK_BELUM_DI_CORONG";
      baris.push({ ca: x.ca, asal: x.asal, chain, call: !!call, antre: a ? `${a.status}${a.kode ? ` [${a.kode}]` : ""} ×${a.percobaan}` : null, alpha, pipa, penyebab });
      const ku = `${chain ?? "?"}|${kunciCa(chain, x.ca)}`; const u = unik.get(ku) ?? { resolved: false, kandidat: false, corong: false };
      u.resolved ||= !!call; u.kandidat ||= alpha?.layak === 1 || !!pipa; u.corong ||= !!pipa; unik.set(ku, u);
      if (pipa) { const t = pipa.tahap ? `${pipa.status}@${pipa.tahap}` : pipa.status; lap.tahapTerakhir[t] = (lap.tahapTerakhir[t] ?? 0) + 1; }
    }
    const tickerSaja = antre.filter((r) => r.ca === null);
    const adaTeks = !!(p.teks && p.teks.trim()); const media = p.punya_media === 1;
    const retrospektif = p.jenis === "ringkasan" || p.jenis === "klaim-hasil";
    const relevan = !retrospektif && (JENIS_CALL.has(p.jenis) || baris.length > 0 || tickerSaja.length > 0 || (media && !adaTeks));
    const penyebab: PenyebabHilang | null = !relevan ? null
      : baris.length > 0 ? (baris.every((b) => b.penyebab !== null) ? baris[0]!.penyebab : null)
        : tickerSaja.length ? (tickerSaja.some((r) => r.status === "UNRESOLVED") ? "UNRESOLVED" : "RESOLUSI_FINAL_GAGAL")
          : media && !adaTeks ? "MEDIA_TANPA_TEKS" : "TANPA_CA";
    if (relevan) lap.nRelevan++;
    if (baris.length) lap.nPesanBerCa++;
    if (penyebab) lap.perPenyebab[penyebab] = (lap.perPenyebab[penyebab] ?? 0) + 1;
    lap.pesan.push({ msgId: p.msg_id, pada: p.pada_pesan, kanal: p.kanal, jenis: p.jenis, pengirim: p.pengirim, adaTeks, media, nVersi: qVersi ? aman(() => (qVersi.get(p.id) as { n: number }).n, 0) : 0, balasKe: p.balas_ke_msg_id, ca: baris, relevan, penyebab });
  }
  lap.nCaUnik = unik.size;
  for (const u of unik.values()) { if (u.resolved) lap.nCaUnikResolved++; if (u.kandidat) lap.nCaUnikKandidat++; if (u.corong) lap.nCaUnikDiCorong++; }
  return lap;
}

const wib = (ms: number): string => { const d = new Date(ms + 7 * 3600e3).toISOString(); return `${d.slice(8, 10)}/${d.slice(5, 7)} ${d.slice(11, 16)}`; };
export function teksRekonsiliasi(l: LaporanIntake, o: { semua?: boolean } = {}): string {
  const out: string[] = [
    `INTAKE-1 REKONSILIASI MEMEBADI — ${l.jam} jam (${wib(l.dari)} → ${wib(l.sampai)} WIB) — BACA-SAJA`,
    `tabel: antrean resolusi ${l.tersedia.antre ? "ada" : "TIDAK ADA (migrasi 108 belum jalan)"} · kolom konteks ${l.tersedia.konteks ? "ada" : "TIDAK ADA"} · pipa ${l.tersedia.pipa ? "ada" : "TIDAK ADA"}`,
    `pesan ${l.nPesan} · relevan ${l.nRelevan} · pesan ber-CA ${l.nPesanBerCa}`,
    `CA-chain UNIK ${l.nCaUnik} → resolved (badi_call) ${l.nCaUnikResolved} → kandidat pipa (alpha layak / di corong) ${l.nCaUnikKandidat} → di corong ${l.nCaUnikDiCorong}`,
    `tahap/alasan terakhir di corong (per kemunculan CA): ${Object.entries(l.tahapTerakhir).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}`,
    `pesan relevan yang BERHENTI sebelum corong, per penyebab: ${Object.entries(l.perPenyebab).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}`,
    "", o.semua ? "SEMUA pesan relevan:" : "Pesan relevan yang HILANG (berhenti sebelum corong):",
  ];
  for (const p of l.pesan.filter((x) => x.relevan && (o.semua || x.penyebab !== null))) {
    out.push(`#${p.msgId} ${wib(p.pada)} [${p.kanal ?? "?"}] ${p.jenis} · ${p.pengirim ?? "?"} · teks ${p.adaTeks ? "ya" : "TIDAK"} · media ${p.media ? "ya" : "tidak"}${p.nVersi ? ` · ${p.nVersi} suntingan` : ""}${p.balasKe ? ` · balas #${p.balasKe}` : ""} → ${p.penyebab ?? "OK"}`);
    for (const c of p.ca) out.push(`   ${c.ca} (${c.asal}) chain ${c.chain ?? "❔"} · call ${c.call ? "ya" : "TIDAK"}${c.antre ? ` · antre ${c.antre}` : ""} · alpha ${c.alpha ? `${c.alpha.layak === 1 ? "LAYAK" : "tidak layak"} (${c.alpha.nKeluarga} keluarga${c.alpha.longgar ? ", cocok LONGGAR" : ""})` : "—"} · corong ${c.pipa ? `${c.pipa.status}${c.pipa.tahap ? `@${c.pipa.tahap}` : ""} — ${(c.pipa.alasan ?? "").slice(0, 110)}` : "—"}${c.penyebab ? ` ⇒ ${c.penyebab}` : ""}`);
  }
  return out.join("\n");
}

// ── CLI (hanya bila berkas ini dijalankan langsung) ──
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n: string, d: string): string => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=") ?? d;
  const { DATA_DIR } = await import("../config.js");
  const db = new Database(arg("db", path.join(DATA_DIR, "hunter.db")), { readonly: true, fileMustExist: true });
  const l = rekonsiliasiIntake(db, Date.now(), Number(arg("jam", "24")));
  console.log(process.argv.includes("--json") ? JSON.stringify(l, null, 1) : teksRekonsiliasi(l, { semua: process.argv.includes("--semua") }));
  db.close();
}
