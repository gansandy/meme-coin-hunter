// UJI PIPA-GATE-2 — bukti langsung (RPC akun mint + skorRug segar) diteruskan ke gerbang cepat; authority ≠ sellability;
// cek khas Solana di EVM = NOT_APPLICABLE. MURNI + DB in-memory, tanpa jaringan.
//   npx tsx src2/alat/uji-pipa-gate2.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { paramBd } from "../belajar/bd.js";
import { uraiAkunMint, PROGRAM_SPL, PROGRAM_T22 } from "../pipa/cekStandar.js";
import { bacaGerbangCepatPipa, barisSellability, gerbangExtensionsSolana, gerbangPipa, VERSI_GERBANG_PIPA, type BuktiOtoritasRpc, type MasukanGerbangPipa } from "../pipa/gerbangCepat.js";
import { otoritasDariNilaiT0 } from "../pipa/corong.js";
import { kartuForensik } from "../pipa/kartu.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const p = paramBd();
const M = (x: Partial<MasukanGerbangPipa> = {}): MasukanGerbangPipa => ({ chain: "solana", mcapUsd: 120_000, liqUsd: 36_000, vol24Usd: 200_000, holder: 800, swapPerJam: null, top10Pct: 22, rug: { skor: 12, keras: false, komponen: [] }, mintAuthority: false, freezeAuthority: false, ...x });
const akun = (owner: string, info: Record<string, unknown>): unknown => ({ value: { owner, data: { parsed: { type: "mint", info } } } });
const bersihSpl = uraiAkunMint(akun(PROGRAM_SPL, { mintAuthority: null, freezeAuthority: null, decimals: 6, supply: "1000000000000000" }));
const baris = (h: ReturnType<typeof gerbangPipa>, nama: string) => h.baris.find((b) => b.nama === nama)!;

console.log(`\n1. renounced dari RPC (${VERSI_GERBANG_PIPA})`);
{
  harap(VERSI_GERBANG_PIPA === "PIPA-GATE-2" && aturanAktif("PIPA-GATE")?.versi === "PIPA-GATE-2", "versi naik: PIPA-GATE-2 aktif di aturanVersi");
  const tanpa = gerbangPipa(M({ mintAuthority: null, freezeAuthority: null }), p);
  harap(tanpa.vonis === "UNKNOWN" && baris(tanpa, "renounced").kode === "FETCH_FAILED" && /renounced \[FETCH_FAILED\]/.test(tanpa.alasan), "tanpa bukti: renounced UNKNOWN berkode FETCH_FAILED (kasus produksi 12/20)");
  const dgn = gerbangPipa(M({ mintAuthority: null, freezeAuthority: null, otoritasRpc: bersihSpl }), p);
  harap(dgn.vonis === "LOLOS" && baris(dgn, "renounced").vonis === "lolos", "bukti RPC mint & freeze dicabut → renounced LOLOS → gerbang LOLOS");
  const aktif = uraiAkunMint(akun(PROGRAM_SPL, { mintAuthority: "Abc111", freezeAuthority: null, decimals: 6, supply: "1" }));
  harap(gerbangPipa(M({ mintAuthority: null, freezeAuthority: null, otoritasRpc: aktif }), p).vonis === "REJECT", "RPC: mint authority AKTIF → REJECT");
  harap(gerbangPipa(M({ mintAuthority: false, freezeAuthority: false, otoritasRpc: aktif }), p).vonis === "REJECT", "sumber bertentangan (security_json nonaktif, RPC AKTIF) → AKTIF menang → REJECT");
  const separuh = uraiAkunMint(akun(PROGRAM_SPL, { mintAuthority: null, decimals: 6, supply: "1" }));   // kunci freezeAuthority HILANG
  const hs = gerbangPipa(M({ mintAuthority: null, freezeAuthority: null, otoritasRpc: separuh }), p);
  harap(hs.vonis === "UNKNOWN" && baris(hs, "renounced").kode === "PARTIAL_COVERAGE", "kunci freezeAuthority hilang di RPC → tetap UNKNOWN (PARTIAL_COVERAGE), bukan 'dicabut'");
  const galat: BuktiOtoritasRpc = { ok: false, galat: "RPC gagal: timeout", program: null, authorityMint: null, authorityFreeze: null, extensions: null, extBerbahaya: [], extBendera: [], extTakDikenal: [], pajakPct: null };
  harap(gerbangPipa(M({ mintAuthority: null, freezeAuthority: null, otoritasRpc: galat }), p).vonis === "UNKNOWN", "RPC gagal → UNKNOWN (data hilang ≠ nol)");
}

console.log("\n2. extensions Token-2022");
{
  const bdUnknown = { nama: "extensions", wajib: true, vonis: "unknown" as const, detail: "extension/pajak tidak terukur" };
  const t22 = (ext: unknown): BuktiOtoritasRpc => uraiAkunMint(akun(PROGRAM_T22, { mintAuthority: null, freezeAuthority: null, decimals: 6, supply: "1", extensions: ext }));
  harap(gerbangExtensionsSolana(bdUnknown, t22([{ extension: "tokenMetadata", state: {} }])).vonis === "lolos", "Token-2022 hanya metadata → LOLOS");
  harap(gerbangExtensionsSolana(bdUnknown, t22([{ extension: "permanentDelegate", state: { delegate: "X" } }])).vonis === "gagal", "permanentDelegate → GAGAL");
  harap(gerbangExtensionsSolana(bdUnknown, t22([{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: 500 } } }])).vonis === "gagal", "TransferFee 5 % → GAGAL (ambang BD-2: pajak > 0)");
  const takDikenal = gerbangExtensionsSolana(bdUnknown, t22([{ extension: "extensiBaruEntah", state: {} }]));
  harap(takDikenal.vonis === "unknown" && takDikenal.kode === "UNSUPPORTED", "extension tak dikenal → UNKNOWN [UNSUPPORTED], tidak ditebak aman");
  const takParse = gerbangExtensionsSolana(bdUnknown, t22("bukan-array"));
  harap(takParse.vonis === "unknown" && takParse.kode === "UNSUPPORTED", "extensions tidak ter-parse → tetap UNKNOWN");
  const feeTakTerbaca = gerbangExtensionsSolana(bdUnknown, t22([{ extension: "transferFeeConfig", state: {} }]));
  harap(feeTakTerbaca.vonis === "unknown" && feeTakTerbaca.kode === "PARTIAL_COVERAGE", "TransferFee ada tapi besarnya tak terbaca → UNKNOWN");
  const bdLolos = { nama: "extensions", wajib: true, vonis: "lolos" as const, detail: "pajak 0.0 % · tidak mintable" };
  harap(gerbangExtensionsSolana(bdLolos, takDikenalRpc()).vonis === "unknown", "BD-2 'lolos' turunan skorRug TIDAK mengalahkan extension tak dikenal dari RPC");
  function takDikenalRpc(): BuktiOtoritasRpc { return t22([{ extension: "extensiBaruEntah", state: {} }]); }
  harap(gerbangExtensionsSolana(bdLolos, null).vonis === "lolos" && gerbangExtensionsSolana(bdUnknown, null).kode === "FETCH_FAILED", "tanpa bukti RPC → baris BD-2 apa adanya (perilaku GATE-1)");
  const bdGagal = { nama: "extensions", wajib: true, vonis: "gagal" as const, detail: "pajak transfer terdeteksi" };
  harap(gerbangExtensionsSolana(bdGagal, bersihSpl).vonis === "gagal", "BD-2 GAGAL tidak dicuci oleh RPC bersih");
}

console.log("\n3. rugcheck segar + sellability terpisah");
{
  const tanpaRug = gerbangPipa(M({ rug: null, otoritasRpc: bersihSpl }), p);
  harap(tanpaRug.vonis === "UNKNOWN" && baris(tanpaRug, "rugcheck").kode === "FETCH_FAILED", "skor_rug as-of kosong & tanpa skor segar → rugcheck UNKNOWN");
  const segar = gerbangPipa(M({ rug: null, rugSegar: { skor: 20, keras: false, komponen: [] }, otoritasRpc: bersihSpl }), p);
  harap(segar.vonis === "LOLOS" && /SEGAR/.test(baris(segar, "rugcheck").detail), "skorRug segar mengisi rugcheck (berlabel SEGAR)");
  harap(gerbangPipa(M({ rug: null, rugSegar: { skor: 80, keras: false, komponen: [] }, otoritasRpc: bersihSpl }), p).vonis === "REJECT", "skorRug segar ≥ ambang → REJECT (ambang tidak berubah)");
  harap(!/SEGAR/.test(baris(gerbangPipa(M({ rugSegar: { skor: 99, keras: true, komponen: [] } }), p), "rugcheck").detail) && gerbangPipa(M({ rugSegar: { skor: 99, keras: true, komponen: [] } }), p).vonis === "LOLOS", "skor_rug as-of ADA → skor segar diabaikan (as-of menang)");
  const s = baris(segar, "sellability");
  harap(s.vonis === "unknown" && !s.wajib && /BUKAN bukti bisa dijual/.test(s.detail) && segar.vonis === "LOLOS", "authority+extension bersih: sellability tetap ❔ (informasi, tidak wajib)");
  harap(!segar.baris.some((b) => b.nama !== "sellability" && /bisa dijual/.test(b.detail) && !/BUKAN bukti bisa dijual/.test(b.detail)), "tidak ada baris yang mengklaim 'bisa dijual' dari authority");
  harap(barisSellability(false).vonis === "lolos" && barisSellability(true).vonis === "gagal", "sellability hanya diisi bukti uji jual (honeypot true/false)");
  const a = gerbangPipa(M(), p); const b2 = gerbangPipa(M({ honeypot: false }), p);
  harap(a.skorKepatuhanPct === b2.skorKepatuhanPct && a.vonis === b2.vonis, "baris sellability tidak mengubah vonis/kepatuhan");
}

console.log("\n4. EVM (Robinhood): NOT_APPLICABLE, bukan UNKNOWN");
{
  const rh = gerbangPipa(M({ chain: "robinhood", mintAuthority: null, freezeAuthority: null, otoritasRpc: bersihSpl }), p);
  const r = baris(rh, "renounced");
  harap(r.kode === "NOT_APPLICABLE" && !r.wajib && rh.vonis === "LOLOS" && /➖ renounced/.test(rh.ringkas), "renounced di EVM = NOT_APPLICABLE ➖, tidak memblokir");
  const sol = gerbangPipa(M({ otoritasRpc: bersihSpl }), p);
  harap(rh.skorKepatuhanPct === sol.skorKepatuhanPct, `cek tak-berlaku keluar dari penyebut kepatuhan (RH ${rh.skorKepatuhanPct} % = SOL ${sol.skorKepatuhanPct} %)`);
  const rhTanpa = gerbangPipa(M({ chain: "robinhood", mintAuthority: null, freezeAuthority: null, rug: null }), p);
  harap(rhTanpa.vonis === "UNKNOWN" && !/renounced/.test(rhTanpa.alasan), "EVM tanpa skorRug tetap UNKNOWN (extensions/rugcheck), renounced tidak disebut");
  const teks = kartuForensik({ symbol: "X", chain: "robinhood", ca: "0x" + "a".repeat(40), vonis: "LOLOS", alasan: rh.alasan, gerbang: rh, tambahan: [], deep5: [] });
  harap(/➖ renounced/.test(teks) && /❔ sellability: .*\[FETCH_FAILED\]/.test(teks), "kartu forensik: ➖ untuk tak-berlaku, kode pada baris ❔");
}

console.log("\n5. Pembaca DB + nilai T0 → bukti");
{
  const db = new Database(":memory:"); jalankanMigrasiKe(db);
  const KINI = Date.UTC(2026, 8, 19, 12);
  const id = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, security_json) VALUES ('solana', 'MintUjiGate2', 'G2', ?, ?, ?)").run(KINI - 36e5, KINI, JSON.stringify({ top10HolderPct: 22 })).lastInsertRowid);
  db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, liquidity_usd, mcap_usd, holder_count, vol24h_usd) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, KINI - 60_000, 0.00012, 36_000, 120_000, 800, 200_000);
  const g1 = bacaGerbangCepatPipa(db, id, "solana", KINI, null);
  harap(g1.gerbang?.vonis === "UNKNOWN" && /renounced/.test(g1.gerbang.alasan) && /rugcheck/.test(g1.gerbang.alasan), `produksi sebelum perbaikan: "${g1.gerbang?.alasan}"`);
  const t0Nilai = { ok: true, galat: null, program: "spl-token", authority_mint: false, authority_freeze: false, extensions: [], ext_berbahaya: [], ext_bendera: [], ext_tak_dikenal: [], pajak_pct: 0 };
  const bukti = otoritasDariNilaiT0(t0Nilai);
  const g2 = bacaGerbangCepatPipa(db, id, "solana", KINI, null, { otoritasRpc: bukti, rugSegar: { skor: 10, keras: false, komponen: [] } });
  harap(g2.gerbang?.vonis === "LOLOS" && /RPC akun mint/.test(g2.sumberOtoritas), `sesudah: bukti T0 diteruskan → LOLOS; sumber "${g2.sumberOtoritas}"`);
  harap(otoritasDariNilaiT0(null) === null && otoritasDariNilaiT0({ authority_mint: false }) === null, "nilai T0 tanpa 'ok' → null (tidak pernah dianggap bersih)");
  harap(otoritasDariNilaiT0({ ok: true, authority_mint: "false", extensions: "x" })!.authorityMint === null && otoritasDariNilaiT0({ ok: true, extensions: "x" })!.extensions === null, "nilai bertipe salah → null per butir");
  const g3 = bacaGerbangCepatPipa(db, id, "robinhood", KINI, null, { otoritasRpc: bukti, rugSegar: { skor: 10, keras: false, komponen: [] } });
  harap(g3.gerbang?.baris.find((b) => b.nama === "renounced")?.kode === "NOT_APPLICABLE", "chain EVM: bukti RPC Solana diabaikan");
}

console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
process.exit(gagal === 0 ? 0 : 1);
