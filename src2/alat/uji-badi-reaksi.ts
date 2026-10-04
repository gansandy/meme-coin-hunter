// UJI REAKSI MEMEBADI (👍 Badidoyo pada pesan badidogbot → pilihan BDY/early), 26 Sep 2026 — npx tsx src2/alat/uji-badi-reaksi.ts
//
// TANPA jaringan & TANPA Telegram: DB SQLite in-memory + migrasi asli, pesan & reaksi TIRUAN (bentuk objek GramJS Api.MessageReactions /
// messages.MessageReactionsList), klien pindai tiruan. Config hanya diubah DI MEMORI: samaran user id tiruan "7001" didaftarkan sebagai
// pemilik grup (identitas asli Badidoyo = anggota#ba34f5 = sha1 user id aslinya, yang tidak kita ketahui di laptop).
import Database from "better-sqlite3";
import { getConfig } from "../config.js";
import { _pakaiDbUntukUji, jalankanMigrasiKe, kvGet, kvSet } from "../db/database.js";

const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
const { samarkanPengirim } = await import("../belajar/sumberBadi.js");
const R = await import("../belajar/badiReaksi.js");
const { pindaiReaksiBdy, uraiReaksiBdy } = await import("../dagang/bdy.js");
const { pilihanBadiBaru } = await import("../belajar/early.js");
const K = await import("./rekonsiliasi-badi.js");

let gagal = 0, lulus = 0;
const ok = (n: string, s: boolean, info?: unknown): void => { if (s) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n} — ${JSON.stringify(info)}`); } };

const cfg = getConfig();
const ID_PEMILIK = "7001", ID_LAIN = "8002";
cfg.badiPlan.pemilikGrup = [...cfg.badiPlan.pemilikGrup, samarkanPengirim(null, ID_PEMILIK)!];
cfg.bdy.aktif = true;

const ca = (s: string): string => (s + "pump").padStart(44, "2");
const CA = { A: ca("Aa"), B: ca("Bb"), C: ca("Cc"), D: ca("Dd"), E: ca("Ee"), F: ca("Ff"), G: ca("Gg"), H: ca("Hh"), J: ca("Jj") };
const CHAT = "-1001234";
const T0 = Date.now() - 2 * 3_600_000;
const MNT = 60_000;
let msgNo = 100;
const idLuar: number[] = []; // pesan yang TIDAK boleh diminta pindai ulang (topik lain / > 24 jam / bukan badidog)
const pesan = (o: { kanal: string; pengirim?: string; teks: string; pada?: number; mc?: number | null; ticker?: string | null }): number => {
  const id = ++msgNo;
  d.prepare(`INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, top_id, kanal, msg_id, pengirim, jenis, ticker, mcap_saat, ca_json, teks)
    VALUES (?, ?, 'memebadi', ?, NULL, ?, ?, ?, 'sinyal', ?, ?, ?, ?)`).run(o.pada ?? T0, o.pada ?? T0, CHAT, o.kanal, id, o.pengirim ?? "badidogbot", o.ticker ?? null, o.mc ?? null,
    JSON.stringify((o.teks.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) ?? [])), o.teks);
  return id;
};
const reaksi = (hitung: Record<string, number>, recent: Array<[string, string]>, canSeeList = true): unknown => ({
  className: "MessageReactions", canSeeList,
  results: Object.entries(hitung).map(([e, n]) => ({ className: "ReactionCount", reaction: { className: "ReactionEmoji", emoticon: e }, count: n })),
  recentReactions: recent.map(([uid, e]) => ({ className: "MessagePeerReaction", peerId: { className: "PeerUser", userId: uid }, reaction: { className: "ReactionEmoji", emoticon: e }, date: Math.floor(T0 / 1000) + 600 })),
});
const rekam = (msgId: number, r: unknown, now: number, ambilDaftar?: (e: string) => Promise<ReturnType<typeof R.uraiDaftarReaksi> | null>) =>
  R.rekamReaksiBadi(d, { chatId: CHAT, msgId, reaksi: R.uraiReaksiTelegram(r)!, sumber: "update", now, ambilDaftar });
const posisi = (c: string) => d.prepare("SELECT * FROM bdy_posisi WHERE ca = ?").all(c) as Array<{ pemicu: string; pada: number; harga_acuan_mc: number | null; acuan_sumber: string | null; msg_id: number; sym: string | null }>;

console.log("\n1. MURNI");
ok("normalEmoji: 👍🏻 / 👍️ → 👍", R.normalEmoji("👍🏻") === "👍" && R.normalEmoji("👍️") === "👍");
ok("emojiReaksi: ReactionEmoji / CustomEmoji / Paid", R.emojiReaksi({ emoticon: "🔥" }) === "🔥" && R.emojiReaksi({ className: "ReactionCustomEmoji", documentId: 55 }) === "custom:55" && R.emojiReaksi({ className: "ReactionPaid" }) === "paid");
{
  const u = R.uraiReaksiTelegram(reaksi({ "👍": 2, "❤": 1 }, [[ID_PEMILIK, "👍"]]))!;
  ok("uraiReaksiTelegram: hitungan per emoji + daftar recent + canSeeList", u.hitung.get("👍") === 2 && u.hitung.get("❤") === 1 && u.daftar.length === 1 && u.daftar[0]!.userId === ID_PEMILIK && u.bisaLihatDaftar, u);
  ok("uraiReaksiTelegram: tanpa reaksi → null", R.uraiReaksiTelegram(undefined) === null);
  const pem = R.daftarPemilik();
  ok("identitas: user id pemilik (samaran cocok) → mrbadidoyo", R.identitasReaksi({ userId: ID_PEMILIK, username: null, kanalId: null }, pem).pengguna === "mrbadidoyo");
  ok("identitas: username mrbadidoyo (id tak dikenal) → pemilik", R.identitasReaksi({ userId: "999", username: "MrBadidoyo", kanalId: null }, pem).pemilik === true);
  const lain = R.identitasReaksi({ userId: ID_LAIN, username: "orangbiasa", kanalId: null }, pem);
  ok("identitas: anggota lain → anggota#hash (disamarkan, username tidak disimpan)", !lain.pemilik && lain.pengguna === samarkanPengirim(null, ID_LAIN) && !lain.pengguna.includes("orangbiasa"), lain);
  ok("identitas: bot → handle apa adanya", R.identitasReaksi({ userId: "5", username: "badidogbot", kanalId: null }, pem).pengguna === "badidogbot");
}

console.log("\n2. REKAM & PEMICU");
kvSet("early_kursor", "0"); kvSet("early_badi_kursor", "999999");       // hanya jalur 👍 yang diuji di early
pindaiReaksiBdy(); pilihanBadiBaru(d);                                  // kursor 👍 pertama = rowid terakhir (0)
ok("kursor 👍 BDY & early dimulai", kvGet("bdy_reaksi_kursor") === "0" && kvGet("early_reaksi_kursor") === "0");

const m1 = pesan({ kanal: "BADI ALPHA", teks: `🟢 LAYAK BELI $SWARM\nMC: $120K\n${CA.A}`, mc: 120_000, ticker: "SWARM" });
const T1 = T0 + 40 * MNT;
{
  const h = await rekam(m1, reaksi({ "👍": 2 }, [[ID_PEMILIK, "👍"], [ID_LAIN, "👍"]]), T1);
  ok("👍 pemilik + 👍 anggota tercatat (2 baris baru, 1 jempol pemilik)", h.dicatat && h.baru === 2 && h.jempolPemilikBaru === 1, h);
  const rows = d.prepare("SELECT pengguna, pemilik, jumlah, tanpa_pengguna, pada_dilihat, pada_reaksi FROM badi_reaksi WHERE msg_id = ? ORDER BY pengguna").all(m1) as Array<{ pengguna: string; pemilik: number; jumlah: number; tanpa_pengguna: number; pada_dilihat: number; pada_reaksi: number | null }>;
  ok("baris: mrbadidoyo (pemilik=1), anggota#…, hitungan * = 2 tanpa_pengguna 0", rows.length === 3 && rows.some((r) => r.pengguna === "mrbadidoyo" && r.pemilik === 1 && r.pada_dilihat === T1)
    && rows.some((r) => r.pengguna.startsWith("anggota#") && r.pemilik === 0) && rows.some((r) => r.pengguna === "*" && r.jumlah === 2 && r.tanpa_pengguna === 0), rows);
  ok("pada_reaksi (tanggal dari Telegram) disimpan terpisah, BUKAN waktu pilihan", rows.find((r) => r.pengguna === "mrbadidoyo")!.pada_reaksi === (Math.floor(T0 / 1000) + 600) * 1000);
  const n = pindaiReaksiBdy();
  const p = posisi(CA.A);
  ok("BDY: 👍 Badidoyo → 1 pilihan 'jempol', pada = saat 👍 TERLIHAT (bukan waktu pesan), acuan = MC di pesan badidog", n === 1 && p.length === 1 && p[0]!.pemicu === "jempol" && p[0]!.pada === T1 && p[0]!.pada !== T0 && p[0]!.harga_acuan_mc === 120_000 && p[0]!.acuan_sumber === "pesan" && p[0]!.sym === "SWARM" && p[0]!.msg_id === m1, p);
  const e = pilihanBadiBaru(d);
  ok("early: 👍 Badidoyo → pemicu memebadi, pada = saat terlihat, MC teks = acuan", e.length === 1 && e[0]!.ca === CA.A && e[0]!.pada === T1 && e[0]!.caller.includes("👍") && e[0]!.mc_teks === 120_000 && e[0]!.chain === "solana", e);
}
{
  const T2 = T1 + 5 * MNT;
  const h = await rekam(m1, reaksi({ "👍": 2 }, [[ID_PEMILIK, "👍"], [ID_LAIN, "👍"]]), T2);
  const r = d.prepare("SELECT pada_dilihat, terakhir_dilihat FROM badi_reaksi WHERE msg_id = ? AND pengguna = 'mrbadidoyo'").get(m1) as { pada_dilihat: number; terakhir_dilihat: number };
  ok("dedup: reaksi yang sama terlihat lagi → 0 baris baru, pada_dilihat tetap, terakhir_dilihat maju", h.baru === 0 && r.pada_dilihat === T1 && r.terakhir_dilihat === T2, { h, r });
  ok("dedup: tidak ada pilihan BDY/early baru", pindaiReaksiBdy() === 0 && pilihanBadiBaru(d).length === 0);
  const m4 = pesan({ kanal: "CA grade A", teks: `update ${CA.A}\nMC 150k`, mc: 150_000 });
  await rekam(m4, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T2);
  ok("satu posisi per token: 👍 pada pesan badidog lain dengan CA yang sama → tetap 1 posisi", pindaiReaksiBdy() === 0 && posisi(CA.A).length === 1 && posisi(CA.A)[0]!.pada === T1);
  pilihanBadiBaru(d); // early: dedup token lewat kv early_<chain>|<ca> di earlyTick (perilaku lama)
}
{
  const m2 = pesan({ kanal: "General", teks: `lihat ${CA.B}` }); idLuar.push(m2);
  const h = await rekam(m2, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1);
  ok("topik lain (General): reaksi TIDAK direkam, tidak ada pilihan", !h.dicatat && (d.prepare("SELECT COUNT(*) n FROM badi_reaksi WHERE msg_id = ?").get(m2) as { n: number }).n === 0 && pindaiReaksiBdy() === 0 && posisi(CA.B).length === 0);
  const m8 = pesan({ kanal: "BADI ALPHA", pengirim: samarkanPengirim(null, "4444")!, teks: `punyaku ${CA.F}` }); idLuar.push(m8);
  const h8 = await rekam(m8, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1);
  ok("pesan bukan badidogbot (anggota) di BADI ALPHA: tidak direkam", !h8.dicatat && posisi(CA.F).length === 0);
  // 5 Okt 2026: pesan BER-CA di topik CA DARI MEMBER direkam reaksinya (kartu CALL BADI) — tetapi BDY tetap tidak membuka posisi
  const mM = pesan({ kanal: "CA DARI MEMBER", pengirim: samarkanPengirim(null, "5555")!, teks: `cek ini ${CA.G}` });
  const hM = await rekam(mM, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1);
  ok("CA DARI MEMBER ber-CA: reaksi 👍 pemilik DIREKAM; BDY tidak membuka posisi (hanya badidog)", hM.dicatat && (d.prepare("SELECT COUNT(*) n FROM badi_reaksi WHERE msg_id = ? AND pemilik = 1").get(mM) as { n: number }).n === 1 && pindaiReaksiBdy() === 0 && posisi(CA.G).length === 0);
  const mM2 = pesan({ kanal: "CA DARI MEMBER", pengirim: samarkanPengirim(null, "5555")!, teks: "gm semua" }); idLuar.push(mM2);
  ok("CA DARI MEMBER tanpa CA: tidak direkam", !(await rekam(mM2, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1)).dicatat);
  const m3 = pesan({ kanal: "TOKEN HOT DI X", teks: "X-SHILL RADAR: narasi kucing naik, belum ada CA" });
  const h3 = await rekam(m3, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1);
  ok("pesan badidog TANPA CA: reaksi direkam, tapi bukan pilihan", h3.dicatat && h3.jempolPemilikBaru === 1 && pindaiReaksiBdy() === 0);
  const mLain = pesan({ kanal: "BADI ALPHA", teks: `$ORANG\n${CA.C}`, mc: 50_000 });
  await rekam(mLain, reaksi({ "👍": 1, "🔥": 1 }, [[ID_LAIN, "👍"], [ID_PEMILIK, "🔥"]]), T1);
  ok("reaksi orang lain (👍) & reaksi pemilik selain 👍 (🔥): diabaikan", pindaiReaksiBdy() === 0 && posisi(CA.C).length === 0 && pilihanBadiBaru(d).length === 0);
  const mTua = pesan({ kanal: "TOKEN HOT DI X", teks: `$TUA ${CA.G}`, pada: T1 - 30 * 3_600_000 }); idLuar.push(mTua);
  await rekam(mTua, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]), T1);
  ok("pesan badidog > 24 jam saat 👍 terlihat → bukan pilihan", pindaiReaksiBdy() === 0 && posisi(CA.G).length === 0);
}
{
  const m6 = pesan({ kanal: "BADI ALPHA", teks: `$SEMBUNYI ${CA.D}` });
  let dipanggil = false;
  const h = await rekam(m6, reaksi({ "👍": 3 }, [], false), T1, async () => { dipanggil = true; return []; });
  const r = d.prepare("SELECT jumlah, tanpa_pengguna FROM badi_reaksi WHERE msg_id = ? AND pengguna = '*'").get(m6) as { jumlah: number; tanpa_pengguna: number };
  ok("grup menyembunyikan daftar (canSeeList false): hanya hitungan, tanpa_pengguna = 1, daftar tidak diminta, bukan pilihan", h.tanpaPengguna && !dipanggil && r.jumlah === 3 && r.tanpa_pengguna === 1 && pindaiReaksiBdy() === 0 && posisi(CA.D).length === 0, { h, r });
  const m7 = pesan({ kanal: "TOKEN HOT DI X", teks: `$DAFTAR ${CA.E}\nMC $80K`, mc: 80_000, ticker: "DAFTAR" });
  let n = 0;
  const daftarTiruan = async () => { n++; return R.uraiDaftarReaksi({ className: "messages.MessageReactionsList", count: 3,
    reactions: [["9999", "👍"], [ID_LAIN, "👍"], ["3333", "👍"]].map(([u, e]) => ({ peerId: { userId: u }, reaction: { emoticon: e }, date: 1 })),
    users: [{ id: "9999", username: "mrbadidoyo" }, { id: ID_LAIN, username: "orangbiasa" }, { id: "3333" }] }); };
  const h7 = await rekam(m7, reaksi({ "👍": 3 }, [[ID_LAIN, "👍"]]), T1 + MNT, daftarTiruan);
  ok("recent tak lengkap + canSeeList → GetMessageReactionsList; username mrbadidoyo dikenali → pilihan", h7.daftarDipanggil && n === 1 && h7.jempolPemilikBaru === 1 && pindaiReaksiBdy() === 1 && posisi(CA.E)[0]?.pemicu === "jempol" && posisi(CA.E)[0]?.pada === T1 + MNT, h7);
  await rekam(m7, reaksi({ "👍": 3 }, [[ID_LAIN, "👍"]]), T1 + 2 * MNT, daftarTiruan);
  ok("hitungan 👍 tidak berubah & semua sudah dikenali → daftar tidak diminta ulang", n === 1);
}
ok("uraiReaksiBdy: awal = 1 (tumpukan) → bukan pilihan", uraiReaksiBdy({ emoji: "👍", pemilik: 1, awal: 1, pada_dilihat: T1 }, { id: 1, pada_pesan: T0, kanal: "BADI ALPHA", msg_id: 1, pengirim: "badidogbot", teks: CA.H, ca_json: JSON.stringify([CA.H]) }) === null);

console.log("\n3. PINDAI ULANG BERKALA (klien tiruan)");
pilihanBadiBaru(d); // kursor early disusulkan (pilihan bagian 2 sudah diuji)
{
  const now = Date.now();
  const m9 = pesan({ kanal: "BADI ALPHA", teks: `$LAMA ${CA.H}`, pada: now - 3 * 3_600_000 });
  const peta = new Map<number, unknown>([[m9, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]])]]);
  const panggil: number[][] = [];
  const klien: import("../belajar/badiReaksi.js").KlienReaksi = {
    ambilPesan: async (chatId, ids) => { panggil.push(ids); return ids.map((id) => (chatId === CHAT ? { id, reactions: peta.get(id) } : undefined)); },
    daftarReaksi: async () => ({ reactions: [], users: [] }),
  };
  const r1 = await R.pindaiReaksiBadi(klien, d, now);
  const a9 = d.prepare("SELECT awal FROM badi_reaksi WHERE msg_id = ? AND pengguna = 'mrbadidoyo'").get(m9) as { awal: number } | undefined;
  ok("pindaian PERTAMA: hanya pesan badidog ≤ 24 jam di 3 topik diminta; 👍 lama ditandai awal = 1", !!r1 && r1.awal && a9?.awal === 1 && panggil.flat().includes(m9) && !panggil.flat().some((id) => idLuar.includes(id)) && kvGet("badi_reaksi_mulai") !== null, { r1, a9, panggil });
  const nb = pindaiReaksiBdy(), ne = pilihanBadiBaru(d);
  ok("tumpukan pindaian pertama TIDAK memicu BDY/early", nb === 0 && posisi(CA.H).length === 0 && ne.length === 0, { nb, ne });
  const m10 = pesan({ kanal: "CA grade A", teks: `$BARU ${CA.J}\nMC $60K`, pada: now - 10 * MNT, mc: 60_000 });
  peta.set(m10, reaksi({ "👍": 1 }, [[ID_PEMILIK, "👍"]]));
  const r2 = await R.pindaiReaksiBadi(klien, d, now + 5 * MNT);
  ok("pindaian berikutnya: 👍 baru → awal = 0 → pilihan dengan pada = waktu pindai", !!r2 && !r2.awal && r2.jempolPemilikBaru === 1 && pindaiReaksiBdy() === 1 && posisi(CA.J)[0]?.pada === now + 5 * MNT, r2);
}

console.log("\n4. REKONSILIASI (murni)");
{
  const ringkas = "RINGKASAN HARIAN 25 Sep 2026\n🟢 Superbowl 3X\n🟢 RWA 2.5x\n🔴 SWARM\n🟢 $PEPEBOT 4X (dari 40k)\n🟡 Grok Book - masih jalan";
  const n = K.uraiNamaRingkasan(ringkas, { hari: 25, bulan: 9 });
  ok("urai ringkasan: nama sesudah tanda, kelipatan/pemisah dibuang", JSON.stringify(n) === JSON.stringify(["Superbowl", "RWA", "SWARM", "PEPEBOT", "Grok Book"]), n);
  const multi = "24 Sep\n🟢 Kemarin 2X\n25 Sep\n🟢 Hari 3X\n🔴 Ini";
  ok("urai ringkasan multi-tanggal: hanya bagian 25 Sep", JSON.stringify(K.uraiNamaRingkasan(multi, { hari: 25, bulan: 9 })) === JSON.stringify(["Hari", "Ini"]));
  ok("urai ringkasan tanpa tanda: baris pendek dipakai, judul dibuang", JSON.stringify(K.uraiNamaRingkasan("Ringkasan harian\nSuperbowl\nRWA\nBTS")) === JSON.stringify(["Superbowl", "RWA", "BTS"]));
  const kand = [
    { ca: CA.A, kunci: new Set(K.kunciDariPesan(`🔍 superbowl coin ($SUPERBOWL)\nMC 40k`, null)), terakhir: 1 },
    { ca: CA.B, kunci: new Set(["USELESSCAT"]), terakhir: 2 },
    { ca: CA.C, kunci: new Set(["GROKBOOKCOIN"]), terakhir: 3 },
    { ca: CA.D, kunci: new Set(["RWA"]), terakhir: 4 }, { ca: CA.E, kunci: new Set(["RWA"]), terakhir: 5 },
  ];
  ok("kunci pesan: $TICKER & 'nama ($TICKER)'", kand[0]!.kunci.has("SUPERBOWL") && kand[0]!.kunci.has("SUPERBOWLCOIN"), [...kand[0]!.kunci]);
  ok("cocok persis (Superbowl → $SUPERBOWL)", K.cocokkanNama("Superbowl", kand).ca === CA.A && K.cocokkanNama("Superbowl", kand).tingkat === "persis");
  ok("cocok ejaan (Uselescat → USELESSCAT, jarak 1)", K.cocokkanNama("Uselescat", kand).ca === CA.B && K.cocokkanNama("Uselescat", kand).tingkat === "ejaan");
  ok("cocok awalan (Grok Book → GROKBOOKCOIN)", K.cocokkanNama("Grok Book", kand).ca === CA.C && K.cocokkanNama("Grok Book", kand).tingkat === "awalan");
  const amb = K.cocokkanNama("RWA", kand, new Set([CA.D]));
  ok("dua CA sama kuat, satu sudah terdeteksi → yang terdeteksi dipakai", amb.ca === CA.D && amb.ambigu.length === 0, amb);
  const amb2 = K.cocokkanNama("RWA", kand);
  ok("dua CA sama kuat tanpa deteksi → AMBIGU (terbaru dipakai)", amb2.ca === CA.E && amb2.ambigu.length === 2, amb2);
  ok("tidak cocok → null", K.cocokkanNama("ZZZZQQ", kand).ca === null);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
