// UJI INTAKE-1 MEMEBADI — caption, balasan "Cek", URL entitas, suntingan menambah CA, resolusi gagal lalu pulih, duplikat,
// kunciCa Solana, dan alat rekonsiliasi baca-saja. SQLite in-memory, TANPA jaringan (resolusi disuntik), TANPA BP/order.
//   npx tsx src2/alat/uji-intake-badi.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe } from "../db/database.js";
import { getConfig } from "../config.js";
import {
  JEDA_RESOLUSI_MENIT, KEDALUWARSA_RESOLUSI_JAM, bangunCallBadi, caKonteksBadi, catatSuntinganBadi, konteksDariPesanTelegram, prosesPesanBadi, prosesSuntinganBadi, ulangResolusiBadi,
  type PesanBadi, type ResolusiFn,
} from "../belajar/sumberBadi.js";
import { rekonsiliasiIntake, teksRekonsiliasi } from "./intake-rekonsiliasi.js";

let gagal = 0; let n = 0;
const harap = (ok: boolean, pesan: string): void => { n++; console.log(`  ${ok ? "OK  " : "GAGAL"} ${pesan}`); if (!ok) gagal++; };
const MENIT = 60_000; const JAM = 3600e3;
const T0 = Date.UTC(2026, 8, 19, 14, 38);
const CHAT = "-1002222"; const TOPIK_MEMBER = 77;
const CA_A = "7GuTYEM2abcdefghijkmnopqrstuvwxyzABCDH9ke1";      // Solana (peka huruf)
const CA_a = "7GuTYEM2abcdefghijkmnopqrstuvwxyzABCDH9KE1";      // ejaan beda huruf → token BERBEDA
const CA_B = "5MJrAgqPabcdefghijkmnopqrstuvwxyzABCDEpump";
const CA_EVM = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";

// BP & banding DIMATIKAN untuk uji ini: intake tidak boleh bergantung pada / memicu jalur order.
const cfg = getConfig() as unknown as { badiPlan: { aktif: boolean; pemilikGrup: string[] }; pipa: { banding: { aktif: boolean } }; badi: { topik: Record<string, string> } };
cfg.badiPlan.aktif = false; cfg.pipa.banding.aktif = false; cfg.badi.topik = { ...cfg.badi.topik, [String(TOPIK_MEMBER)]: "CA DARI MEMBER", "1": "General" };

const db = new Database(":memory:"); jalankanMigrasiKe(db);
let panggil = 0; let mode: "ok" | "lempar" | "ambigu" | "kosong" = "ok";
const resolusi: ResolusiFn = async (ticker, ca) => {
  panggil++;
  if (mode === "lempar") throw new Error("timeout DexScreener (tiruan)");
  const dasar = { ticker, caDisebut: ca, kandidat: [], ambigu: false, jalur: "ca" as const, sebab: null };
  if (mode === "ambigu") return { ...dasar, utama: null, ambigu: true, kandidat: [{}, {}] as never, jalur: "gagal" as const };
  if (mode === "kosong") return { ...dasar, utama: null, jalur: "gagal" as const, sebab: "tidak ada pair" };
  const chain = ca && /^0x/i.test(ca) ? "robinhood" : "solana";
  return { ...dasar, utama: { chain, chainDidukung: true, ca: ca ?? "TickerSajaResolved11111111111111111111111111", symbol: ticker, pair: null, liq: 30_000, mcap: 120_000, harga: 0.0001, pairCreatedAt: null } as never };
};
const pesan = (msgId: number, teks: string, x: Partial<PesanBadi> = {}): PesanBadi => ({ padaPesan: T0 + msgId * 1000, padaTerima: T0 + msgId * 1000 + 800, chat: "memebadi", chatId: CHAT, topId: TOPIK_MEMBER, msgId, pengirim: "anggota#abc123", teks, ...x });
const calls = (msgId: number) => db.prepare("SELECT c.ca, c.chain, c.asal_ca, c.pada FROM badi_call c JOIN badi_pesan p ON p.id = c.pesan_id WHERE p.msg_id = ? ORDER BY c.id").all(msgId) as Array<{ ca: string; chain: string | null; asal_ca: string | null; pada: number }>;
const nPosisi = (): number => (db.prepare("SELECT COUNT(*) n FROM positions").get() as { n: number }).n;

console.log("\n1. Teks ber-CA, caption, duplikat");
{
  harap(await prosesPesanBadi(pesan(4019, `cek dong ${CA_A}`), { db, resolusi }) === 1 && calls(4019)[0]!.asal_ca === "teks", "teks ber-CA → 1 badi_call (asal teks)");
  harap(await prosesPesanBadi(pesan(4019, `cek dong ${CA_A}`), { db, resolusi }) === 0 && calls(4019).length === 1, "duplikat pesan yang sama → 0 call baru");
  // caption: di MTProto caption = msg.message → pembaca utama mengirimnya sebagai `teks` + punyaMedia
  harap(await prosesPesanBadi(pesan(4050, `entry di sini\n${CA_B}`, { punyaMedia: true }), { db, resolusi }) === 1 && calls(4050)[0]!.ca === CA_B, "media + CAPTION ber-CA → caption diproses sebagai teks → call");
  harap(await prosesPesanBadi(pesan(4051, "", { punyaMedia: true }), { db, resolusi }) === 0 && (db.prepare("SELECT punya_media m FROM badi_pesan WHERE msg_id = 4051").get() as { m: number }).m === 1, "gambar TANPA caption → tercatat (punya_media), tanpa call — isi gambar butuh OCR (belum ada)");
}

console.log("\n2. Balasan 'Cek' + URL entitas (kasus nyata 19 Sep)");
{
  harap(JSON.stringify(konteksDariPesanTelegram({ replyTo: { replyToMsgId: 77, forumTopic: true } })) === JSON.stringify({ balasKeMsgId: null, urlEntitas: [] }), "forum: pesan LANGSUNG di topik (replyToMsgId = akar topik) BUKAN balasan");
  harap(konteksDariPesanTelegram({ replyTo: { replyToMsgId: 4019, replyToTopId: 77, forumTopic: true } }).balasKeMsgId === 4019 && konteksDariPesanTelegram({ replyTo: { replyToMsgId: 12 } }).balasKeMsgId === 12, "balasan sejati di topik / di General → msg_id yang dibalas");
  const k = konteksDariPesanTelegram({ entities: [{ className: "MessageEntityTextUrl", url: `https://dexscreener.com/solana/${CA_B}` }, { className: "MessageEntityBold" }], replyMarkup: { rows: [{ buttons: [{ url: `https://gmgn.ai/sol/token/${CA_A}` }, { text: "x" }] }] } });
  harap(k.urlEntitas.length === 2, "URL dari entitas tautan + tombol inline terkumpul");
  // pemilik grup mengetik "Cek" membalas pesan anggota ber-CA
  const nCek = await prosesPesanBadi(pesan(4020, "Cek", { pengirim: "badidoyo", balasKeMsgId: 4019 }), { db, resolusi });
  harap(nCek === 1 && calls(4020)[0]!.ca === CA_A && calls(4020)[0]!.asal_ca === "balasan", "pemilik 'Cek' (tanpa CA) membalas pesan ber-CA → CA diwarisi dari DB (asal balasan)");
  harap((db.prepare("SELECT ca_konteks_json j, balas_ke_msg_id b FROM badi_pesan WHERE msg_id = 4020").get() as { j: string; b: number }).b === 4019, "konteks tersimpan di badi_pesan (ca_konteks_json, balas_ke_msg_id)");
  cfg.badi.topik["1"] = "General";
  harap(await prosesPesanBadi(pesan(4021, "wkwk rug ini", { topId: 1, balasKeMsgId: 4019 }), { db, resolusi }) === 0 && calls(4021).length === 0, "ANGGOTA biasa membalas di General → CA konteks dicatat tetapi TIDAK menjadi call (rekam jejak tidak tercemar)");
  harap(await prosesPesanBadi(pesan(4022, "Cek", { pengirim: "badidoyo", balasKeMsgId: 9999, teksBalasan: `baru nih ${CA_B}` }), { db, resolusi }) === 1 && calls(4022)[0]!.ca === CA_B, "pesan yang dibalas TIDAK ada di DB → teksBalasan (cadangan) dipakai");
  harap(await prosesPesanBadi(pesan(4023, "chart 👇", { pengirim: "memebadi_bot", urlEntitas: [`https://dexscreener.com/robinhood/${CA_EVM}`] }), { db, resolusi }) === 1 && calls(4023)[0]!.asal_ca === "tautan" && calls(4023)[0]!.chain === "robinhood", "CA hanya di URL entitas (bot) → call (asal tautan)");
  harap(caKonteksBadi(db, { chatId: CHAT, balasKeMsgId: 4019, teksBalasan: `${CA_A} ${CA_a}`, urlEntitas: [] }).length === 2, "kunciCa: dua ejaan Solana beda huruf = DUA token (tidak digabung lower())");
}

console.log("\n3. Suntingan yang menambah CA");
{
  await prosesPesanBadi(pesan(4100, "ada gem baru nih, CA nyusul"), { db, resolusi });
  harap(calls(4100).length === 0, "pesan awal tanpa CA → tanpa call");
  const posisiSebelum = nPosisi();
  const e1 = await prosesSuntinganBadi({ chatId: CHAT, msgId: 4100, teks: `ada gem baru nih\n${CA_a}`, editDate: T0 + 30 * MENIT }, { db, resolusi, now: T0 + 30 * MENIT + 500 });
  const c = calls(4100);
  harap(e1.berubah && e1.callBaru === 1 && c.length === 1 && c[0]!.ca === CA_a && c[0]!.asal_ca === "suntingan" && c[0]!.pada === T0 + 30 * MENIT, "suntingan menambah CA → badi_call dibangun; `pada` = waktu SUNTINGAN (saat CA tersedia)");
  const versi = db.prepare("SELECT teks_lama t FROM badi_pesan_versi v JOIN badi_pesan p ON p.id = v.pesan_id WHERE p.msg_id = 4100").all() as Array<{ t: string }>;
  harap(versi.length === 1 && versi[0]!.t === "ada gem baru nih, CA nyusul", "versi LAMA tetap disimpan");
  const e2 = await prosesSuntinganBadi({ chatId: CHAT, msgId: 4100, teks: `ada gem baru nih\n${CA_a}`, editDate: T0 + 30 * MENIT }, { db, resolusi });
  const e3 = await prosesSuntinganBadi({ chatId: CHAT, msgId: 4100, teks: `ada gem baru nih!!\n${CA_a}`, editDate: T0 + 40 * MENIT }, { db, resolusi });
  harap(!e2.berubah && e2.callBaru === 0 && e3.berubah && e3.callBaru === 0 && calls(4100).length === 1, "idempoten: suntingan ulang / suntingan lain dengan CA sama → tidak ada call kedua");
  harap(nPosisi() === posisiSebelum && (db.prepare("SELECT COUNT(*) n FROM badi_plan").get() as { n: number }).n === 0, "TANPA order / rencana BP: positions & badi_plan tidak bertambah");
  await prosesPesanBadi(pesan(4101, "RINGKASAN HARIAN\n🟢 Huhcat 3X", { topId: 1 }), { db, resolusi });
  const e4 = await prosesSuntinganBadi({ chatId: CHAT, msgId: 4101, teks: `RINGKASAN HARIAN\n🟢 Huhcat 4X ${CA_B}`, editDate: T0 + JAM }, { db, resolusi });
  harap(e4.berubah && e4.callBaru === 0, "ringkasan harian yang disunting (walau memuat CA) BUKAN call baru");
  harap(catatSuntinganBadi({ chatId: CHAT, msgId: 999_999, teks: "x" }, { db }) === false, "suntingan pesan tak dikenal → tidak membuat apa pun");
}

console.log("\n4. Resolusi gagal → antrean UNRESOLVED tahan restart → pulih / final");
{
  const CA_T = "TimeoutXaxuPuxih1111111111111111111111111111";
  mode = "lempar";
  harap(await prosesPesanBadi(pesan(4200, `gas ${CA_T}`), { db, resolusi }) === 0 && calls(4200).length === 0, "resolver timeout → belum ada call");
  const a0 = db.prepare("SELECT status, kode, percobaan, coba_lagi_pada c, galat FROM badi_resolusi_antre WHERE msg_id = 4200").get() as { status: string; kode: string; percobaan: number; c: number; galat: string };
  harap(a0.status === "UNRESOLVED" && a0.kode === "FETCH_FAILED" && a0.percobaan === 0 && /timeout/.test(a0.galat), `TIDAK hilang: antrean ${a0.status} [${a0.kode}] + galat tersimpan`);
  harap(await prosesPesanBadi(pesan(4200, `gas ${CA_T}`), { db, resolusi }) === 0 && (db.prepare("SELECT COUNT(*) n FROM badi_resolusi_antre WHERE msg_id = 4200").get() as { n: number }).n === 1, "replay pesan identik (INSERT OR IGNORE) tidak menggandakan antrean — dan antrean tetap ada");
  const kini0 = T0 + 4200 * 1000 + 800;
  harap((await ulangResolusiBadi(db, kini0 + 30_000, { resolusi })).dicoba === 0, "belum jatuh tempo (jeda 1 mnt) → tidak dicoba");
  const r1 = await ulangResolusiBadi(db, kini0 + 61_000, { resolusi });
  harap(r1.dicoba === 1 && r1.pulih === 0 && r1.masihAntre === 1 && (db.prepare("SELECT percobaan p FROM badi_resolusi_antre WHERE msg_id = 4200").get() as { p: number }).p === 1, "percobaan 1 masih gagal → tetap UNRESOLVED, jeda berikut 5 mnt");
  // "restart": state hanya di DB — modul tidak menyimpan apa pun di memori
  mode = "ok";
  const r2 = await ulangResolusiBadi(db, kini0 + 61_000 + 5 * MENIT + 1000, { resolusi });
  harap(r2.pulih === 1 && calls(4200).length === 1 && calls(4200)[0]!.ca === CA_T && (db.prepare("SELECT status s FROM badi_resolusi_antre WHERE msg_id = 4200").get() as { s: string }).s === "RESOLVED", "resolver pulih → badi_call dibangun dari antrean, status RESOLVED");
  harap((await ulangResolusiBadi(db, kini0 + JAM, { resolusi })).dicoba === 0 && calls(4200).length === 1, "sudah RESOLVED → tidak diulang, tidak ada call ganda");

  mode = "lempar";
  await prosesPesanBadi(pesan(4201, "gas GagaxTerus11111111111111111111111111111111"), { db, resolusi });
  let t = T0 + 4201 * 1000; let total = 0;
  for (let i = 0; i < 8; i++) { t += 50 * MENIT; total += (await ulangResolusiBadi(db, t, { resolusi })).dicoba; }
  const af = db.prepare("SELECT status, percobaan FROM badi_resolusi_antre WHERE msg_id = 4201").get() as { status: string; percobaan: number };
  harap(af.status === "GAGAL_FINAL" && af.percobaan === JEDA_RESOLUSI_MENIT.length && total === JEDA_RESOLUSI_MENIT.length, `retry TERBATAS: ${af.percobaan} percobaan → ${af.status} (terlihat, bukan hilang)`);
  await prosesPesanBadi(pesan(4202, "gas Kedaxuwarsa111111111111111111111111111111111"), { db, resolusi });
  const rk = await ulangResolusiBadi(db, T0 + 4202 * 1000 + (KEDALUWARSA_RESOLUSI_JAM + 1) * JAM, { resolusi });
  harap(rk.kedaluwarsa === 1 && (db.prepare("SELECT status s FROM badi_resolusi_antre WHERE msg_id = 4202").get() as { s: string }).s === "EXPIRED", "lebih tua dari 6 jam → EXPIRED (disimpan), tidak dilayani dengan sinyal basi");
  mode = "ambigu";
  harap(await prosesPesanBadi(pesan(4203, "$PEPE mantap", { pengirim: "badidoyo" }), { db, resolusi }) === 0 && (db.prepare("SELECT status, kode FROM badi_resolusi_antre WHERE msg_id = 4203").get() as { status: string; kode: string }).status === "AMBIGU", "ticker AMBIGU → tidak ditebak, TETAPI tercatat status AMBIGU [UNRESOLVED_CA]");
  mode = "ok";
  harap(await bangunCallBadi(db, { pesanId: 1, msgId: 4019, pada: T0, kanal: null, jenis: "sinyal", dariKlaim: false, ticker: null, ca: CA_A, asalCa: "teks", mcapSaat: null, klaimKali: null, jedaDetik: 0 }, resolusi) === "SUDAH_ADA", "bangunCallBadi idempoten per (pesan, kunciCa)");
  const idA = (db.prepare("SELECT id FROM badi_pesan WHERE msg_id = 4019").get() as { id: number }).id;
  harap(await bangunCallBadi(db, { pesanId: idA, msgId: 4019, pada: T0, kanal: null, jenis: "sinyal", dariKlaim: false, ticker: null, ca: CA_a, asalCa: "teks", mcapSaat: null, klaimKali: null, jedaDetik: 0 }, resolusi) === "DIBUAT", "ejaan Solana beda huruf pada pesan yang sama = call BERBEDA (dulu lower(ca) menggabungnya)");
  db.prepare("INSERT INTO tokens (chain, address, symbol, first_seen_at, last_updated_at) VALUES ('robinhood', ?, 'EVM', ?, ?)").run(CA_EVM.toLowerCase(), T0, T0);
  await prosesPesanBadi(pesan(4204, `evm ${CA_EVM}`), { db, resolusi });
  harap((db.prepare("SELECT token_id t FROM badi_call c JOIN badi_pesan p ON p.id = c.pesan_id WHERE p.msg_id = 4204").get() as { t: number | null }).t !== null, "EVM: token_id ditemukan lewat ejaan huruf kecil (indeks chain+address, tanpa lower(kolom))");
}

console.log("\n5. Alat rekonsiliasi baca-saja");
{
  const now = T0 + 5 * JAM;
  // CA_A: masuk corong & berhenti di T1; CA_B: alpha tidak layak
  db.prepare("INSERT INTO pipa_alpha (chain, ca, ca_kunci, n_sumber, n_keluarga, keluarga, pertama_terlihat, terakhir_terlihat, sumber_json, layak, alasan_layak, diperbarui_pada, versi_aturan) VALUES ('solana', ?, ?, 2, 2, 'A+D', ?, ?, '[]', 1, '2 keluarga', ?, 'PIPA-1')").run(CA_A, CA_A, T0, T0, T0);
  db.prepare("INSERT INTO pipa_token (kunci, chain, ca, ca_kunci, status, tahap_berhenti, alasan, n_sumber, dibuat_pada, diperbarui_pada, versi_aturan) VALUES (?, 'solana', ?, ?, 'UNKNOWN', 'T1', 'gerbang wajib tidak terukur: renounced [FETCH_FAILED]', 2, ?, ?, 'PIPA-2')").run(`solana|${CA_A}|1`, CA_A, CA_A, T0, T0);
  db.prepare("INSERT INTO pipa_alpha (chain, ca, ca_kunci, n_sumber, n_keluarga, keluarga, pertama_terlihat, terakhir_terlihat, sumber_json, layak, alasan_layak, diperbarui_pada, versi_aturan) VALUES ('solana', ?, ?, 1, 1, 'D', ?, ?, '[]', 0, 'hanya 1 keluarga', ?, 'PIPA-1')").run(CA_B, CA_B, T0, T0, T0);
  const sebelum = db.prepare("SELECT total_changes() n").get() as { n: number };
  const l = rekonsiliasiIntake(db, now, 24);
  harap((db.prepare("SELECT total_changes() n").get() as { n: number }).n === sebelum.n, "alat TIDAK menulis apa pun ke DB");
  const p = (id: number) => l.pesan.find((x) => x.msgId === id)!;
  harap(p(4019).ca[0]!.pipa?.tahap === "T1" && /renounced/.test(p(4019).ca[0]!.pipa!.alasan ?? "") && p(4019).penyebab === null, "msg 4019 → CA → call → alpha LAYAK → corong UNKNOWN@T1 + alasan terakhir");
  harap(p(4020).ca[0]!.asal === "balasan" && p(4020).balasKe === 4019 && p(4020).ca[0]!.pipa !== null, "msg 4020 'Cek' → CA dari balasan → ikut jejak token yang sama");
  harap(p(4050).penyebab === "ALPHA_TIDAK_LAYAK" && p(4051).penyebab === "MEDIA_TANPA_TEKS" && p(4051).media && !p(4051).adaTeks, "penyebab: ALPHA_TIDAK_LAYAK (1 keluarga) · MEDIA_TANPA_TEKS");
  harap(p(4021).penyebab === "CA_KONTEKS_TIDAK_DIWARISI" && p(4201).penyebab === "RESOLUSI_FINAL_GAGAL" && p(4203).penyebab === "RESOLUSI_FINAL_GAGAL" && p(4100).nVersi === 2, "penyebab: konteks tak diwarisi (anggota) · resolusi final gagal · ticker ambigu; jumlah suntingan tampil");
  harap(!p(4101).relevan, "ringkasan harian bukan kandidat");
  const nCaPesan = l.pesan.reduce((a, x) => a + x.ca.length, 0);
  harap(l.nCaUnik < nCaPesan && l.nCaUnikDiCorong === 1 && l.nCaUnik >= 6, `CA-chain UNIK ${l.nCaUnik} dihitung terpisah dari ${nCaPesan} kemunculan CA di ${l.nPesanBerCa} pesan`);
  const teks = teksRekonsiliasi(l);
  harap(/CA-chain UNIK/.test(teks) && /MEDIA_TANPA_TEKS/.test(teks) && /^#4201 /m.test(teks) && !/^#4019 /m.test(teks) && /^#4019 /m.test(teksRekonsiliasi(l, { semua: true })), "teks: ringkasan + daftar pesan hilang beserta penyebab (--semua menampilkan yang OK juga)");
  const dLama = new Database(":memory:"); jalankanMigrasiKe(dLama);
  dLama.exec("DROP TABLE badi_resolusi_antre; ALTER TABLE badi_pesan DROP COLUMN ca_konteks_json; ALTER TABLE badi_pesan DROP COLUMN balas_ke_msg_id; ALTER TABLE badi_call DROP COLUMN asal_ca;");
  const lLama = aman(() => rekonsiliasiIntake(dLama, now, 24));
  harap(lLama !== null && !lLama.tersedia.antre && !lLama.tersedia.konteks, "DB tanpa migrasi 108 → alat tetap jalan, melaporkan tabel/kolom 'tidak tersedia'");
}
function aman<T>(fn: () => T): T | null { try { return fn(); } catch (e) { console.log(String(e)); return null; } }

console.log(`\n${gagal === 0 ? "LULUS" : "GAGAL"} — ${n - gagal}/${n} assert`);
process.exit(gagal === 0 ? 0 : 1);
