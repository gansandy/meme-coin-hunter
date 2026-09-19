// UJI PIPA — STANDARD CHECK (T0) minim "❔": valuasi berjenjang berjenis, otoritas mint RPC, retry + EXPIRED, scan tidak
// memblokir, batas chain, SIAP legacy. SQLite in-memory, TANPA jaringan.   npx tsx src2/alat/uji-pipa-t0.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import type { HasilScan } from "../belajar/scanGrup.js";
import { getConfig } from "../config.js";
import { corongTick, jalurDari, tundaChainLain, vonisT0, type AlatPipa } from "../pipa/corong.js";
import { alphaMasukChain } from "../pipa/alphaMasuk.js";
import { jalurDariValuasi, putuskanUlang, uraiAkunMint, valuasiBerjenjang, PROGRAM_SPL, PROGRAM_T22, type OtoritasMint } from "../pipa/cekStandar.js";
import { teksPipa } from "../pipa/perintah.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const KINI = 1_789_000_200_000; const MENIT = 60_000;
type X = { harga?: number | null; mc?: number | null; liq?: number | null; adaData?: boolean; honeypot?: boolean | null; mint?: boolean | null; freeze?: boolean | null; pajak?: number | null; chain?: string };
const cek = (x: X = {}): ObjekCek => ({
  ca: "CA", chain: x.chain ?? "solana", simbol: "UJI", nama: null, pada: KINI, tokenId: null,
  pasar: { harga: "harga" in x ? x.harga : 0.001, mc: "mc" in x ? x.mc : 200_000, liq: "liq" in x ? x.liq : 60_000, umurMenit: 600, pairCreatedAt: null, vol24: null, vol1: null, turnover: null, volPerHolder: null, beli1: null, jual1: null, hargaH1Pct: null, hargaH24Pct: null, sumberHarga: "dexscreener" },
  keamanan: { adaData: x.adaData ?? true, honeypot: "honeypot" in x ? x.honeypot : false, pajakBeliPct: "pajak" in x ? x.pajak : 0, pajakJualPct: "pajak" in x ? x.pajak : 0, mintable: null, openSource: null, lpLockedPct: null, lpLockedOrBurned: null, freezeAuthority: "freeze" in x ? x.freeze : false, mintAuthority: "mint" in x ? x.mint : false, creatorPct: null, lockedRatio: null },
  distribusi: { holderCount: null, top10Pct: null, bundlePct: null, sniperPct: null, devPct: null, freshPct: null, ratWalletPct: null, botDegenPct: null, smartMoney: null, kol: null, launchpad: null, launchpadProgress: null, holdersTop: [] },
} as unknown as ObjekCek);
const akun = (owner: string, info: Record<string, unknown> | null): unknown => ({ value: { owner, data: info ? { parsed: { type: "mint", info } } : ["AAAA", "base64"] } });
const mintBersih = { mintAuthority: null, freezeAuthority: null, supply: "1000000000000000", decimals: 6 };

console.log("\n1. Valuasi berjenjang: nilai + JENIS + sumber + as_of; FDV/proksi ≠ MC beredar");
{
  const a = valuasiBerjenjang({ dsMarketCap: 120_000, dsFdv: 400_000, asOf: KINI });
  harap(a?.jenis === "mc_sirkulasi" && a.nilai === 120_000 && a.asOf === KINI && /marketCap/.test(a.sumber), "DexScreener marketCap ≠ fdv → mc_sirkulasi");
  const b = valuasiBerjenjang({ dsMarketCap: 400_000, dsFdv: 400_000, asOf: KINI });
  harap(b?.jenis === "fdv", "marketCap == fdv (DexScreener mengisi fdv saat pasokan beredar tak diketahui) → berlabel FDV, bukan MC beredar");
  harap(valuasiBerjenjang({ dsFdv: 90_000, asOf: KINI })?.jenis === "fdv" && valuasiBerjenjang({ gmgnMcap: 90_000, asOf: KINI })?.jenis === "fdv", "hanya fdv / hanya GMGN mcap → FDV");
  const c = valuasiBerjenjang({ harga: 0.0005, pasokanTotal: 1e9, sumberPasokan: "totalSupply() robinhood", asOf: KINI });
  harap(c?.jenis === "proksi_total_supply" && c.nilai === 500_000, "Robinhood $Click (harga & likuiditas ADA, mc null): harga × totalSupply on-chain → PROKSI berlabel (sebelumnya seluruh 'pasar' ❔)");
  harap(valuasiBerjenjang({ harga: null, pasokanTotal: 1e9, asOf: KINI }) === null && valuasiBerjenjang({ asOf: KINI }) === null, "semua sumber gagal → null (baru di sini UNKNOWN)");
  // totalSupply ≠ circulatingSupply: nilai MENYEBERANG batas $40k karena beda metode
  const total = valuasiBerjenjang({ harga: 0.00006, pasokanTotal: 1e9, asOf: KINI })!;                       // $60k proksi
  const edar = valuasiBerjenjang({ harga: 0.00006, pasokanSirkulasi: 0.5e9, pasokanTotal: 1e9, sumberPasokan: "uji", asOf: KINI })!;   // $30k MC beredar
  const o = { batasBawahUsd: 40_000, batasAtasUsd: 500_000, margin: 2 };
  const jt = jalurDariValuasi(total, 10, jalurDari, o), je = jalurDariValuasi(edar, 10, jalurDari, o);
  harap(total.nilai === 60_000 && edar.nilai === 30_000 && je.jalur === "NEW_PAIR" && jt.jalur === null && jt.proksiDekatBatas && /UNKNOWN/.test(jt.label), `total supply 1 M vs beredar 0,5 M: proksi $60k (di atas batas) vs MC beredar $30k (di bawah) → proksi TIDAK dipakai diam-diam: jalur ${jt.jalur} "${jt.label}"`);
  harap(jalurDariValuasi(valuasiBerjenjang({ dsFdv: 25_000, asOf: KINI }), 10, jalurDari, o).jalur === "NEW_PAIR", "FDV $25k < $40k → pasti NEW_PAIR (MC beredar ≤ FDV)");
  harap(jalurDariValuasi(valuasiBerjenjang({ dsFdv: 200_000, asOf: KINI }), 10, jalurDari, o).jalur === "STRUKTUR" && jalurDariValuasi(valuasiBerjenjang({ dsFdv: 700_000, asOf: KINI }), 10, jalurDari, o).proksiDekatBatas, "FDV $200k jauh dari batas → STRUKTUR berlabel FDV; FDV $700k dekat batas atas $500k → ditandai ❔ lingkup");
  harap(jalurDariValuasi(null, 10, jalurDari, o).jalur === null, "tanpa valuasi → jalur null");
}

console.log("\n2. Otoritas mint via RPC = pemeriksaan OTORITAS, bukan bukti bisa-jual");
{
  const spl = uraiAkunMint(akun(PROGRAM_SPL, mintBersih));
  harap(spl.ok && spl.program === "spl-token" && spl.authorityMint === false && spl.authorityFreeze === false && spl.pajakPct === 0 && spl.pasokanTotal === 1e9 && spl.extensions?.length === 0, "SPL klasik: mint/freeze dicabut, pajak 0 (program tanpa pajak transfer), total supply 1 M");
  const aktif = uraiAkunMint(akun(PROGRAM_SPL, { ...mintBersih, freezeAuthority: "Frz111" }));
  harap(aktif.authorityFreeze === true && vonisT0(cek({ freeze: null, mint: null }), null, "solana", { otoritas: aktif }).vonis === "TOLAK", "freeze authority AKTIF → bendera risiko → TOLAK (aturan lama, kini terukur)");
  const t22 = uraiAkunMint(akun(PROGRAM_T22, { ...mintBersih, extensions: [{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 300 }, olderTransferFee: { transferFeeBasisPoints: 1500 } } }, { extension: "tokenMetadata", state: {} }] }));
  harap(t22.pajakPct === 15 && t22.extBerbahaya.length === 0 && vonisT0(cek({ pajak: null }), null, "solana", { otoritas: t22 }).vonis === "TOLAK", "Token-2022 TransferFee: pajak = maks(lama, baru) = 15 % → TOLAK (≥ 10 %, aturan pajak lama)");
  const hook = uraiAkunMint(akun(PROGRAM_T22, { ...mintBersih, extensions: [{ extension: "transferHook", state: { programId: "Hook111" } }, { extension: "permanentDelegate", state: { delegate: "Del111" } }, { extension: "defaultAccountState", state: { accountState: "frozen" } }] }));
  harap(hook.extBerbahaya.length === 3 && vonisT0(cek(), null, "solana", { otoritas: hook }).vonis === "TOLAK", `extension berbahaya (${hook.extBerbahaya.join(", ")}) → TOLAK`);
  const asing = uraiAkunMint(akun(PROGRAM_T22, { ...mintBersih, extensions: [{ extension: "extensionMasaDepan", state: {} }] }));
  const vAsing = vonisT0(cek(), null, "solana", { otoritas: asing });
  harap(asing.extTakDikenal.length === 1 && vAsing.periksa.find((p) => p.nama === "extensions")?.vonis === "UNKNOWN", "extension TIDAK dikenal → extensions ❔ (tidak ditebak aman)");
  const gagalParse = uraiAkunMint(akun(PROGRAM_T22, null));
  harap(!gagalParse.ok && gagalParse.authorityMint === null && uraiAkunMint({ value: null }).ok === false && uraiAkunMint(akun("ProgramLain", mintBersih)).ok === false, "parse gagal / akun tidak ada / bukan program token → tetap UNKNOWN");
  harap(uraiAkunMint(akun(PROGRAM_SPL, { supply: "1", decimals: 0 })).authorityMint === null, "kunci authority HILANG ≠ dicabut → null");
  // sellability TIDAK pernah diisi RPC
  const v = vonisT0(cek({ adaData: false, honeypot: null, mint: null, freeze: null, pajak: null }), null, "solana", { otoritas: spl });
  const hp = v.periksa.find((p) => p.nama === "honeypot")!;
  harap(v.vonis === "LOLOS" && hp.vonis === "UNKNOWN" && /BUKAN uji jual/.test(hp.detail) && !/bukan honeypot/.test(hp.detail), "GREENLAND (honeypot & mint/freeze null): RPC mengisi mint/freeze + pajak + data keamanan → LOLOS; honeypot/sellability TETAP ❔ (RPC tidak menulis 'honeypot: bukan')");
  harap(v.periksa.find((p) => p.nama === "mint/freeze")!.vonis === "LOLOS" && /bukan bukti bisa-jual/.test(v.periksa.find((p) => p.nama === "mint/freeze")!.detail) && v.periksa.find((p) => p.nama === "pajak")!.vonis === "LOLOS", "mint/freeze ✅ berlabel 'pemeriksaan OTORITAS, bukan bukti bisa-jual'; pajak ✅ 0 %");
}

console.log("\n3. Retry 5/15/45 + kedaluwarsa (MURNI)");
{
  const o = { dibuatPada: KINI, jedaMenit: [5, 15, 45], kedaluwarsaMenit: 120 };
  const a = putuskanUlang({ ...o, percobaan: 1, now: KINI + MENIT }), b = putuskanUlang({ ...o, percobaan: 2, now: KINI + 7 * MENIT }), c = putuskanUlang({ ...o, percobaan: 3, now: KINI + 23 * MENIT }), d = putuskanUlang({ ...o, percobaan: 4, now: KINI + 70 * MENIT });
  harap(a.aksi === "ULANG" && a.cobaLagiPada === KINI + 6 * MENIT && b.aksi === "ULANG" && b.cobaLagiPada === KINI + 22 * MENIT && c.aksi === "ULANG" && c.cobaLagiPada === KINI + 68 * MENIT && d.aksi === "FINAL", "percobaan 1→+5 mnt, 2→+15, 3→+45, ke-4 gagal → UNKNOWN FINAL");
  harap(putuskanUlang({ ...o, percobaan: 3, now: KINI + 100 * MENIT }).aksi === "EXPIRED", "umur 100 mnt + jeda 45 > 120 mnt → EXPIRED (tidak menyelamatkan sinyal lama)");
}

// ─────────── DB: fixture produksi — sebelum vs sesudah ───────────
const db = new Database(":memory:"); jalankanMigrasiKe(db);
interface Fx { ca: string; chain: string; nama: string; cek: Array<ObjekCek | null>; ds: { marketCap: number | null; fdv: number | null } | null; gmgnMcap?: number | null; otoritas?: OtoritasMint; pasokan?: number | null }
const splOk = uraiAkunMint(akun(PROGRAM_SPL, mintBersih));
const FX: Fx[] = [
  { ca: "So1Normal1111111111111111111111111111111111", chain: "solana", nama: "normal Solana", cek: [cek()], ds: { marketCap: 200_000, fdv: 200_000 } },
  { ca: "So1Greenland2222222222222222222222222222222", chain: "solana", nama: "GREENLAND: honeypot/mint-freeze null", cek: [cek({ adaData: false, honeypot: null, mint: null, freeze: null, pajak: null })], ds: { marketCap: 150_000, fdv: 150_000 }, otoritas: splOk },
  { ca: "So1Xp33333333333333333333333333333333333333", chain: "solana", nama: "$xp: SEMUA null (cek gagal total) lalu pulih", cek: [null, null, cek()], ds: { marketCap: 300_000, fdv: 300_000 } },
  { ca: "So1Mati4444444444444444444444444444444444444", chain: "solana", nama: "cek gagal terus", cek: [null], ds: null },
  { ca: "0x" + "c1".repeat(20), chain: "robinhood", nama: "$Click: harga & liq ada, mc null", cek: [cek({ chain: "robinhood", mc: null })], ds: { marketCap: null, fdv: null }, pasokan: 1e9 },
  { ca: "0x" + "c2".repeat(20), chain: "robinhood", nama: "normal Robinhood", cek: [cek({ chain: "robinhood" })], ds: { marketCap: 180_000, fdv: 250_000 } },
  { ca: "0x" + "c3".repeat(20), chain: "robinhood", nama: "RH tanpa harga (tak terhindarkan)", cek: [cek({ chain: "robinhood", harga: null, mc: null })], ds: { marketCap: null, fdv: null }, pasokan: 1e9 },
];
const hit = new Map<string, number>(); const scanLatar: string[] = []; const kartu: string[] = [];
const alat = (baru: boolean): AlatPipa => ({
  scan: async (): Promise<HasilScan | null> => null,
  cek: async (ca) => { const f = FX.find((x) => x.ca === ca)!; const n = hit.get(ca) ?? 0; hit.set(ca, n + 1); return f.cek[Math.min(n, f.cek.length - 1)] ?? null; },
  ...(baru ? {
    cekPenuh: async (ca: string) => { const f = FX.find((x) => x.ca === ca)!; const n = hit.get(ca) ?? 0; hit.set(ca, n + 1); const c = f.cek[Math.min(n, f.cek.length - 1)] ?? null; return { cek: c, ds: c ? f.ds : null, gmgnMcap: f.gmgnMcap ?? null }; },
    otoritasMint: async (ca: string) => FX.find((x) => x.ca === ca)!.otoritas ?? uraiAkunMint(null),
    pasokanTotal: async (_c: string, ca: string) => FX.find((x) => x.ca === ca)!.pasokan ?? null,
    scanLatar: (_d: unknown, _id: number, ca: string) => { scanLatar.push(ca); },
  } : {}),
  gerbangCepat: () => ({ gerbang: null, pasokan: null, liq: null, mcap: null }), distribusi: async () => null, narasiTema: () => [],
  lilin: async () => ({ lilin: [], pasokan: null, liq: null, alasan: "uji" }), tulis: () => { throw new Error("tidak dipakai"); },
  kartu: (_d, topik, _c, ca) => { kartu.push(`${topik}|${ca}`); return true; },
} as AlatPipa);
function isi(tag: string): void {
  for (const f of FX) db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, symbol, asal, status, n_sumber, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, ?, ?, ?, 'UJI', 'alpha', 'T0_ANTRE', 3, ?, ?, 'PIPA-1')").run(`${tag}|${f.ca}`, f.chain, f.ca, f.ca, KINI, KINI);
}
function ringkasT0(tag: string): { perChain: Record<string, { n: number; unknown: number }>; perField: Record<string, { n: number; unknown: number }> } {
  const rows = db.prepare("SELECT t.chain, t.status, t.vonis_t0, (SELECT nilai_json FROM pipa_nilai n WHERE n.pipa_token_id = t.id AND n.tahap = 'T0' AND n.vonis <> 'ULANG' ORDER BY n.id DESC LIMIT 1) j FROM pipa_token t WHERE t.kunci LIKE ?").all(`${tag}|%`) as Array<{ chain: string; status: string; vonis_t0: string | null; j: string | null }>;
  const perChain: Record<string, { n: number; unknown: number }> = {}; const perField: Record<string, { n: number; unknown: number }> = {};
  for (const r of rows) {
    const c = (perChain[r.chain] ??= { n: 0, unknown: 0 }); c.n++; if (r.vonis_t0 !== "LOLOS" && r.vonis_t0 !== "TOLAK") c.unknown++;
    for (const p of (JSON.parse(r.j ?? "{}") as { periksa?: Array<{ nama: string; vonis: string }> }).periksa ?? []) { const f = (perField[p.nama] ??= { n: 0, unknown: 0 }); f.n++; if (p.vonis === "UNKNOWN") f.unknown++; }
  }
  return { perChain, perField };
}
const pctTeks = (r: Record<string, { n: number; unknown: number }>): string => Object.entries(r).map(([k, v]) => `${k} ${v.unknown}/${v.n} (${Math.round((v.unknown / v.n) * 100)} %)`).join(" · ");

console.log("\n4. Fixture produksi: % UNKNOWN T0 SEBELUM (alat lama, tanpa retry) vs SESUDAH");
{
  isi("lama");
  for (let i = 0; i < 3; i++) await corongTick(KINI + i * MENIT, undefined, db, alat(false));
  const lama = ringkasT0("lama");
  db.prepare("DELETE FROM pipa_nilai").run(); db.prepare("DELETE FROM pipa_token").run(); hit.clear(); kartu.length = 0;
  isi("baru");
  const t: number[] = [0, 1, 2, 6, 7, 22, 23, 68, 69, 70];
  let diulang = 0, expired = 0;
  for (const m of t) { const r = await corongTick(KINI + m * MENIT, undefined, db, alat(true), { retry: true }); diulang += r?.diulang ?? 0; expired += r?.expired ?? 0; }
  const baru = ringkasT0("baru");
  console.log(`  SEBELUM per chain : ${pctTeks(lama.perChain)}\n  SESUDAH per chain : ${pctTeks(baru.perChain)}`);
  console.log(`  SEBELUM per field : ${pctTeks(lama.perField)}\n  SESUDAH per field : ${pctTeks(baru.perField)}`);
  harap(lama.perChain["solana"]!.unknown === 3 && lama.perChain["robinhood"]!.unknown === 2 && baru.perChain["solana"]!.unknown === 1 && baru.perChain["robinhood"]!.unknown === 1, "UNKNOWN T0: solana 3/4 → 1/4 · robinhood 2/3 → 1/3 (sisa = cek gagal terus & RH tanpa harga — memang tak terukur)");
  const st = (ca: string): { status: string; percobaan: number; alasan: string; vonis_t0: string | null } => db.prepare("SELECT status, percobaan, alasan, vonis_t0 FROM pipa_token WHERE ca = ?").get(ca) as { status: string; percobaan: number; alasan: string; vonis_t0: string | null };
  const nUlangT0 = (ca: string): number => (db.prepare("SELECT COUNT(*) n FROM pipa_nilai n JOIN pipa_token t ON t.id = n.pipa_token_id WHERE t.ca = ? AND n.tahap = 'T0' AND n.vonis = 'ULANG'").get(ca) as { n: number }).n;
  harap(st(FX[2]!.ca).vonis_t0 === "LOLOS" && nUlangT0(FX[2]!.ca) === 2, "$xp: gagal 2× (antre ulang +5, +15 mnt, TANPA kartu) → percobaan ke-3 data SEGAR → LOLOS");
  harap(st(FX[3]!.ca).status === "UNKNOWN" && st(FX[3]!.ca).percobaan === 3 && nUlangT0(FX[3]!.ca) === 3 && /FINAL sesudah 4 percobaan/.test(st(FX[3]!.ca).alasan), "cek gagal terus: 4 percobaan (0/5/20/65 mnt) → UNKNOWN FINAL berlabel GALAT PENGAMBILAN");
  harap(kartu.filter((k) => k === `cekStandar|${FX[3]!.ca}`).length === 1 && kartu.filter((k) => k === `cekStandar|${FX[2]!.ca}`).length === 1, "kartu HANYA pada hasil final / LOLOS / TOLAK — percobaan antara tidak berkartu");
  const click = JSON.parse((db.prepare("SELECT nilai_json j FROM pipa_nilai n JOIN pipa_token t ON t.id = n.pipa_token_id WHERE t.ca = ? AND n.tahap = 'T0' ORDER BY n.id DESC LIMIT 1").get(FX[4]!.ca) as { j: string }).j) as { valuasi: { jenis_valuasi: string; sumber: string; nilai: number; as_of: number }; waktu: Record<string, number | null>; jenisUnknown: string | null };
  harap(st(FX[4]!.ca).vonis_t0 === "LOLOS" && click.valuasi.jenis_valuasi === "proksi_total_supply" && click.valuasi.nilai === 1_000_000 && click.valuasi.as_of === KINI && /totalSupply/.test(click.valuasi.sumber), `$Click: pasar ❔ → terukur; pipa_nilai menyimpan nilai + jenis_valuasi (${click.valuasi.jenis_valuasi}) + sumber + as_of`);
  harap(click.waktu["tungguAntreMs"] !== null && "scanMs" in click.waktu && "usiaSumberMs" in click.waktu && "t0Ms" in click.waktu, "waktu dicatat TERPISAH: usia event sumber · tunggu antre · scan · total T0");
  const rh3 = JSON.parse((db.prepare("SELECT nilai_json j FROM pipa_nilai n JOIN pipa_token t ON t.id = n.pipa_token_id WHERE t.ca = ? AND n.tahap = 'T0' AND n.vonis = 'UNKNOWN' ORDER BY n.id DESC LIMIT 1").get(FX[6]!.ca) as { j: string }).j) as { jenisUnknown: string };
  harap(rh3.jenisUnknown === "CAKUPAN" && /GALAT PENGAMBILAN/.test(st(FX[3]!.ca).alasan), "UNKNOWN dipisah: CAKUPAN (sumber menjawab, butir wajib kosong) vs GALAT PENGAMBILAN (sumber gagal); TAK_BERLAKU tidak pernah dihitung");
  harap(scanLatar.length === 5 && !scanLatar.includes(FX[3]!.ca), `scan TIDAK memblokir T0: diminta di latar HANYA untuk ${scanLatar.length} token yang LOLOS T0`);
  harap(diulang >= 5 && expired === 0, `antre ulang total ${diulang}×, expired ${expired}`);
  // kedaluwarsa saat dilayani ulang
  db.prepare("UPDATE pipa_token SET status = 'T0_ANTRE', percobaan = 2, coba_lagi_pada = ?, dibuat_pada = ? WHERE ca = ?").run(KINI, KINI - 200 * MENIT, FX[3]!.ca);
  const r = await corongTick(KINI + 80 * MENIT, undefined, db, alat(true), { retry: true });
  harap(r?.expired === 1 && st(FX[3]!.ca).status === "EXPIRED" && (db.prepare("SELECT COUNT(*) n FROM pipa_token WHERE ca = ?").get(FX[3]!.ca) as { n: number }).n === 1, "kandidat basi saat dilayani ulang → EXPIRED (DISIMPAN, bukan dihapus), tanpa menilai sinyal lama");
}

console.log("\n5. Batas chain (Solana + Robinhood), NEW_PAIR tanpa kartu, SIAP legacy");
{
  const c = getConfig().pipa;
  harap(c.chains.join(",") === "solana,robinhood" && c.chainsCatat.includes("bsc"), "config default: corong = solana + robinhood; bsc tetap DICATAT");
  const ins = (ca: string, chain: string, status: string, asal = "alpha"): number => Number(db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, symbol, asal, status, n_sumber, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, ?, ?, ?, 'X', ?, ?, 1, ?, ?, 'PIPA-1')").run(`c|${ca}`, chain, ca, ca, asal, status, KINI, KINI).lastInsertRowid);
  const b1 = ins("0xbsc1", "bsc", "T0_ANTRE"), b2 = ins("0xbsc2", "bsc", "T4_ANTRE"), b3 = ins("0xbsc3", "bsc", "MANUAL_MASUK", "manual"), s1 = ins("So1Tetap", "solana", "T0_ANTRE");
  const n = tundaChainLain(db, KINI);
  const stId = (id: number): string => (db.prepare("SELECT status FROM pipa_token WHERE id = ?").get(id) as { status: string }).status;
  harap(n === 2 && stId(b1) === "CHAIN_DITUNDA" && stId(b2) === "CHAIN_DITUNDA" && stId(b3) === "MANUAL_MASUK" && stId(s1) === "T0_ANTRE", "bsc yang mengantre (T0…T4) → CHAIN_DITUNDA; entry manual bsc & token solana TIDAK disentuh");
  const kartuAlpha: string[] = [];
  const hijau = (): Set<string> => new Set<string>();
  const r = await alphaMasukChain(db, "bsc", KINI, { corong: false, hijau, kartu: ((_d: unknown, t: string) => { kartuAlpha.push(t); return true; }) as never });
  harap(r.nAntreBaru === 0 && kartuAlpha.length === 0, "alphaMasukChain(corong: false): tanpa antre corong, tanpa kartu (pipa_alpha tetap ditulis)");
  // SIAP legacy: migrasi 104 melabeli SIAP tanpa pipa_rd/pipa_antre; SIAP hasil RD tidak disentuh
  const l1 = ins("So1Legacy", "solana", "SIAP"), l2 = ins("So1SiapRd", "solana", "SIAP");
  db.prepare("INSERT INTO pipa_rd (pipa_token_id, pada, as_of, skor, aksi, aksi_mentah, vonis, cakupan_pct, himpunan, versi_aturan) VALUES (?, ?, ?, 80, 'VALID_ENTRY', 'VALID_ENTRY', 'TERUKUR', 90, 'x', 'PIPA-RD-1')").run(l2, KINI, KINI);
  db.prepare("UPDATE pipa_token SET status = 'SIAP_LEGACY' WHERE status = 'SIAP' AND id NOT IN (SELECT pipa_token_id FROM pipa_rd) AND id NOT IN (SELECT pipa_token_id FROM pipa_antre)").run();   // = pernyataan migrasi 104
  harap(stId(l1) === "SIAP_LEGACY" && stId(l2) === "SIAP" && (db.prepare("SELECT COUNT(*) n FROM pipa_antre WHERE pipa_token_id = ?").get(l1) as { n: number }).n === 0, "SIAP sebelum Runner Detection → SIAP_LEGACY (tidak dicampur hasil RD, TANPA backfill antre paper); SIAP hasil RD tetap");
  const teks = teksPipa(db, KINI + MENIT);
  harap(/SIAP legacy/.test(teks) && /chain ditunda/.test(teks) && /EXPIRED/.test(teks), "/pipa menampilkan SIAP legacy · chain ditunda · antre ulang · EXPIRED terpisah");
}

console.log(gagal === 0 ? "\nSEMUA LULUS" : `\n${gagal} GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
