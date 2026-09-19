// PIPA — GERBANG CEPAT versi pipa `PIPA-GATE-1` (koreksi P1-6, 19 Sep 2026; audit PM Astra kritik 2, 5, 6).
//
// MEMBUNGKUS `gerbangBd` (BD-2, BEKU — tidak diubah satu karakter pun): lima gerbang (likuiditas, liq/MC, top10,
// extensions, rugcheck) dipakai APA ADANYA dari BD-2; TIGA gerbang diganti di sini:
//   (a) renounced  : LOLOS hanya bila mint DAN freeze DIKETAHUI nonaktif (false). Satu saja aktif = GAGAL. Selain itu
//                    UNKNOWN. Bug BD-2 (probe PM): mint=null + freeze=false → "keduanya dilepas". Di sini authority
//                    TIDAK diturunkan dari "tidak ada komponen risiko di skorRug" — hanya dari bendera eksplisit.
//                    Chain EVM: tidak berlaku (❔ tidak memblokir; mintable/pajak sudah di `extensions`).
//   (b) churn_bot  : aturan diturunkan dari MATRIKS kartu nyata (docs/riset/matriks-churn-badi.json, 67 kartu, pesan
//                    uji 13/22/274/275 dikeluarkan):
//                      sh>5 & vm>10 → FAIL 64/64 · sh? & vm>10 → FAIL 1/1 (msg 1464) · sh>5 & vm≤10 → PASS 1 (msg 341)
//                      + WARN 1 (msg 354) + FAIL 0.
//                    ⇒ vol24/MC > 10× = GAGAL (limb ini sendiri cukup). swaps/holder/jam > 5 TANPA vol/MC > 10× tidak
//                    pernah FAIL di sumber; dua kartu yang ada saling bertentangan (PASS vs WARN) → KONFLIK → WARN
//                    (tidak memblokir). TIDAK menebak AND: bila kelak ada kartu FAIL dengan sh saja, aturan ini salah
//                    dan harus naik versi.
//   (c) marketcap  : di luar $40k–$500k BUKAN REJECT → vonis `OUTSIDE_STANDARD_SCOPE` (nama lama `OUTSIDE_BADI_SCOPE` = alias baca); semua baris gerbang menjadi ❔
//                    "mentah" (ambang Badi tidak dikalibrasi di luar semestanya). Batas ikut DI DALAM:
//                    39.999 → DI_BAWAH · 40.000 & 500.000 → DALAM · 500.001 → DI_ATAS.
// PIPA-GATE-2 (19 Sep 2026 malam; data produksi: 12 dari 20 UNKNOWN T1 = "renounced tidak terukur", 7 = "extensions, rugcheck"):
//   (d) BUKTI LANGSUNG diteruskan ke gerbang: akun mint Solana via RPC (authority mint/freeze, daftar extension Token-2022,
//       TransferFee) dan skorRug SEGAR (dihitung T1 dari security/gmgn token ini) bila tabel `skor_rug` belum punya baris as-of.
//       Ambang TIDAK berubah; yang berubah hanya SUMBER bukti. Parse gagal / extension tak dikenal / pajak tak terbaca = TETAP
//       UNKNOWN (berkode). Bukti RPC yang BURUK (extension berbahaya, pajak > 0, authority aktif) = GAGAL.
//   (e) authority / freeze / extension DIPISAH dari SELLABILITY: authority nonaktif BUKAN bukti bisa dijual. Gerbang ini tidak
//       pernah menulis "bisa dijual"; baris `sellability` (tidak wajib, informasi) selalu tampil dengan status apa adanya.
//   (f) cek khas Solana di chain EVM = kode NOT_APPLICABLE (➖), bukan UNKNOWN; tidak dihitung dalam penyebut kepatuhan.
// Murni kecuali `bacaMasukanGerbangPipa` (pembaca snapshot as-of, READ-ONLY).
import type Database from "better-sqlite3";
import type { KodeStatus } from "./kodeStatus.js";
import { gerbangBd, paramBd, rugAsOf, type BarisGerbang, type HasilGerbang, type MasukanGerbang, type ParamBd, type VonisGerbang } from "../belajar/bd.js";

export const VERSI_GERBANG_PIPA = "PIPA-GATE-2";

export type LingkupBadi = "DALAM" | "DI_BAWAH" | "DI_ATAS" | "TAK_TERUKUR";
export type VonisGerbangPipa = HasilGerbang["vonis"] | "OUTSIDE_STANDARD_SCOPE";
/** Nama baru (perintah pemilik 19 Sep) + alias BACA untuk baris lama di pipa_nilai / pipa_token. */
export const VONIS_LUAR_LINGKUP = "OUTSIDE_STANDARD_SCOPE";
export const ALIAS_LUAR_LINGKUP = ["OUTSIDE_STANDARD_SCOPE", "OUTSIDE_BADI_SCOPE", "NEW_PAIR_BELUM_ADA"] as const;
export const adalahLuarLingkup = (s: string | null | undefined): boolean => !!s && (ALIAS_LUAR_LINGKUP as readonly string[]).includes(s);
export const ALASAN_DI_BAWAH = "MC < $40k (jalur new pair ditunda pemilik)";

export interface MasukanGerbangPipa extends Omit<MasukanGerbang, "mintAuthority" | "freezeAuthority"> {
  chain: string;
  /** true = AKTIF, false = DIKETAHUI nonaktif, null = tidak diketahui. WAJIB eksplisit (tidak ada turunan dari skorRug). */
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  /** (d) akun mint Solana via RPC. null/undefined = tidak dibaca. */
  otoritasRpc?: BuktiOtoritasRpc | null;
  /** (d) skorRug segar — dipakai HANYA bila `rug` (as-of tabel skor_rug) null. */
  rugSegar?: MasukanGerbang["rug"];
  /** (e) bukti yang MENGUKUR kemampuan jual (data honeypot pihak ketiga): true = honeypot, false = bukan, null = tidak terukur. */
  honeypot?: boolean | null;
}

/** Bentuk ringkas `cekStandar.OtoritasMint` (juga bentuk yang disimpan T0 di pipa_nilai.otoritas). */
export interface BuktiOtoritasRpc {
  ok: boolean; galat: string | null; program: string | null;
  authorityMint: boolean | null; authorityFreeze: boolean | null;
  extensions: string[] | null; extBerbahaya: string[]; extBendera: string[]; extTakDikenal: string[];
  pajakPct: number | null;
}

export interface BarisGerbangPipa extends BarisGerbang { kode?: KodeStatus }

export interface HasilGerbangPipa extends Omit<HasilGerbang, "vonis" | "baris"> {
  baris: BarisGerbangPipa[];
  vonis: VonisGerbangPipa;
  lingkup: LingkupBadi;
  versi: string;
  /** vonis BD-2 apa adanya untuk pembanding (tidak dipakai memutuskan). */
  vonisBd2: HasilGerbang["vonis"];
}

/** MURNI. Batas ikut di dalam semesta. */
export function lingkupBadi(mcUsd: number | null, p: Pick<ParamBd, "mcapMinUsd" | "mcapMaksUsd">): LingkupBadi {
  if (mcUsd === null || !Number.isFinite(mcUsd) || !(mcUsd > 0)) return "TAK_TERUKUR";
  if (mcUsd < p.mcapMinUsd) return "DI_BAWAH";
  if (mcUsd > p.mcapMaksUsd) return "DI_ATAS";
  return "DALAM";
}

/** MURNI. (a) */
export function gerbangRenounced(chain: string, mint: boolean | null, freeze: boolean | null): BarisGerbangPipa {
  if (chain !== "solana") return { nama: "renounced", wajib: false, vonis: "unknown", kode: "NOT_APPLICABLE", detail: "tidak berlaku di chain EVM (mint/freeze authority khas Solana) — lihat extensions & rugcheck" };
  if (mint === true || freeze === true) return { nama: "renounced", wajib: true, vonis: "gagal", detail: `${mint === true ? "mint" : ""}${mint === true && freeze === true ? " & " : ""}${freeze === true ? "freeze" : ""} authority masih AKTIF` };
  if (mint === false && freeze === false) return { nama: "renounced", wajib: true, vonis: "lolos", detail: "mint & freeze DIKETAHUI nonaktif" };
  const tahu = (x: boolean | null): string => (x === false ? "nonaktif" : "tidak diketahui");
  return { nama: "renounced", wajib: true, vonis: "unknown", kode: mint === null && freeze === null ? "FETCH_FAILED" : "PARTIAL_COVERAGE", detail: `mint ${tahu(mint)} · freeze ${tahu(freeze)} — keduanya harus DIKETAHUI nonaktif` };
}

/**
 * MURNI. (d) baris `extensions` Solana dari akun mint RPC. `bd` = baris BD-2 apa adanya (turunan skorRug).
 * Aturan (ambang BD-2 tidak berubah: pajak > 0 = GAGAL; bisa mint = GAGAL):
 *   bukti RPC buruk → GAGAL · BD-2 sudah GAGAL → tetap GAGAL · RPC bersih & LENGKAP (extension terbaca, semua dikenali, pajak
 *   terbaca, mint authority diketahui nonaktif) → LOLOS · selain itu UNKNOWN berkode. Tanpa bukti RPC → baris BD-2 apa adanya.
 */
export function gerbangExtensionsSolana(bd: BarisGerbang, o: BuktiOtoritasRpc | null | undefined): BarisGerbangPipa {
  if (!o) return bd.vonis === "unknown" ? { ...bd, kode: "FETCH_FAILED" } : bd;
  if (bd.vonis === "gagal") return bd;
  if (!o.ok) return bd.vonis === "unknown" ? { ...bd, kode: "FETCH_FAILED", detail: `${bd.detail} · RPC akun mint gagal: ${o.galat ?? "?"}` } : bd;
  const buruk = [...o.extBerbahaya.map((e) => `extension berbahaya ${e}`), ...(o.pajakPct !== null && o.pajakPct > 0 ? [`pajak transfer ${o.pajakPct.toFixed(1)} % (TransferFee)`] : []), ...(o.authorityMint === true ? ["mint authority AKTIF (bisa mint)"] : [])];
  if (buruk.length) return { nama: "extensions", wajib: true, vonis: "gagal", detail: `${buruk.join("; ")} — RPC akun mint` };
  if (o.extensions === null) return { nama: "extensions", wajib: true, vonis: "unknown", kode: "UNSUPPORTED", detail: "daftar extension Token-2022 tidak ter-parse — tidak ditebak aman" };
  if (o.extTakDikenal.length) return { nama: "extensions", wajib: true, vonis: "unknown", kode: "UNSUPPORTED", detail: `extension TIDAK dikenali: ${o.extTakDikenal.join(", ")} — tidak ditebak aman` };
  if (o.pajakPct === null) return { nama: "extensions", wajib: true, vonis: "unknown", kode: "PARTIAL_COVERAGE", detail: "TransferFee ada tetapi besarnya tidak terbaca" };
  if (o.authorityMint === null) return { nama: "extensions", wajib: true, vonis: "unknown", kode: "PARTIAL_COVERAGE", detail: "mint authority tidak terbaca → 'bisa mint' tidak terukur" };
  const daftar = o.program === "spl-token" ? "SPL klasik tanpa extension" : `Token-2022: ${o.extensions.length ? o.extensions.join(", ") : "tanpa extension"}`;
  return { nama: "extensions", wajib: true, vonis: "lolos", detail: `${daftar} · pajak 0 % · tidak mintable${o.extBendera.length ? ` · ⚠️ bendera: ${o.extBendera.join(", ")}` : ""} — RPC akun mint (pemeriksaan kontrak, BUKAN bukti bisa dijual)` };
}

/** MURNI. (e) SELLABILITY — baris informasi TIDAK wajib; hanya bukti yang mengukur kemampuan jual yang mengisinya. */
export function barisSellability(honeypot: boolean | null | undefined): BarisGerbangPipa {
  if (honeypot === true) return { nama: "sellability", wajib: false, vonis: "gagal", detail: "HONEYPOT menurut data keamanan (uji jual pihak ketiga)" };
  if (honeypot === false) return { nama: "sellability", wajib: false, vonis: "lolos", detail: "bukan honeypot menurut uji jual pihak ketiga" };
  return { nama: "sellability", wajib: false, vonis: "unknown", kode: "FETCH_FAILED", detail: "kemampuan jual TIDAK terukur — authority/freeze/extension bersih BUKAN bukti bisa dijual" };
}

/** MURNI. (b) — lihat matriks di kepala berkas. */
export function gerbangChurn(m: Pick<MasukanGerbang, "swapPerJam" | "holder" | "vol24Usd" | "mcapUsd">, p: Pick<ParamBd, "churnSwapPerHolderJam" | "churnVolMcKali">): BarisGerbang {
  const sh = m.swapPerJam !== null && m.holder !== null && m.holder > 0 ? m.swapPerJam / m.holder : null;
  const vm = m.vol24Usd !== null && m.mcapUsd !== null && m.mcapUsd > 0 ? m.vol24Usd / m.mcapUsd : null;
  const limb = [sh === null ? null : `${sh.toFixed(2)} swap/holder/jam`, vm === null ? null : `vol24/MC ${vm.toFixed(1)}×`].filter((x): x is string => x !== null);
  let vonis: VonisGerbang; let detail: string;
  if (vm !== null && vm > p.churnVolMcKali) { vonis = "gagal"; detail = `vol24/MC ${vm.toFixed(1)}× > ${p.churnVolMcKali}×${sh !== null ? ` · ${sh.toFixed(2)} swap/holder/jam` : ""}`; }
  else if (sh !== null && sh > p.churnSwapPerHolderJam) { vonis = "warn"; detail = `${sh.toFixed(2)} swap/holder/jam > ${p.churnSwapPerHolderJam} tetapi vol24/MC ${vm === null ? "tak terukur" : `${vm.toFixed(1)}× ≤ ${p.churnVolMcKali}×`} — sumber KONFLIK (msg 341 PASS vs 354 WARN) → WARN`; }
  else if (limb.length === 0) { vonis = "unknown"; detail = "tidak satu pun limb churn terukur"; }
  else { vonis = "lolos"; detail = `${limb.join(" · ")}${limb.length < 2 ? " (cakupan parsial)" : ""}`; }
  return { nama: "churn_bot", wajib: true, vonis, detail };
}

const IKON = (v: VonisGerbang, kode?: KodeStatus): string => (kode === "NOT_APPLICABLE" ? "➖" : v === "lolos" ? "✅" : v === "warn" ? "⚠️" : v === "gagal" ? "❌" : "❔");

/** MURNI. Gerbang cepat PIPA-GATE-2. */
export function gerbangPipa(m: MasukanGerbangPipa, p: ParamBd): HasilGerbangPipa {
  const rugDipakai = m.rug ?? m.rugSegar ?? null; const rugDariSegar = m.rug === null && !!m.rugSegar;
  const bd = gerbangBd({ mcapUsd: m.mcapUsd, liqUsd: m.liqUsd, vol24Usd: m.vol24Usd, holder: m.holder, swapPerJam: m.swapPerJam, top10Pct: m.top10Pct, pajakMaksPct: m.pajakMaksPct, rug: rugDipakai, mintAuthority: m.mintAuthority, freezeAuthority: m.freezeAuthority }, p);   // BD-2 apa adanya
  // Authority: bendera eksplisit pemanggil → bukti RPC (sumber langsung). Satu sumber bilang AKTIF = AKTIF.
  const o = m.chain === "solana" && m.otoritasRpc?.ok ? m.otoritasRpc : null;
  const gabung = (a: boolean | null, b: boolean | null | undefined): boolean | null => (a === true || b === true ? true : a ?? b ?? null);
  const mint = gabung(m.mintAuthority, o?.authorityMint); const freeze = gabung(m.freezeAuthority, o?.authorityFreeze);
  const lingkup = lingkupBadi(m.mcapUsd, p);
  const uang = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;
  let baris: BarisGerbangPipa[] = bd.baris.map((b): BarisGerbangPipa => {
    if (b.nama === "churn_bot") return gerbangChurn(m, p);
    if (b.nama === "renounced") return gerbangRenounced(m.chain, mint, freeze);
    if (b.nama === "extensions" && m.chain === "solana") return gerbangExtensionsSolana(b, m.otoritasRpc);
    if (b.nama === "rugcheck") return b.vonis === "unknown" ? { ...b, kode: "FETCH_FAILED" } : rugDariSegar ? { ...b, detail: `${b.detail} (skorRug SEGAR dihitung T1 — tabel skor_rug belum punya baris as-of)` } : b;
    if (b.nama === "marketcap_range" && (lingkup === "DI_BAWAH" || lingkup === "DI_ATAS")) {
      return { nama: b.nama, wajib: false, vonis: "unknown" as VonisGerbang, detail: `${uang(m.mcapUsd as number)} ${lingkup === "DI_BAWAH" ? `< ${uang(p.mcapMinUsd)}` : `> ${uang(p.mcapMaksUsd)}`} — di luar lingkup standar (bukan REJECT)` };
    }
    return b;
  });
  const luar = lingkup === "DI_BAWAH" || lingkup === "DI_ATAS";
  if (luar) {
    // Di luar semesta kalibrasi: nilai mentah tetap terlihat, TIDAK ADA yang lolos/gagal atas nama ambang standar.
    baris = baris.map((b): BarisGerbangPipa => (b.nama === "marketcap_range" ? { ...b, kode: "FILTERED" } : b.kode === "NOT_APPLICABLE" ? b : { nama: b.nama, wajib: false, vonis: "unknown" as VonisGerbang, kode: "FILTERED", detail: `mentah: ${b.detail}${b.vonis === "unknown" ? "" : ` (di dalam semesta = ${b.vonis})`}` }));
  }
  const nGagal = baris.filter((b) => b.wajib && b.vonis === "gagal").length;
  const nUnknown = baris.filter((b) => b.wajib && b.vonis === "unknown").length;
  const nOk = baris.filter((b) => b.vonis === "lolos").length;
  const nBerlaku = baris.filter((b) => b.kode !== "NOT_APPLICABLE").length;   // (f) cek tak-berlaku bukan penyebut
  baris.push(barisSellability(m.honeypot));                                   // (e) informasi — sesudah hitungan, tidak pernah ikut vonis/kepatuhan
  const vonis: VonisGerbangPipa = luar ? VONIS_LUAR_LINGKUP : nGagal > 0 ? "REJECT" : nUnknown > 0 ? "UNKNOWN" : "LOLOS";
  const nWarn = baris.filter((b) => b.vonis === "warn").length;
  const alasan = luar
    ? (lingkup === "DI_BAWAH" ? `OUTSIDE_STANDARD_SCOPE: ${ALASAN_DI_BAWAH} — MC ${uang(m.mcapUsd as number)} < ${uang(p.mcapMinUsd)}` : `OUTSIDE_STANDARD_SCOPE: di luar lingkup standar (> $500k): ambang standar tidak berlaku, nilai mentah — MC ${uang(m.mcapUsd as number)} > ${uang(p.mcapMaksUsd)}`)
    : nGagal > 0 ? `❌ ${baris.filter((b) => b.wajib && b.vonis === "gagal").map((b) => `${b.nama}: ${b.detail}`).join("; ")}`
      : nUnknown > 0 ? `❔ gerbang wajib tidak terukur: ${baris.filter((b) => b.wajib && b.vonis === "unknown").map((b) => `${b.nama}${b.kode ? ` [${b.kode}]` : ""}`).join(", ")}`
        : `gerbang wajib terlewati${nWarn ? ` (${nWarn} ⚠️)` : ""}`;
  return {
    vonis, lingkup, versi: VERSI_GERBANG_PIPA, vonisBd2: bd.vonis, baris, alasan, nGagal, nUnknown,
    skorKepatuhanPct: Math.round((nOk / Math.max(1, nBerlaku)) * 100),
    ringkas: baris.map((b) => `${IKON(b.vonis, b.kode)} ${b.nama}`).join(" · "),
  };
}

// ═══════════════════════════ Pembaca snapshot as-of (READ-ONLY) ═══════════════════════════

const aman = <T>(fn: () => T, jatuh: T): T => { try { return fn(); } catch { return jatuh; } };
const tigaNilai = (x: unknown): boolean | null => (x === true ? true : x === false ? false : null);

export interface OtoritasT0 { mintAuthority: boolean | null; freezeAuthority: boolean | null }
/** (d) bukti langsung yang diteruskan corong T1 → gerbang. Semua opsional; ketiadaan = perilaku PIPA-GATE-1. */
export interface BuktiLangsungGerbang { otoritasRpc?: BuktiOtoritasRpc | null; rugSegar?: MasukanGerbang["rug"]; honeypot?: boolean | null }
export interface HasilGerbangCepatPipa { gerbang: HasilGerbangPipa | null; pasokan: number | null; liq: number | null; mcap: number | null; sumberOtoritas: string }

/**
 * Padanan `penulisRencana.forensikRencana` untuk pipa: snapshot as-of terakhir + `security_json` → `gerbangPipa`.
 * Authority: `tokens.security_json` (eksplisit) → cadangan: hasil cek T0 (`pipa_nilai` T0 `keamanan`) → null.
 * Kueri hanya lewat kunci primer / indeks (token_id, ts) — tanpa `lower(kolom)`.
 */
export function bacaGerbangCepatPipa(db: Database.Database, tokenId: number | null, chain: string, kini: number, t0: OtoritasT0 | null = null, bukti: BuktiLangsungGerbang | null = null): HasilGerbangCepatPipa {
  const kosong: HasilGerbangCepatPipa = { gerbang: null, pasokan: null, liq: null, mcap: null, sumberOtoritas: "tidak ada" };
  if (tokenId === null) return kosong;
  const s = aman(() => db.prepare(
    "SELECT price_usd p, liquidity_usd liq, mcap_usd mcap, holder_count hold, vol24h_usd vol24 FROM token_snapshots WHERE token_id = ? AND ts <= ? AND price_usd > 0 ORDER BY ts DESC LIMIT 1",
  ).get(tokenId, kini) as { p: number; liq: number | null; mcap: number | null; hold: number | null; vol24: number | null } | undefined, undefined);
  if (!s) return kosong;
  const tok = aman(() => db.prepare("SELECT security_json, gmgn_json FROM tokens WHERE id = ?").get(tokenId) as { security_json: string | null; gmgn_json: string | null } | undefined, undefined);
  const sec = aman(() => JSON.parse(tok?.security_json ?? "null") as { top10HolderPct?: number; mintAuthority?: boolean | null; freezeAuthority?: boolean | null; buyTaxPct?: number | null; sellTaxPct?: number | null; isHoneypot?: boolean | null } | null, null);
  const gm = aman(() => JSON.parse(tok?.gmgn_json ?? "null") as { top10HolderRate?: number } | null, null);
  const top10 = sec && typeof sec.top10HolderPct === "number" ? sec.top10HolderPct
    : gm && typeof gm.top10HolderRate === "number" ? (gm.top10HolderRate <= 1 ? gm.top10HolderRate * 100 : gm.top10HolderRate) : null;
  const mintSec = tigaNilai(sec?.mintAuthority); const freezeSec = tigaNilai(sec?.freezeAuthority);
  const mint = mintSec ?? t0?.mintAuthority ?? null; const freeze = freezeSec ?? t0?.freezeAuthority ?? null;
  const rpc = chain === "solana" && bukti?.otoritasRpc?.ok ? bukti.otoritasRpc : null;
  const asal = (s: boolean | null, t: boolean | null | undefined, r: boolean | null | undefined): string => (s !== null ? "security_json" : t != null ? "cek T0" : r != null ? "RPC akun mint" : "tidak ada");
  const sumberOtoritas = `mint:${asal(mintSec, t0?.mintAuthority, rpc?.authorityMint)} · freeze:${asal(freezeSec, t0?.freezeAuthority, rpc?.authorityFreeze)}`;
  const gerbang = gerbangPipa({
    chain, mcapUsd: s.mcap, liqUsd: s.liq, vol24Usd: s.vol24, holder: s.hold, swapPerJam: null, top10Pct: top10,
    rug: rugAsOf(db, tokenId, kini), mintAuthority: mint, freezeAuthority: freeze,
    otoritasRpc: bukti?.otoritasRpc ?? null, rugSegar: bukti?.rugSegar ?? null, honeypot: bukti?.honeypot ?? tigaNilai(sec?.isHoneypot),
  }, paramBd());
  return { gerbang, liq: s.liq, mcap: s.mcap, pasokan: s.mcap !== null && s.mcap > 0 && s.p > 0 ? s.mcap / s.p : null, sumberOtoritas };
}
