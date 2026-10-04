// UJI KARTU 📣 CALL BADI (5 Okt 2026) — npx tsx src2/alat/uji-call-badi.ts
// Murni (tanpa jaringan/DB): grade A / First Call / topik member (tempel & balas CA member) / bukan Badidoyo / backfill; label kekuatan;
// teks kartu (komentar dikutip, MC pesan → kini, tautan GMGN referral, bukan saran beli, HTML di-escape); kartuLog jenis call_badi.
import { loadConfig } from "../config.js";
import Database from "better-sqlite3";
import { _pakaiDbUntukUji, jalankanMigrasiKe } from "../db/database.js";
import { LABEL_CALL_BADI, PERINGKAT_CALL_BADI, bacaJempolMember, susunKartuCallBadi, uraiCallBadi, type PesanBadi } from "../belajar/callBadi.js";
import { jenisDari } from "../belajar/kartuLog.js";

loadConfig();
let lulus = 0, gagal = 0;
const ok = (nama: string, syarat: boolean, rinci?: unknown) => { if (syarat) { lulus++; console.log("  ✓ " + nama); } else { gagal++; console.log("  ✗ " + nama + (rinci !== undefined ? " — " + JSON.stringify(rinci) : "")); } };
const BADI = new Set(["anggota#ba34f5", "mrbadidoyo"]);
const CA = "GbdUYiGiRxhr146N8d5hemgcscU8YUW8oYbKJhuApump", CA2 = "26YXxXrcvPDn4VUMhinKrCtbdY8Zk1DUcjLyZumDpump";
const p = (o: Partial<PesanBadi>): PesanBadi => ({ id: 1, pada_pesan: 1000, kanal: "CA DARI MEMBER", msg_id: 10, pengirim: "anggota#ba34f5", teks: null, ca_json: "[]", ticker: null, mcap_saat: null, ...o });
const tanpa = () => null;

const ga = uraiCallBadi(p({ kanal: "CA grade A", ca_json: JSON.stringify([CA]) }), BADI, tanpa);
ok("CA grade A dari Badidoyo → grade_a", ga.length === 1 && ga[0]!.jenis === "grade_a" && ga[0]!.ca === CA, ga);
const fc = uraiCallBadi(p({ kanal: "CA grade A", pengirim: "tokenscan", teks: "✨ First Call by mrbadidoyo @ 40K", ca_json: JSON.stringify([CA]), mcap_saat: 40_000 }), BADI, tanpa);
ok("kartu First Call (pengirim bot) → first_call, MC pesan 40K", fc[0]?.jenis === "first_call" && fc[0]?.mcPesan === 40_000, fc);
ok("CA grade A dari member lain → bukan call", uraiCallBadi(p({ kanal: "CA grade A", pengirim: "anggota#1111", ca_json: JSON.stringify([CA]) }), BADI, tanpa).length === 0);
const tempel = uraiCallBadi(p({ ca_json: JSON.stringify([CA]), teks: CA }), BADI, tanpa);
ok("Badidoyo menempel CA di CA DARI MEMBER → member_tempel (kasus 5 Okt 05:34)", tempel[0]?.jenis === "member_tempel" && tempel[0]?.ca === CA, tempel);
const asal: PesanBadi = p({ id: 2, msg_id: 10724, pengirim: "anggota#94284c", teks: `ini bagus bang ${CA2}`, ca_json: JSON.stringify([CA2]), ticker: "ASH", mcap_saat: 120_000 });
const balas = uraiCallBadi(p({ teks: "deep check", balas_ke_msg_id: 10724 }), BADI, (m) => (m === 10724 ? asal : null));
ok("Badidoyo membalas CA member 'deep check' → member_balas, komentar & pesan asal dikutip, MC dari pesan member", balas[0]?.jenis === "member_balas" && balas[0]?.ca === CA2 && balas[0]?.komentar === "deep check" && /ini bagus bang/.test(balas[0]?.teksAsal ?? "") && balas[0]?.mcPesan === 120_000, balas);
ok("balasan tanpa CA di pesan asal / pesan biasa 'Mau' → bukan call", uraiCallBadi(p({ teks: "Mau" }), BADI, tanpa).length === 0 && uraiCallBadi(p({ teks: "cek", balas_ke_msg_id: 5 }), BADI, () => p({ ca_json: "[]" })).length === 0);
ok("pesan member lain di topik member → bukan call", uraiCallBadi(p({ pengirim: "anggota#631b26", ca_json: JSON.stringify([CA]) }), BADI, tanpa).length === 0);
ok("baris backfill dilewati", uraiCallBadi(p({ kanal: "CA grade A", ca_json: JSON.stringify([CA]), backfill: 1 }), BADI, tanpa).length === 0);
ok("peringkat: grade A > jempol > member (kirim ulang bila naik)", PERINGKAT_CALL_BADI.grade_a > PERINGKAT_CALL_BADI.jempol && PERINGKAT_CALL_BADI.jempol > PERINGKAT_CALL_BADI.member_tempel && PERINGKAT_CALL_BADI.member_tempel > PERINGKAT_CALL_BADI.member_balas);

const kartu = susunKartuCallBadi({ ...balas[0]!, komentar: "deep <check>" }, { sym: "ash", mc: 180_000, likuiditas: 30_000, vol1j: 12_000 });
ok("kartu: judul CALL BADI · $ASH, label member (bukan grade A), komentar di-escape, MC pesan → kini +50%, GMGN referral, bukan saran beli",
  kartu.startsWith("📣 <b>CALL BADI · $ASH</b>") && kartu.includes(LABEL_CALL_BADI.member_balas) && kartu.includes('"deep &lt;check&gt;"') && kartu.includes("di pesan $120.0K → kini $180.0K (+50%)")
  && kartu.includes(`gmgn.ai/sol/token/0xalpha_${CA2}`) && kartu.includes("bukan saran beli"), kartu);
ok("kartuLog: judul 📣 CALL BADI → jenis call_badi", jenisDari("early", "📣 CALL BADI · $ASH · SOLANA") === "call_badi");

// 👍 Badidoyo pada CA member (DB in-memory): kursor pertama tanpa putar ulang; 👍 pemilik pada pesan ber-CA ≤ 24 jam → member_jempol
{
  const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d);
  const T = Date.now() - 3_600_000;
  const msg = (id: number, teks: string, ca: string[]) => d.prepare("INSERT INTO badi_pesan (pada_pesan, pada_terima, chat, chat_id, kanal, msg_id, pengirim, jenis, ca_json, teks) VALUES (?, ?, 'memebadi', '-1', 'CA DARI MEMBER', ?, 'anggota#777', 'ca-member', ?, ?)").run(T, T, id, JSON.stringify(ca), teks);
  const jempol = (id: number, pemilik: number, awal = 0, dilihat = T + 600_000) => d.prepare("INSERT INTO badi_reaksi (chat_id, msg_id, emoji, pengguna, pemilik, jumlah, tanpa_pengguna, sumber, pada_reaksi, pada_dilihat, terakhir_dilihat, awal) VALUES ('-1', ?, '👍', ?, ?, 1, 0, 'update', NULL, ?, ?, ?)").run(id, pemilik ? "mrbadidoyo" : "anggota#9", pemilik, dilihat, dilihat, awal);
  msg(1, "lama " + CA, [CA]); jempol(1, 1);
  ok("kursor pertama: riwayat 👍 tidak diputar ulang", bacaJempolMember(d).length === 0);
  msg(2, "bagus ini " + CA2, [CA2]); msg(3, "gm", []);
  jempol(2, 1); jempol(2, 0); jempol(3, 1);
  const j = bacaJempolMember(d);
  ok("👍 pemilik pada CA member → satu member_jempol (👍 anggota & pesan tanpa CA diabaikan), pesan member dikutip", j.length === 1 && j[0]!.jenis === "member_jempol" && j[0]!.ca === CA2 && /bagus ini/.test(j[0]!.teksAsal ?? ""), j);
  msg(4, "basi " + CA, [CA]); jempol(4, 1, 0, T + 25 * 3_600_000);
  ok("👍 pada pesan > 24 jam → diabaikan", bacaJempolMember(d).length === 0);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
if (gagal) process.exit(1);
