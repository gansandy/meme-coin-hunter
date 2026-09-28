// UJI KERJA RUTIN TANPA CLAUDE (28 Sep 2026, perintah laptop P3): laporan-direktur (isi berarti saja, kejadian GMGN dari jalur
// HTTP — bukan grep log) + evaluator-harian (@ $10, realisasi + terbuka, ± pemenang terbesar, usulan, tabel evaluasi_harian).
// SQLite in-memory + migrasi; fetch DITIRU (tanpa jaringan).   npx tsx src2/alat/uji-laporan-direktur.ts
import Database from "better-sqlite3";
import { jalankanMigrasiKe, _pakaiDbUntukUji } from "../db/database.js";
import {
  kumpulIsiDirektur, susunLaporanDirektur, laporanDirekturTick, nilaiBarisUji, nilaiNarasi, nilaiBdy, nilaiKelompok, hitungEvaluasi,
  evaluatorHarianTick, MIN_SAMPEL_USUL,
} from "../belajar/laporanDirektur.js";
import { catatKejadianGmgn, kejadianGmgnAntara, _kosongkanKejadianGmgnUntukUji } from "../util/kejadianGmgn.js";
import { getJson } from "../util/http.js";

let lulus = 0, gagal = 0;
const uji = (n: string, ok: boolean, d?: unknown) => { if (ok) { lulus++; console.log(`  ✓ ${n}`); } else { gagal++; console.log(`  ✗ ${n}`, JSON.stringify(d)); } };
const M = 60_000, J = 60 * M, HR = 24 * J;
const baruDb = () => { const d = new Database(":memory:"); jalankanMigrasiKe(d); _pakaiDbUntukUji(d); return d; };
const T = Date.UTC(2026, 8, 28, 2, 0, 0); // 09:00 WIB
const loopTenang = { pada: T, sampel: 900, p50: 3, p95: 40, maks: 800, diAtasAmbang: 2 };

console.log("== kejadian GMGN dicatat di jalur HTTP (fetch tiruan) ==");
{
  _kosongkanKejadianGmgnUntukUji();
  const asli = globalThis.fetch;
  let balas: () => Response = () => new Response("{}", { status: 200 });
  globalThis.fetch = (async () => balas()) as typeof fetch;
  try {
    balas = () => new Response("{}", { status: 401 });
    await getJson("https://openapi.gmgn.ai/v1/market/rank?x=1", { retries: 0 }).catch(() => null);
    await getJson("https://api.dexscreener.com/latest/x", { retries: 0 }).catch(() => null); // bukan GMGN
    balas = () => new Response(JSON.stringify({ error: "banned", reset_at: Math.floor(Date.now() / 1000) + 60 }), { status: 429 });
    await getJson("https://openapi.gmgn.ai/v1/token/info", { retries: 0 }).catch(() => null);
  } finally { globalThis.fetch = asli; }
  const k = kejadianGmgnAntara(0);
  uji("401 GMGN tercatat dengan jalurnya; 401 host lain tidak", k.filter((x) => x.jenis === "401").length === 1 && k[0]?.jalur === "/v1/market/rank", k);
  uji("429 + reset_at GMGN tercatat sebagai ban dengan waktu selesai", k.some((x) => x.jenis === "ban" && (x.sampai ?? 0) > Date.now()), k);
  catatKejadianGmgn({ pada: Date.now(), jenis: "401", host: "evil-gmgn.ai.example.com", jalur: null, sampai: null });
  uji("host mirip GMGN tetapi bukan gmgn.ai tidak dihitung", kejadianGmgnAntara(0).length === 2);
}

console.log("== laporan-direktur: isi berarti saja ==");
{
  const db = baruDb();
  const kosong = kumpulIsiDirektur(db, T - 30 * M, T, { gmgn: [], loop: loopTenang, maksLoopLalu: 800 });
  uji("tanpa isi (loop tenang, tanpa kejadian) → tidak ada kartu", susunLaporanDirektur(kosong) === null, kosong);
  const lagSaja = kumpulIsiDirektur(db, T - 30 * M, T, { gmgn: [], loop: { ...loopTenang, maks: 800 }, maksLoopLalu: 9000 });
  uji("maks loop lama (bukan baru) tidak memicu kartu", susunLaporanDirektur(lagSaja) === null);

  const kid = Number(db.prepare("INSERT INTO katalis_klaster (kunci, pertama_pada, terdeteksi_pada, diperbarui_pada, n_token, tokoh, pemimpin_ca, pemimpin_mc, token_json) VALUES ('sym:SI', ?, ?, ?, 4, 'elonmusk', 'CAPEMIMPIN0000001', 250000, '[]')")
    .run(T - J, T - 20 * M, T - 10 * M).lastInsertRowid);
  db.prepare("INSERT INTO katalis_kartu_log (klaster_id, pada) VALUES (?, ?)").run(kid, T - 10 * M);
  db.prepare("INSERT INTO katalis_kartu_log (klaster_id, pada) VALUES (?, ?)").run(kid, T - 2 * J); // di luar jendela
  db.prepare("INSERT INTO narasi_kartu (narasi, pada, jenis, posisi, simbol, mc_kartu, terkirim) VALUES ('SI', ?, 'baru', 1, 'SI', 300000, 1)").run(T - 5 * M);
  db.prepare("INSERT INTO narasi_kartu (narasi, pada, jenis, posisi, simbol, terkirim) VALUES ('XX', ?, 'baru', 0, 'XX', 0)").run(T - 5 * M); // tidak terkirim
  db.prepare("INSERT INTO riset_np (ca, symbol, pertama_pada, gerbang_lolos, status) VALUES ('CANP1', 'NPA', ?, 1, 'diriset')").run(T - J);
  db.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, masuk_pada) VALUES ('np_katalis', 'CANP1', ?, 'aktif', ?)").run(T - 20 * M, T - 20 * M);
  db.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, masuk_pada, keluar_pada, hasil_usd, modal_usd, alasan_keluar) VALUES ('np_bayang', 'CANP2', ?, 'tutup', ?, ?, 7.5, 5, 'TP 2×')").run(T - 5 * J, T - 5 * J, T - 3 * M);
  db.prepare("INSERT INTO riset_np_kertas (arm, ca, pada, status, masuk_pada) VALUES ('np_mek', 'CANP3', ?, 'aktif', ?)").run(T - 20 * M, T - 20 * M); // arm lain
  db.prepare(`INSERT INTO buku_call (sumber, msg_id, pengirim_mentah, caller, jenis_caller, aksi, chain, ca, pada, mc_teks, mc_jenis, pertama_di_chat, pertama_global, teks)
    VALUES ('conviction', 1, 'conviction', 'conviction-averaging+konfluensi', 'bot', 'call', 'solana', 'CACONV', ?, 120000, 'mcap', 1, 0, 'x')`).run(T - 7 * M);
  db.prepare("INSERT INTO usepaid_token (mint, venue, ticker, handle, pertama_terlihat, mc_terakhir, sent_terakhir, kartu_pada) VALUES ('MINTX', 'pump', 'XM', 'someone', ?, 90000, 1234, ?)").run(T - J, T - 4 * M);
  const gm = [{ pada: T - 9 * M, jenis: "401" as const, host: "openapi.gmgn.ai", jalur: "/v1/market/rank", sampai: null },
    { pada: T - 8 * M, jenis: "ban" as const, host: "openapi.gmgn.ai", jalur: "/v1/token/info", sampai: T + 5 * M }];
  const isi = kumpulIsiDirektur(db, T - 30 * M, T, { gmgn: gm, loop: { ...loopTenang, p95: 1500, maks: 7200 }, maksLoopLalu: 800 });
  const teks = susunLaporanDirektur(isi) ?? "";
  if (process.env.CETAK) console.log(teks);
  uji("klaster katalis (hanya kartu dalam jendela) + tokoh + pemimpin", isi.klaster.length === 1 && teks.includes("sym:SI · 4 token · tokoh @elonmusk"), isi.klaster);
  uji("kartu narasi terkirim saja", isi.narasi.length === 1 && teks.includes("• SI · baru · $SI MC $300,0K · buka paper") && !teks.includes("XX"), teks);
  uji("paper NP: np_katalis dibuka, np_bayang ditutup dengan hasil vs modal; np_mek diabaikan",
    isi.npBuka.length === 1 && isi.npTutup.length === 1 && teks.includes("np_katalis $NPA") && teks.includes("hasil $7,50 dari modal $5,00 (+$2,50)"), teks);
  uji("conviction baru dari buku_call", teks.includes("<b>Conviction baru</b> (1)") && teks.includes("averaging+konfluensi"), teks);
  uji("X MONEY usepaid kartu dalam jendela", teks.includes("$XM · @someone") && teks.includes("fee terkirim $1,2K"), teks);
  uji("GMGN: di-ban + 401 dengan jalur", teks.includes("di-ban rate limit 1×") && teks.includes("HTTP 401 1×") && teks.includes("/v1/market/rank"), teks);
  uji("event loop: p95 ≥ 1 dtk + maks baru", teks.includes("lag p95 1500 ms (15 mnt) · maks baru 7,2 dtk"), teks);

  // tick: kursor maju; tick berikutnya tanpa isi baru → tidak dikirim
  _kosongkanKejadianGmgnUntukUji();
  const terkirim: string[] = [];
  const k1 = await laporanDirekturTick(undefined, T, async (t) => { terkirim.push(t); });
  uji("tick pertama (30 mnt ke belakang) mengirim kartu", !!k1 && terkirim.length === 1, k1);
  const k2 = await laporanDirekturTick(undefined, T + 30 * M, async (t) => { terkirim.push(t); });
  uji("tick berikutnya tanpa isi baru → tidak dikirim", k2 === null && terkirim.length === 1, k2);
}

console.log("== evaluator: nilai per posisi ==");
{
  const dasar = { ca: "A", selesai: 0, kena_tp_modal: 0, kena_moonbag: 0, tp_modal_x: 2, tangga_json: null, masuk_tangga_json: null };
  uji("uji_kertas belum dinilai → null", nilaiBarisUji({ ...dasar, hasil_x: null }) === null);
  uji("uji_kertas terbuka 1,5× → $15 terbuka", JSON.stringify(nilaiBarisUji({ ...dasar, hasil_x: 1.5 })) === JSON.stringify({ ref: "A", realisasi: 0, terbuka: 15 }));
  uji("uji_kertas TP modal 2× (50 %) lalu 1,2× → real $10, terbuka $6 (hasil_x 1,6)", JSON.stringify(nilaiBarisUji({ ...dasar, hasil_x: 1.6, kena_tp_modal: 1 })) === JSON.stringify({ ref: "A", realisasi: 10, terbuka: 6 }));
  uji("uji_kertas selesai → semua realisasi", nilaiBarisUji({ ...dasar, hasil_x: 0.4, selesai: 1 })?.realisasi === 4);
  uji("uji_kertas tangga: grossX terjual = realisasi", JSON.stringify(nilaiBarisUji({ ...dasar, hasil_x: 2, tangga_json: JSON.stringify({ grossX: 1.2 }) })) === JSON.stringify({ ref: "A", realisasi: 12, terbuka: 8 }));
  uji("narasi 'tp' → $10 real + sisa terbuka", JSON.stringify(nilaiNarasi({ simbol: "SI", ca: "C", paper_usd: 14, paper_status: "tp", final: 0 })) === JSON.stringify({ ref: "$SI", realisasi: 10, terbuka: 4 }));
  uji("narasi final → realisasi", nilaiNarasi({ simbol: null, ca: "C", paper_usd: 3, paper_status: "pegang", final: 1 })?.realisasi === 3);
  uji("bdy dinormalkan $20 → $10: real $15 + sisa 50 % × 100 tok × $0,2", JSON.stringify(nilaiBdy({ sym: "B", ca: "C", status: "TP", usd_masuk: 20, tok_beli: 100, sisa: 0.5, realisasi_usd: 30, harga_terakhir: 0.2 })) === JSON.stringify({ ref: "$B", realisasi: 15, terbuka: 5 }));
  uji("bdy MENUNGGU / tanpa harga → null", nilaiBdy({ sym: "B", ca: "C", status: "MENUNGGU", usd_masuk: 0, tok_beli: 0, sisa: 1, realisasi_usd: 0, harga_terakhir: null }) === null
    && nilaiBdy({ sym: "B", ca: "C", status: "TERBUKA", usd_masuk: 20, tok_beli: 100, sisa: 1, realisasi_usd: 0, harga_terakhir: null }) === null);
}

console.log("== evaluator: usulan ==");
{
  const pos = (xs: number[]) => xs.map((x, i) => ({ ref: `P${i}`, realisasi: x, terbuka: 0 }));
  const k = (xs: number[]) => nilaiKelompok({ sumber: "uji_kertas", grup: "g", jendela: "semua", pos: pos(xs), nBelum: 0 });
  uji(`sampel < ${MIN_SAMPEL_USUL} → SAMPEL_KURANG`, k([1, 2, 3]).usul === "SAMPEL_KURANG");
  const rugi = k([...Array(19).fill(4), 60]);
  uji("rugi walau dengan pemenang terbesar → USUL_MATIKAN", rugi.usul === "USUL_MATIKAN" && rugi.modal === 200 && rugi.nilai === 136, rugi);
  const satu = k([...Array(19).fill(5), 150]);
  uji("untung hanya karena satu pemenang → PANTAU (tanpa terbesar $95 < $190)", satu.usul === "PANTAU" && satu.nilaiTanpaTerbesar === 95 && satu.terbesar?.ref === "P19", satu);
  const sehat = k([...Array(19).fill(12), 30]);
  uji("untung tanpa pemenang terbesar pun → LANJUT", sehat.usul === "LANJUT", sehat);
}

console.log("== evaluator-harian end-to-end ==");
{
  const db = baruDb();
  const ins = db.prepare("INSERT INTO uji_kertas (grup, chain, ca, pada, harga_masuk, tp_modal_x, moonbag_x, hasil_x, selesai, kena_tp_modal, status) VALUES (?, 'solana', ?, ?, 1, 2, 2, ?, ?, 0, ?)");
  for (let i = 0; i < 25; i++) ins.run("conv_f", `F${i}`, T - (i < 5 ? 2 : 10) * HR, 0.5, 1, "tutup");
  ins.run("conv_f", "FTT", T - HR, null, 0, "tidak_terisi"); // tidak terisi: tidak dihitung sama sekali
  ins.run("conv_f", "FBELUM", T - HR, null, 0, "aktif");      // belum dinilai
  ins.run("grup_mati", "Z", T - HR, 9, 1, "tutup");            // grup tidak aktif di config: diabaikan
  db.prepare("INSERT INTO narasi_kartu (narasi, pada, jenis, posisi, simbol, paper_usd, paper_status, final) VALUES ('SI', ?, 'baru', 1, 'SI', 25, 'tp', 0)").run(T - HR);
  db.prepare("INSERT INTO bdy_posisi (ca, sym, pada, dibuat, status, usd_masuk, tok_beli, sisa, realisasi_usd, harga_terakhir) VALUES ('BDY1', 'BD', ?, ?, 'TERBUKA', 20, 100, 1, 0, 0.3)").run(T - HR, T - HR);
  const hs = hitungEvaluasi(db, T);
  const f = hs.find((h) => h.sumber === "uji_kertas" && h.grup === "conv_f" && h.jendela === "semua");
  uji("conv_f: 25 ternilai, 1 belum, tidak_terisi & grup nonaktif tidak dihitung → USUL_MATIKAN", f?.n === 25 && f.nBelum === 1 && f.nilai === 125 && f.usul === "USUL_MATIKAN" && !hs.some((h) => h.grup === "grup_mati"), f);
  const f7 = hs.find((h) => h.grup === "conv_f" && h.jendela === "7h");
  uji("jendela 7 hari: hanya posisi 7 hari terakhir", f7?.n === 5 && f7.nBelum === 1, f7);
  uji("narasi_kartu & bdy_posisi ikut dinilai", hs.some((h) => h.sumber === "narasi_kartu" && h.nilai === 25) && hs.some((h) => h.sumber === "bdy_posisi" && Math.abs(h.nilai - 15) < 1e-9), hs.filter((h) => h.sumber !== "uji_kertas"));

  const terkirim: string[] = [];
  const kirim = async (t: string) => { terkirim.push(t); };
  const e0 = await evaluatorHarianTick(undefined, Date.UTC(2026, 8, 28, 0, 20), kirim); // 07:20 WIB
  uji("sebelum 07:30 WIB → tidak jalan", e0 === null && terkirim.length === 0);
  const e1 = await evaluatorHarianTick(undefined, Date.UTC(2026, 8, 28, 0, 31), kirim); // 07:31 WIB
  uji("07:31 WIB → kartu terkirim sekali, memuat usulan & ± pemenang terbesar", !!e1 && terkirim.length === 1 && e1.includes("USUL MATIKAN") && e1.includes("conv_f") && e1.includes("tanpa terbesar") && e1.includes("USULAN saja"), e1);
  const nTabel = (db.prepare("SELECT COUNT(*) n FROM evaluasi_harian WHERE tanggal = '2026-09-28'").get() as { n: number }).n;
  uji("hasil disimpan ke evaluasi_harian (per sumber/grup/jendela)", nTabel === hs.length && nTabel >= 4, nTabel);
  const e2 = await evaluatorHarianTick(undefined, Date.UTC(2026, 8, 28, 3, 0), kirim);
  uji("tick berikutnya di hari yang sama → tidak diulang", e2 === null && terkirim.length === 1);
}

console.log(`\n${lulus} lulus, ${gagal} gagal`);
process.exit(gagal ? 1 : 0);
