// PIPA — STANDARD CHECK (T0) pelengkap: mengurangi "❔" TANPA mengarang bukti (perintah pemilik + koreksi PM 19 Sep 2026).
//
// 1. VALUASI BERJENJANG (MURNI): DexScreener marketCap → fdv → GMGN mcap → harga × pasokan. Tiap nilai membawa
//    `jenis` (mc_sirkulasi | fdv | proksi_total_supply) + sumber + as_of. FDV / harga×total supply BUKAN market cap beredar:
//    ia BATAS ATAS MC. Untuk batas jalur $40k: proksi < $40k → pasti < $40k (MC ≤ FDV); proksi di [batas, batas×margin) →
//    jalur UNKNOWN berlabel (MC beredar bisa di bawah batas); tidak pernah diam-diam dipakai sebagai "market cap".
// 2. OTORITAS MINT SOLANA via RPC (`getAccountInfo` jsonParsed, 1 panggilan): authority_mint, authority_freeze, program,
//    extensions Token-2022 (daftar EKSPLISIT yang dikenali; nama tak dikenal / parse gagal → UNKNOWN), pajak (TransferFee).
//    INI PEMERIKSAAN OTORITAS KONTRAK, BUKAN uji bisa-jual: authority aktif = BENDERA risiko; nonaktif TIDAK membuktikan
//    aman. `sellability` tetap UNKNOWN kecuali ada bukti yang MENGUKURNYA (data honeypot GMGN/GoPlus). RPC saja tidak
//    pernah menghasilkan "honeypot: bukan". Rujukan extension: https://solana.com/docs/tokens/extensions
// 3. RETRY (MURNI): UNKNOWN karena data gagal diambil / cakupan wajib kosong ≠ vonis final → antre ulang 5/15/45 menit,
//    maks 3×, dengan KEDALUWARSA (kandidat basi → EXPIRED, disimpan, bukan dihapus). Tiap layanan ulang mengambil data SEGAR.
import type { JalurPipa } from "./corong.js";

// ═══════════════════════════ 1. Valuasi ═══════════════════════════
export type JenisValuasi = "mc_sirkulasi" | "fdv" | "proksi_total_supply";
export interface Valuasi { nilai: number; jenis: JenisValuasi; sumber: string; asOf: number }
export interface MasukanValuasi {
  dsMarketCap?: number | null; dsFdv?: number | null; gmgnMcap?: number | null; harga?: number | null;
  pasokanSirkulasi?: number | null; pasokanTotal?: number | null; sumberPasokan?: string | null; asOf: number;
}
const pos = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;

export function valuasiBerjenjang(m: MasukanValuasi): Valuasi | null {
  const hampirSama = (a: number, b: number): boolean => Math.abs(a / b - 1) < 0.001;
  if (pos(m.harga) && pos(m.pasokanSirkulasi)) return { nilai: m.harga * m.pasokanSirkulasi, jenis: "mc_sirkulasi", sumber: `harga × pasokan beredar (${m.sumberPasokan ?? "?"})`, asOf: m.asOf };
  // DexScreener mengisi marketCap = fdv bila pasokan beredar tidak diketahui → sama persis = TIDAK terbukti beredar.
  if (pos(m.dsMarketCap) && !(pos(m.dsFdv) && hampirSama(m.dsMarketCap, m.dsFdv))) return { nilai: m.dsMarketCap, jenis: "mc_sirkulasi", sumber: "dexscreener.marketCap", asOf: m.asOf };
  if (pos(m.dsMarketCap)) return { nilai: m.dsMarketCap, jenis: "fdv", sumber: "dexscreener.marketCap (= fdv; pasokan beredar tak diketahui)", asOf: m.asOf };
  if (pos(m.dsFdv)) return { nilai: m.dsFdv, jenis: "fdv", sumber: "dexscreener.fdv", asOf: m.asOf };
  if (pos(m.gmgnMcap)) return { nilai: m.gmgnMcap, jenis: "fdv", sumber: "gmgn.market_cap (metode pasokan tak dinyatakan → diperlakukan FDV)", asOf: m.asOf };
  if (pos(m.harga) && pos(m.pasokanTotal)) return { nilai: m.harga * m.pasokanTotal, jenis: "proksi_total_supply", sumber: `harga × total supply (${m.sumberPasokan ?? "?"})`, asOf: m.asOf };
  return null;
}
export const LABEL_VALUASI: Record<JenisValuasi, string> = { mc_sirkulasi: "MC beredar", fdv: "FDV (bukan MC beredar)", proksi_total_supply: "PROKSI harga×total supply (bukan MC beredar)" };

export interface JalurValuasi { jalur: JalurPipa | null; label: string; proksiDekatBatas: boolean }
/** Pemilih jalur yang TAHU jenis valuasi. `dasar` = pemilih lama (`corong.jalurDari`) — dipakai apa adanya untuk nilai yang sah. */
export function jalurDariValuasi(v: Valuasi | null, umurJam: number | null, dasar: (umurJam: number | null, mc: number | null) => JalurPipa | null, o: { batasBawahUsd: number; batasAtasUsd: number; margin: number }): JalurValuasi {
  if (!v) return { jalur: null, label: "valuasi tidak terukur dari sumber mana pun", proksiDekatBatas: false };
  if (v.jenis === "mc_sirkulasi") return { jalur: dasar(umurJam, v.nilai), label: `${LABEL_VALUASI[v.jenis]} — ${v.sumber}`, proksiDekatBatas: false };
  // FDV/proksi = BATAS ATAS MC beredar
  if (v.nilai < o.batasBawahUsd) return { jalur: dasar(umurJam, v.nilai), label: `${LABEL_VALUASI[v.jenis]} $${Math.round(v.nilai)} < batas — MC beredar ≤ nilai ini, jadi pasti di bawah batas`, proksiDekatBatas: false };
  if (v.nilai < o.batasBawahUsd * o.margin) return { jalur: null, label: `UNKNOWN: hanya ${LABEL_VALUASI[v.jenis]} $${Math.round(v.nilai)} — dekat batas $${o.batasBawahUsd}; MC beredar bisa di bawahnya`, proksiDekatBatas: true };
  if (v.nilai >= o.batasAtasUsd && v.nilai < o.batasAtasUsd * o.margin) return { jalur: dasar(umurJam, v.nilai), label: `${LABEL_VALUASI[v.jenis]} $${Math.round(v.nilai)} — dekat batas atas $${o.batasAtasUsd}: lingkup standar ❔ (MC beredar bisa masih di dalam)`, proksiDekatBatas: true };
  return { jalur: dasar(umurJam, v.nilai), label: `${LABEL_VALUASI[v.jenis]} — ${v.sumber}`, proksiDekatBatas: false };
}

// ═══════════════════════════ 2. Otoritas mint Solana ═══════════════════════════
export const PROGRAM_SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const PROGRAM_T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/** Extension yang DIKENALI modul ini. Nama di luar daftar → status extensions = UNKNOWN (tidak ditebak aman). */
export const EXT_JINAK = ["metadataPointer", "tokenMetadata", "groupPointer", "tokenGroup", "groupMemberPointer", "tokenGroupMember", "uninitialized"] as const;
export const EXT_BENDERA = ["mintCloseAuthority", "confidentialTransferMint", "confidentialTransferFeeConfig", "interestBearingConfig", "scaledUiAmountConfig"] as const;
export const EXT_BERBAHAYA = ["nonTransferable", "permanentDelegate", "transferHook", "defaultAccountState", "pausable", "pausableConfig"] as const;

export interface OtoritasMint {
  ok: boolean; galat: string | null; sumber: "rpc-solana";
  program: "spl-token" | "token-2022" | null;
  authorityMint: boolean | null;      // true = AKTIF (bendera risiko) · false = dicabut · null = tak terbaca
  authorityFreeze: boolean | null;
  extensions: string[] | null;        // null = tak terbaca; [] = tidak ada
  extBerbahaya: string[]; extBendera: string[]; extTakDikenal: string[];
  pajakPct: number | null;            // TransferFee terbesar (lama/baru); SPL klasik = 0 (program tidak punya pajak transfer)
  pasokanTotal: number | null; desimal: number | null;
}
const kosongOtoritas = (galat: string): OtoritasMint => ({ ok: false, galat, sumber: "rpc-solana", program: null, authorityMint: null, authorityFreeze: null, extensions: null, extBerbahaya: [], extBendera: [], extTakDikenal: [], pajakPct: null, pasokanTotal: null, desimal: null });

/** MURNI: hasil `getAccountInfo` jsonParsed → OtoritasMint. Bentuk tak dikenal → ok=false (UNKNOWN), tidak pernah "aman". */
export function uraiAkunMint(hasil: unknown): OtoritasMint {
  const v = (hasil as { value?: { owner?: string; data?: unknown } | null } | null)?.value;
  if (v === null || v === undefined) return kosongOtoritas("akun mint tidak ditemukan");
  const program = v.owner === PROGRAM_SPL ? "spl-token" : v.owner === PROGRAM_T22 ? "token-2022" : null;
  if (!program) return kosongOtoritas(`pemilik akun bukan program token (${String(v.owner).slice(0, 12)}…)`);
  const parsed = (v.data as { parsed?: { type?: string; info?: Record<string, unknown> } } | null)?.parsed;
  if (!parsed || parsed.type !== "mint" || !parsed.info) return { ...kosongOtoritas("data akun tidak ter-parse sebagai mint (jsonParsed gagal)"), program };
  const info = parsed.info;
  // jsonParsed: authority dicabut = null; aktif = alamat; kunci hilang = TIDAK terbaca (null, bukan "dicabut")
  const aktif = (kunci: string): boolean | null => (!(kunci in info) ? null : info[kunci] === null ? false : typeof info[kunci] === "string" && (info[kunci] as string).length > 0 ? true : null);
  const desimal = typeof info["decimals"] === "number" ? (info["decimals"] as number) : null;
  const pasokanMentah = typeof info["supply"] === "string" || typeof info["supply"] === "number" ? Number(info["supply"]) : NaN;
  const out: OtoritasMint = { ok: true, galat: null, sumber: "rpc-solana", program, authorityMint: aktif("mintAuthority"), authorityFreeze: aktif("freezeAuthority"),
    extensions: program === "spl-token" ? [] : null, extBerbahaya: [], extBendera: [], extTakDikenal: [], pajakPct: program === "spl-token" ? 0 : null,
    pasokanTotal: Number.isFinite(pasokanMentah) && desimal !== null ? pasokanMentah / 10 ** desimal : null, desimal };
  if (program === "token-2022") {
    const ext = info["extensions"];
    if (ext === undefined) { out.extensions = []; out.pajakPct = 0; }
    else if (!Array.isArray(ext)) { out.extensions = null; }
    else {
      out.extensions = []; let pajak = 0; let pajakTerbaca = true;
      for (const e of ext as Array<{ extension?: unknown; state?: Record<string, unknown> }>) {
        const nama = typeof e?.extension === "string" ? e.extension : null;
        if (!nama) { out.extTakDikenal.push("(tanpa nama)"); continue; }
        out.extensions.push(nama);
        const st = e.state ?? {};
        if (nama === "transferFeeConfig") {
          const bps = [st["newerTransferFee"], st["olderTransferFee"]].map((f) => Number((f as { transferFeeBasisPoints?: unknown } | undefined)?.transferFeeBasisPoints)).filter((n) => Number.isFinite(n));
          if (bps.length) pajak = Math.max(pajak, ...bps.map((b) => b / 100)); else pajakTerbaca = false;
        } else if (nama === "defaultAccountState") { if (String(st["accountState"] ?? "").toLowerCase() === "frozen") out.extBerbahaya.push("defaultAccountState=frozen"); else out.extBendera.push(nama); }
        else if (nama === "transferHook") { if (st["programId"]) out.extBerbahaya.push(nama); else out.extBendera.push("transferHook (tanpa program)"); }
        else if (nama === "permanentDelegate") { if (st["delegate"]) out.extBerbahaya.push(nama); else out.extBendera.push("permanentDelegate (kosong)"); }
        else if ((EXT_BERBAHAYA as readonly string[]).includes(nama)) out.extBerbahaya.push(nama);
        else if ((EXT_BENDERA as readonly string[]).includes(nama)) out.extBendera.push(nama);
        else if (!(EXT_JINAK as readonly string[]).includes(nama)) out.extTakDikenal.push(nama);
      }
      out.pajakPct = pajakTerbaca ? pajak : null;
    }
  }
  return out;
}

export type BacaRpc = (method: string, params: unknown[]) => Promise<unknown>;
export async function bacaOtoritasMint(ca: string, rpc?: BacaRpc): Promise<OtoritasMint> {
  try {
    const panggil = rpc ?? (async (m: string, p: unknown[]) => (await import("../dagang/solanaRpc.js")).rpcSolana(m, p, 8_000));
    return uraiAkunMint(await panggil("getAccountInfo", [ca, { encoding: "jsonParsed", commitment: "confirmed" }]));
  } catch (err) { return kosongOtoritas(`RPC gagal: ${String(err instanceof Error ? err.message : err).slice(0, 100)}`); }
}

// ═══════════════════════════ 3. Retry + kedaluwarsa ═══════════════════════════
export type JenisUnknown = "GALAT_AMBIL" | "CAKUPAN";
export interface KeputusanUlang { aksi: "ULANG" | "FINAL" | "EXPIRED"; cobaLagiPada: number | null; alasan: string }
/** `percobaan` = jumlah percobaan yang SUDAH selesai (termasuk yang ini). */
export function putuskanUlang(o: { percobaan: number; dibuatPada: number; now: number; jedaMenit: number[]; kedaluwarsaMenit: number }): KeputusanUlang {
  const umur = (o.now - o.dibuatPada) / 60_000;
  if (o.percobaan > o.jedaMenit.length) return { aksi: "FINAL", cobaLagiPada: null, alasan: `UNKNOWN FINAL sesudah ${o.percobaan} percobaan` };
  const jeda = o.jedaMenit[o.percobaan - 1]!;
  if (umur + jeda > o.kedaluwarsaMenit) return { aksi: "EXPIRED", cobaLagiPada: null, alasan: `kandidat kedaluwarsa (umur ${umur.toFixed(0)} mnt + jeda ${jeda} mnt > ${o.kedaluwarsaMenit} mnt) — disimpan EXPIRED, tidak dilayani dengan data basi` };
  return { aksi: "ULANG", cobaLagiPada: o.now + jeda * 60_000, alasan: `percobaan ${o.percobaan}/${o.jedaMenit.length + 1} belum terukur → coba lagi ${jeda} mnt lagi dengan data SEGAR` };
}
