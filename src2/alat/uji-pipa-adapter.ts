// UJI ADAPTER NYATA PIPA (permintaan PM Astra bagian B, 19 Sep 2026) — DB fixture TERISOLASI (SQLite in-memory + migrasi
// asli), TANPA jaringan, TANPA pesan Telegram, TANPA order.
//   npx tsx src2/alat/uji-pipa-adapter.ts
// Yang DIPAKAI ASLI (bukan tiruan): pembaca sumber alpha `bacaJejakAlphaRinci` + `alphaMasukChain` (tabel kol_alert /
// kol_call / dex_trending / badi_call / tesis_ledger), pencari token `cariToken`, gerbang cepat `bacaGerbangCepatPipa`
// (token_snapshots + tokens.security_json + skor_rug as-of → PIPA-GATE-1), `hitungSkorRug`, T2 (kueri narasi asli),
// klaim/selesai (`klaim`, `selesaikanTahap`, `lepasKlaimBasi`), kuota+dedup kartu `kirimKartuPipa`.
// Yang TIRUAN karena butuh jaringan: scan grup, cekToken (T0), lilin OHLCV + penulis rencana (T3), rakitFakta, deep.
// Skenario: (A) token lengkap · (B) kehilangan data WAJIB · (C) gagal SQL · (D) repost lintas kanal · (E) klaim A/B.
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import type { Rencana } from "../belajar/penulisRencana.js";
import { alphaMasukChain } from "../pipa/alphaMasuk.js";
import { bacaJejakAlphaRinci } from "../pipa/semestaAlpha.js";
import { bacaGerbangCepatPipa } from "../pipa/gerbangCepat.js";
import { corongTick, klaim, lepasKlaimBasi, selesaikanTahap, type AlatPipa } from "../pipa/corong.js";
import { kirimKartuPipa, type TopikPipa } from "../pipa/kartu.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const KINI = 1_789_000_000_000; const JAM = 3600e3; const MENIT = 60_000;
const dbBaru = (): Database.Database => { const d = new Database(":memory:"); jalankanMigrasiKe(d); return d; };
const sql = (d: Database.Database, s: string): void => { d.prepare(s).run(); };

const CA_A = "LengkapAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAApump";
const CA_B = "TanpaSnapBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBpump";
const CA_B2 = "MintNullCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCpump";
const CA_D = "RepostDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDpump";
const CA_K = "KecilEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEpump";
const CA_G = "BesarFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFpump";

interface Kiriman { topik: TopikPipa; ca: string; teks: string }
function siapkan(): { db: Database.Database; terkirim: Kiriman[]; alat: AlatPipa; kartu: AlatPipa["kartu"] } {
  const db = dbBaru();
  const terkirim: Kiriman[] = [];
  // pengirim TIRUAN: kuota & dedup asli (kirimKartuPipa), tetapi pesan hanya ditampung — tidak ada Telegram
  const kartu: AlatPipa["kartu"] = (d, topik, chain, ca, teks, now) => kirimKartuPipa(d, topik, chain, ca, teks, now, { kirim: (t, x) => { terkirim.push({ topik: t, ca, teks: x }); } });
  const cekBaik = (ca: string, mc: number): ObjekCek => ({
    ca, chain: "solana", simbol: ca.slice(0, 6), nama: null, pada: KINI, tokenId: null,
    pasar: { harga: 0.0001, mc, liq: mc * 0.3, umurMenit: 600 },
    keamanan: { adaData: true, honeypot: false, pajakBeliPct: 0, pajakJualPct: 0, freezeAuthority: null, mintAuthority: null },   // T0 TIDAK tahu authority → T1 harus memakai security_json
    distribusi: { holderCount: null, top10Pct: null, bundlePct: null, sniperPct: null, devPct: null, freshPct: null, launchpad: null },
  } as unknown as ObjekCek);
  const rencana: Rencana = {
    ada: true, alasan: "", asOf: KINI, mcKini: 120_000, ath: 300_000, invalidasi: 60_000, impuls: null, fib: [], level: [], resistance: [],
    skenario: [{ kode: "A", nama: "retest", ambil: true, alasanSkip: null, zonaLo: 90_000, zonaHi: 100_000, entry: 95_000, sl: 80_000, tp: [150_000, 250_000], rr: 3.6, konfirmasi: "close 15 m", dasar: "uji", major: false }],
    catatanUkuran: "ukuran ≤ 1–2 % likuiditas", nLilin: 100, versiAturan: "PR-1",
  };
  const alat: AlatPipa = {
    scan: async () => null,                                                                   // TIRUAN (Telegram)
    cek: async (ca) => cekBaik(ca, ca === CA_K ? 30_000 : ca === CA_G ? 900_000 : 120_000),    // TIRUAN (jaringan)
    gerbangCepat: (d, tokenId, _ca, now, chain = "solana", t0 = null) => bacaGerbangCepatPipa(d, tokenId, chain, now, t0),   // ASLI
    distribusi: async () => null,                                                             // TIRUAN (rakitFakta = jaringan)
    narasiTema: () => [],
    lilin: async () => ({ lilin: [], pasokan: 1e9, liq: 36_000, alasan: null }),              // TIRUAN (OHLCV)
    tulis: () => rencana,
    kartu,
  };
  return { db, terkirim, alat, kartu };
}

/** Token + snapshot + keamanan + skor_rug as-of → bahan gerbang cepat ASLI. */
function tanamToken(db: Database.Database, ca: string, x: { mc?: number; liq?: number; vol24?: number; snapshot?: boolean; mint?: boolean | null; freeze?: boolean | null; rug?: boolean } = {}): number {
  const id = Number(db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at, security_json) VALUES ('solana', ?, ?, ?, ?, ?)")
    .run(ca, ca.slice(0, 6), KINI - 10 * JAM, KINI, JSON.stringify({ mintAuthority: "mint" in x ? x.mint : false, freezeAuthority: "freeze" in x ? x.freeze : false, top10HolderPct: 22, isHoneypot: false, buyTaxPct: 0, sellTaxPct: 0 })).lastInsertRowid);
  const mc = x.mc ?? 120_000;
  if (x.snapshot !== false) db.prepare("INSERT INTO token_snapshots (token_id, ts, price_usd, liquidity_usd, mcap_usd, holder_count, vol24h_usd) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, KINI - 5 * MENIT, mc / 1e9, x.liq ?? mc * 0.3, mc, 800, x.vol24 ?? mc * 2);
  if (x.rug !== false) db.prepare("INSERT INTO skor_rug (token_id, chain, pada, konteks, skor, keras, komponen_json) VALUES (?, 'solana', ?, 'uji', 12, 0, '[]')").run(id, KINI - 6 * MENIT);
  return id;
}
const duaKeluarga = (db: Database.Database, ca: string): void => {
  db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd) VALUES (?, 'seseorang', 'beli', 'X', 'solana', ?, 200)").run(KINI - JAM, ca);      // A
  db.prepare("INSERT INTO kol_call (pada, handle, tweet_id, waktu, teks, chain, ca, jenis, ticker) VALUES (?, 'penulis', ?, ?, 'thread', 'solana', ?, 'sebut', 'X')").run(KINI, `tw-${ca.slice(0, 5)}`, KINI - 2 * JAM, ca);   // B
};
const status = (db: Database.Database, ca: string) => db.prepare("SELECT id, status, tahap_berhenti, vonis_t0, vonis_t1, vonis_t2, vonis_t3, alasan FROM pipa_token WHERE ca = ?").get(ca) as { id: number; status: string; tahap_berhenti: string | null; vonis_t0: string; vonis_t1: string; vonis_t2: string; vonis_t3: string; alasan: string };
const nilai = (db: Database.Database, id: number, tahap: string) => JSON.parse((db.prepare("SELECT nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = ? ORDER BY id DESC LIMIT 1").get(id, tahap) as { nilai_json: string }).nilai_json) as Record<string, never>;
const putar = async (db: Database.Database, alat: AlatPipa, n = 5): Promise<void> => { for (let i = 0; i < n; i++) await corongTick(KINI + 1000 + i, undefined, db, alat); };

// ═══════════════════════════ A. token lengkap ═══════════════════════════
console.log("\nA. Token LENGKAP lewat adapter asli: alpha → T0 → T1 (PIPA-GATE-1) → T2 → T3 = PLAN");
{
  const { db, terkirim, alat, kartu } = siapkan();
  tanamToken(db, CA_A); duaKeluarga(db, CA_A);
  db.prepare("INSERT INTO tesis_ledger (pada, chain, ca, tesis, jenis, n_sumber_independen, kepercayaan) VALUES (?, 'solana', ?, 'didukung launchpad X', 'launchpad-backed', 2, 'sedang')").run(KINI - JAM, CA_A);
  const r = await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(), kartu });
  harap(r.nLayak === 1 && r.nAntreBaru === 1 && r.galat.length === 0, `alpha asli: 3 sumber/2+ keluarga → 1 layak, 1 antre, 0 galat (${JSON.stringify(r)})`);
  const pa = db.prepare("SELECT ca, ca_kunci, keluarga FROM pipa_alpha").get() as { ca: string; ca_kunci: string; keluarga: string };
  harap(pa.ca_kunci === CA_A && pa.ca === CA_A, `pipa_alpha.ca_kunci menyimpan huruf ASLI Solana (${pa.keluarga})`);
  await putar(db, alat);
  const s = status(db, CA_A);
  harap(s.status === "T4_ANTRE" && s.vonis_t0 === "LOLOS" && s.vonis_t1 === "LOLOS" && s.vonis_t2 === "LOLOS" && s.vonis_t3 === "LOLOS", `sampai PLAN (${JSON.stringify(s).slice(0, 160)})`);
  const n1 = nilai(db, s.id, "T1") as unknown as { versiGerbang: string; sumberOtoritas: string; gerbang: { vonis: string; lingkup: string; baris: Array<{ nama: string; vonis: string }> }; opsionalHilang: string[] };
  harap(n1.versiGerbang === "PIPA-GATE-1" && n1.gerbang.vonis === "LOLOS" && n1.gerbang.lingkup === "DALAM" && /security_json/.test(n1.sumberOtoritas) && n1.gerbang.baris.find((b) => b.nama === "renounced")!.vonis === "lolos", "T1: gerbang ASLI dari snapshot+security_json+skor_rug; authority dari security_json (T0 tidak tahu)");
  harap(n1.opsionalHilang.includes("distribusi holder") && n1.opsionalHilang.includes("bundle"), `opsional yang hilang TERCATAT (${n1.opsionalHilang.join(", ")})`);
  const n2 = nilai(db, s.id, "T2") as unknown as { kelas: string; perhatian: { nAlert24j: number; nCallUnik24j: number }; tesis: { bersumber: boolean } };
  harap(n2.kelas === "TESIS_BERSUMBER" && n2.tesis.bersumber && n2.perhatian.nAlert24j === 1 && n2.perhatian.nCallUnik24j === 1, "T2 asli: tesis bersumber DAN perhatian pasar dicatat TERPISAH");
  const plan = terkirim.find((k) => k.topik === "siapEntry");
  harap(!!plan && /PLAN — BELUM DIEVALUASI RUNNER DETECTION/.test(plan.teks) && /struktur \+ narasi \(wallet ❔\)/.test(plan.teks), "kartu T3 = PLAN, menyebut 'struktur + narasi (wallet ❔)'");
  const f = terkirim.find((k) => k.topik === "forensik")!;
  harap(/Gerbang cepat PIPA-GATE-1/.test(f.teks) && /❔ opsional TIDAK terukur/.test(f.teks), "kartu forensik menyebut versi gerbang + ❔ opsional yang hilang");
}

// ═══════════════════════════ B. kehilangan data wajib ═══════════════════════════
console.log("\nB. Kehilangan data WAJIB → UNKNOWN berhenti (bukan lolos, bukan tolak); OUTSIDE_STANDARD_SCOPE");
{
  const { db, terkirim, alat, kartu } = siapkan();
  tanamToken(db, CA_B, { snapshot: false }); duaKeluarga(db, CA_B);
  tanamToken(db, CA_B2, { mint: null }); duaKeluarga(db, CA_B2);
  await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(), kartu });
  await putar(db, alat);
  const b = status(db, CA_B); const b2 = status(db, CA_B2);
  harap(b.status === "UNKNOWN" && b.tahap_berhenti === "T1" && /WAJIB\) tidak terukur/.test(b.alasan), `tanpa snapshot as-of → gerbang cepat (WAJIB) tak terukur → UNKNOWN @T1 ("${b.alasan.slice(0, 70)}")`);
  harap(b2.status === "UNKNOWN" && b2.tahap_berhenti === "T1" && /renounced/.test(b2.alasan), `mint authority null (freeze false) → renounced UNKNOWN → berhenti ("${b2.alasan.slice(0, 80)}")`);
  harap(!terkirim.some((k) => k.topik === "siapEntry"), "tidak ada kartu PLAN untuk token yang kehilangan data wajib");
  // OUTSIDE_STANDARD_SCOPE lewat adapter asli
  tanamToken(db, CA_K, { mc: 30_000 }); duaKeluarga(db, CA_K);
  tanamToken(db, CA_G, { mc: 900_000 }); duaKeluarga(db, CA_G);
  await alphaMasukChain(db, "solana", KINI + 10, { hijau: () => new Set(), kartu });
  await putar(db, alat, 6);
  const k = status(db, CA_K); const g = status(db, CA_G);
  harap(k.status === "OUTSIDE_STANDARD_SCOPE" && (k.tahap_berhenti === "T0" || k.tahap_berhenti === "T1") && k.vonis_t1 !== "LOLOS" && /MC < \$40k \(jalur new pair ditunda pemilik\)/.test(k.alasan), `MC $30k → OUTSIDE_STANDARD_SCOPE: berhenti di gerbang (@${k.tahap_berhenti}), tidak lolos ke tahap mana pun (bukan TOLAK)`);
  harap(!terkirim.some((x) => x.ca === CA_K && x.topik !== "alpha"), "MC $30k: TANPA kartu cek standar / forensik / plan");
  harap(g.status === "T4_ANTRE" && g.vonis_t1 === "UNKNOWN" && g.vonis_t3 === "LOLOS", `MC $900k → OUTSIDE_STANDARD_SCOPE → MAJU ke T2/T3 (vonis T1 UNKNOWN, bukan REJECT) → ${g.status}`);
  const fg = terkirim.find((x) => x.topik === "forensik" && x.ca === CA_G)!;
  if (process.env.PIPA_UJI_DUMP) db.prepare("VACUUM INTO ?").run(process.env.PIPA_UJI_DUMP);   // bahan uji asap pipa-snapshot.ts (berkas sementara)
  harap(/OUTSIDE_STANDARD_SCOPE → maju, ambang standar ❔/.test(fg.teks) && /di luar lingkup standar \(> \$500k\): ambang standar tidak berlaku, nilai mentah/.test(fg.teks) && /❔ likuiditas: mentah:/.test(fg.teks) && !/BADI_SCOPE|lingkup Badi/i.test(fg.teks), "kartu > $500k: 'di luar lingkup standar (> $500k): ambang standar tidak berlaku, nilai mentah', semua ambang ❔");
}

// ═══════════════════════════ C. gagal SQL ═══════════════════════════
console.log("\nC. Gagal SQL dibedakan dari 'tidak ada token'");
{
  const { db, alat, kartu } = siapkan();
  tanamToken(db, CA_A); duaKeluarga(db, CA_A);
  db.prepare("INSERT INTO dex_trending (ts, chain, ca, sumber) VALUES (?, 'solana', ?, 'uji')").run(KINI - JAM, CA_A);
  const kosong = bacaJejakAlphaRinci(dbBaru(), "solana", KINI, 24);
  harap(kosong.jejak.length === 0 && kosong.galat.length === 0, "DB sehat tanpa data → 0 jejak, 0 galat ('tidak ada token')");
  sql(db, "ALTER TABLE kol_call RENAME COLUMN waktu TO waktu_rusak");                          // kueri kol_call kini GAGAL
  const rusak = bacaJejakAlphaRinci(db, "solana", KINI, 24);
  harap(rusak.galat.length === 1 && rusak.galat[0]!.sumber === "kol_call" && /waktu/.test(rusak.galat[0]!.pesan) && rusak.jejak.some((j) => j.sumber === "kol_alert"), `kueri kol_call gagal → galat dilaporkan (${rusak.galat[0]?.pesan.slice(0, 40)}), sumber lain TETAP terbaca`);
  const r = await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(), kartu });
  const g = db.prepare("SELECT tempat, chain, pesan FROM pipa_galat").all() as Array<{ tempat: string; chain: string; pesan: string }>;
  harap(r.galat.length === 1 && g.length === 1 && g[0]!.tempat === "alpha:kol_call" && r.nAntreBaru === 1, "alphaMasukChain: ring.galat terisi + baris pipa_galat; token tetap masuk lewat 2 keluarga lain (A+C)");
  await putar(db, alat);
  const s = status(db, CA_A); const n2 = nilai(db, s.id, "T2") as unknown as { galatSql: string[]; perhatian: { nCall24j: number | null; nAlert24j: number } };
  harap(n2.galatSql.length === 1 && /kol_call/.test(n2.galatSql[0]!) && n2.perhatian.nCall24j === null && n2.perhatian.nAlert24j === 1, "T2: kueri gagal → nCall = null (BUKAN 0) + galatSql tercatat");
  const a2 = (db.prepare("SELECT alasan FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T2'").get(s.id) as { alasan: string }).alasan;
  harap(/GALAT SQL \(bukan nol\)/.test(a2) && (db.prepare("SELECT COUNT(*) n FROM pipa_galat WHERE tempat = 'T2:kol_call'").get() as { n: number }).n === 1, "alasan T2 menyebut GALAT SQL; pipa_galat mencatat T2:kol_call");
  sql(db, "ALTER TABLE pipa_token RENAME TO pipa_token_x"); sql(db, "CREATE TABLE pipa_token (id INTEGER)");   // antrean rusak total
  const ring = await corongTick(KINI + 99, undefined, db, alat);
  harap(!!ring && ring.galat.length >= 1 && ring.t0 + ring.t1 + ring.t2 + ring.t3 === 0, `corong: kueri antre gagal → ring.galat (${ring?.galat.length}) — bukan 'antrean kosong' diam-diam`);
}

// ═══════════════════════════ D. repost lintas kanal ═══════════════════════════
console.log("\nD. Repost sumber yang sama lintas kanal = SATU; perhatian ≠ narasi");
{
  const { db, terkirim, alat, kartu } = siapkan();
  tanamToken(db, CA_D);
  db.prepare("INSERT INTO dex_trending (ts, chain, ca, sumber) VALUES (?, 'solana', ?, 'uji')").run(KINI - JAM, CA_D);
  const pesan = db.prepare("INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, msg_id, jenis, ca_json, teks) VALUES (?, ?, 'memebadi', ?, 'sinyal', '[]', 'x')");
  const call = db.prepare("INSERT INTO badi_call (pesan_id, pada, jenis, kanal, ca, chain) VALUES (?, ?, 'sinyal', ?, ?, 'solana')");
  ["BADI ALPHA", "General", "TOKEN HOT DI X"].forEach((kanal, i) => { const pid = Number(pesan.run(KINI - JAM, KINI - JAM, 9000 + i).lastInsertRowid); call.run(pid, KINI - JAM + i, kanal, CA_D); });
  const kc = db.prepare("INSERT INTO kol_call (pada, handle, tweet_id, waktu, teks, chain, ca, jenis, ticker) VALUES (?, 'satuorang', 'tw-sama', ?, 'posting yang sama', 'solana', ?, 'sebut', ?)");
  kc.run(KINI, KINI - JAM, CA_D, "AAA"); kc.run(KINI, KINI - JAM, CA_D, "BBB");               // satu tweet, dua baris ticker
  const r = await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(), kartu });
  const pa = db.prepare("SELECT n_sumber, n_keluarga, keluarga, sumber_json FROM pipa_alpha WHERE ca = ?").get(CA_D) as { n_sumber: number; n_keluarga: number; keluarga: string; sumber_json: string };
  const badi = (JSON.parse(pa.sumber_json) as Array<{ sumber: string; n: number }>).find((x) => x.sumber === "badi_call")!;
  harap(badi.n === 3 && pa.keluarga === "B+C+D" && r.nAntreBaru === 1, `alpha: 3 baris badi_call lintas kanal = SATU sumber/keluarga D (n=${badi.n}, keluarga ${pa.keluarga})`);
  await putar(db, alat);
  const s = status(db, CA_D); const n2 = nilai(db, s.id, "T2") as unknown as { kelas: string; perhatian: { nCall24j: number; nCallUnik24j: number; nBadiBaris24j: number; nBadiKanal24j: number; sumberPerhatianIndependen: number } };
  harap(n2.perhatian.nCall24j === 2 && n2.perhatian.nCallUnik24j === 1, "T2: 2 baris kol_call dari SATU tweet → nCallUnik = 1");
  harap(n2.perhatian.nBadiBaris24j === 3 && n2.perhatian.nBadiKanal24j === 3 && n2.perhatian.sumberPerhatianIndependen === 2, "T2: MEMEBADI 3 kanal = 1 sumber → sumber perhatian independen = 2 (1 penulis + MEMEBADI), bukan 5");
  harap(n2.kelas === "PERHATIAN_SAJA" && s.vonis_t2 === "UNKNOWN" && s.status === "T4_ANTRE", "perhatian tanpa tesis bersumber → T2 UNKNOWN (tetap maju) — BUKAN bukti narasi");
  const plan = terkirim.find((k) => k.topik === "siapEntry")!;
  harap(/Terpenuhi: STRUKTUR SAJA/.test(plan.teks) && /HANYA perhatian pasar/.test(plan.teks), "kartu PLAN menulis terang: STRUKTUR SAJA, narasi = hanya perhatian pasar");
}

// ═══════════════════════════ E. klaim A/B ═══════════════════════════
console.log("\nE. Klaim A → kedaluwarsa → klaim B → A selesai: hasil A DITOLAK, kartu A TIDAK terbit");
{
  const { db, kartu } = siapkan();
  tanamToken(db, CA_A); duaKeluarga(db, CA_A);
  await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(), kartu });
  const id = status(db, CA_A).id;
  // E1 — kontrak DB langsung
  const kA = klaim(db, id, "T0_ANTRE", "T0_JALAN", KINI)!;
  harap(lepasKlaimBasi(db, KINI + 11 * MENIT, 10) === 1, "klaim A (11 menit) dilepas sebagai basi");
  const kB = klaim(db, id, "T0_ANTRE", "T0_JALAN", KINI + 11 * MENIT)!;
  harap(!!kA && !!kB && kA !== kB, "klaim B mendapat klaim_id BERBEDA");
  const hasil = (tanda: string) => ({ vonis: "LOLOS" as const, alasan: tanda, nilai: { tanda }, asOf: KINI });
  harap(!selesaikanTahap(db, id, "T0", hasil("hasil A"), KINI + 12 * MENIT, kA), "A selesai dengan klaim_id lama → DITOLAK (status masih T0_JALAN milik B)");
  harap((db.prepare("SELECT COUNT(*) n FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T0'").get(id) as { n: number }).n === 0 && status(db, CA_A).status === "T0_JALAN", "hasil A TIDAK ditulis; baris tetap milik B");
  harap(selesaikanTahap(db, id, "T0", hasil("hasil B"), KINI + 12 * MENIT, kB) && status(db, CA_A).alasan === "hasil B" && status(db, CA_A).status === "T1_ANTRE", "B selesai → DITERIMA");
  harap(!selesaikanTahap(db, id, "T0", hasil("B lagi"), KINI + 13 * MENIT, kB), "klaim_id tidak bisa dipakai dua kali");
  // E2 — lewat corongTick + pengirim tiruan: A lambat, B menyusul
  const d2 = siapkan(); tanamToken(d2.db, CA_A); duaKeluarga(d2.db, CA_A);
  await alphaMasukChain(d2.db, "solana", KINI, { hijau: () => new Set(), kartu: d2.kartu });
  const sebelum = d2.terkirim.length;
  let lepasA: () => void = () => undefined; const tungguA = new Promise<void>((r) => { lepasA = r; });
  const cekAsli = d2.alat.cek;
  const alatA: AlatPipa = { ...d2.alat, cek: async (ca, chain) => { await tungguA; const c = await cekAsli(ca, chain); return c ? { ...c, simbol: "DARI_A" } : c; } };
  const alatB: AlatPipa = { ...d2.alat, cek: async (ca, chain) => { const c = await cekAsli(ca, chain); return c ? { ...c, simbol: "DARI_B" } : c; } };
  const tickA = corongTick(KINI, undefined, d2.db, alatA);                      // A mengklaim T0 lalu macet di cek
  await new Promise((r) => setTimeout(r, 20));
  harap(status(d2.db, CA_A).status === "T0_JALAN", "A sedang memegang klaim T0");
  const ringB = await corongTick(KINI + 20 * MENIT, undefined, d2.db, alatB);   // klaim A basi → B mengambil & selesai
  lepasA(); const ringA = await tickA;                                          // A baru selesai SESUDAH B
  const kartuT0 = d2.terkirim.slice(sebelum).filter((k) => k.topik === "cekStandar");
  harap(ringB!.dilepas === 1 && ringB!.t0 === 1 && ringA!.ditolakKlaim === 1, `B melepas klaim basi & memproses; hasil A ditolak (ditolakKlaim=${ringA!.ditolakKlaim})`);
  harap(kartuT0.length === 1 && /DARI_B/.test(kartuT0[0]!.teks) && !d2.terkirim.some((k) => /DARI_A/.test(k.teks)), "HANYA kartu B yang terbit; kartu A tidak pernah dikirim");
  harap((d2.db.prepare("SELECT COUNT(*) n FROM pipa_nilai WHERE tahap = 'T0'").get() as { n: number }).n === 1, "pipa_nilai T0 tepat 1 baris (milik B)");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
