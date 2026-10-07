// UJI PIPA FASE 1 (PIPA-1) — SQLite in-memory + migrasi bersama, TANPA jaringan & TANPA menulis config.json.
//   npx tsx src2/alat/uji-pipa-fase1.ts
// Yang diuji: aturan masuk alpha (1 keluarga → tanpa kartu; 2 keluarga → kartu; sumber kuat → kartu), UNKNOWN tidak
// pernah menjadi LOLOS, klaim atomik mencegah proses ganda, kuota & dedup kartu, /pasang menyimpan thread id,
// fallback ke chat utama, /entry & /keluar menulis ledger.
import Database from "better-sqlite3";
import { getConfig, type Config } from "../config.js";
import { jalankanMigrasiKe } from "../db/database.js";
import { aturanAktif } from "../keputusan/aturanVersi.js";
import type { ObjekCek } from "../belajar/cekToken.js";
import type { HasilGerbang } from "../belajar/bd.js";
import type { Rencana } from "../belajar/penulisRencana.js";
import { semestaRencana } from "../belajar/penulisRencana.js";
import { alphaMasukChain, ringkasAlpha, VERSI_PIPA, type KonteksAturan } from "../pipa/alphaMasuk.js";
import type { JejakAlpha } from "../pipa/semestaAlpha.js";
import { corongTick, klaim, statusSesudah, vonisT0, vonisT1, type AlatPipa } from "../pipa/corong.js";
import { kirimKartuPipa, kirimKeTopik, pasangTopik, tujuanTopik, type TopikPipa } from "../pipa/kartu.js";
import { entryManual, keluarManual, teksPipa, teksPipaCa } from "../pipa/perintah.js";

let gagal = 0;
const harap = (ok: boolean, pesan: string): void => { console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };

const KINI = 1_789_000_000_000;
const JAM = 3600e3;
const dbBaru = (): Database.Database => { const d = new Database(":memory:"); jalankanMigrasiKe(d); return d; };
const CA1 = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA1";
const CA2 = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB2";
const CA3 = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC3";
const CA4 = "DDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDDD4";
const CA5 = "EEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE5";

const K: KonteksAturan = { minKeluarga: 2, hijauMinUsd: 450, konfluensiMinCaller: 3, hijau: new Set(["frank"]), rosterValid: new Set(["kolvalid"]), handleKuat: new Set(["jewawut"]), kanalGradeA: ["CA grade A"] };
const j = (ca: string, sumber: JejakAlpha["sumber"], keluarga: JejakAlpha["keluarga"], x: Partial<JejakAlpha> = {}): JejakAlpha =>
  ({ ca, sumber, keluarga, pada: KINI - JAM, handle: null, usd: null, symbol: null, tanda: null, ...x });

// ═══════════════════════════ 1. Aturan masuk (murni) ═══════════════════════════
console.log("\n1. Aturan masuk topik ALPHA (murni)");
{
  const r = ringkasAlpha([
    j(CA1, "dex_trending", "C"), j(CA1, "semesta30", "C"),                                   // 2 sumber, 1 keluarga
    j(CA2, "dex_trending", "C"), j(CA2, "kol_alert", "A", { handle: "acak", usd: 100 }),      // 2 keluarga
    j(CA3, "kol_alert", "A", { handle: "Frank", usd: 500 }),                                  // hijau ≥ $450
    j(CA4, "kol_alert", "A", { handle: "a", usd: 50 }), j(CA4, "kol_alert", "A", { handle: "b", usd: 50 }), j(CA4, "kol_alert", "A", { handle: "c", usd: 50 }),
    j(CA5, "badi_call", "D", { tanda: "CA grade A" }),
    j("So1anaHijauKecilFFFFFFFFFFFFFFFFFFFFFFFFFFF6", "kol_alert", "A", { handle: "frank", usd: 449 }),
    j("So1anaRosterGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG7", "kol_call", "B", { handle: "@Jewawut" }),
    j("So1anaRosterValidHHHHHHHHHHHHHHHHHHHHHHHHH8", "kol_call", "B", { handle: "kolvalid" }),
    j("So1anaCallBiasaIIIIIIIIIIIIIIIIIIIIIIIIIII9", "kol_call", "B", { handle: "orangbiasa" }),
  ], K);
  const c = (ca: string) => r.find((x) => x.ca === ca)!;
  harap(!c(CA1).layak && c(CA1).nSumber === 2 && c(CA1).nKeluarga === 1, "2 sumber tetapi 1 keluarga → TIDAK layak (dicatat saja)");
  harap(c(CA2).layak && c(CA2).nKeluarga === 2 && c(CA2).kuat === null, "2 keluarga berbeda → layak");
  harap(c(CA3).layak && /daftar hijau/.test(c(CA3).kuat ?? ""), "trader daftar hijau beli $500 → sumber kuat");
  harap(c(CA4).layak && /konfluensi 3/.test(c(CA4).kuat ?? ""), "3 caller berbeda → konfluensi = sumber kuat");
  harap(c(CA5).layak && /grade A/.test(c(CA5).kuat ?? ""), "call grade A MEMEBADI → sumber kuat");
  harap(!c("So1anaHijauKecilFFFFFFFFFFFFFFFFFFFFFFFFFFF6").layak, "daftar hijau beli $449 (< $450) → tidak kuat");
  harap(c("So1anaRosterGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG7").layak, "kol_call dari handleKuat (@Jewawut, beda huruf) → kuat");
  harap(c("So1anaRosterValidHHHHHHHHHHHHHHHHHHHHHHHHH8").layak, "kol_call dari roster valid → kuat");
  harap(!c("So1anaCallBiasaIIIIIIIIIIIIIIIIIIIIIIIIIII9").layak, "kol_call handle biasa, 1 keluarga → tidak layak");
}

// ═══════════════════════════ 2. alphaMasukChain di DB ═══════════════════════════
console.log("\n2. pipa_alpha + antre corong + kartu (DB in-memory)");
const db = dbBaru();
const terkirim: Array<{ topik: TopikPipa; ca: string }> = [];
const teksTerkirim: string[] = [];
const kartuUji = (d: Database.Database, topik: TopikPipa, chain: string, ca: string, teks: string, now: number, o = {}): boolean =>
  kirimKartuPipa(d, topik, chain, ca, teks, now, { ...o, kirim: (t) => { terkirim.push({ topik: t as TopikPipa, ca }); teksTerkirim.push(teks); } });
{
  const ia = db.prepare("INSERT INTO kol_alert (pada, handle, arah, symbol, chain, ca, size_usd) VALUES (?, ?, 'beli', ?, 'solana', ?, ?)");
  const it = db.prepare("INSERT INTO dex_trending (ts, chain, ca, sumber) VALUES (?, 'solana', ?, 'uji')");
  let trendingOk = true;
  try { it.run(KINI - 2 * JAM, CA1); it.run(KINI - 2 * JAM, CA2); } catch { trendingOk = false; }
  if (!trendingOk) {
    // skema dex_trending punya kolom wajib lain → pakai semesta30/tesis sebagai keluarga kedua
    console.log("  (dex_trending butuh kolom lain — uji memakai kol_call sebagai keluarga kedua)");
  }
  ia.run(KINI - JAM, "acak", "DUA", CA2, 100);
  ia.run(KINI - JAM, "frank", "KUAT", CA3, 500);
  if (!trendingOk) {
    db.prepare("INSERT INTO kol_call (pada, handle, tweet_id, waktu, teks, chain, ca, jenis) VALUES (?, 'orangbiasa', 't1', ?, 'x', 'solana', ?, 'call')").run(KINI, KINI - JAM, CA2);
    db.prepare("INSERT INTO kol_call (pada, handle, tweet_id, waktu, teks, chain, ca, jenis) VALUES (?, 'orangbiasa', 't2', ?, 'x', 'solana', ?, 'call')").run(KINI, KINI - JAM, CA1);
  }
  const r = await alphaMasukChain(db, "solana", KINI, { hijau: () => new Set(["frank"]), kartu: kartuUji });
  const baris = db.prepare("SELECT ca, layak, n_keluarga FROM pipa_alpha ORDER BY ca").all() as Array<{ ca: string; layak: number; n_keluarga: number }>;
  harap(baris.length === 3, `3 token tercatat di pipa_alpha (${baris.length})`);
  harap(baris.find((b) => b.ca === CA1)?.layak === 0, "1 keluarga: tercatat, layak = 0");
  harap(r.nLayak === 2 && r.nAntreBaru === 2 && r.nKartu === 2, `2 layak → 2 antre → 2 kartu ALPHA (${r.nLayak}/${r.nAntreBaru}/${r.nKartu})`);
  harap(!terkirim.some((t) => t.ca === CA1), "token 1 keluarga TIDAK berkartu");
  harap(terkirim.filter((t) => t.topik === "alpha").length === 2, "kartu ALPHA untuk 2 keluarga & sumber kuat");
  const antre = db.prepare("SELECT COUNT(*) n FROM pipa_token WHERE status = 'T0_ANTRE'").get() as { n: number };
  harap(antre.n === 2, "2 baris pipa_token T0_ANTRE");
  const r2 = await alphaMasukChain(db, "solana", KINI + 60_000, { hijau: () => new Set(["frank"]), kartu: kartuUji });
  harap(r2.nAntreBaru === 0 && r2.nKartu === 0, "putaran kedua: dedup 6 jam — tidak ada antre/kartu ganda");
  harap((db.prepare("SELECT COUNT(*) n FROM pipa_nilai WHERE tahap = 'ALPHA'").get() as { n: number }).n === 2, "pipa_nilai ALPHA menyimpan sumber mentah");
}

// ═══════════════════════════ 3. UNKNOWN ≠ LOLOS ═══════════════════════════
console.log("\n3. UNKNOWN tidak pernah menjadi LOLOS");
const cekBaik = (x: Partial<{ honeypot: boolean | null; adaData: boolean; mc: number | null; mint: boolean | null }> = {}): ObjekCek => ({
  ca: CA2, chain: "solana", simbol: "DUA", nama: null, pada: KINI, tokenId: null,
  pasar: { harga: 0.001, mc: "mc" in x ? x.mc! : 500_000, liq: 60_000, umurMenit: 600, pairCreatedAt: null, vol24: null, vol1: null, turnover: null, volPerHolder: null, beli1: null, jual1: null, hargaH1Pct: null, hargaH24Pct: null, sumberHarga: "dexscreener" },
  keamanan: { adaData: x.adaData ?? true, honeypot: "honeypot" in x ? x.honeypot! : false, pajakBeliPct: 0, pajakJualPct: 0, mintable: null, openSource: null, lpLockedPct: null, lpLockedOrBurned: null, freezeAuthority: false, mintAuthority: "mint" in x ? x.mint! : false, creatorPct: null, lockedRatio: null },
  distribusi: { holderCount: null, top10Pct: null, bundlePct: null, sniperPct: null, devPct: null, freshPct: null, ratWalletPct: null, botDegenPct: null, smartMoney: null, kol: null, launchpad: null, launchpadProgress: null, holdersTop: [] },
} as unknown as ObjekCek);
const gerbang = (vonis: HasilGerbang["vonis"]): HasilGerbang => ({ vonis, baris: [], alasan: vonis, nGagal: 0, nUnknown: vonis === "UNKNOWN" ? 1 : 0, skorKepatuhanPct: 80, ringkas: vonis });
{
  harap(vonisT0(null, null).vonis === "UNKNOWN", "T0: cek gagal total → UNKNOWN");
  harap(vonisT0(cekBaik({ adaData: false, honeypot: null, mint: null }), null).vonis === "UNKNOWN", "T0: tanpa data keamanan → UNKNOWN (bukan lolos)");
  harap(vonisT0(cekBaik({ mc: null }), null).vonis === "UNKNOWN", "T0: mcap null → UNKNOWN (null bukan 0)");
  harap(vonisT0(cekBaik({ honeypot: true }), null).vonis === "TOLAK", "T0: honeypot → TOLAK");
  harap(vonisT0(cekBaik({ mint: true }), null).vonis === "TOLAK", "T0: mint authority aktif → TOLAK");
  harap(vonisT0(cekBaik(), null).vonis === "LOLOS", "T0: pasar + keamanan terukur, tanpa vektor keras → LOLOS");
  const kosong = { rug: null, bundle: null, distribusi: null, scam: null, scamTerukur: false };
  harap(vonisT1({ ...kosong, gerbang: null }).vonis === "UNKNOWN", "T1: gerbang tidak terukur → UNKNOWN");
  harap(vonisT1({ ...kosong, gerbang: gerbang("UNKNOWN") }).vonis === "UNKNOWN", "T1: gerbang UNKNOWN → UNKNOWN");
  harap(vonisT1({ ...kosong, gerbang: gerbang("LOLOS") }).vonis === "LOLOS", "T1: gerbang LOLOS tanpa penolak → LOLOS");
  harap(vonisT1({ ...kosong, gerbang: gerbang("LOLOS"), scam: "didebu" }).vonis === "TOLAK", "T1: scam transfer-in mengalahkan gerbang LOLOS");
  harap(vonisT1({ ...kosong, gerbang: gerbang("LOLOS"), distribusi: { hasil: "TIDAK_TAHU", alasan: "-" } }).vonis === "LOLOS", "T1: distribusi TIDAK_TAHU tidak menolak & tidak meloloskan sendiri");
  harap(statusSesudah("T0", "UNKNOWN") === "UNKNOWN" && statusSesudah("T1", "UNKNOWN") === "UNKNOWN", "T0/T1 UNKNOWN → berhenti (status UNKNOWN), tidak maju");
  harap(statusSesudah("T0", "LOLOS") === "T1_ANTRE" && statusSesudah("T3", "UNKNOWN") === "TANPA_RENCANA" && statusSesudah("T3", "LOLOS") === "T3D_ANTRE" && statusSesudah("T3D", "LOLOS", false) === "PLAN" && statusSesudah("T3D", "LOLOS", true) === "T4_ANTRE", "perpindahan tahap sesuai: T3 LOLOS → T3D_ANTRE (deep, PIPA-2) → PLAN (bukan SIAP); T4 terpasang → T4_ANTRE");
}

// ═══════════════════════════ 4. Corong + klaim atomik ═══════════════════════════
console.log("\n4. Corong T0→T3 dengan alat tiruan + klaim atomik");
{
  const rencana: Rencana = {
    ada: true, alasan: "", asOf: KINI, mcKini: 500_000, ath: 900_000, invalidasi: 200_000, impuls: null, fib: [], level: [], resistance: [],
    skenario: [{ kode: "A", nama: "retest", ambil: true, alasanSkip: null, zonaLo: 380_000, zonaHi: 420_000, entry: 400_000, sl: 340_000, tp: [600_000, 900_000], rr: 3.3, konfirmasi: "close 15 m", dasar: "uji", major: false }],
    catatanUkuran: "ukuran ≤ 1–2 % likuiditas", nLilin: 100, versiAturan: "PR-1",
  };
  let nCek = 0;
  const alat: AlatPipa = {
    scan: async () => null,
    cek: async (ca) => { nCek++; return ca === CA3 ? cekBaik({ adaData: false, honeypot: null, mint: null }) : cekBaik(); },   // CA3 = UNKNOWN di T0
    gerbangCepat: () => ({ gerbang: gerbang("LOLOS"), pasokan: 1e9, liq: 60_000, mcap: 500_000 }),
    distribusi: async () => null,
    narasiTema: () => [],
    lilin: async () => ({ lilin: [], pasokan: 1e9, liq: 60_000, alasan: null }),
    tulis: () => rencana,
    kartu: kartuUji,
  };
  const id2 = (db.prepare("SELECT id FROM pipa_token WHERE ca = ?").get(CA2) as { id: number }).id;
  harap(klaim(db, id2, "T0_ANTRE", "T0_JALAN", KINI) !== null, "klaim pertama menang (mengembalikan klaim_id)");
  harap(!klaim(db, id2, "T0_ANTRE", "T0_JALAN", KINI), "klaim kedua atas baris yang sama KALAH (tidak ada proses ganda)");
  db.prepare("UPDATE pipa_token SET status = 'T0_ANTRE', klaim_pada = NULL, klaim_id = NULL WHERE id = ?").run(id2);

  // dua tick SERENTAK atas antrean yang sama: tiap token hanya boleh diproses sekali
  const [a1, a2] = await Promise.all([corongTick(KINI + 1000, undefined, db, alat), corongTick(KINI + 1000, undefined, db, alat)]);
  harap((a1!.t0 + a2!.t0) === 2 && nCek === 2, `dua tick serentak: T0 dijalankan tepat 2× untuk 2 token (${a1!.t0 + a2!.t0}, cek ${nCek}×)`);
  const s3 = db.prepare("SELECT status, vonis_t0, tahap_berhenti FROM pipa_token WHERE ca = ?").get(CA3) as { status: string; vonis_t0: string; tahap_berhenti: string };
  harap(s3.status === "UNKNOWN" && s3.vonis_t0 === "UNKNOWN" && s3.tahap_berhenti === "T0", "token UNKNOWN di T0 BERHENTI (status UNKNOWN @T0)");
  for (let i = 0; i < 4; i++) await corongTick(KINI + 2000 + i, undefined, db, alat);
  const s2 = db.prepare("SELECT status, vonis_t0, vonis_t1, vonis_t2, vonis_t3, jalur FROM pipa_token WHERE ca = ?").get(CA2) as Record<string, string>;
  harap(s2.status === "T4_ANTRE" && s2.vonis_t0 === "LOLOS" && s2.vonis_t1 === "LOLOS" && s2.vonis_t3 === "LOLOS", `token lolos T3 → T4_ANTRE (Runner Detection terpasang) — BUKAN 'SIAP' (${JSON.stringify(s2)})`);
  harap(s2.jalur === "STRUKTUR", "jalur terisi STRUKTUR untuk umur 10 jam (field saja di fase ini)");
  const s3b = db.prepare("SELECT status FROM pipa_token WHERE ca = ?").get(CA3) as { status: string };
  harap(s3b.status === "UNKNOWN", "sesudah banyak tick, token UNKNOWN tetap TIDAK pernah maju");
  const nNilai = (db.prepare("SELECT COUNT(*) n FROM pipa_nilai WHERE pipa_token_id = ?").get(id2) as { n: number }).n;
  harap(nNilai === 6, `pipa_nilai: ALPHA+T0+T1+T2+T3+T3D = 6 baris (${nNilai})`);
  const urutTahap = (db.prepare("SELECT tahap FROM pipa_nilai WHERE pipa_token_id = ? ORDER BY id").all(id2) as Array<{ tahap: string }>).map((r) => r.tahap).join(">");
  harap(urutTahap === "ALPHA>T0>T1>T2>T3>T3D", `PIPA-2: deep (T3D) dijalankan SESUDAH T3 LOLOS, sebelum T4_ANTRE (${urutTahap})`);
  const t2 = db.prepare("SELECT vonis, nilai_json FROM pipa_nilai WHERE pipa_token_id = ? AND tahap = 'T2'").get(id2) as { vonis: string; nilai_json: string };
  const n2 = JSON.parse(t2.nilai_json) as { nAlert24j: number; kelas: string; perhatian: { nAlert24j: number }; tesis: unknown };
  harap(t2.vonis === "UNKNOWN" && n2.kelas === "PERHATIAN_SAJA" && n2.perhatian.nAlert24j === 1 && n2.tesis === null, "T2: 1 alert = PERHATIAN PASAR saja → UNKNOWN (bukan bukti narasi), tetap maju");
  harap(terkirim.some((t) => t.topik === "siapEntry" && t.ca === CA2) && terkirim.some((t) => t.topik === "forensik") && terkirim.some((t) => t.topik === "cekStandar" && t.ca === CA3), "kartu CEK STANDAR / FORENSIK / PLAN terkirim ke topiknya");
  harap(teksTerkirim.some((t) => /PLAN — BELUM DIEVALUASI RUNNER DETECTION/.test(t) && /Terpenuhi: STRUKTUR SAJA/.test(t) && /BUKAN READY ENTRY/.test(t)), "kartu T3 berjudul PLAN — BELUM DIEVALUASI RUNNER DETECTION + menyebut yang terpenuhi");
  harap(!teksTerkirim.some((t) => /SIAP ENTRY/.test(t)), "tidak ada kartu berjudul SIAP ENTRY");
  harap(/masuk corong 2/.test(teksPipa(db, KINI + 5000)) && /T0: ✅ 1 · ❌ 0 · ❔ 1/.test(teksPipa(db, KINI + 5000)), "/pipa meringkas corong hari ini");
  harap(/T3/.test(teksPipaCa(CA2, db)) && /Alpha: 2 sumber/.test(teksPipaCa(CA2, db)), "/pipa <CA> menampilkan jejak tahap");
}

// ═══════════════════════════ 5. Kuota & dedup kartu ═══════════════════════════
console.log("\n5. Kuota ≤ 6/jam per topik & dedup 6 jam per token");
{
  const d = dbBaru();
  let n = 0;
  const k = (topik: TopikPipa, ca: string, now: number): boolean => kirimKartuPipa(d, topik, "solana", ca, "x", now, { kirim: () => { n++; } });
  harap(k("alpha", "TokenA", KINI) && !k("alpha", "TokenA", KINI + JAM), "token sama di topik sama dalam 6 jam → hanya 1 kartu");
  harap(k("alpha", "tokena", KINI + 2 * JAM), "Solana peka huruf: 'tokena' ≠ 'TokenA' → token LAIN, berkartu sendiri");
  const kE = (ca: string, now: number): boolean => kirimKartuPipa(d, "alpha", "bsc", ca, "x", now, { kirim: () => { n++; } });
  harap(kE("0xAbCdEf0000000000000000000000000000000001", KINI) && !kE("0xabcdef0000000000000000000000000000000001", KINI + JAM), "EVM tidak peka huruf: variasi case = token SAMA → dedup");
  harap(k("forensik", "TokenA", KINI), "topik lain tidak terkena dedup itu");
  harap(k("alpha", "TokenA", KINI + 6.1 * JAM), "sesudah 6 jam boleh lagi");
  const maks = getConfig().pipa.maksKartuPerJam;
  let lolos = 0;
  for (let i = 0; i < maks + 4; i++) if (k("siapEntry", `Tok${i}`, KINI + i)) lolos++;
  harap(lolos === maks, `kuota: ${lolos} dari ${maks + 4} kartu terkirim dalam 1 jam (maks ${maks})`);
  harap(k("siapEntry", "TokLain", KINI + 1.1 * JAM), "jam berikutnya kuota terbuka lagi");
}

// ═══════════════════════════ 6. /pasang & fallback ═══════════════════════════
console.log("\n6. /pasang menyimpan thread id; fallback ke chat utama");
{
  const tg = getConfig().telegram;
  const cadangan = JSON.parse(JSON.stringify(tg.grupPipa)) as Config["telegram"]["grupPipa"];
  tg.grupPipa = { chatId: 0, topik: { alpha: 0, cekStandar: 0, forensik: 0, deteksiRunner: 0, siapEntry: 0, pascaEntry: 0, conviction: 0, topTier: 0, early: 0, riset: 0, phoenix: 0, konfluensiTop: 0, ujiInti: 0, ujiInti2: 0 } };
  let disimpan: Config | null = null;
  const simpan = (c: Config): void => { disimpan = c; };                       // TIDAK menulis config.json
  const log: string[] = [];
  const p = { ke: async (chat: number, _t: string, thread: number) => { log.push(`ke:${chat}:${thread}`); return 1; }, utama: async (t: string) => { log.push(`utama:${t.split("\n")[0]}`); return 2; } };

  harap(tujuanTopik(tg, "alpha") === null, "belum dipasang → tujuan null");
  harap((await kirimKeTopik("alpha", "halo", p, tg)) === "utama" && log[0] === "utama:🛰 ALPHA", "belum dipasang → chat utama DENGAN awalan nama topik");
  harap(!pasangTopik("/pasang alpha", -100123, null, simpan).ok && disimpan === null, "/pasang di luar topik (tanpa thread id) DITOLAK, tidak menyimpan");
  harap(!pasangTopik("/pasang ngawur", -100123, 7, simpan).ok, "/pasang nama topik tak dikenal ditolak");
  const h = pasangTopik("/pasang alpha", -100123, 77, simpan);
  const ds = disimpan as Config | null;
  harap(h.ok && ds !== null && ds.telegram.grupPipa.chatId === -100123 && ds.telegram.grupPipa.topik.alpha === 77, "/pasang alpha menyimpan chat id + message_thread_id lewat saveConfig");
  pasangTopik("/pasang siapEntry", -100123, 88, simpan);
  harap(tg.grupPipa.topik.alpha === 77 && tg.grupPipa.topik.siapEntry === 88, "topik kedua tidak menimpa topik pertama");
  harap(["runnerDetection", "detection", "deteksiRunner", "runner-detection"].every((n) => pasangTopik(`/pasang ${n}`, -100123, 91, simpan).topik === "deteksiRunner") && tg.grupPipa.topik.deteksiRunner === 91, "/pasang runnerDetection|detection|deteksiRunner → topik BARU deteksiRunner");
  harap(pasangTopik("/pasang runnerState", -100123, 92, simpan).topik === "pascaEntry" && pasangTopik("/pasang runner", -100123, 92, simpan).topik === "pascaEntry" && tg.grupPipa.topik.deteksiRunner === 91, "/pasang runnerState|runner tetap → pascaEntry (tidak menimpa deteksiRunner)");
  harap(/alpha\|standardCheck\|deepAnalysis\|runnerDetection\|readyEntry\|runnerState/.test(pasangTopik("/pasang ngawur", -100123, 7, simpan).pesan), "bantuan /pasang memuat keenam nama Inggris");
  log.length = 0;
  harap((await kirimKeTopik("alpha", "halo", p, tg)) === "topik" && log[0] === "ke:-100123:77", "sesudah dipasang → dikirim ke thread 77");
  harap((await kirimKeTopik("forensik", "halo", p, tg)) === "utama", "topik yang BELUM dipasang tetap jatuh ke chat utama");
  const pGagal = { ke: async () => null, utama: p.utama };
  harap((await kirimKeTopik("alpha", "halo", pGagal, tg)) === "utama", "kiriman ke topik GAGAL → jatuh ke chat utama (pesan tidak hilang)");
  tg.grupPipa = cadangan;
}

// ═══════════════════════════ 7. /entry & /keluar ═══════════════════════════
console.log("\n7. /entry & /keluar menulis ledger keputusan_manual");
{
  const sebelum = terkirim.length;
  const e = entryManual(`${CA2} 0.0012`, db, KINI + 10_000, { kartu: (d, t, c, a, x, n) => kartuUji(d, t, c, a, x, n, { tanpaDedup: true }) });
  harap(e.ok && e.keputusanId !== null, `/entry dicatat (${e.pesan.slice(0, 60)})`);
  const k = db.prepare("SELECT chain, ca, masuk_harga, masuk_harga_status, ukuran_usd, ukuran_status, proses, sumber_sinyal, keluar_pada FROM keputusan_manual WHERE id = ?").get(e.keputusanId) as Record<string, unknown>;
  harap(k.chain === "solana" && k.ca === CA2 && k.masuk_harga === 0.0012 && k.masuk_harga_status === "dilaporkan" && k.proses === "manual", "ledger: chain dari jejak pipa, harga dilaporkan");
  harap(k.ukuran_usd === null && k.ukuran_status === "UNKNOWN", "ukuran TIDAK dikarang (NULL + UNKNOWN)");
  harap(/pipa \((PLAN|T4_ANTRE)/.test(String(k.sumber_sinyal)), "sumber sinyal menyebut jejak pipa (status PLAN/T4_ANTRE)");
  const pt = db.prepare("SELECT jalur, status, keputusan_manual_id FROM pipa_token WHERE id = ?").get(e.pipaTokenId) as Record<string, unknown>;
  harap(pt.jalur === "MANUAL" && pt.status === "MANUAL_MASUK" && pt.keputusan_manual_id === e.keputusanId, "baris pipa_token jalur MANUAL");
  harap(terkirim.slice(sebelum).some((t) => t.topik === "pascaEntry"), "kartu konfirmasi ke topik pascaEntry");
  harap(!entryManual(CA2, db, KINI + 11_000).ok, "/entry kedua saat masih terbuka ditolak");
  const tanpaHarga = entryManual(CA5, db, KINI + 12_000, { kartu: () => true });
  const k2 = db.prepare("SELECT masuk_harga, masuk_harga_status FROM keputusan_manual WHERE id = ?").get(tanpaHarga.keputusanId) as Record<string, unknown>;
  harap(tanpaHarga.ok && k2.masuk_harga === null && k2.masuk_harga_status === "UNKNOWN", "/entry tanpa harga → harga NULL + UNKNOWN");
  harap(!entryManual("0x1111111111111111111111111111111111111111", db, KINI).ok, "EVM tanpa jejak & tanpa chain → diminta menyebut chain (tidak ditebak)");
  harap(entryManual("0x1111111111111111111111111111111111111111 bsc", db, KINI, { kartu: () => true }).ok, "EVM dengan chain eksplisit diterima");
  harap(!entryManual("bukan-ca", db, KINI).ok, "CA tidak sah ditolak");
  const x = keluarManual(`${CA2} 0.0018`, db, KINI + 20_000, { kartu: () => true });
  const k3 = db.prepare("SELECT keluar_harga, hasil_pct, lacak_aktif FROM keputusan_manual WHERE id = ?").get(e.keputusanId) as { keluar_harga: number; hasil_pct: number; lacak_aktif: number };
  harap(x.ok && k3.keluar_harga === 0.0018 && Math.abs(k3.hasil_pct - 50) < 1e-6, `/keluar menutup ledger, hasil +50 % dari harga dilaporkan (${k3.hasil_pct})`);
  harap(!keluarManual(CA2, db, KINI + 21_000).ok, "/keluar kedua ditolak (klaim atomik MANUAL_MASUK → MANUAL_KELUAR)");
}

// ═══════════════════════════ 8. Pindahan semesta & versi aturan ═══════════════════════════
console.log("\n8. Modul bersama & versi aturan");
{
  harap(typeof semestaRencana === "function" && semestaRencana(db, "solana", KINI, 24).some((k) => k.ca.toLowerCase() === CA2.toLowerCase()), "penulisRencana.semestaRencana (ekspor ulang dari pipa/semestaAlpha) tetap bekerja");
  const a = aturanAktif("PIPA");
  harap(a !== null && a.versi === VERSI_PIPA && a.dibekukanPada <= Date.now() && a.dibekukanPada > Date.UTC(2026, 8, 19), "aturan PIPA-1 aktif, frozen_at = waktu nyata 19 Sep 2026");
  const c = getConfig().pipa;
  harap(a!.nilai.minKeluarga === c.alpha.minKeluarga && a!.nilai.hijauMinUsd === c.alpha.hijauMinUsd && a!.nilai.konfluensiMinCaller === c.alpha.konfluensiMinCaller && a!.nilai.maksBatch === c.maksBatch,
    "ambang config pipa = ambang beku PIPA-1");
  harap(c.maksBatch <= 4, "batch ≤ 4 token");
}

console.log(`\n${gagal === 0 ? "SEMUA UJI LULUS" : `${gagal} UJI GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
